// Background workers. Everything is stored in MongoDB, so a restart resumes
// where it stopped and no Redis server is needed.
const Campaign = require('../models/Campaign');
const CampaignDelivery = require('../models/CampaignDelivery');
const User = require('../models/User');
const Event = require('../models/Event');
const Registration = require('../models/Registration');
const SavedEvent = require('../models/SavedEvent');
const { sendEmail, emailMode } = require('./mailer');
const { sendWhatsApp, whatsappConfigured } = require('./whatsapp');
const { createNotification, eventLink } = require('./notify');

const BATCH = Number(process.env.CAMPAIGN_BATCH || 25);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Turns an audience definition into a User query
async function audienceQuery(a = {}) {
  const q = { blocked: { $ne: true } };
  if (a.all) return q;
  if (a.city) q.city = new RegExp(`^${escRe(a.city.trim())}$`, 'i');
  if (a.locality) q.locality = new RegExp(`^${escRe(a.locality.trim())}$`, 'i');
  if (a.interests?.length) q.interests = { $in: a.interests };
  if (a.registeredEventId) {
    const regs = await Registration.find({ eventId: a.registeredEventId }).select('userId');
    q._id = { $in: regs.map((r) => r.userId) };
  }
  return q;
}

function eligibility(user, channel) {
  if (channel === 'email') return user.prefs?.email !== false && user.email ? null : 'opted out of email';
  if (channel === 'inApp') return user.prefs?.inApp !== false ? null : 'opted out of in-app';
  if (channel === 'whatsapp') {
    if (!whatsappConfigured()) return 'WhatsApp not configured';
    if (!user.prefs?.whatsapp) return 'not opted in to WhatsApp';
    return user.phone ? null : 'no phone number';
  }
  return 'unknown channel';
}

// Counts who would receive a campaign, WITHOUT exposing any personal data
async function previewAudience(audience, channels) {
  const users = await User.find(await audienceQuery(audience)).limit(50000);
  const out = { totalMembers: users.length, email: 0, inApp: 0, whatsapp: 0 };
  for (const u of users) {
    for (const ch of ['email', 'inApp', 'whatsapp']) {
      if (channels[ch] && !eligibility(u, ch)) out[ch]++;
    }
  }
  return out;
}

async function expandCampaign(c) {
  const users = await User.find(await audienceQuery(c.audience)).limit(50000);
  const rows = [];
  for (const u of users) {
    for (const ch of ['email', 'inApp', 'whatsapp']) {
      if (!c.channels[ch]) continue;
      const why = eligibility(u, ch);
      rows.push({
        campaignId: c._id.toString(), userId: u._id.toString(), channel: ch,
        status: why ? 'skipped' : 'pending', error: why || '',
      });
    }
  }
  // ordered:false + unique index => duplicates are silently ignored
  try {
    if (rows.length) await CampaignDelivery.insertMany(rows, { ordered: false });
  } catch (err) {
    if (!(err && (err.code === 11000 || err.writeErrors || err.insertedDocs))) throw err;
  }
  c.status = 'sending';
  c.emailMode = emailMode();
  await c.save();
}

async function refreshStats(c) {
  const id = c._id.toString();
  const count = (status) => CampaignDelivery.countDocuments({ campaignId: id, status });
  const [pending, sent, delivered, failed, skipped] = await Promise.all(
    ['pending', 'sent', 'delivered', 'failed', 'skipped'].map(count)
  );
  c.stats = { total: pending + sent + delivered + failed + skipped, sent, delivered, failed, skipped };
  if (pending === 0) c.status = 'done';
  await c.save();
}

async function cardFor(c) {
  if (!c.eventId) return null;
  const ev = await Event.findById(c.eventId).catch(() => null);
  if (!ev) return null;
  const base = process.env.PUBLIC_API_URL || 'http://localhost:5000';
  return {
    title: ev.title,
    poster: ev.imageUrl ? (ev.imageUrl.startsWith('/') ? base + ev.imageUrl : ev.imageUrl) : '',
    dateLabel: new Date(ev.date).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' }),
    venue: [ev.location, ev.city].filter(Boolean).join(', '),
    link: ev.registrationUrl || eventLink(ev._id.toString()),
  };
}

async function sendOne(c, user, channel, card) {
  if (channel === 'inApp') {
    await createNotification({
      userId: user._id.toString(), type: 'campaign', title: c.subject, body: c.message,
      eventId: c.eventId, campaignId: c._id.toString(), dedupeKey: `campaign:${c._id}`,
    });
    return 'delivered';
  }
  if (channel === 'email') {
    await sendEmail({
      to: user.email, subject: c.subject, message: c.message, card,
      unsubscribeUrl: `${process.env.PUBLIC_API_URL || 'http://localhost:5000'}/api/auth/unsubscribe?token=${user.unsubscribeToken}`,
    });
    return 'sent';
  }
  await sendWhatsApp({ to: user.phone, subject: c.subject, message: c.message });
  return 'sent';
}

