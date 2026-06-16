const { GoogleGenAI } = require('@google/generative-ai');

// Helper to get Gemini API Client
function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is not set');
  }
  // The SDK package '@google/generative-ai' uses GoogleGenAI or GoogleGenerativeAI depending on version.
  // Let's import GoogleGenerativeAI as standard.
  const { GoogleGenerativeAI } = require('@google/generative-ai');
  return new GoogleGenerativeAI(apiKey);
}

/**
 * Extracts a list of topics from the uploaded study material text.
 * @param {string} text - Extracted study material text
 * @returns {Promise<Array<{id: string, name: string, description: string}>>}
 */
async function extractTopicsFromText(text) {
  const genAI = getGenAIClient();
  const modelName = 'gemini-2.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });

  const prompt = `You are an expert academic curriculum designer and student notes assistant.
Analyze the following study material and extract a logical, structured list of major revision topics (maximum 6-10 topics).
For each topic, provide a short ID, a clean name suitable for a revision sheet, and a 1-sentence description of what it covers.

You MUST format the output as a valid JSON array of objects with no other text:
[
  { "id": "topic-1", "name": "Topic Title", "description": "1-sentence summary of what this topic covers." }
]

Do not wrap the response in markdown blocks like \`\`\`json or \`\`\`. Return only the raw JSON.

Study Material (Truncated if too large):
${text.slice(0, 30000)}
`;

  try {
    const result = await model.generateContent(prompt);
    let responseText = result.response.text().trim();
    
    // Clean markdown wrappers if present
    if (responseText.startsWith('```')) {
      responseText = responseText.replace(/^```(json)?/, '').replace(/```$/, '').trim();
    }
    
    return JSON.parse(responseText);
  } catch (err) {
    console.error('[Generator] Topic extraction failed:', err.message);
    // Return a fallback list based on basic text splitting or simple categories
    return [
      { id: 'fallback-1', name: 'Overview & Introduction', description: 'Basic introductory concepts of the study material.' },
      { id: 'fallback-2', name: 'Core Architecture & Logic', description: 'Main architectural components and execution workflows.' },
      { id: 'fallback-3', name: 'Key Processes & Workflows', description: 'Detailed look at processes, systems, and algorithms.' },
      { id: 'fallback-4', name: 'Advanced Concepts & Applications', description: 'Case studies, advanced mechanisms, and exam-focused rules.' }
    ];
  }
}

/**
 * Generates a full handwritten notes page for a specific topic.
 * @param {string} topicName - Name of the topic
 * @param {string} context - Document text for context
 * @returns {Promise<Object>} JSON structured note page
 */
