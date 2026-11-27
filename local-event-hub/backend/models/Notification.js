const crypto = require('crypto');
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    type: { type: String, enum: ['reminder', 'cancelled', 'update', 'campaign', 'system'], default: 'system' },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    eventId: { type: String, default: '' },
    campaignId: { type: String, default: '' },
    read: { type: Boolean, default: false },
    // (userId, dedupeKey) is unique => the same notification is never stored twice
    dedupeKey: { type: String, default: () => crypto.randomBytes(8).toString('hex') },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_d, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.dedupeKey;
      },
    },
  }
);
notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
