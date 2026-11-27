const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(40),
    Notification.countDocuments({ userId: req.user.id, read: false }),
  ]);
  res.json({ items: items.map((n) => n.toJSON()), unread });
});

router.post('/read-all', async (req, res) => {
  await Notification.updateMany({ userId: req.user.id, read: false }, { $set: { read: true } });
  res.json({ unread: 0 });
});

router.post('/:id/read', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: 'Not found' });
  await Notification.updateOne({ _id: req.params.id, userId: req.user.id }, { $set: { read: true } });
  res.json({ ok: true });
});

router.delete('/:id', async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: 'Not found' });
  await Notification.deleteOne({ _id: req.params.id, userId: req.user.id });
  res.json({ ok: true });
});

module.exports = router;