async function generateNotePage(topicName, context) {
  const genAI = getGenAIClient();
  const modelName = 'gemini-2.5-flash';
  const model = genAI.getGenerativeModel({ model: modelName });

  const contextPrompt = context 
    ? `Here is the relevant document context to base the notes on:\n${context.slice(0, 15000)}`
    : `Use your extensive general academic knowledge to generate the notes.`;

  const prompt = `You are an expert college professor and a graphic design genius at creating visually stunning, handwritten-style revision notes for college students.
Generate a highly focused, exam-oriented revision page SPECIFICALLY for the subtopic: "${topicName}".

${contextPrompt}

CRITICAL INSTRUCTION FOR TOPIC SPECIFICITY:
- You are generating notes ONLY for "${topicName}". Do NOT summarize the entire document context. 
- Scan the provided context specifically for sections related to "${topicName}". 
- If the context does not contain detailed information about "${topicName}", you MUST supplement it with your own general academic knowledge to produce a detailed, complete notes page. 
- Do NOT generate generic introductions or reuse identical definitions across different topics. Every definition, concept, formula, table, and diagram must be directly and specifically about "${topicName}".

The notes MUST satisfy these requirements:
- Action-oriented: focus on understanding, specific definitions, key conditions, formulas, diagrams, and exam tips.
- Structured for A4 layout: keep points concise, high-yield, and direct.
- Visually illustrated: include a clean, valid XML SVG string of a hand-drawn styled diagram, flowchart, sketch, or block model that explains this topic (width: 550px, height: 250px).

Return a raw JSON object strictly matching this schema (do not wrap in markdown code blocks like \`\`\`json, just return raw JSON):
{
  "title": "Title of the topic",
  "definitions": [
    { "term": "Specific Term Name", "definition": "Clear and simple definition directly related to ${topicName}" }
  ],
  "keyConcepts": [
    "Core concept point 1 about ${topicName} (bold key terms)",
    "Core concept point 2 about ${topicName}",
    "Core concept point 3 about ${topicName}"
  ],
  "formulasAndConditions": [
    { "name": "Condition/Formula Name", "formula": "Mathematical equation, rules, or logical conditions list", "description": "Quick explanation" }
  ],
  "svgDiagram": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 550 250\\" width=\\"550\\" height=\\"250\\">... (valid SVG elements like rect, circle, path, text. Text elements MUST have style=\\"font-family:'Caveat', cursive\\" and fill=\\"#1e3a8a\\". Draw outlines and arrows using path/line elements with stroke=\\"#1e3a8a\\" or stroke=\\"#be123c\\" and stroke-width=\\"2\\". Make them look like hand-drawn sketches with slight offsets rather than perfectly straight lines where possible. Do not include external images. Do not use HTML tags in text elements.)</svg>",
  "comparisonTable": {
    "headers": ["Aspect/Feature", "Option/Type A", "Option/Type B"],
    "rows": [
      ["Comparison Criteria", "Value/Behavior A", "Value/Behavior B"]
    ]
  },
  "examTips": [
    "Exam tip 1 (what professors look for in answers for ${topicName})",
    "Common mistake to avoid in tests regarding ${topicName}"
  ],
  "quickRevisionBox": "A short summary paragraph of high-yield exam takeaways about ${topicName}."
}
`;

  try {
    const result = await model.generateContent(prompt);
    let responseText = result.response.text().trim();
    
    if (responseText.startsWith('```')) {
      responseText = responseText.replace(/^```(json)?/, '').replace(/```$/, '').trim();
    }
    
    const notes = JSON.parse(responseText);
    
    // Safety check: ensure svgDiagram is present and looks like valid SVG
    if (!notes.svgDiagram || !notes.svgDiagram.includes('<svg')) {
      notes.svgDiagram = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 550 250" width="550" height="250">
        <rect x="20" y="20" width="510" height="210" rx="15" fill="none" stroke="#1e3a8a" stroke-width="2" stroke-dasharray="5 5"/>
        <text x="100" y="120" style="font-family:'Caveat', cursive; font-size: 20px;" fill="#1e3a8a">No diagram generated for this topic.</text>
      </svg>`;
    }
    
    return notes;
  } catch (err) {
    console.error('[Generator] Notes generation failed:', err.message);
    // Return a structured fallback notes object
    return {
      title: topicName,
      definitions: [
        { term: 'Key Term', definition: `Explanation of the key term related to ${topicName}.` }
      ],
      keyConcepts: [
        `Main concept about ${topicName} which is critical for quick review.`,
        'Important parameter configurations and standard workflows.',
        'Practical implementation rules and common constraints.'
      ],
      formulasAndConditions: [
        { name: 'Standard Constraint', formula: 'Inputs -> Outputs', description: 'Logical flow of this process.' }
      ],
      svgDiagram: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 550 250" width="550" height="250">
        <rect x="10" y="10" width="530" height="230" rx="10" fill="none" stroke="#1e3a8a" stroke-width="2" />
        <text x="120" y="100" style="font-family:'Caveat', cursive; font-size: 24px; font-weight: bold;" fill="#1e3a8a">${topicName}</text>
        <circle cx="270" cy="160" r="40" fill="none" stroke="#be123c" stroke-width="2" />
        <text x="245" y="165" style="font-family:'Caveat', cursive; font-size: 16px;" fill="#be123c">Concept</text>
        <path d="M 160 100 Q 270 130 240 160" fill="none" stroke="#1e3a8a" stroke-width="2" />
      </svg>`,
      comparisonTable: {
        headers: ['Concept', 'Pros', 'Cons'],
        rows: [
          ['Standard approach', 'Simple to implement', 'Hard to scale'],
          ['Optimized approach', 'Highly efficient', 'Requires complex design']
        ]
      },
      examTips: [
        'Always define the terms first before explaining the detailed mechanism.',
        'Draw clean block diagrams to score full marks in descriptive answers.'
      ],
      quickRevisionBox: `Summary: ${topicName} is a high-priority topic focusing on quick revision and exam success.`
    };
  }
}

module.exports = {
  extractTopicsFromText,
  generateNotePage
};
