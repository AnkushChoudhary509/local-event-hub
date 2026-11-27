const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Event = require('../models/Event');
const User = require('../models/User');
const { requireAuth, requireStaff, requireAdmin } = require('../middleware/auth');
const B = require('../utils/bookings');
const { buildTicketPdf, qrDataUrl } = require('../utils/ticketPdf');

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);
const HOURS = 3600 * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const canManage = (user, dbRole, event) => dbRole === 'admin' || (event && event.organizerId === user.id);

function eventSummary(e) {
  if (!e) return { id: '', title: 'Removed event', removed: true };
  return {
    id: e._id.toString(), title: e.title, date: e.date, endDate: e.endDate, location: e.location, address: e.address, city: e.city,
    imageUrl: e.imageUrl, status: e.status, organizerName: e.organizerName, contactPhone: e.contactPhone, price: e.price,
  };
}

async function serialize(b, event, { qr = false } = {}) {
  const o = b.toJSON();
  o.event = eventSummary(event);
  o.secondsLeft = b.status === 'pending' && b.expiresAt ? Math.max(0, Math.round((b.expiresAt - Date.now()) / 1000)) : 0;
  const start = event ? event.date.getTime() : 0;
  o.cancelDeadline = event ? new Date(start - B.CANCEL_BEFORE_HOURS * HOURS) : null;
  o.canCancel = b.status === 'pending' || (b.status === 'confirmed' && Boolean(event) && Date.now() < start - B.CANCEL_BEFORE_HOURS * HOURS && !b.tickets.some((t) => t.checkedInAt));
  if (qr && b.status === 'confirmed') {
    o.tickets = await Promise.all(o.tickets.map(async (t) => ({ ...t, qr: t.void ? null : await qrDataUrl(t.code) })));
  }
  return o;
}

async function findBooking(idOrCode) {
  if (isValidId(idOrCode)) return Booking.findById(idOrCode);
  return Booking.findOne({ bookingCode: String(idOrCode).toUpperCase() });
}

