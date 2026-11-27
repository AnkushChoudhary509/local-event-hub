const express = require('express');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');
const Category = require('../models/Category');
const Registration = require('../models/Registration');
const Report = require('../models/Report');
const Campaign = require('../models/Campaign');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const maskEmail = (e) => e.replace(/^(.).*(@.*)$/, '$1***$2');
const pageOf = (q, def = 20) => ({
  page: Math.max(1, parseInt(q.page, 10) || 1),
  limit: Math.min(100, Math.max(1, parseInt(q.limit, 10) || def)),
});

// GET /api/admin/stats
router.get('/stats', async (_req, res) => {
  try {
    const now = new Date();
    const [total, upcoming, completed, cancelled, pending, users, organizers, registrations, openReports, categories] = await Promise.all([
      Event.countDocuments({}),
      Event.countDocuments({ status: 'published', date: { $gte: now } }),
      Event.countDocuments({ status: 'completed' }),
      Event.countDocuments({ status: 'cancelled' }),
      Event.countDocuments({ status: 'pending' }),
      User.countDocuments({}),
      User.countDocuments({ role: 'organizer' }),
      Registration.countDocuments({}),
      Report.countDocuments({ status: 'open' }),
      Category.find({ active: true }),
    ]);
    const byCategory = await Promise.all(
      categories.map(async (c) => ({ slug: c.slug, name: c.name, count: await Event.countDocuments({ category: c.slug }) }))
    );
    const top = await Event.find({}).sort({ registrationCount: -1 }).limit(5).select('title registrationCount capacity');
    res.json({
      totalEvents: total, upcomingEvents: upcoming, completedEvents: completed, cancelledEvents: cancelled,
      pendingApprovals: pending, totalUsers: users, organizers, totalRegistrations: registrations, openReports,
      byCategory, topEvents: top.map((e) => ({ id: e._id.toString(), title: e.title, registrations: e.registrationCount, capacity: e.capacity })),
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ message: 'Could not load statistics' });
  }
});

// GET /api/admin/events — every event in every status
router.get('/events', async (req, res) => {
  try {
    const { page, limit } = pageOf(req.query);
    const q = {};
    if (req.query.status && req.query.status !== 'all') q.status = req.query.status;
    if (req.query.search) {
      const re = new RegExp(escRe(String(req.query.search).slice(0, 80)), 'i');
      q.$or = [{ title: re }, { city: re }, { organizerName: re }];
    }
    const [items, total] = await Promise.all([
      Event.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Event.countDocuments(q),
    ]);
    res.json({ items: items.map((e) => e.toJSON()), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    console.error('Admin events error:', err);
    res.status(500).json({ message: 'Could not load events' });
  }
});

// GET /api/admin/users
router.get('/users', async (req, res) => {
  try {
    const { page, limit } = pageOf(req.query);
    const q = {};
    if (['user', 'organizer', 'admin'].includes(req.query.role)) q.role = req.query.role;
    if (req.query.search) {
      const re = new RegExp(escRe(String(req.query.search).slice(0, 80)), 'i');
      q.$or = [{ name: re }, { email: re }];
    }
    const [items, total] = await Promise.all([
      User.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      User.countDocuments(q),
    ]);
    res.json({ items: items.map((u) => u.toJSON()), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ message: 'Could not load users' });
  }
});

async function guardSelfAndLastAdmin(req, res, target, demoting) {
  if (target._id.toString() === req.user.id) {
    res.status(400).json({ message: 'You cannot change your own role or block yourself' });
    return false;
  }
  if (demoting && target.role === 'admin' && (await User.countDocuments({ role: 'admin', blocked: { $ne: true } })) <= 1) {
    res.status(400).json({ message: 'There must be at least one active admin' });
    return false;
  }
  return true;
}

router.patch('/users/:id/role', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'User not found' });
    const { role } = req.body;
    if (!['user', 'organizer', 'admin'].includes(role)) return res.status(400).json({ message: 'Unknown role' });
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found' });
    if (!(await guardSelfAndLastAdmin(req, res, target, role !== 'admin'))) return;
    target.role = role;
    await target.save();
    res.json(target.toJSON());
  } catch (err) {
    console.error('Role error:', err);
    res.status(500).json({ message: 'Could not change role' });
  }
});

