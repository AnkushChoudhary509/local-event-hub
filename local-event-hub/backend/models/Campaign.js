const mongoose = require('mongoose');

const campaignSchema = new mongoose.Schema(
  {
    createdBy: { type: String, required: true },
    createdByName: { type: String, default: '' },
    subject: { type: String, required: true, trim: true, maxlength: 150 },
    message: { type: String, required: true, maxlength: 2000 },
    eventId: { type: String, default: '' },
    audience: {
      all: { type: Boolean, default: false },
      city: { type: String, default: '' },
      locality: { type: String, default: '' },
      interests: { type: [String], default: [] },
      registeredEventId: { type: String, default: '' },
    },
    channels: {
      email: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
    },
    status: { type: String, enum: ['queued', 'sending', 'done', 'failed'], default: 'queued' },
    stats: {
      total: { type: Number, default: 0 },
      sent: { type: Number, default: 0 },
      delivered: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
    },
    emailMode: { type: String, default: '' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_d, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
      },
    },
  }
);

module.exports = mongoose.model('Campaign', campaignSchema);
