// Booking logic shared by routes: availability, quotes, seat holds, mock payment, refunds.
const crypto = require('crypto');
const Booking = require('../models/Booking');
const Coupon = require('../models/Coupon');
const Event = require('../models/Event');
const Registration = require('../models/Registration');
const { syncAttendees } = require('./attendees');
const { createNotification, eventLink } = require('./notify');
const { sendEmail } = require('./mailer');
const User = require('../models/User');

const HOLD_MINUTES = Number(process.env.BOOKING_HOLD_MINUTES || 10);
const MAX_PER_BOOKING = 10;
const CANCEL_BEFORE_HOURS = Number(process.env.CANCEL_BEFORE_HOURS || 24);
const MAX_PAY_ATTEMPTS = 5;
const HOURS = 3600 * 1000;

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
function randomCode(len) {
  const bytes = crypto.randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}
const newBookingCode = () => `LH-${randomCode(8)}`;
const newTicketCode = () => `LHT-${randomCode(10)}`;

// Tiers of an event. Events without tiers get one virtual "General admission" tier at the event price.
function tiersOf(event) {
  if (event.ticketTypes && event.ticketTypes.length) {
    return event.ticketTypes.map((t) => ({ id: t.id, name: t.name, price: t.price, quantity: t.quantity || 0, description: t.description || '' }));
  }
  return [{ id: 'general', name: 'General admission', price: event.price || 0, quantity: 0, description: '' }];
}

const liveBookingFilter = (eventId, now = new Date()) => ({
  eventId,
  $or: [{ status: 'confirmed' }, { status: 'pending', expiresAt: { $gt: now } }],
});

// Seats still available overall and per tier (confirmed + currently-held bookings count as taken).
async function availability(event, { excludeId = null, beforeId = null } = {}) {
  const id = event._id.toString();
  const filter = liveBookingFilter(id);
  if (excludeId) filter._id = { $ne: excludeId };
  if (beforeId) filter._id = { ...(filter._id || {}), $lt: beforeId };
  const live = await Booking.find(filter).select('items quantity');
  const byType = {};
  let total = 0;
  for (const b of live) {
    total += b.quantity;
    for (const it of b.items) byType[it.typeId] = (byType[it.typeId] || 0) + it.qty;
  }
  const overall = event.capacity > 0 ? Math.max(0, event.capacity - total) : null;
  const types = tiersOf(event).map((t) => {
    const typeLeft = t.quantity > 0 ? Math.max(0, t.quantity - (byType[t.id] || 0)) : null;
    const candidates = [typeLeft, overall].filter((x) => x !== null);
    const remaining = candidates.length ? Math.min(...candidates) : null;
    return { ...t, sold: byType[t.id] || 0, remaining, soldOut: remaining === 0 };
  });
  return { overall, types };
}

function eventBookable(event, now = new Date()) {
  if (event.status === 'cancelled') return 'This event has been cancelled';
  if (event.status !== 'published') return 'Tickets are not on sale for this event';
  const end = event.endDate || new Date(event.date.getTime() + 3 * HOURS);
  if (end < now) return 'This event has already happened';
  return null;
}

// Validates a coupon for an event/user/subtotal. Returns { discount, coupon } or { error }.
async function evaluateCoupon(code, { eventId, userId, subtotal, excludeBookingId = null }) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return { discount: 0, coupon: null };
  const c = await Coupon.findOne({ code: clean });
  if (!c || !c.active) return { error: 'This coupon code is not valid' };
  if (c.validUntil && c.validUntil < new Date()) return { error: 'This coupon has expired' };
  if (c.eventId && c.eventId !== eventId) return { error: 'This coupon is not valid for this event' };
  const usedFilter = { couponCode: c.code, $or: [{ status: 'confirmed' }, { status: 'pending', expiresAt: { $gt: new Date() } }] };
  if (excludeBookingId) usedFilter._id = { $ne: excludeBookingId };
  if (c.maxUses > 0 && (await Booking.countDocuments(usedFilter)) >= c.maxUses) return { error: 'This coupon has been fully used' };
  if (await Booking.countDocuments({ ...usedFilter, userId })) return { error: 'You have already used this coupon' };
  const raw = c.type === 'percent' ? Math.round((subtotal * Math.min(c.value, 100)) / 100) : c.value;
  return { discount: Math.min(subtotal, raw), coupon: c };
}

