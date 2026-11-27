const mongoose = require('mongoose');

const registrationSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
  },
  { timestamps: true }
);
// One registration per user per event, enforced by the database
registrationSchema.index({ eventId: 1, userId: 1 }, { unique: true });
registrationSchema.index({ userId: 1 });

module.exports = mongoose.model('Registration', registrationSchema);
