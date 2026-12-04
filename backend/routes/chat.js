const express = require('express');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');
const Chat = require('../models/Chat');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'You are sending messages too quickly. Please wait a moment.' }
  }
});

router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const chats = await Chat.find({ user: req.userId })
      .select('title createdAt updatedAt')
      .sort({ updatedAt: -1 })
      .lean();
    return res.json({ success: true, data: { chats } });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const chat = await Chat.create({ user: req.userId, title: 'New chat' });
    return res.status(201).json({ success: true, data: { chat } });
  } catch (error) {
    return next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Invalid conversation ID.' }
      });
    }
    const chat = await Chat.findOne({ _id: req.params.id, user: req.userId });
    if (!chat) {
      return res.status(404).json({
        success: false,
        error: { message: 'Conversation not found.' }
      });
    }
    return res.json({ success: true, data: { chat } });
  } catch (error) {
    return next(error);
  }
});

router.post('/:id/message', messageLimiter, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Invalid conversation ID.' }
      });
    }

    const content = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!content || content.length > 4000) {
      return res.status(400).json({
        success: false,
        error: { message: 'Message must be between 1 and 4,000 characters.' }
      });
    }

    const chat = await Chat.findOne({ _id: req.params.id, user: req.userId });
    if (!chat) {
      return res.status(404).json({
        success: false,
        error: { message: 'Conversation not found.' }
      });
    }

    const aiResult = await generateAnswer(chat.messages, content);
    const now = new Date();
    const title = chat.messages.length === 0
      ? content.slice(0, 60)
      : chat.title;

    const updatedChat = await Chat.findOneAndUpdate(
      { _id: chat._id, user: req.userId },
      {
        $set: { title, updatedAt: now },
        $push: {
          messages: {
            $each: [
              { role: 'user', content, createdAt: now },
              { role: 'assistant', content: aiResult.answer, createdAt: new Date() }
            ]
          }
        }
      },
      { new: true, runValidators: true }
    );

    if (!updatedChat) {
      return res.status(404).json({
        success: false,
        error: { message: 'Conversation not found.' }
      });
    }
    return res.json({
      success: true,
      data: { chat: updatedChat, demoMode: aiResult.demoMode }
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({
        success: false,
        error: { message: error.publicMessage }
      });
    }
    return next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Invalid conversation ID.' }
      });
    }
    const chat = await Chat.findOneAndDelete({ _id: req.params.id, user: req.userId });
    if (!chat) {
      return res.status(404).json({
        success: false,
        error: { message: 'Conversation not found.' }
      });
    }
    return res.json({ success: true, data: { message: 'Conversation deleted.' } });
  } catch (error) {
    return next(error);
  }
});

async function generateAnswer(previousMessages, currentMessage) {
  if (process.env.AI_DEMO_MODE === 'true') {
    return {
      answer: `Demo mode is enabled. Your message was: “${currentMessage}”\n\nThis is a sample response, not an AI-generated answer. Add your AI provider settings and set AI_DEMO_MODE=false to use the real AI service.`,
      demoMode: true
    };
  }

  const apiKey = process.env.AI_API_KEY;
  const model = process.env.AI_MODEL;
  const baseUrl = process.env.AI_BASE_URL;
  if (!apiKey || !model || !baseUrl) {
    const error = new Error('AI provider is not configured.');
    error.statusCode = 503;
    error.publicMessage = 'AI is not configured. Add AI_API_KEY, AI_MODEL, and AI_BASE_URL to backend/.env, or explicitly enable demo mode.';
    throw error;
  }

  const recentMessages = previousMessages.slice(-12).map((message) => ({
    role: message.role,
    content: message.content
  }));
  recentMessages.push({ role: 'user', content: currentMessage });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ model, messages: recentMessages }),
      signal: controller.signal
    });

    if (!response.ok) {
      const error = new Error(`AI provider returned HTTP ${response.status}.`);
      error.statusCode = 502;
      error.publicMessage = 'The AI provider could not answer right now. Check your provider settings or try again later.';
      throw error;
    }

    const result = await response.json();
    const answer = result.choices && result.choices[0] &&
      result.choices[0].message && result.choices[0].message.content;
    if (typeof answer !== 'string' || !answer.trim()) {
      const error = new Error('AI provider returned an empty response.');
      error.statusCode = 502;
      error.publicMessage = 'The AI provider returned an empty response. Please try again.';
      throw error;
    }
    if (answer.trim().length > 12000) {
      const error = new Error('AI provider response exceeded the message limit.');
      error.statusCode = 502;
      error.publicMessage = 'The AI response was too long to save. Please ask for a shorter answer.';
      throw error;
    }
    return { answer: answer.trim(), demoMode: false };
  } catch (error) {
    if (error.statusCode) {
      throw error;
    }
    const providerError = new Error('AI provider request failed.');
    providerError.statusCode = 502;
    providerError.publicMessage = error.name === 'AbortError'
      ? 'The AI provider took too long to respond. Please try again.'
      : 'Could not connect to the AI provider. Check your network and configuration.';
    throw providerError;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = router;
