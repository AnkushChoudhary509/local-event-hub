const mongoose = require('mongoose');

const savedSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    eventId: { type: String, required: true },
    reminder: {
      enabled: { type: Boolean, default: false },
      minutesBefore: { type: Number, default: 1440, min: 5, max: 10080 },
      sentAt: { type: Date, default: null }, // set once => a reminder is never sent twice
    },
  },
  { timestamps: true }
);
savedSchema.index({ userId: 1, eventId: 1 }, { unique: true });
savedSchema.index({ 'reminder.enabled': 1, 'reminder.sentAt': 1 });

module.exports = mongoose.model('SavedEvent', savedSchema);
