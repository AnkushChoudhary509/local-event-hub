const crypto = require('crypto');
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['user', 'organizer', 'admin'], default: 'user' },
    blocked: { type: Boolean, default: false },
    // Profile / personalisation
    phone: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    locality: { type: String, default: '', trim: true },
    interests: { type: [String], default: [] },
    language: { type: String, enum: ['en', 'hi', 'pa'], default: 'en' },
    // Notification preferences (opt-in model: email + in-app on, WhatsApp off)
    prefs: {
      email: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
    },
    unsubscribeToken: { type: String, default: () => crypto.randomBytes(16).toString('hex') },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.password;
        delete ret.unsubscribeToken;
      },
    },
  }
);

module.exports = mongoose.model('User', userSchema);
