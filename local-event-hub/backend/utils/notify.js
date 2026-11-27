const Notification = require('../models/Notification');
const User = require('../models/User');
const SavedEvent = require('../models/SavedEvent');
const Registration = require('../models/Registration');
const { sendEmail } = require('./mailer');

const clientBase = () => (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
const eventLink = (id) => `${clientBase()}/events/${id}`;

// Stores one in-app notification. Returns false if the same dedupeKey already exists.
async function createNotification({ userId, type, title, body, eventId = '', campaignId = '', dedupeKey }) {
  try {
    await Notification.create({ userId, type, title, body, eventId, campaignId, ...(dedupeKey ? { dedupeKey } : {}) });
    return true;
  } catch (err) {
    if (err && err.code === 11000) return false;
    throw err;
  }
}

// Notifies everyone who registered for or saved an event (cancellations, venue changes).
// dedupeKey makes the call idempotent: running it twice never double-notifies.
async function notifyEventAudience(event, { type, title, body, dedupeKey }) {
  const id = event._id.toString();
  const [regs, saved] = await Promise.all([Registration.find({ eventId: id }), SavedEvent.find({ eventId: id })]);
  const ids = [...new Set([...regs.map((r) => r.userId), ...saved.map((s) => s.userId)])];
  if (!ids.length) return { users: 0, notified: 0 };
  const users = await User.find({ _id: { $in: ids } });
  let notified = 0;
  for (const u of users) {
    if (u.blocked) continue;
    if (u.prefs?.inApp !== false) {
      const ok = await createNotification({
        userId: u._id.toString(), type, title, body, eventId: id, dedupeKey: `${dedupeKey}:${u._id}`,
      });
      if (ok) notified++;
    }
    if (u.prefs?.email !== false) {
      sendEmail({
        to: u.email,
        subject: title,
        message: body,
        card: { title: event.title, venue: event.location, link: eventLink(id) },
        unsubscribeUrl: `${process.env.PUBLIC_API_URL || 'http://localhost:5000'}/api/auth/unsubscribe?token=${u.unsubscribeToken}`,
      }).catch((e) => console.error('Notify email failed:', e.message));
    }
  }
  return { users: users.length, notified };
}

module.exports = { createNotification, notifyEventAudience, eventLink, clientBase };
