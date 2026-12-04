const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const requireAuth = require('../middleware/auth');

const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: {
    success: false,
    error: { message: 'Too many authentication attempts. Please try again later.' }
  }
});

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  };
}

function createToken(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({
        success: false,
        error: { message: 'Name must be between 2 and 80 characters.' }
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({
        success: false,
        error: { message: 'Enter a valid email address.' }
      });
    }
    if (password.length < 8 || password.length > 72 || Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({
        success: false,
        error: { message: 'Password must be 8–72 characters and no more than 72 UTF-8 bytes.' }
      });
    }

    const existingUser = await User.findOne({ email }).select('_id');
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: { message: 'An account with this email already exists.' }
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, password: hashedPassword });
    res.cookie('token', createToken(user._id.toString()), cookieOptions());

    return res.status(201).json({
      success: true,
      data: { user: { id: user._id, name: user.name, email: user.email } }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: { message: 'An account with this email already exists.' }
      });
    }
    return next(error);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: { message: 'Email and password are required.' }
      });
    }

    const user = await User.findOne({ email }).select('+password name email');
    const passwordMatches = user && await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        error: { message: 'Email or password is incorrect.' }
      });
    }

    res.cookie('token', createToken(user._id.toString()), cookieOptions());
    return res.json({
      success: true,
      data: { user: { id: user._id, name: user.name, email: user.email } }
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select('name email createdAt');
    if (!user) {
      res.clearCookie('token', cookieOptions());
      return res.status(401).json({
        success: false,
        error: { message: 'Your account could not be found. Please log in again.' }
      });
    }
    return res.json({ success: true, data: { user } });
  } catch (error) {
    return next(error);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('token', cookieOptions());
  return res.json({ success: true, data: { message: 'Logged out successfully.' } });
});

module.exports = router;