module.exports = function buildBookingsRouter(io) {
  const router = express.Router();

  // GET /api/bookings/availability/:eventId — tiers with seats left (public)
  router.get('/availability/:eventId', async (req, res) => {
    try {
      if (!isValidId(req.params.eventId)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.eventId);
      if (!event || !['published', 'completed', 'cancelled'].includes(event.status)) return res.status(404).json({ message: 'Event not found' });
      const av = await B.availability(event);
      const reason = B.eventBookable(event);
      res.json({ types: av.types, overallRemaining: av.overall, canBook: !reason, reason: reason || '', maxPerBooking: B.MAX_PER_BOOKING, holdMinutes: B.HOLD_MINUTES });
    } catch (err) {
      console.error('Availability error:', err);
      res.status(500).json({ message: 'Could not load ticket availability' });
    }
  });

  // POST /api/bookings/quote — price a selection (and coupon) without reserving anything
  router.post('/quote', requireAuth, async (req, res) => {
    try {
      const { eventId, items, couponCode } = req.body;
      if (!isValidId(eventId)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(eventId);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      const reason = B.eventBookable(event);
      if (reason) return res.status(400).json({ message: reason });
      const q = await B.buildQuote(event, items, { userId: req.user.id, couponCode });
      if (q.error && !q.couponError) return res.status(400).json({ message: q.error });
      if (q.couponError) return res.json({ items: q.items, quantity: q.quantity, subtotal: q.subtotal, discount: 0, total: q.subtotal, couponCode: '', couponError: q.error });
      res.json(q);
    } catch (err) {
      console.error('Quote error:', err);
      res.status(500).json({ message: 'Could not price your tickets' });
    }
  });

  // POST /api/bookings — reserve seats (10-minute hold). Free bookings are confirmed immediately.
  router.post('/', requireAuth, async (req, res) => {
    try {
      const { eventId, items, couponCode } = req.body;
      if (!isValidId(eventId)) return res.status(404).json({ message: 'Event not found' });
      const [event, user] = await Promise.all([Event.findById(eventId), User.findById(req.user.id).select('blocked name')]);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      if (!user || user.blocked) return res.status(403).json({ message: 'Your account cannot make bookings' });
      const reason = B.eventBookable(event);
      if (reason) return res.status(400).json({ message: reason });

      // One open hold per user per event: starting again replaces the old hold
      await Booking.updateMany({ eventId, userId: req.user.id, status: 'pending' }, { $set: { status: 'cancelled', cancelledAt: new Date() } });

      const q = await B.buildQuote(event, items, { userId: req.user.id, couponCode });
      if (q.error) return res.status(q.couponError ? 400 : 409).json({ message: q.error });

      const rawHolders = Array.isArray(req.body.holders) ? req.body.holders : [];
      const holders = [];
      for (let i = 0; i < q.quantity; i++) {
        const name = String(rawHolders[i] ?? '').trim() || (i === 0 ? user.name : `Guest ${i + 1}`);
        if (name.length > 60) return res.status(400).json({ message: 'Attendee names must be 60 characters or fewer' });
        holders.push(name);
      }

      let booking;
      for (let attempt = 0; attempt < 3 && !booking; attempt++) {
        try {
          booking = await Booking.create({
            bookingCode: B.newBookingCode(), eventId, userId: req.user.id, userName: user.name,
            items: q.items, holders, quantity: q.quantity, subtotal: q.subtotal, discount: q.discount, couponCode: q.couponCode, total: q.total,
            status: 'pending', expiresAt: new Date(Date.now() + B.HOLD_MINUTES * 60 * 1000),
          });
        } catch (err) {
          if (!(err && err.code === 11000)) throw err; // code clash: try another one
        }
      }
      if (!booking) return res.status(500).json({ message: 'Could not create the booking' });

      // Race guard: only bookings created BEFORE this one count; if we no longer fit, back out.
      const av = await B.availability(event, { beforeId: booking._id });
      const over = (av.overall !== null && q.quantity > av.overall) ||
        q.items.some((it) => { const t = av.types.find((x) => x.id === it.typeId); return t.remaining !== null && it.qty > t.remaining; });
      if (over) {
        await booking.deleteOne();
        return res.status(409).json({ message: 'Sorry, someone else just took those seats. Please choose again.' });
      }

      if (booking.total === 0) {
        booking.payment.status = 'not_required';
        await B.confirmBooking(booking, event, io);
      }
      res.status(201).json(await serialize(booking, event, { qr: booking.status === 'confirmed' }));
    } catch (err) {
      console.error('Create booking error:', err);
      res.status(500).json({ message: 'Could not create the booking' });
    }
  });

  // GET /api/bookings/mine
  router.get('/mine', requireAuth, async (req, res) => {
    try {
      const filter = { userId: req.user.id };
      if (req.query.eventId) filter.eventId = String(req.query.eventId);
      const list = await Booking.find(filter).sort({ createdAt: -1 }).limit(100);
      const events = await Event.find({ _id: { $in: [...new Set(list.map((b) => b.eventId))].filter(isValidId) } });
      const byId = Object.fromEntries(events.map((e) => [e._id.toString(), e]));
      const now = Date.now();
      const out = [];
      for (const b of list) {
        if (b.status === 'pending' && b.expiresAt && b.expiresAt.getTime() <= now) b.status = 'expired';
        out.push(await serialize(b, byId[b.eventId]));
      }
      res.json({ items: out });
    } catch (err) {
      console.error('My bookings error:', err);
      res.status(500).json({ message: 'Could not load your bookings' });
    }
  });

  // GET /api/bookings/admin/list — admin: every booking + totals (demo revenue)
  router.get('/admin/list', requireAuth, requireAdmin, async (req, res) => {
    try {
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(50, parseInt(req.query.limit, 10) || 20);
      const filter = {};
      if (req.query.status) filter.status = String(req.query.status);
      if (req.query.eventId) filter.eventId = String(req.query.eventId);
      if (req.query.search) filter.bookingCode = new RegExp(String(req.query.search).trim().toUpperCase().replace(/[^A-Z0-9-]/g, ''), 'i');
      const [total, list, all] = await Promise.all([
        Booking.countDocuments(filter),
        Booking.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Booking.find({ status: { $in: ['confirmed', 'cancelled'] } }).select('status total quantity payment.status'),
      ]);
      const events = await Event.find({ _id: { $in: [...new Set(list.map((b) => b.eventId))].filter(isValidId) } }).select('title date');
      const byId = Object.fromEntries(events.map((e) => [e._id.toString(), e]));
      const conf = all.filter((b) => b.status === 'confirmed');
      const summary = {
        confirmedBookings: conf.length,
        ticketsSold: conf.reduce((s, b) => s + b.quantity, 0),
        revenue: conf.reduce((s, b) => s + b.total, 0),
        refunded: all.filter((b) => b.payment.status === 'refunded').reduce((s, b) => s + b.total, 0),
      };
      res.json({ items: await Promise.all(list.map((b) => serialize(b, byId[b.eventId]))), total, pages: Math.max(1, Math.ceil(total / limit)), page, summary });
    } catch (err) {
      console.error('Admin bookings error:', err);
      res.status(500).json({ message: 'Could not load bookings' });
    }
  });

  // GET /api/bookings/event/:eventId — organizer/admin: who booked, check-in status, ?format=csv
  router.get('/event/:eventId', requireAuth, requireStaff, async (req, res) => {
    try {
      if (!isValidId(req.params.eventId)) return res.status(404).json({ message: 'Event not found' });
      const event = await Event.findById(req.params.eventId);
      if (!event) return res.status(404).json({ message: 'Event not found' });
      if (!canManage(req.user, req.dbRole, event)) return res.status(403).json({ message: 'You can only view bookings for your own events' });
      const list = await Booking.find({ eventId: req.params.eventId, status: { $in: ['confirmed', 'cancelled'] } }).sort({ createdAt: -1 });
      const conf = list.filter((b) => b.status === 'confirmed');
      const tickets = conf.flatMap((b) => b.tickets.filter((t) => !t.void));
      const summary = {
        confirmedBookings: conf.length,
        ticketsSold: conf.reduce((s, b) => s + b.quantity, 0),
        checkedIn: tickets.filter((t) => t.checkedInAt).length,
        revenue: conf.reduce((s, b) => s + b.total, 0),
        cancelledBookings: list.length - conf.length,
      };
      if (req.query.format === 'csv') {
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = [['Booking', 'Ticket', 'Holder', 'Type', 'Booked by', 'Status', 'Checked in', 'Booking total (INR)'].map(esc).join(',')];
        for (const b of list) for (const t of b.tickets) lines.push([b.bookingCode, t.code, t.holderName, t.typeName, b.userName, t.void ? 'cancelled' : 'valid', t.checkedInAt ? t.checkedInAt.toISOString() : '', b.total].map(esc).join(','));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="bookings-${event._id}.csv"`);
        return res.send('﻿' + lines.join('\n'));
      }
      res.json({ event: eventSummary(event), summary, items: list.map((b) => b.toJSON()) });
    } catch (err) {
      console.error('Event bookings error:', err);
      res.status(500).json({ message: 'Could not load bookings' });
    }
  });

  // POST /api/bookings/checkin { code, undo? } — organizer/admin scans or types a ticket code
  router.post('/checkin', requireAuth, requireStaff, async (req, res) => {
    try {
      const code = String(req.body.code || '').trim().toUpperCase();
      if (!/^LHT-[A-Z0-9]{10}$/.test(code)) return res.status(400).json({ message: 'That is not a valid ticket code' });
      const booking = await Booking.findOne({ 'tickets.code': code });
      if (!booking) return res.status(404).json({ message: 'No ticket found with this code' });
      const event = await Event.findById(booking.eventId);
      if (!canManage(req.user, req.dbRole, event)) return res.status(403).json({ message: 'This ticket is for an event you do not manage' });
      const idx = booking.tickets.findIndex((t) => t.code === code);
      const ticket = booking.tickets[idx];
      const info = { holderName: ticket.holderName, typeName: ticket.typeName, bookingCode: booking.bookingCode, eventTitle: event ? event.title : '' };
      if (booking.status !== 'confirmed' || ticket.void) return res.status(409).json({ message: 'This ticket is cancelled and not valid', ...info });
      if (req.body.undo) {
        await Booking.updateOne({ _id: booking._id, [`tickets.${idx}.code`]: code }, { $set: { [`tickets.${idx}.checkedInAt`]: null } });
        return res.json({ ok: true, undone: true, ...info });
      }
      const when = new Date();
      // Matching on the exact array position keeps this atomic: two scanners can never both succeed.
      const r = await Booking.updateOne(
        { _id: booking._id, [`tickets.${idx}.code`]: code, [`tickets.${idx}.checkedInAt`]: null, [`tickets.${idx}.void`]: false },
        { $set: { [`tickets.${idx}.checkedInAt`]: when } }
      );
      if (!r.modifiedCount) return res.status(409).json({ message: 'This ticket was already used', checkedInAt: ticket.checkedInAt, ...info });
      res.json({ ok: true, checkedInAt: when, ...info });
    } catch (err) {
      console.error('Check-in error:', err);
      res.status(500).json({ message: 'Could not check this ticket in' });
    }
  });

  // GET /api/bookings/:id — owner, event manager, or admin
  async function loadAccessible(req, res) {
    const b = await findBooking(req.params.id);
    if (!b) { res.status(404).json({ message: 'Booking not found' }); return null; }
    const event = isValidId(b.eventId) ? await Event.findById(b.eventId) : null;
    if (b.userId !== req.user.id) {
      const u = await User.findById(req.user.id).select('role');
      if (!u || !(u.role === 'admin' || (u.role === 'organizer' && event && event.organizerId === req.user.id))) {
        res.status(403).json({ message: 'This booking belongs to someone else' });
        return null;
      }
    }
    return { b, event };
  }

  router.get('/:id', requireAuth, async (req, res) => {
    try {
      const got = await loadAccessible(req, res);
      if (!got) return;
      if (got.b.status === 'pending' && got.b.expiresAt && got.b.expiresAt <= new Date()) { got.b.status = 'expired'; await got.b.save(); }
      res.json(await serialize(got.b, got.event, { qr: true }));
    } catch (err) {
      console.error('Get booking error:', err);
      res.status(500).json({ message: 'Could not load the booking' });
    }
  });

  router.get('/:id/ticket.pdf', requireAuth, async (req, res) => {
    try {
      const got = await loadAccessible(req, res);
      if (!got) return;
      if (got.b.status !== 'confirmed') return res.status(400).json({ message: 'Tickets are available once the booking is confirmed' });
      if (!got.event) return res.status(404).json({ message: 'This event no longer exists' });
      const pdf = await buildTicketPdf(got.b, got.event);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="tickets-${got.b.bookingCode}.pdf"`);
      res.setHeader('Content-Length', pdf.length);
      res.send(pdf);
    } catch (err) {
      console.error('Ticket PDF error:', err);
      res.status(500).json({ message: 'Could not create the PDF ticket' });
    }
  });

  // POST /api/bookings/:id/pay — MOCK payment. Card numbers/CVV are validated and then discarded.
  router.post('/:id/pay', requireAuth, async (req, res) => {
    try {
      if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Booking not found' });
      const booking = await Booking.findById(req.params.id);
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (booking.userId !== req.user.id) return res.status(403).json({ message: 'This booking belongs to someone else' });
      if (booking.status !== 'pending') return res.status(409).json({ message: `This booking is already ${booking.status}` });
      if (booking.expiresAt && booking.expiresAt <= new Date()) {
        booking.status = 'expired';
        await booking.save();
        return res.status(410).json({ message: 'Your seat hold expired. Please choose your tickets again.' });
      }
      const event = await Event.findById(booking.eventId);
      if (!event || B.eventBookable(event)) return res.status(400).json({ message: (event && B.eventBookable(event)) || 'This event is no longer available' });

      const method = String(req.body.method || '');
      const g = B.runMockGateway(method, req.body);
      if (g.error) return res.status(400).json({ message: g.error });
      await sleep(900); // pretend to talk to a bank

      if (g.declined) {
        booking.payment.attempts += 1;
        booking.payment.status = 'failed';
        booking.payment.method = method;
        booking.payment.failureReason = g.declined;
        if (booking.payment.attempts >= B.MAX_PAY_ATTEMPTS) booking.status = 'failed';
        await booking.save();
        return res.status(402).json({ message: g.declined, attemptsLeft: Math.max(0, B.MAX_PAY_ATTEMPTS - booking.payment.attempts) });
      }

      // Claim the booking atomically so a double-click can never issue two sets of tickets
      const claimed = await Booking.findOneAndUpdate({ _id: booking._id, status: 'pending' }, { $set: { status: 'confirmed' } }, { new: true });
      if (!claimed) return res.status(409).json({ message: 'This booking was already paid' });
      claimed.payment = {
        status: 'paid', method, reference: g.reference, txnId: `MOCK${B.newTicketCode().slice(4)}`,
        paidAt: new Date(), attempts: booking.payment.attempts + 1, failureReason: '',
      };
      await B.confirmBooking(claimed, event, io);
      res.json(await serialize(claimed, event, { qr: true }));
    } catch (err) {
      if (err && err.name === 'VersionError') return res.status(409).json({ message: 'This booking was already paid' });
      console.error('Pay error:', err);
      res.status(500).json({ message: 'Payment could not be processed' });
    }
  });

  // POST /api/bookings/:id/cancel — owner cancels (full mock refund) or releases an unpaid hold
  router.post('/:id/cancel', requireAuth, async (req, res) => {
    try {
      const got = await loadAccessible(req, res);
      if (!got) return;
      const { b, event } = got;
      const u = await User.findById(req.user.id).select('role');
      const isAdmin = u && u.role === 'admin';
      if (b.userId !== req.user.id && !isAdmin) return res.status(403).json({ message: 'Only the person who booked can cancel' });
      if (b.status === 'pending') {
        b.status = 'cancelled';
        b.cancelledAt = new Date();
        await b.save();
        return res.json(await serialize(b, event));
      }
      if (b.status !== 'confirmed') return res.status(409).json({ message: `This booking is already ${b.status}` });
      if (b.tickets.some((t) => t.checkedInAt)) return res.status(400).json({ message: 'Tickets that were already used cannot be cancelled' });
      if (!isAdmin && event && Date.now() >= event.date.getTime() - B.CANCEL_BEFORE_HOURS * HOURS) {
        return res.status(400).json({ message: `Bookings can be cancelled up to ${B.CANCEL_BEFORE_HOURS} hours before the event` });
      }
      await B.refundBooking(b, 'Cancelled by the customer', io);
      res.json(await serialize(b, event));
    } catch (err) {
      console.error('Cancel booking error:', err);
      res.status(500).json({ message: 'Could not cancel the booking' });
    }
  });

  return router;
};
