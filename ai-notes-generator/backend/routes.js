const express = require('express');
const multer = require('multer');
const { ObjectId } = require('mongodb');
const { getDb } = require('./db');
const { extractTextFromBuffer } = require('./extract');
const { extractTopicsFromText, generateNotePage } = require('./generator');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const router = express.Router();
const upload = multer({ limits: { fileSize: 20 * 1024 * 1024 } }); // 20MB limit

// Helper to get Gemini Client for manual subtopics extraction
function getGenAI() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set');
  return new GoogleGenerativeAI(apiKey);
}

// 1. Upload study material and extract topics
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    console.log(`[Upload] Processing file: ${req.file.originalname} (${req.file.size} bytes)`);
    
    // Extract Text
    const text = await extractTextFromBuffer(req.file.buffer, req.file.mimetype, req.file.originalname);
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'Failed to extract text from file or file is empty' });
    }
    
    console.log(`[Upload] Extracted ${text.length} chars. Generating topics...`);
    
    // Extract Topics
    const topics = await extractTopicsFromText(text);
    
    // Save Initial Session to MongoDB
    const db = await getDb();
    const session = {
      title: req.file.originalname.replace(/\.[^/.]+$/, ""),
      createdAt: new Date(),
      extractedText: text,
      topics: topics,
      pages: [] // generated notes pages go here later
    };
    
    const result = await db.collection('notes_sessions').insertOne(session);
    session.id = result.insertedId.toString();
    
    res.json(session);
  } catch (err) {
    console.error('[Upload API] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 2. Enter a topic manually and generate subtopics
router.post('/manual-topic', async (req, res) => {
  try {
    const { topic } = req.body;
    if (!topic || !topic.trim()) {
      return res.status(400).json({ error: 'Topic title is required' });
    }
    
    console.log(`[Manual Topic] Generating subtopics for: ${topic}`);
    
    // Generate subtopics list using Gemini
    const genAI = getGenAI();
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const prompt = `You are an expert academic curriculum designer.
Identify 5-7 major subtopics of "${topic}" that are essential for college-level exams.
For each subtopic, provide a short ID (e.g. topic-1), a clean title suitable for a handwritten revision notes page, and a 1-sentence description of what it covers.

You MUST format the output as a valid JSON array of objects with no other text:
[
  { "id": "topic-1", "name": "Subtopic Name", "description": "1-sentence description." }
]

Do not wrap response in markdown code blocks like \`\`\`json or \`\`\`.`;

    let topics = [];
    try {
      const result = await model.generateContent(prompt);
      let responseText = result.response.text().trim();
      if (responseText.startsWith('```')) {
        responseText = responseText.replace(/^```(json)?/, '').replace(/```$/, '').trim();
      }
      topics = JSON.parse(responseText);
    } catch (apiErr) {
      console.error('[Manual Topic API] Gemini subtopic generation failed:', apiErr);
      topics = [
        { id: 'topic-1', name: `${topic} Concepts & Principles`, description: `Fundamental mechanisms and rules of ${topic}.` },
        { id: 'topic-2', name: `${topic} Structures & Forms`, description: `Structural organization, layouts, and components.` },
        { id: 'topic-3', name: `${topic} Processes & Operations`, description: `Operating principles, workflows, and execution details.` },
        { id: 'topic-4', name: `${topic} Best Practices & Design`, description: `Engineering guidelines, trade-offs, and optimization strategies.` }
      ];
    }
    
    // Save session
    const db = await getDb();
    const session = {
      title: topic,
      createdAt: new Date(),
      extractedText: '', // No uploaded document
      topics: topics,
      pages: []
    };
    
    const result = await db.collection('notes_sessions').insertOne(session);
    session.id = result.insertedId.toString();
    
    res.json(session);
  } catch (err) {
    console.error('[Manual API] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. Generate a handwritten notes page for a specific topic
router.post('/generate-page', async (req, res) => {
  try {
    const { sessionId, topicId, topicName } = req.body;
    if (!sessionId || !topicId || !topicName) {
      return res.status(400).json({ error: 'sessionId, topicId, and topicName are required' });
    }
    
    console.log(`[Generate Page] Generating notes for "${topicName}" in session ${sessionId}`);
    
    // Fetch session context from DB
    const db = await getDb();
    const session = await db.collection('notes_sessions').findOne({ _id: new ObjectId(sessionId) });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }
    
    // Generate page content
    const pageData = await generateNotePage(topicName, session.extractedText || '');
    
    // Update session pages in MongoDB
    // Check if page for this topicId already exists
    const pageIndex = session.pages.findIndex(p => p.topicId === topicId);
    
    const newPageObject = {
      topicId,
      topicName,
      generatedAt: new Date(),
      data: pageData
    };
    
    if (pageIndex >= 0) {
      // Overwrite existing page
      session.pages[pageIndex] = newPageObject;
    } else {
      // Append new page
      session.pages.push(newPageObject);
    }
    
    await db.collection('notes_sessions').updateOne(
      { _id: new ObjectId(sessionId) },
      { $set: { pages: session.pages } }
    );
    
    res.json(newPageObject);
  } catch (err) {
    console.error('[Generate Page API] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. Get all saved notes sessions
router.get('/sessions', async (req, res) => {
  try {
    const db = await getDb();
    const list = await db.collection('notes_sessions')
      .find({}, { projection: { title: 1, createdAt: 1, 'topics.length': 1, 'pages.length': 1 } })
      .sort({ createdAt: -1 })
      .toArray();
      
    // Map _id to id
    const mapped = list.map(s => ({
      id: s._id.toString(),
      title: s.title,
      createdAt: s.createdAt,
      topicsCount: s.topics ? s.topics.length : 0,
      pagesCount: s.pages ? s.pages.length : 0
    }));
    
    res.json(mapped);
  } catch (err) {
    console.error('[Get Sessions API] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 5. Get a single session detail
router.get('/sessions/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = await getDb();
    const session = await db.collection('notes_sessions').findOne({ _id: new ObjectId(id) });
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }
    
    session.id = session._id.toString();
    delete session._id;
    res.json(session);
  } catch (err) {
    console.error('[Get Session API] Error:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