// Turns the client's {typeId, qty} list into priced lines, or an error message.
async function buildQuote(event, rawItems, { userId, couponCode, excludeBookingId = null }) {
  if (!Array.isArray(rawItems) || !rawItems.length) return { error: 'Choose at least one ticket' };
  const tiers = tiersOf(event);
  const av = await availability(event, { excludeId: excludeBookingId });
  const items = [];
  let quantity = 0;
  const seen = new Set();
  for (const r of rawItems) {
    const qty = Number(r?.qty);
    if (!qty) continue;
    if (!Number.isInteger(qty) || qty < 1) return { error: 'Ticket quantity must be a whole number' };
    const tier = tiers.find((t) => t.id === r.typeId);
    if (!tier) return { error: 'Unknown ticket type' };
    if (seen.has(tier.id)) return { error: 'Ticket type listed twice' };
    seen.add(tier.id);
    const left = av.types.find((t) => t.id === tier.id).remaining;
    if (left !== null && qty > left) return { error: left === 0 ? `"${tier.name}" is sold out` : `Only ${left} "${tier.name}" ticket(s) left` };
    items.push({ typeId: tier.id, name: tier.name, price: tier.price, qty });
    quantity += qty;
  }
  if (!quantity) return { error: 'Choose at least one ticket' };
  if (quantity > MAX_PER_BOOKING) return { error: `You can book up to ${MAX_PER_BOOKING} tickets at a time` };
  if (av.overall !== null && quantity > av.overall) return { error: `Only ${av.overall} ticket(s) left for this event` };
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const ev = await evaluateCoupon(couponCode, { eventId: event._id.toString(), userId, subtotal, excludeBookingId });
  if (ev.error) return { error: ev.error, couponError: true, items, quantity, subtotal };
  return { items, quantity, subtotal, discount: ev.discount, couponCode: ev.coupon ? ev.coupon.code : '', total: subtotal - ev.discount };
}

// ----- Mock payment gateway. Nothing here talks to a bank; no money moves. -----
const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Punjab National Bank', 'Test Bank (always fails)'];
const WALLETS = ['Paytm', 'PhonePe', 'Amazon Pay'];
const luhn = (n) => {
  let sum = 0;
  let dbl = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = Number(n[i]);
    if (dbl) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
};

// Returns { ok, reference } or { error } (input problem) or { declined } (gateway said no).
function runMockGateway(method, body) {
  if (method === 'upi') {
    const id = String(body.upiId || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,40}@[a-z0-9]{2,20}$/.test(id)) return { error: 'Enter a valid UPI ID, e.g. name@okbank' };
    if (id.startsWith('fail')) return { declined: 'UPI payment was declined (test ID)' };
    return { ok: true, reference: `${id.slice(0, 2)}***@${id.split('@')[1]}` };
  }
  if (method === 'card') {
    const c = body.card || {};
    const num = String(c.number || '').replace(/\s|-/g, '');
    if (!/^\d{13,19}$/.test(num) || !luhn(num)) return { error: 'Card number is not valid' };
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(c.expiry || '').trim());
    if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return { error: 'Expiry must be MM/YY' };
    const exp = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day of the month after expiry
    if (exp <= new Date()) return { error: 'This card has expired' };
    if (!/^\d{3,4}$/.test(String(c.cvv || ''))) return { error: 'CVV must be 3 or 4 digits' };
    if (String(c.name || '').trim().length < 2) return { error: 'Enter the name on the card' };
    if (num === '4000000000000002') return { declined: 'Card declined by the bank (test card)' };
    if (num === '4000000000009995') return { declined: 'Insufficient funds (test card)' };
    return { ok: true, reference: `•••• ${num.slice(-4)}` };
  }
  if (method === 'netbanking') {
    if (!BANKS.includes(body.bank)) return { error: 'Choose a bank' };
    if (body.bank.startsWith('Test Bank')) return { declined: 'The bank could not process this payment (test bank)' };
    return { ok: true, reference: body.bank };
  }
  if (method === 'wallet') {
    if (!WALLETS.includes(body.wallet)) return { error: 'Choose a wallet' };
    return { ok: true, reference: body.wallet };
  }
  return { error: 'Choose a payment method' };
}

async function releaseExpired() {
  await Booking.updateMany({ status: 'pending', expiresAt: { $lte: new Date() } }, { $set: { status: 'expired' } });
}

async function recountTickets(eventId) {
  const confirmed = await Booking.find({ eventId, status: 'confirmed' }).select('quantity');
  const sold = confirmed.reduce((s, b) => s + b.quantity, 0);
  await Event.updateOne({ _id: eventId }, { $set: { ticketsSold: sold } });
}