router.patch('/users/:id/blocked', async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'User not found' });
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found' });
    const blocked = Boolean(req.body.blocked);
    if (!(await guardSelfAndLastAdmin(req, res, target, blocked))) return;
    target.blocked = blocked;
    await target.save();
    res.json(target.toJSON());
  } catch (err) {
    console.error('Block error:', err);
    res.status(500).json({ message: 'Could not update user' });
  }
});

// GET /api/admin/registrations?eventId=
router.get('/registrations', async (req, res) => {
  try {
    const { page, limit } = pageOf(req.query, 50);
    const q = req.query.eventId ? { eventId: String(req.query.eventId) } : {};
    const [regs, total] = await Promise.all([
      Registration.find(q).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Registration.countDocuments(q),
    ]);
    const [users, events] = await Promise.all([
      User.find({ _id: { $in: regs.map((r) => r.userId).filter(isValidId) } }).select('email'),
      Event.find({ _id: { $in: [...new Set(regs.map((r) => r.eventId))].filter(isValidId) } }).select('title'),
    ]);
    const uMap = new Map(users.map((u) => [u._id.toString(), u.email]));
    const eMap = new Map(events.map((e) => [e._id.toString(), e.title]));
    res.json({
      items: regs.map((r) => ({
        id: r._id.toString(), eventId: r.eventId, eventTitle: eMap.get(r.eventId) || '(deleted event)',
        userName: r.userName, email: maskEmail(uMap.get(r.userId) || ''), registeredAt: r.createdAt,
      })),
      page, limit, total, pages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    console.error('Registrations error:', err);
    res.status(500).json({ message: 'Could not load registrations' });
  }
});

// Reports of suspicious events
router.get('/reports', async (req, res) => {
  const q = ['open', 'dismissed', 'actioned'].includes(req.query.status) ? { status: req.query.status } : {};
  const items = await Report.find(q).sort({ createdAt: -1 }).limit(200);
  res.json({ items: items.map((r) => r.toJSON()) });
});

router.patch('/reports/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Report not found' });
  if (!['open', 'dismissed', 'actioned'].includes(req.body.status)) return res.status(400).json({ message: 'Unknown status' });
  const r = await Report.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status } }, { new: true });
  if (!r) return res.status(404).json({ message: 'Report not found' });
  res.json(r.toJSON());
});

// Categories
const slugify = (s) => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

router.get('/categories', async (_req, res) => {
  const items = await Category.find({}).sort({ createdAt: 1 });
  res.json({ items: items.map((c) => c.toJSON()) });
});

router.post('/categories', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    if (name.length < 2 || name.length > 50) return res.status(400).json({ message: 'Name must be 2–50 characters' });
    const slug = slugify(req.body.slug || name);
    if (!slug) return res.status(400).json({ message: 'Name is not valid' });
    if (await Category.findOne({ slug })) return res.status(409).json({ message: 'A category with this name already exists' });
    const c = await Category.create({ slug, name, names: { hi: String(req.body.hi || '').trim(), pa: String(req.body.pa || '').trim() } });
    res.status(201).json(c.toJSON());
  } catch (err) {
    console.error('Category error:', err);
    res.status(500).json({ message: 'Could not create category' });
  }
});

router.put('/categories/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Category not found' });
  const c = await Category.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Category not found' });
  if (req.body.name !== undefined) {
    const n = String(req.body.name).trim();
    if (n.length < 2 || n.length > 50) return res.status(400).json({ message: 'Name must be 2–50 characters' });
    c.name = n;
  }
  if (req.body.hi !== undefined) c.set('names.hi', String(req.body.hi).trim());
  if (req.body.pa !== undefined) c.set('names.pa', String(req.body.pa).trim());
  if (req.body.active !== undefined) c.active = Boolean(req.body.active);
  await c.save();
  res.json(c.toJSON());
});

router.delete('/categories/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Category not found' });
  const c = await Category.findById(req.params.id);
  if (!c) return res.status(404).json({ message: 'Category not found' });
  const used = await Event.countDocuments({ category: c.slug });
  if (used) return res.status(409).json({ message: `${used} event(s) use this category. Deactivate it instead of deleting.` });
  await c.deleteOne();
  res.json({ message: 'Category deleted' });
});

module.exports = router;
