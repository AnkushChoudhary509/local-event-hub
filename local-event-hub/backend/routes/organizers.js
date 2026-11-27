const express = require('express');
const mongoose = require('mongoose');
const Event = require('../models/Event');
const User = require('../models/User');

const router = express.Router();

// GET /api/organizers/:id — public profile: upcoming and past events
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(404).json({ message: 'Organizer not found' });
    const user = await User.findById(id).select('name role');
    if (!user || !['admin', 'organizer'].includes(user.role)) return res.status(404).json({ message: 'Organizer not found' });
    const events = await Event.find({ organizerId: id, status: { $in: ['published', 'completed'] } }).sort({ date: -1 }).limit(100);
    const now = Date.now();
    const upcoming = events.filter((e) => e.status === 'published' && +e.date >= now - 3 * 3600e3).sort((a, b) => a.date - b.date);
    const past = events.filter((e) => !upcoming.includes(e));
    res.json({ id, name: user.name, upcoming: upcoming.map((e) => e.toJSON()), past: past.map((e) => e.toJSON()) });
  } catch (err) {
    console.error('Organizer error:', err);
    res.status(500).json({ message: 'Could not load organizer' });
  }
});

module.exports = router;
