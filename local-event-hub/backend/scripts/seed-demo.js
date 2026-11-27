// OPTIONAL: fills an empty database with DEMO events so you can try the website.
// Run:  npm run seed:demo      (the backend must have started once, so the admin exists)
// Every event is clearly marked as demo data and is dated relative to today.
// Remove them later from Admin > Events, or run:  npm run seed:demo -- --remove
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Event = require('../models/Event');
const bootstrap = require('../utils/bootstrap');

const TAG = '[Demo] ';
const DAY = 24 * 3600 * 1000;

// [title, category, city, locality, venue, lat, lng, daysFromNow, hour, price, capacity, student, description]
const ROWS = [
  ['Punjabi Folk Night', 'cultural', 'Jalandhar', 'Model Town', 'Town Hall', 31.3305, 75.5791, 3, 18, 0, 400, false, 'An evening of folk songs, bhangra and storytelling by local artists.'],
  ['Campus Beats – Inter College Fest', 'college-fest', 'Ludhiana', 'Ferozepur Road', 'City College Grounds', 30.9065, 75.8412, 5, 10, 150, 1200, true, 'Two days of music, dance, quizzes and food stalls organised by student societies.'],
  ['Acoustic Sunset Live', 'concerts', 'Chandigarh', 'Sector 17', 'Open Air Plaza', 30.7410, 76.7838, 7, 19, 499, 300, false, 'Unplugged live music with three indie bands as the sun sets.'],
  ['Stand-Up Comedy Evening', 'comedy', 'Amritsar', 'Ranjit Avenue', 'Community Auditorium', 31.6498, 74.8602, 9, 20, 350, 250, true, 'Five comedians, one stage, zero filters. Recommended age 16+.'],
  ['Learn React in a Day – Workshop', 'workshop', 'Jalandhar', 'Nakodar Road', 'Innovation Lab', 31.3412, 75.5934, 11, 10, 1200, 40, true, 'A hands-on beginner workshop. Bring a laptop. Notes provided.'],
  ['Local Handicrafts Exhibition', 'exhibition', 'Patiala', 'Mall Road', 'Heritage Gallery', 30.3366, 76.3939, 4, 11, 0, 0, false, 'Meet artisans and see traditional phulkari, juttis and woodwork.'],
  ['City 10K Run', 'sports', 'Chandigarh', 'Sector 10', 'Leisure Valley', 30.7460, 76.7872, 14, 6, 300, 800, true, 'A friendly 10K and 5K run for all ages. Finisher medals for everyone.'],
  ['TechTalk: AI for Local Business', 'technology', 'Ludhiana', 'Model Town', 'Business Centre Hall', 30.9114, 75.8493, 6, 16, 0, 150, true, 'Practical talks and demos for small business owners and students.'],
  ['Career Guidance Seminar', 'seminar', 'Amritsar', 'Lawrence Road', 'Public Library Hall', 31.6401, 74.8711, 8, 15, 0, 200, true, 'Experts discuss courses, entrance exams and careers after 12th.'],
  ['Neighbourhood Clean-up & Picnic', 'community', 'Jalandhar', 'Civil Lines', 'Community Park', 31.3198, 75.5702, 2, 8, 0, 0, false, 'Join your neighbours to clean the park, followed by a shared picnic.'],
  ['Diwali Mela', 'festival', 'Delhi', 'Dilli Haat', 'Mela Ground', 28.5714, 77.2078, 20, 17, 50, 0, false, 'Lights, sweets, crafts, music and fireworks-free celebrations.'],
  ['Premium Classical Concert', 'concerts', 'Delhi', 'Connaught Place', 'Grand Concert Hall', 28.6315, 77.2167, 18, 19, 6000, 120, false, 'A private evening of Hindustani classical performances.'],
  ['Open Mic & Poetry', 'cultural', 'Ludhiana', 'Sarabha Nagar', 'Book Cafe', 30.8964, 75.8186, 1, 19, 100, 60, true, 'Share your poems, songs or stories. Listeners welcome too.'],
  ['Photography Walk Workshop', 'workshop', 'Amritsar', 'Heritage Street', 'Walk meets at Town Hall', 31.6208, 74.8765, 12, 7, 800, 25, false, 'Learn composition and light while walking through the old city.'],
];

async function connect() {
  const candidates = [process.env.MONGODB_URI, 'mongodb://127.0.0.1:27017/local-event-hub', 'mongodb://127.0.0.1:27018/local-event-hub']
    .map((u) => (u || '').trim())
    .filter((u) => u && !u.includes('<'));
  for (const uri of candidates) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 2000 });
      console.log('Connected to', uri.replace(/\/\/[^@]*@/, '//***@'));
      return;
    } catch {
      /* try next */
    }
  }
  throw new Error('Could not reach MongoDB. Start the backend (npm run dev) first, or set MONGODB_URI.');
}

async function main() {
  await connect();
  if (process.argv.includes('--remove')) {
    const r = await Event.deleteMany({ title: { $regex: '^\\[Demo\\] ' } });
    console.log(`Removed ${r.deletedCount} demo events`);
    return;
  }
  await bootstrap();
  const admin = await User.findOne({ role: 'admin' });
  if (!admin) throw new Error('No admin account yet. Start the backend once, then run this again.');
  let created = 0;
  for (const [title, category, city, locality, location, lat, lng, days, hour, price, capacity, student, description] of ROWS) {
    const fullTitle = TAG + title;
    if (await Event.findOne({ title: fullTitle })) continue;
    const start = new Date();
    start.setDate(start.getDate() + days);
    start.setHours(hour, 0, 0, 0);
    await Event.create({
      title: fullTitle, description: `${description} (Demo event created by the seed script.)`, category, city, locality, location,
      address: `${location}, ${locality}, ${city}`, lat, lng, date: start, endDate: new Date(+start + 3 * 3600 * 1000),
      price, capacity, studentDiscount: student, status: 'published', organizerId: admin._id.toString(), organizerName: admin.name,
    });
    created++;
  }
  console.log(`Created ${created} demo events (${ROWS.length - created} already existed).`);
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
