const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const publicUser = (u) => ({
  id: u._id.toString(), name: u.name, email: u.email, role: u.role,
  phone: u.phone, city: u.city, locality: u.locality, interests: u.interests,
  language: u.language, prefs: u.prefs,
});

function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), name: user.name, email: user.email, role: user.role },
    process.env.JWT_SECRET || 'dev_secret',
    { expiresIn: '7d' }
  );
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!name || !email || !password) return res.status(400).json({ message: 'Name, email and password are required' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Please enter a valid email address' });
    if (password.length < 6) return res.status(400).json({ message: 'Password must be at least 6 characters' });

    if (await User.findOne({ email })) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    const hashed = await bcrypt.hash(password, 10);
    // Self-registration always creates a normal user. Admins come from seedAdmin();
    // organizers are promoted by an admin.
    const user = await User.create({ name, email, password: hashed, role: 'user' });
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ message: 'Something went wrong while creating your account' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });

    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (user.blocked) return res.status(403).json({ message: 'This account has been blocked' });
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ message: 'Something went wrong while logging in' });
  }
});

// GET /api/auth/me — verifies the token and returns the CURRENT user (fresh role)
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || user.blocked) return res.status(401).json({ message: 'Account is not available' });
    res.json({ user: publicUser(user) });
  } catch {
    res.status(500).json({ message: 'Could not load your account' });
  }
});

// PUT /api/auth/profile — city, interests, language, notification preferences
router.put('/profile', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Account not found' });
    const b = req.body;
    const clean = (v, n = 80) => String(v).trim().slice(0, n);
    if (b.name !== undefined) {
      if (!clean(b.name)) return res.status(400).json({ message: 'Name cannot be empty' });
      user.name = clean(b.name);
    }
    if (b.city !== undefined) user.city = clean(b.city);
    if (b.locality !== undefined) user.locality = clean(b.locality);
    if (b.phone !== undefined) {
      const p = clean(b.phone, 20);
      if (p && !/^[+\d][\d\s-]{6,17}$/.test(p)) return res.status(400).json({ message: 'Phone number is not valid' });
      user.phone = p;
    }
    if (b.language !== undefined) {
      if (!['en', 'hi', 'pa'].includes(b.language)) return res.status(400).json({ message: 'Unsupported language' });
      user.language = b.language;
    }
    if (Array.isArray(b.interests)) user.interests = [...new Set(b.interests.map((x) => clean(x, 40)).filter(Boolean))].slice(0, 20);
    if (b.prefs && typeof b.prefs === 'object') {
      for (const k of ['email', 'inApp', 'whatsapp']) if (typeof b.prefs[k] === 'boolean') user.set(`prefs.${k}`, b.prefs[k]);
    }
    await user.save();
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.error('Profile error:', err);
    res.status(500).json({ message: 'Could not save your profile' });
  }
});

// GET /api/auth/unsubscribe?token=… — one-click unsubscribe from emails
router.get('/unsubscribe', async (req, res) => {
  const token = String(req.query.token || '');
  const user = token ? await User.findOne({ unsubscribeToken: token }) : null;
  res.type('html');
  if (!user) return res.status(404).send('<p style="font-family:sans-serif">This unsubscribe link is not valid.</p>');
  user.set('prefs.email', false);
  await user.save();
  res.send('<p style="font-family:sans-serif">You have been unsubscribed from Local Event Hub emails. You can turn them back on in your profile.</p>');
});

module.exports = router;
