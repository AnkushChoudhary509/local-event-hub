const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');
const Event = require('../models/Event');
const User = require('../models/User');
const Category = require('../models/Category');
const Registration = require('../models/Registration');
const SavedEvent = require('../models/SavedEvent');
const Review = require('../models/Review');
const Report = require('../models/Report');
const { requireAuth, optionalAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const { validateEventBody, applyFields } = require('../utils/eventValidation');
const { haversineKm } = require('../utils/geo');
const { buildIcs } = require('../utils/ics');
const { syncAttendees } = require('../utils/attendees');
const { refundEventBookings } = require('../utils/bookings');
const { notifyEventAudience, createNotification, eventLink } = require('../utils/notify');

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HOURS = 3600 * 1000;

// Budget presets used by the "Free & budget-friendly" filter. Free events (price 0) are
// included in every "under" preset because they cost less than the limit.
const BUDGETS = {
  free: { max: 0 },
  u200: { maxExcl: 200 },
  u500: { maxExcl: 500 },
  u1000: { maxExcl: 1000 },
  '1000-5000': { min: 1000, max: 5000 },
  above5000: { minExcl: 5000 },
};

function buildFilter(q, now = new Date()) {
  const and = [];
  const when = ['upcoming', 'past', 'all'].includes(q.when) ? q.when : 'upcoming';
  if (when === 'upcoming') {
    and.push({ status: 'published' });
    and.push({ $or: [{ endDate: { $gte: now } }, { endDate: null, date: { $gte: new Date(now - 3 * HOURS) } }] });
  } else if (when === 'past') {
    and.push({ $or: [{ status: 'completed' }, { status: 'published', date: { $lt: new Date(now - 3 * HOURS) } }] });
  } else {
    and.push({ status: { $in: ['published', 'completed'] } });
  }

  if (q.search) {
    const re = new RegExp(escRe(String(q.search).trim().slice(0, 80)), 'i');
    and.push({ $or: [{ title: re }, { description: re }, { location: re }, { city: re }, { locality: re }, { 'translations.hi.title': re }, { 'translations.pa.title': re }] });
  }
  if (q.category && q.category !== 'all') and.push({ category: { $in: String(q.category).split(',') } });
  if (q.city) and.push({ city: new RegExp(`^${escRe(String(q.city).trim())}$`, 'i') });
  if (q.locality) and.push({ locality: new RegExp(`^${escRe(String(q.locality).trim())}$`, 'i') });

  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  if (from && !isNaN(from)) and.push({ date: { $gte: from } });
  if (to && !isNaN(to)) {
    to.setHours(23, 59, 59, 999);
    and.push({ date: { $lte: to } });
  }

  const price = {};
  const b = BUDGETS[q.budget];
  if (b) {
    if (b.min !== undefined) price.$gte = b.min;
    if (b.minExcl !== undefined) price.$gt = b.minExcl;
    if (b.max !== undefined) price.$lte = b.max;
    if (b.maxExcl !== undefined) price.$lt = b.maxExcl;
  }
  if (q.minPrice !== undefined && q.minPrice !== '' && Number.isFinite(Number(q.minPrice))) price.$gte = Number(q.minPrice);
  if (q.maxPrice !== undefined && q.maxPrice !== '' && Number.isFinite(Number(q.maxPrice))) price.$lte = Number(q.maxPrice);
  if (Object.keys(price).length) and.push({ price });
  if (q.student === 'true') and.push({ studentDiscount: true });
  return { $and: and };
}

const SORTS = {
  upcoming: { date: 1 },
  newest: { createdAt: -1 },
  popular: { popularity: -1, date: 1 },
  priceLow: { price: 1, date: 1 },
  priceHigh: { price: -1, date: 1 },
};

const withDistance = (e, lat, lng) => {
  const o = e.toJSON();
  if (lat != null && e.lat != null && e.lng != null) o.distanceKm = Math.round(haversineKm(lat, lng, e.lat, e.lng) * 10) / 10;
  return o;
};


module.exports = function buildEventsRouter(io) {
  const router = express.Router();

  const publicEmit = (event) => {
    if (event.status === 'published') io.emit('event:updated', event.toJSON());
    else io.emit('event:deleted', event._id.toString());
  };

  // ---------- Discovery ----------

  // GET /api/events — filter, sort, paginate (everything runs against the database)
  router.get('/', async (req, res) => {
    try {
      const filter = buildFilter(req.query);
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12));
      const lat = req.query.lat !== undefined && req.query.lat !== '' ? Number(req.query.lat) : null;
      const lng = req.query.lng !== undefined && req.query.lng !== '' ? Number(req.query.lng) : null;
      const geo = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
      let sort = req.query.sort || (geo ? 'distance' : 'upcoming');
      if (sort === 'distance' && !geo) sort = 'upcoming';

      if (geo) {
        const radius = Math.min(500, Math.max(1, Number(req.query.radius) || 25));
        filter.$and.push({ lat: { $ne: null }, lng: { $ne: null } });
        let all = await Event.find(filter).sort(SORTS[sort] || SORTS.upcoming).limit(3000);
        all = all.map((e) => withDistance(e, lat, lng)).filter((e) => e.distanceKm <= radius);
        if (sort === 'distance') all.sort((a, b) => a.distanceKm - b.distanceKm);
        const total = all.length;
        return res.json({ items: all.slice((page - 1) * limit, page * limit), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
      }

      const [items, total] = await Promise.all([
        Event.find(filter).sort(SORTS[sort] || SORTS.upcoming).skip((page - 1) * limit).limit(limit),
        Event.countDocuments(filter),
      ]);
      res.json({ items: items.map((e) => e.toJSON()), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
    } catch (err) {
      console.error('List events error:', err);
      res.status(500).json({ message: 'Could not load events' });
    }
  });

  // GET /api/events/meta — categories, cities and localities that actually exist in the database
  router.get('/meta', async (_req, res) => {
    try {
      const [categories, events] = await Promise.all([
        Category.find({ active: true }).sort({ createdAt: 1 }),
        Event.find({ status: 'published' }).select('city locality lat lng').limit(5000),
      ]);
      const map = {};
      for (const e of events) {
        if (!e.city) continue;
        map[e.city] = map[e.city] || { localities: new Set(), lat: 0, lng: 0, n: 0 };
        if (e.locality) map[e.city].localities.add(e.locality);
        if (e.lat != null && e.lng != null) {
          map[e.city].lat += e.lat;
          map[e.city].lng += e.lng;
          map[e.city].n++;
        }
      }
      // City centre = average of that city's event coordinates (null if none have coordinates)
      const cities = Object.keys(map).sort().map((c) => ({
        name: c,
        localities: [...map[c].localities].sort(),
        lat: map[c].n ? map[c].lat / map[c].n : null,
        lng: map[c].n ? map[c].lng / map[c].n : null,
      }));
      res.json({ categories: categories.map((c) => c.toJSON()), cities });
    } catch (err) {
      console.error('Meta error:', err);
      res.status(500).json({ message: 'Could not load filters' });
    }
  });

  const section = (sort, extra = {}) => async (req, res) => {
    try {
      const filter = buildFilter({ when: 'upcoming', ...req.query, ...extra });
      const items = await Event.find(filter).sort(sort).limit(8);
      res.json({ items: items.map((e) => e.toJSON()) });
    } catch (err) {
      console.error('Section error:', err);
      res.status(500).json({ message: 'Could not load events' });
    }
  };
  router.get('/trending', section({ popularity: -1, date: 1 }));
  router.get('/recent', section({ createdAt: -1 }));

  // GET /api/events/recommended — based on interests, saved & registered events and city
  router.get('/recommended', requireAuth, async (req, res) => {
    try {
      const [user, saved, regs] = await Promise.all([
        User.findById(req.user.id),
        SavedEvent.find({ userId: req.user.id }),
        Registration.find({ userId: req.user.id }),
      ]);
      const touchedIds = [...new Set([...saved.map((s) => s.eventId), ...regs.map((r) => r.eventId)])].filter(isValidId);
      const touched = touchedIds.length ? await Event.find({ _id: { $in: touchedIds } }).select('category') : [];
      const cats = [...new Set([...(user?.interests || []), ...touched.map((e) => e.category)])];
      const filter = buildFilter({ when: 'upcoming' });
      const or = [];
      if (cats.length) or.push({ category: { $in: cats } });
      if (user?.city) or.push({ city: new RegExp(`^${escRe(user.city)}$`, 'i') });
      if (or.length) filter.$and.push({ $or: or });
      if (touchedIds.length) filter.$and.push({ _id: { $nin: touchedIds } });
      const items = await Event.find(filter).sort({ popularity: -1, date: 1 }).limit(8);
      res.json({ items: items.map((e) => e.toJSON()), basedOn: { categories: cats, city: user?.city || '' } });
    } catch (err) {
      console.error('Recommended error:', err);
      res.status(500).json({ message: 'Could not load recommendations' });
    }
  });

  // GET /api/events/mine — events created by the signed-in organizer/admin (any status)
  router.get('/mine', requireAuth, requireStaff, async (req, res) => {
    const items = await Event.find({ organizerId: req.user.id }).sort({ createdAt: -1 }).limit(200);
    res.json({ items: items.map((e) => e.toJSON()) });
  });

  // GET /api/events/registered — events the signed-in user registered for
  router.get('/registered', requireAuth, async (req, res) => {
    try {
      const regs = await Registration.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(200);
      const ids = regs.map((r) => r.eventId).filter(isValidId);
      const events = await Event.find({ _id: { $in: ids }, status: { $in: ['published', 'completed', 'cancelled'] } });
      const byId = new Map(events.map((e) => [e._id.toString(), e]));
      res.json({ items: regs.map((r) => byId.get(r.eventId)).filter(Boolean).map((e) => e.toJSON()) });
    } catch (err) {
      console.error('Registered events error:', err);
      res.status(500).json({ message: 'Could not load your registrations' });
    }
  });

  // ---------- Single event ----------

  router.get('/:id', optionalAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      if (!['published', 'completed', 'cancelled'].includes(event.status)) {
        // Hidden events are visible only to admins and to the organizer who created them
        let allowed = false;
        if (req.user) {
          const u = await User.findById(req.user.id).select('role');
          allowed = u && (u.role === 'admin' || event.organizerId === req.user.id);
        }
        if (!allowed) return res.status(404).json({ message: 'Event not found' });
      }
      res.json(event.toJSON());
    } catch (err) {
      console.error('Get event error:', err);
      res.status(500).json({ message: 'Could not load event' });
    }
  });

  // GET /api/events/:id/calendar.ics — download for Apple/Outlook/Google Calendar
  router.get('/:id/calendar.ics', async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).send('Event not found');
      const event = await Event.findById(req.params.id);
      if (!event || !['published', 'completed', 'cancelled'].includes(event.status)) return res.status(404).send('Event not found');
      res.set({
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="event-${event._id}.ics"`,
      });
      res.send(buildIcs(event, eventLink(event._id.toString())));
    } catch (err) {
      console.error('ICS error:', err);
      res.status(500).send('Could not create calendar file');
    }
  });

  // ---------- Create / update / status / delete ----------

  // POST /api/events — admins publish immediately; organizers' events wait for approval
  router.post('/', requireAuth, requireStaff, async (req, res) => {
    try {
      const isAdmin = req.dbRole === 'admin';
      const { errors, fields } = await validateEventBody(req.body, { adminAccessibility: isAdmin });
      if (errors.length) return res.status(400).json({ message: errors[0], errors });

      let status = isAdmin ? 'published' : 'pending';
      if (isAdmin && ['published', 'unpublished'].includes(req.body.status)) status = req.body.status;

      const event = new Event({ organizerId: req.user.id, organizerName: req.user.name, status });
      applyFields(event, fields);
      await event.save();
      if (event.status === 'published') io.emit('event:new', event.toJSON());
      res.status(201).json(event.toJSON());
    } catch (err) {
      console.error('Create event error:', err);
      res.status(500).json({ message: 'Could not create event' });
    }
  });

  // PUT /api/events/:id — admin, or the organizer who owns it
  router.put('/:id', requireAuth, requireStaff, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const isAdmin = req.dbRole === 'admin';
      if (!isAdmin && event.organizerId !== req.user.id) return res.status(403).json({ message: 'You can only edit your own events' });
      if (!isAdmin && ['cancelled', 'completed'].includes(event.status)) return res.status(400).json({ message: 'This event can no longer be edited' });

      const { errors, fields } = await validateEventBody(req.body, { partial: true, adminAccessibility: isAdmin });
      if (errors.length) return res.status(400).json({ message: errors[0], errors });

      const watch = (e) => [e.date?.toISOString(), e.location, e.address, e.city, e.locality, e.lat, e.lng].join('|');
      const before = watch(event);
      applyFields(event, fields);
      // Changes by an organizer to a verified accessibility block need re-verification
      if (!isAdmin && fields.accessibility) event.set('accessibility.verified', false);
      await event.save();

      const after = watch(event);
      if (event.status === 'published' && before !== after) {
        const hash = crypto.createHash('md5').update(after).digest('hex').slice(0, 10);
        notifyEventAudience(event, {
          type: 'update',
          title: `Details changed: ${event.title}`,
          body: `The date or venue of this event was updated. Now: ${new Date(event.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}, ${event.location}${event.city ? ', ' + event.city : ''}.`,
          dedupeKey: `update:${event._id}:${hash}`,
        }).catch((e) => console.error('Update notify failed:', e.message));
      }
      publicEmit(event);
      res.json(event.toJSON());
    } catch (err) {
      console.error('Update event error:', err);
      res.status(500).json({ message: 'Could not update event' });
    }
  });

  // PATCH /api/events/:id/status — admin: publish, unpublish, approve, reject, cancel, complete
  router.patch('/:id/status', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const { status } = req.body;
      if (!Event.STATUSES.includes(status)) return res.status(400).json({ message: 'Unknown status' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const previous = event.status;
      event.status = status;
      await event.save();

      if (status === 'cancelled' && previous !== 'cancelled') {
        refundEventBookings(event, `Event cancelled${req.body.reason ? ': ' + String(req.body.reason).slice(0, 200) : ''}`, io)
          .catch((e) => console.error('Refund on cancel failed:', e.message));
        notifyEventAudience(event, {
          type: 'cancelled',
          title: `Cancelled: ${event.title}`,
          body: `We are sorry — this event has been cancelled.${req.body.reason ? ' Reason: ' + String(req.body.reason).slice(0, 200) : ''}`,
          dedupeKey: `cancelled:${event._id}`,
        }).catch((e) => console.error('Cancel notify failed:', e.message));
      }
      if (previous === 'pending' && ['published', 'rejected'].includes(status) && event.organizerId !== req.user.id) {
        createNotification({
          userId: event.organizerId, type: 'system', eventId: event._id.toString(),
          title: status === 'published' ? `Approved: ${event.title}` : `Rejected: ${event.title}`,
          body: status === 'published' ? 'Your event is now live.' : 'Your event was not approved. Contact the admin for details.',
          dedupeKey: `review:${event._id}:${status}`,
        }).catch(() => {});
      }
      if (status === 'published' && previous !== 'published') io.emit('event:new', event.toJSON());
      else publicEmit(event);
      res.json(event.toJSON());
    } catch (err) {
      console.error('Status error:', err);
      res.status(500).json({ message: 'Could not change event status' });
    }
  });

  // DELETE /api/events/:id — admin only
  router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const id = event._id.toString();
      await refundEventBookings(event, 'The event was removed', io).catch((e2) => console.error('Refund on delete failed:', e2.message));
      await event.deleteOne();
      await Promise.all([
        Registration.deleteMany({ eventId: id }),
        SavedEvent.deleteMany({ eventId: id }),
        Review.deleteMany({ eventId: id }),
        Report.deleteMany({ eventId: id }),
      ]);
      io.emit('event:deleted', id);
      res.json({ message: 'Event deleted' });
    } catch (err) {
      console.error('Delete event error:', err);
      res.status(500).json({ message: 'Could not delete event' });
    }
  });

  // ---------- Registration, likes, comments ----------

  // POST /api/events/:id/rsvp — retired: registration now happens by booking tickets (/api/bookings).
  router.post('/:id/rsvp', requireAuth, (_req, res) => {
    res.status(410).json({ message: 'Registration now happens by booking tickets. Use POST /api/bookings.' });
  });

  router.post('/:id/like', requireAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      event.likes = event.likes.includes(req.user.id) ? event.likes.filter((i) => i !== req.user.id) : [...event.likes, req.user.id];
      await event.save();
      io.emit('event:updated', event.toJSON());
      res.json(event.toJSON());
    } catch (err) {
      console.error('Like error:', err);
      res.status(500).json({ message: 'Could not update like' });
    }
  });

  router.post('/:id/comments', requireAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const text = String(req.body.text || '').trim();
      if (!text) return res.status(400).json({ message: 'Comment text is required' });
      if (text.length > 1000) return res.status(400).json({ message: 'Comment is too long (max 1000 characters)' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      event.comments.push({ id: uuidv4(), userId: req.user.id, userName: req.user.name, text, createdAt: new Date() });
      await event.save();
      io.emit('event:updated', event.toJSON());
      res.status(201).json(event.toJSON());
    } catch (err) {
      console.error('Comment error:', err);
      res.status(500).json({ message: 'Could not post comment' });
    }
  });

  // ---------- Reviews (verified attendees only) ----------

  router.get('/:id/reviews', async (req, res) => {
    if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
    const items = await Review.find({ eventId: req.params.id }).sort({ createdAt: -1 }).limit(100);
    const avg = items.length ? items.reduce((s, r) => s + r.rating, 0) / items.length : 0;
    res.json({ items: items.map((r) => r.toJSON()), average: Math.round(avg * 10) / 10, count: items.length });
  });

  router.post('/:id/reviews', requireAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const rating = Number(req.body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ message: 'Rating must be 1 to 5' });
      const text = String(req.body.text || '').trim().slice(0, 1000);
      const registered = await Registration.findOne({ eventId: req.params.id, userId: req.user.id });
      if (!registered) return res.status(403).json({ message: 'Only people who registered for this event can review it' });
      if (event.status !== 'completed' && event.date > new Date()) return res.status(400).json({ message: 'You can review after the event has taken place' });

      await Review.updateOne(
        { eventId: req.params.id, userId: req.user.id },
        { $set: { rating, text, userName: req.user.name } },
        { upsert: true }
      );
      const all = await Review.find({ eventId: req.params.id });
      event.ratingCount = all.length;
      event.ratingAvg = all.length ? Math.round((all.reduce((s, r) => s + r.rating, 0) / all.length) * 10) / 10 : 0;
      await event.save();
      res.status(201).json({ average: event.ratingAvg, count: event.ratingCount });
    } catch (err) {
      console.error('Review error:', err);
      res.status(500).json({ message: 'Could not save your review' });
    }
  });

  // ---------- Reports ----------

  router.post('/:id/report', requireAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.id);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const reason = String(req.body.reason || '');
      if (!['fake', 'misleading', 'spam', 'inappropriate', 'other'].includes(reason)) return res.status(400).json({ message: 'Please choose a reason' });
      try {
        await Report.create({
          eventId: req.params.id, eventTitle: event.title, userId: req.user.id, userName: req.user.name,
          reason, details: String(req.body.details || '').trim().slice(0, 1000),
        });
      } catch (err) {
        if (err && err.code === 11000) return res.status(409).json({ message: 'You have already reported this event' });
        throw err;
      }
      event.reportCount = await Report.countDocuments({ eventId: req.params.id });
      await event.save();
      res.status(201).json({ message: 'Thank you — an admin will review this listing' });
    } catch (err) {
      console.error('Report error:', err);
      res.status(500).json({ message: 'Could not submit your report' });
    }
  });

  return router;
};
module.exports.buildFilter = buildFilter;
