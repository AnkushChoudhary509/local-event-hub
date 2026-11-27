const bcrypt = require('bcryptjs');
const User = require('../models/User');

// Makes sure an admin account exists on every start:
// - If ADMIN_EMAIL has no account yet, it is created with ADMIN_PASSWORD.
// - If ADMIN_EMAIL already has an account (e.g. you registered it), it is
//   promoted to admin. Its password is never changed.
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || 'admin@eventhub.com').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@123';

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      await existing.save();
      console.log(`Promoted ${email} to admin`);
    }
    return;
  }

  await User.create({
    name: 'Admin',
    email,
    password: await bcrypt.hash(password, 10),
    role: 'admin',
  });
  console.log(`Created admin account: ${email}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log('Using the default admin password. Set ADMIN_PASSWORD in .env before deploying!');
  }
}

module.exports = seedAdmin;
