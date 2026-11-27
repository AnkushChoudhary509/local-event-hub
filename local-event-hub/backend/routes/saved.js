const express = require('express');
const mongoose = require('mongoose');
const SavedEvent = require('../models/SavedEvent');
const Event = require('../models/Event');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

async function refreshSaveCount(eventId) {
  const event = await Event.findById(eventId);
  if (!event) return;
  event.saveCount = await SavedEvent.countDocuments({ eventId });
  await event.save();
}

function readReminder(body) {
  if (!body || typeof body !== 'object') return { value: null };
  const enabled = Boolean(body.enabled);
  const minutes = body.minutesBefore === undefined ? 1440 : Number(body.minutesBefore);
  if (enabled && (!Number.isInteger(minutes) || minutes < 5 || minutes > 10080)) return { error: 'Reminder must be between 5 minutes and 7 days before the event' };
  return { value: { enabled, minutesBefore: minutes } };
}

// GET /api/saved — my saved events (full event data) with reminder settings
router.get('/', async (req, res) => {
  const saved = await SavedEvent.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(200);
  const ids = saved.map((s) => s.eventId).filter(isValidId);
  const events = await Event.find({ _id: { $in: ids } });
  const byId = new Map(events.map((e) => [e._id.toString(), e]));
  const items = saved
    .filter((s) => byId.has(s.eventId) && byId.get(s.eventId).status !== 'unpublished')
    .map((s) => ({ event: byId.get(s.eventId).toJSON(), reminder: s.reminder, savedAt: s.createdAt }));
  res.json({ items });
});

// GET /api/saved/ids — just the ids, for heart/bookmark state on cards
router.get('/ids', async (req, res) => {
  const saved = await SavedEvent.find({ userId: req.user.id }).select('eventId');
  res.json({ ids: saved.map((s) => s.eventId) });
});

// PUT /api/saved/:eventId — save (idempotent), optionally with a reminder
router.put('/:eventId', async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!isValidId(eventId)) return res.status(404).json({ message: 'Event not found' });
    const event = await Event.findById(eventId);
    if (!event || event.status === 'unpublished' || event.status === 'rejected') return res.status(404).json({ message: 'Event not found' });
    const r = readReminder(req.body.reminder);
    if (r.error) return res.status(400).json({ message: r.error });
    if (r.value?.enabled && event.date <= new Date()) return res.status(400).json({ message: 'This event has already started' });

    const update = {};
    if (r.value) {
      update['reminder.enabled'] = r.value.enabled;
      update['reminder.minutesBefore'] = r.value.minutesBefore;
      update['reminder.sentAt'] = null; // a changed reminder can fire again
    }
    await SavedEvent.updateOne(
      { userId: req.user.id, eventId },
      { $set: update, $setOnInsert: { userId: req.user.id, eventId } },
      { upsert: true }
    );
    await refreshSaveCount(eventId);
    const doc = await SavedEvent.findOne({ userId: req.user.id, eventId });
    res.json({ saved: true, reminder: doc.reminder });
  } catch (err) {
    console.error('Save error:', err);
    res.status(500).json({ message: 'Could not save this event' });
  }
});

// DELETE /api/saved/:eventId
router.delete('/:eventId', async (req, res) => {
  try {
    await SavedEvent.deleteOne({ userId: req.user.id, eventId: req.params.eventId });
    if (isValidId(req.params.eventId)) await refreshSaveCount(req.params.eventId);
    res.json({ saved: false });
  } catch (err) {
    console.error('Unsave error:', err);
    res.status(500).json({ message: 'Could not remove this event' });
  }
});

module.exports = router;