let busy = false;
async function processCampaignsOnce() {
  if (busy) return 0;
  busy = true;
  let handled = 0;
  try {
    const campaigns = await Campaign.find({ status: { $in: ['queued', 'sending'] } }).sort({ createdAt: 1 }).limit(5);
    for (const c of campaigns) {
      try {
        if (c.status === 'queued') await expandCampaign(c);
        const batch = await CampaignDelivery.find({ campaignId: c._id.toString(), status: 'pending' }).limit(BATCH);
        if (batch.length) {
          const users = await User.find({ _id: { $in: batch.map((d) => d.userId) } });
          const byId = new Map(users.map((u) => [u._id.toString(), u]));
          const card = await cardFor(c);
          for (const d of batch) {
            const user = byId.get(d.userId);
            try {
              if (!user) throw new Error('Member no longer exists');
              d.status = await sendOne(c, user, d.channel, card);
              d.error = '';
            } catch (err) {
              d.status = 'failed';
              d.error = String(err.message || err).slice(0, 200);
            }
            await d.save();
            handled++;
          }
        }
        await refreshStats(c);
      } catch (err) {
        console.error('Campaign error:', err);
        c.status = 'failed';
        await c.save();
      }
    }
  } finally {
    busy = false;
  }
  return handled;
}

// Sends reminders for saved events whose reminder time has arrived.
// reminder.sentAt guarantees each reminder goes out once.
async function processRemindersOnce(now = new Date()) {
  const pending = await SavedEvent.find({ 'reminder.enabled': true, 'reminder.sentAt': null }).limit(500);
  if (!pending.length) return 0;
  const events = await Event.find({ _id: { $in: [...new Set(pending.map((s) => s.eventId))] } });
  const evById = new Map(events.map((e) => [e._id.toString(), e]));
  let sent = 0;
  for (const s of pending) {
    const ev = evById.get(s.eventId);
    if (!ev || ev.status === 'cancelled' || ev.status === 'unpublished') continue;
    const start = new Date(ev.date).getTime();
    if (start <= now.getTime()) {
      // Event already started without a reminder (e.g. server was down): stop trying
      s.reminder.sentAt = now;
      await s.save();
      continue;
    }
    if (start - s.reminder.minutesBefore * 60000 > now.getTime()) continue; // not yet
    const user = await User.findById(s.userId);
    if (!user || user.blocked) continue;
    const when = new Date(ev.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const title = `Reminder: ${ev.title}`;
    const body = `Starts ${when} at ${ev.location}${ev.city ? ', ' + ev.city : ''}.`;
    // Claim first (atomic), then send => no duplicates even with two workers
    const claim = await SavedEvent.updateOne({ _id: s._id, 'reminder.sentAt': null }, { $set: { 'reminder.sentAt': now } });
    if (!claim.modifiedCount && !claim.nModified) continue;
    if (user.prefs?.inApp !== false) {
      await createNotification({ userId: s.userId, type: 'reminder', title, body, eventId: s.eventId, dedupeKey: `reminder:${s.eventId}` });
    }
    if (user.prefs?.email !== false) {
      sendEmail({
        to: user.email, subject: title, message: body,
        card: { title: ev.title, venue: ev.location, dateLabel: when, link: eventLink(s.eventId) },
        unsubscribeUrl: `${process.env.PUBLIC_API_URL || 'http://localhost:5000'}/api/auth/unsubscribe?token=${user.unsubscribeToken}`,
      }).catch((e) => console.error('Reminder email failed:', e.message));
    }
    sent++;
  }
  return sent;
}

// Marks published events as completed once they are over
async function completePastEvents(now = new Date()) {
  const grace = new Date(now.getTime() - 3 * 3600 * 1000);
  await Event.updateMany({ status: 'published', endDate: null, date: { $lt: grace } }, { $set: { status: 'completed' } });
  await Event.updateMany({ status: 'published', endDate: { $ne: null, $lt: now } }, { $set: { status: 'completed' } });
}

function startWorkers() {
  const a = setInterval(() => processCampaignsOnce().catch((e) => console.error('Campaign worker:', e)), 2000);
  const b = setInterval(
    () => processRemindersOnce().catch((e) => console.error('Reminder worker:', e)),
    Number(process.env.REMINDER_INTERVAL_MS || 60000)
  );
  const c = setInterval(() => completePastEvents().catch((e) => console.error('Complete worker:', e)), 10 * 60000);
  completePastEvents().catch(() => {});
  return () => [a, b, c].forEach(clearInterval);
}

module.exports = { startWorkers, processCampaignsOnce, processRemindersOnce, completePastEvents, previewAudience, audienceQuery, SavedEvent };
