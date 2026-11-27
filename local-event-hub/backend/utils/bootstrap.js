const Category = require('../models/Category');
const Event = require('../models/Event');

const DEFAULT_CATEGORIES = [
  ['concerts', 'Concerts & Live Music', 'संगीत कार्यक्रम', 'ਸੰਗੀਤ ਸਮਾਰੋਹ'],
  ['cultural', 'Cultural Events', 'सांस्कृतिक कार्यक्रम', 'ਸੱਭਿਆਚਾਰਕ ਸਮਾਗਮ'],
  ['college-fest', 'College Festivals', 'कॉलेज उत्सव', 'ਕਾਲਜ ਫੈਸਟ'],
  ['workshop', 'Workshops', 'कार्यशाला', 'ਵਰਕਸ਼ਾਪ'],
  ['comedy', 'Comedy Shows', 'कॉमेडी शो', 'ਕਾਮੇਡੀ ਸ਼ੋਅ'],
  ['exhibition', 'Exhibitions', 'प्रदर्शनी', 'ਪ੍ਰਦਰਸ਼ਨੀ'],
  ['sports', 'Sports Events', 'खेल आयोजन', 'ਖੇਡ ਸਮਾਗਮ'],
  ['technology', 'Technology Events', 'प्रौद्योगिकी कार्यक्रम', 'ਤਕਨਾਲੋਜੀ ਸਮਾਗਮ'],
  ['seminar', 'Educational Seminars', 'शैक्षिक सेमिनार', 'ਵਿਦਿਅਕ ਸੈਮੀਨਾਰ'],
  ['community', 'Community Events', 'सामुदायिक कार्यक्रम', 'ਭਾਈਚਾਰਕ ਸਮਾਗਮ'],
  ['festival', 'Festivals & Celebrations', 'त्योहार और उत्सव', 'ਤਿਉਹਾਰ ਅਤੇ ਜਸ਼ਨ'],
];

// Old versions of the app used these category names
const LEGACY_MAP = { music: 'concerts', arts: 'cultural', general: 'community', charity: 'community', food: 'festival' };

// Idempotent: safe to run on every start
async function bootstrap() {
  for (const [slug, name, hi, pa] of DEFAULT_CATEGORIES) {
    await Category.updateOne({ slug }, { $setOnInsert: { slug, name, names: { hi, pa }, active: true } }, { upsert: true });
  }
  // Upgrade events created before pricing / status / city existed
  await Event.updateMany({ status: { $exists: false } }, { $set: { status: 'published' } });
  await Event.updateMany({ price: { $exists: false } }, { $set: { price: 0, isFree: true } });
  for (const [from, to] of Object.entries(LEGACY_MAP)) {
    await Event.updateMany({ category: from }, { $set: { category: to } });
  }
}

module.exports = bootstrap;
module.exports.DEFAULT_CATEGORIES = DEFAULT_CATEGORIES;
