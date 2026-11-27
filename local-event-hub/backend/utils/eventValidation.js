const Category = require('../models/Category');
const { v4: uuidv4 } = require('uuid');
const { parseYouTubeId } = require('./youtube');

const TRI = ['yes', 'no', 'unknown'];
const ACCESS_KEYS = ['wheelchair', 'accessibleWashroom', 'parking', 'publicTransport', 'seating', 'familyFriendly', 'specialAssistance'];
const isHttp = (u) => /^https?:\/\/\S+$/i.test(u);
const isImg = (u) => u === '' || u.startsWith('/api/images/') || isHttp(u);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// Validates and cleans an event payload. Returns { errors: [], fields: {} }.
// `partial` = update: only fields present in the body are checked.
async function validateEventBody(body, { partial = false, adminAccessibility = false } = {}) {
  const errors = [];
  const f = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('title')) {
    const v = str(body.title);
    if (v.length < 3 || v.length > 150) errors.push('Title must be 3–150 characters');
    else f.title = v;
  }
  if (!partial || has('description')) {
    const v = str(body.description);
    if (v.length < 10 || v.length > 5000) errors.push('Description must be 10–5000 characters');
    else f.description = v;
  }
  if (!partial || has('location')) {
    const v = str(body.location);
    if (!v) errors.push('Venue name is required');
    else f.location = v;
  }
  if (!partial || has('city')) {
    const v = str(body.city);
    if (!v) errors.push('City is required');
    else f.city = v;
  }
  for (const k of ['address', 'locality', 'ageRestriction', 'contactName']) if (has(k)) f[k] = str(body[k]).slice(0, 200);

  if (!partial || has('date')) {
    const d = new Date(body.date);
    if (!body.date || isNaN(d)) errors.push('A valid start date is required');
    else f.date = d;
  }
  if (has('endDate')) {
    if (!body.endDate) f.endDate = null;
    else {
      const e = new Date(body.endDate);
      if (isNaN(e)) errors.push('End date is not valid');
      else f.endDate = e;
    }
  }
  const start = f.date || (body.date && new Date(body.date));
  if (f.endDate && start && f.endDate < start) errors.push('End time must be after the start time');

  if (has('price')) {
    const p = Number(body.price);
    if (body.price === '' || !Number.isFinite(p) || p < 0 || p > 1000000) errors.push('Price must be a number ≥ 0 (use 0 for free)');
    else f.price = p;
  } else if (!partial) f.price = 0;

  if (has('capacity')) {
    const c = Number(body.capacity || 0);
    if (!Number.isInteger(c) || c < 0) errors.push('Capacity must be a whole number ≥ 0 (0 = unlimited)');
    else f.capacity = c;
  }

  if (has('ticketTypes')) {
    const raw = Array.isArray(body.ticketTypes) ? body.ticketTypes : null;
    if (!raw || raw.length > 6) errors.push('You can add up to 6 ticket types');
    else {
      const seen = new Set();
      const types = [];
      for (const t of raw) {
        const name = str(t?.name);
        const price = Number(t?.price);
        const quantity = Number(t?.quantity || 0);
        if (name.length < 2 || name.length > 50) { errors.push('Each ticket type needs a name (2–50 characters)'); continue; }
        if (seen.has(name.toLowerCase())) { errors.push(`Ticket type "${name}" is listed twice`); continue; }
        seen.add(name.toLowerCase());
        if (t?.price === '' || !Number.isFinite(price) || price < 0 || price > 1000000) { errors.push(`Price for "${name}" must be a number ≥ 0`); continue; }
        if (!Number.isInteger(quantity) || quantity < 0) { errors.push(`Quantity for "${name}" must be a whole number ≥ 0`); continue; }
        types.push({ id: str(t?.id) || uuidv4(), name, price, quantity, description: str(t?.description).slice(0, 120) });
      }
      f.ticketTypes = types;
      if (types.length) f.price = Math.min(...types.map((x) => x.price));
    }
  }

  if (has('studentDiscount')) f.studentDiscount = body.studentDiscount === true || body.studentDiscount === 'true';

  if (has('lat') || has('lng')) {
    const blank = (v) => v === '' || v === null || v === undefined;
    if (blank(body.lat) && blank(body.lng)) {
      f.lat = null;
      f.lng = null;
    } else {
      const lat = Number(body.lat), lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
        errors.push('Map coordinates are not valid');
      else {
        f.lat = lat;
        f.lng = lng;
      }
    }
  }

  if (has('contactPhone')) {
    const v = str(body.contactPhone);
    if (v && !/^[+\d][\d\s-]{6,17}$/.test(v)) errors.push('Contact phone is not valid');
    else f.contactPhone = v;
  }
  if (has('contactEmail')) {
    const v = str(body.contactEmail);
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) errors.push('Contact email is not valid');
    else f.contactEmail = v;
  }
  if (has('registrationUrl')) {
    const v = str(body.registrationUrl);
    if (v && !isHttp(v)) errors.push('Registration link must start with http:// or https://');
    else f.registrationUrl = v;
  }
  if (has('imageUrl')) {
    const v = str(body.imageUrl);
    if (!isImg(v)) errors.push('Image URL is not valid');
    else f.imageUrl = v;
  }
  if (has('gallery')) {
    const g = Array.isArray(body.gallery) ? body.gallery.map(str).filter(Boolean) : [];
    if (g.length > 12 || g.some((u) => !isImg(u))) errors.push('Gallery must be up to 12 valid image URLs');
    else f.gallery = g;
  }

  if (!partial || has('category')) {
    const slug = str(body.category).toLowerCase() || 'community';
    const cat = await Category.findOne({ slug, active: true });
    if (!cat) errors.push(`Unknown category "${slug}"`);
    else f.category = slug;
  }

  if (has('videos')) {
    const vids = [];
    if (!Array.isArray(body.videos) || body.videos.length > 10) errors.push('Up to 10 videos are allowed');
    else {
      for (const v of body.videos) {
        const id = parseYouTubeId(v?.url);
        if (!id) {
          errors.push(`"${str(v?.url) || 'empty'}" is not a valid YouTube link (use youtube.com/watch?v=… or youtu.be/…)`);
          continue;
        }
        vids.push({ title: str(v.title).slice(0, 100) || 'Video', url: str(v.url), videoId: id });
      }
      f.videos = vids;
    }
  }

  if (has('accessibility') && body.accessibility && typeof body.accessibility === 'object') {
    const a = {};
    for (const k of ACCESS_KEYS) {
      const v = body.accessibility[k];
      if (v === undefined) continue;
      if (!TRI.includes(v)) errors.push(`Accessibility "${k}" must be yes, no or unknown`);
      else a[k] = v;
    }
    if (body.accessibility.notes !== undefined) a.notes = str(body.accessibility.notes).slice(0, 500);
    // Only admins can mark the information as verified
    if (adminAccessibility && body.accessibility.verified !== undefined) a.verified = Boolean(body.accessibility.verified);
    f.accessibility = a;
  }

  if (has('translations') && body.translations && typeof body.translations === 'object') {
    const t = {};
    for (const lang of ['hi', 'pa']) {
      const x = body.translations[lang];
      if (x) t[lang] = { title: str(x.title).slice(0, 150), description: str(x.description).slice(0, 5000) };
    }
    f.translations = t;
  }

  return { errors, fields: f };
}

// Applies cleaned fields to a mongoose doc (merges accessibility/translations)
function applyFields(event, f) {
  const { accessibility, translations, ...plain } = f;
  Object.assign(event, plain);
  if (accessibility) for (const [k, v] of Object.entries(accessibility)) event.set(`accessibility.${k}`, v);
  if (translations) for (const [lang, v] of Object.entries(translations)) {
    event.set(`translations.${lang}.title`, v.title);
    event.set(`translations.${lang}.description`, v.description);
  }
}

module.exports = { validateEventBody, applyFields };