function describeWhen(event) {
  return new Date(event.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

// Marks a booking confirmed: issues ticket codes, registers the user, notifies them.
async function confirmBooking(booking, event, io) {
  const tickets = [];
  let n = 0;
  for (const it of booking.items) {
    for (let i = 0; i < it.qty; i++) {
      tickets.push({ code: newTicketCode(), typeId: it.typeId, typeName: it.name, holderName: booking.holders[n] || booking.userName });
      n++;
    }
  }
  booking.tickets = tickets;
  booking.status = 'confirmed';
  booking.expiresAt = null;
  await booking.save();

  try {
    await Registration.create({ eventId: booking.eventId, userId: booking.userId, userName: booking.userName });
  } catch (err) {
    if (!(err && err.code === 11000)) throw err;
  }
  await recountTickets(booking.eventId);
  const synced = await syncAttendees(booking.eventId);
  if (io && synced) io.emit('event:updated', synced.toJSON());

  const body = `Your booking ${booking.bookingCode} is confirmed: ${booking.quantity} ticket(s) for ${describeWhen(event)}. Open My Tickets to download your PDF ticket.`;
  createNotification({
    userId: booking.userId, type: 'system', eventId: booking.eventId,
    title: `Booking confirmed: ${event.title}`, body, dedupeKey: `booking:${booking._id}:confirmed`,
  }).catch(() => {});
  User.findById(booking.userId).then((u) => {
    if (u && u.prefs?.email !== false) {
      sendEmail({
        to: u.email, subject: `Your tickets for ${event.title}`, message: body,
        card: { title: event.title, venue: event.location, dateLabel: describeWhen(event), link: `${(process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim()}/tickets/${booking._id}` },
      }).catch((e) => console.error('Booking email failed:', e.message));
    }
  }).catch(() => {});
  return booking;
}

// Full mock refund of a confirmed booking; frees seats and the user's registration if nothing else remains.
async function refundBooking(booking, reason, io) {
  const wasPaid = booking.payment.status === 'paid';
  booking.status = 'cancelled';
  booking.cancelledAt = new Date();
  booking.tickets = booking.tickets.map((t) => ({ ...t.toObject(), void: true }));
  if (wasPaid && booking.total > 0) {
    booking.payment.status = 'refunded';
    booking.refund = { amount: booking.total, at: new Date(), reason };
  }
  await booking.save();
  const stillBooked = await Booking.countDocuments({ eventId: booking.eventId, userId: booking.userId, status: 'confirmed' });
  if (!stillBooked) await Registration.deleteOne({ eventId: booking.eventId, userId: booking.userId });
  await recountTickets(booking.eventId);
  const synced = await syncAttendees(booking.eventId).catch(() => null);
  if (io && synced) io.emit('event:updated', synced.toJSON());
}

// Called when an admin cancels or deletes an event: every confirmed booking is refunded (mock).
async function refundEventBookings(event, reason, io) {
  const id = event._id.toString();
  const list = await Booking.find({ eventId: id, status: { $in: ['confirmed', 'pending'] } });
  let refunded = 0;
  for (const b of list) {
    if (b.status === 'pending') { b.status = 'cancelled'; b.cancelledAt = new Date(); await b.save(); continue; }
    await refundBooking(b, reason, io);
    refunded += b.total;
    createNotification({
      userId: b.userId, type: 'cancelled', eventId: id,
      title: `Refund issued: ${event.title}`,
      body: b.total > 0 ? `${reason}. Your payment of ₹${b.total} for booking ${b.bookingCode} has been refunded (demo payment).` : `${reason}. Booking ${b.bookingCode} has been cancelled.`,
      dedupeKey: `refund:${b._id}`,
    }).catch(() => {});
  }
  return { bookings: list.length, refunded };
}

function startBookingWorker() {
  const run = () => releaseExpired().catch((e) => console.error('Booking expiry sweep failed:', e.message));
  run();
  return setInterval(run, 60 * 1000);
}

module.exports = {
  HOLD_MINUTES, MAX_PER_BOOKING, CANCEL_BEFORE_HOURS, MAX_PAY_ATTEMPTS, BANKS, WALLETS,
  newBookingCode, newTicketCode, tiersOf, availability, eventBookable, buildQuote, evaluateCoupon,
  runMockGateway, confirmBooking, refundBooking, refundEventBookings, releaseExpired, recountTickets, startBookingWorker, liveBookingFilter,
};
