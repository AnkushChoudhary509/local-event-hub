const mongoose = require('mongoose');

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    value: { type: Number, required: true, min: 1 },
    maxUses: { type: Number, default: 0, min: 0 }, // 0 = unlimited
    validUntil: { type: Date, default: null },
    eventId: { type: String, default: '' }, // empty = any event
    active: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: { transform: (_d, r) => { r.id = r._id.toString(); delete r._id; delete r.__v; } },
  }
);

module.exports = mongoose.model('Coupon', couponSchema);
