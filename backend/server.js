 
require('dotenv').config();

const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');

const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chat');

const app = express();
const port = Number(process.env.PORT) || 5000;
const frontendPath = path.join(__dirname, '..', 'frontend');

// Demo mode configuration
const DEMO_MODE =
  process.env.AI_DEMO_MODE?.trim().toLowerCase() === 'true';

app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      demoMode: DEMO_MODE
    }
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/chats', chatRoutes);

// Frontend static files
app.use(express.static(frontendPath));

app.get('/', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// API 404 handler
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    error: { message: 'API endpoint not found.' }
  });
});

// Error handler
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: { message: 'Request body must contain valid JSON.' }
    });
  }

  return res.status(500).json({
    success: false,
    error: { message: 'An unexpected server error occurred.' }
  });
});

// Start server
async function startServer() {
  if (!process.env.MONGODB_URI) {
    throw new Error(
      'MONGODB_URI is missing. Configure backend/.env before starting the server.'
    );
  }

  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error(
      'JWT_SECRET must be set to a random value of at least 32 characters.'
    );
  }

  await mongoose.connect(process.env.MONGODB_URI);

  app.listen(port, () => {
    console.log(`AI Chatbot server is running at http://localhost:${port}`);
    console.log(`MongoDB connected; demo mode: ${DEMO_MODE ? 'on' : 'off'}`);
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error(`Startup failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };
