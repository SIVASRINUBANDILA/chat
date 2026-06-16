const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');

// Load env variables from either current folder or parent folder
dotenv.config({ path: path.join(__dirname, '.env') });
if (!process.env.MONGO_URI) {
  // Try loading from parent folder fallback (since it shares MONGO_URI and GEMINI_API_KEY)
  dotenv.config({ path: path.join(__dirname, '../.env') });
}

const app = express();

// Middlewares
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Import API routes
const apiRoutes = require('./backend/routes');
app.use('/api', apiRoutes);

// SPA fallback - redirect any other requests to index.html
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public/index.html'));
});

const PORT = process.env.PORT || 8889;
app.listen(PORT, () => {
  console.log(`===========================================================`);
  console.log(` AI Handwritten Notes Generator portal starting up...`);
  console.log(` Running on: http://localhost:${PORT}`);
  console.log(` Serving static assets from: ./public`);
  console.log(` Database Target: MongoDB`);
  console.log(`===========================================================`);
});
