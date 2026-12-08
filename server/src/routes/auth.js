import express from 'express';
import bcrypt from 'bcryptjs';
import { models } from '../db.js';
import { signToken, authMiddleware } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';

const router = express.Router();

// Register new standard user (unified Customer + Provider account)
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, neighbourhood, bio, location, address } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const existing = await models.User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(400).json({ error: 'An account with this email already exists.' });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const trimmedNeighbourhood = typeof neighbourhood === 'string' ? neighbourhood.trim() : '';
    const trimmedAddress = typeof address === 'string' ? address.trim() : '';

    const user = await models.User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password: passwordHash,
      role: 'customer',
      avatar: `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(name.trim())}`,
      bio: bio || 'NeedLoop member.',
      neighbourhood: trimmedNeighbourhood,
      address: trimmedAddress,
      ...(location ? { location } : {}),
      trustScore: 85,
      isVerifiedDemo: false,
      verificationType: null,
      completedLoopsCount: 0,
      itemsSharedCount: 0,
      rating: 5.0
    });

    const token = signToken(user);
    const safeUser = { ...user };
    delete safeUser.password;

    res.status(201).json({ token, user: safeUser });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ error: 'An account with this email already exists.' });
    }
    return sendServerError(res, 'auth:register', err, 'Registration failed.');
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await models.User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    const safeUser = {
      ...user,
      emailVerified: Boolean(user.emailVerified),
      phoneVerified: Boolean(user.phoneVerified),
      kycStatus: user.kycStatus || 'not_configured'
    };
    delete safeUser.password;

    res.json({ token, user: safeUser });
  } catch (err) {
    return sendServerError(res, 'auth:login', err, 'Login failed.');
  }
});

// Get current user
router.get('/me', authMiddleware, async (req, res) => {
  const safeUser = {
    ...req.user,
    emailVerified: Boolean(req.user.emailVerified),
    phoneVerified: Boolean(req.user.phoneVerified),
    kycStatus: req.user.kycStatus || 'not_configured'
  };
  delete safeUser.password;
  res.json({ user: safeUser });
});

// Update profile / settings (Standard users / Admin only; Delivery Partners remain separate)
router.put('/profile', authMiddleware, async (req, res) => {
  try {
    if (req.user.role === 'delivery_partner') {
      return res.status(403).json({ error: 'Delivery Partner profiles cannot be edited through standard user profile.' });
    }
    const { name, bio, neighbourhood, avatar, privacyLocationFuzzing } = req.body;
    const updated = await models.User.findByIdAndUpdate(req.user._id, {
      name: name ?? req.user.name,
      bio: bio ?? req.user.bio,
      neighbourhood: neighbourhood ?? req.user.neighbourhood,
      avatar: avatar ?? req.user.avatar,
      privacyLocationFuzzing: privacyLocationFuzzing ?? req.user.privacyLocationFuzzing,
      ...(typeof req.body.phone === 'string'
        ? {
            phone: req.body.phone.trim(),
            phoneVerified: req.body.phone.trim() === req.user.phone ? Boolean(req.user.phoneVerified) : false
          }
        : {})
    });
    const safeUser = {
      ...updated,
      emailVerified: Boolean(updated.emailVerified),
      phoneVerified: Boolean(updated.phoneVerified),
      kycStatus: updated.kycStatus || 'not_configured'
    };
    delete safeUser.password;
    res.json({ user: safeUser, message: 'Profile updated successfully.' });
  } catch (err) {
    return sendServerError(res, 'auth:profile', err, 'Profile update failed.');
  }
});

// Honest verification check/request endpoint (no fake email/SMS/KYC verification without provider)
router.post('/verification/request', authMiddleware, async (req, res) => {
  return res.status(501).json({
    supported: false,
    emailVerified: Boolean(req.user.emailVerified),
    phoneVerified: Boolean(req.user.phoneVerified),
    kycStatus: 'not_configured',
    error: 'External email, SMS OTP, and KYC identity verification providers are not configured in this environment.'
  });
});

// Password reset request mock
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Please enter your email.' });
  }
  // In prototype demo, return instant reset verification code
  res.json({
    message: 'Reset instructions dispatched.',
    demoResetCode: 'LOOP-7842',
    note: 'In this research prototype, use code LOOP-7842 or log in using demo credentials.'
  });
});

export default router;
