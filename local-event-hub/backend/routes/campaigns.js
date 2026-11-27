const express = require('express');
const mongoose = require('mongoose');
const Campaign = require('../models/Campaign');
const CampaignDelivery = require('../models/CampaignDelivery');
const Event = require('../models/Event');
const User = require('../models/User');
const { requireAuth, requireStaff } = require('../middleware/auth');
const { previewAudience } = require('../utils/queue');
const { sendEmail, emailMode } = require('../utils/mailer');
const { whatsappConfigured } = require('../utils/whatsapp');
const { createNotification, eventLink } = require('../utils/notify');

const router = express.Router();
router.use(requireAuth, requireStaff);
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// Validates the request and applies the organizer restriction:
// organizers may only message people registered for one of THEIR events.
async function readCampaign(req) {
  const b = req.body || {};
  const errors = [];
  const subject = String(b.subject || '').trim();
  const message = String(b.message || '').trim();
  if (subject.length < 3 || subject.length > 150) errors.push('Subject must be 3–150 characters');
  if (message.length < 5 || message.length > 2000) errors.push('Message must be 5–2000 characters');

  const channels = { email: Boolean(b.channels?.email), inApp: Boolean(b.channels?.inApp), whatsapp: Boolean(b.channels?.whatsapp) };
  if (!channels.email && !channels.inApp && !channels.whatsapp) errors.push('Choose at least one channel');
  if (channels.whatsapp && !whatsappConfigured()) errors.push('WhatsApp is not configured on this server');

  let event = null;
  const eventId = String(b.eventId || '');
  if (eventId) {
    event = isValidId(eventId) ? await Event.findById(eventId) : null;
    if (!event) errors.push('Selected event was not found');
  }

  const a = b.audience || {};
  let audience = {
    all: Boolean(a.all),
    city: String(a.city || '').trim(),
    locality: String(a.locality || '').trim(),
    interests: Array.isArray(a.interests) ? a.interests.map((x) => String(x).trim()).filter(Boolean).slice(0, 20) : [],
    registeredEventId: String(a.registeredEventId || ''),
  };
  if (req.dbRole === 'organizer') {
    if (!event || event.organizerId !== req.user.id) errors.push('Organizers can only message people registered for their own events');
    audience = { all: false, city: '', locality: '', interests: [], registeredEventId: eventId };
  } else if (!audience.all && !audience.city && !audience.locality && !audience.interests.length && !audience.registeredEventId) {
    errors.push('Choose an audience (everyone, or at least one filter)');
  }
  return { errors, data: { subject, message, channels, eventId, audience }, event };
}

router.post('/preview', async (req, res) => {
  try {
    const { errors, data } = await readCampaign(req);
    const fatal = errors.filter((e) => /audience|Organizers|event was not/.test(e));
    if (fatal.length) return res.status(400).json({ message: fatal[0] });
    res.json(await previewAudience(data.audience, data.channels));
  } catch (err) {
    console.error('Preview error:', err);
    res.status(500).json({ message: 'Could not preview the audience' });
  }
});

// Sends the campaign ONLY to the person testing it
router.post('/test', async (req, res) => {
  try {
    const { errors, data, event } = await readCampaign(req);
    const fatal = errors.filter((e) => !/audience/i.test(e));
    if (fatal.length) return res.status(400).json({ message: fatal[0] });
    const me = await User.findById(req.user.id);
    const results = {};
    if (data.channels.inApp) {
      await createNotification({ userId: req.user.id, type: 'campaign', title: `[TEST] ${data.subject}`, body: data.message, eventId: data.eventId });
      results.inApp = 'delivered';
    }
    if (data.channels.email) {
      try {
        await sendEmail({
          to: me.email, subject: `[TEST] ${data.subject}`, message: data.message,
          card: event ? {
            title: event.title, dateLabel: new Date(event.date).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' }),
            venue: [event.location, event.city].filter(Boolean).join(', '), link: event.registrationUrl || eventLink(event._id.toString()),
          } : null,
        });
        results.email = emailMode() === 'smtp' ? 'sent' : 'logged to server console (SMTP not configured)';
      } catch (e) {
        results.email = `failed: ${e.message}`;
      }
    }
    res.json({ results });
  } catch (err) {
    console.error('Test campaign error:', err);
    res.status(500).json({ message: 'Could not send the test' });
  }
});

// Creates the campaign and returns immediately; the background worker sends it
router.post('/', async (req, res) => {
  try {
    const { errors, data } = await readCampaign(req);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    const tenMinAgo = new Date(Date.now() - 10 * 60000);
    const dup = await Campaign.findOne({
      createdBy: req.user.id, subject: data.subject, message: data.message, eventId: data.eventId, createdAt: { $gte: tenMinAgo },
    });
    if (dup) return res.status(409).json({ message: 'This exact campaign was already sent in the last 10 minutes' });
    const c = await Campaign.create({ ...data, createdBy: req.user.id, createdByName: req.user.name, emailMode: emailMode() });
    res.status(202).json(c.toJSON());
  } catch (err) {
    console.error('Create campaign error:', err);
    res.status(500).json({ message: 'Could not create the campaign' });
  }
});

router.get('/', async (req, res) => {
  const q = req.dbRole === 'admin' ? {} : { createdBy: req.user.id };
  const items = await Campaign.find(q).sort({ createdAt: -1 }).limit(50);
  res.json({ items: items.map((c) => c.toJSON()), emailMode: emailMode(), whatsappConfigured: whatsappConfigured() });
});

router.get('/:id', async (req, res) => {
  if (!isValidId(req.params.id)) return res.status(404).json({ message: 'Campaign not found' });
  const c = await Campaign.findById(req.params.id);
  if (!c || (req.dbRole !== 'admin' && c.createdBy !== req.user.id)) return res.status(404).json({ message: 'Campaign not found' });
  // Failure reasons only — never member emails or phone numbers
  const failures = await CampaignDelivery.find({ campaignId: req.params.id, status: 'failed' }).limit(10);
  res.json({ ...c.toJSON(), failureReasons: [...new Set(failures.map((f) => `${f.channel}: ${f.error}`))] });
});

module.exports = router;
