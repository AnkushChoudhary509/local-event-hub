const mongoose = require('mongoose');

const { Schema } = mongoose;

const itemSchema = new Schema(
  { typeId: String, name: String, price: Number, qty: Number },
  { _id: false }
);

const ticketSchema = new Schema(
  {
    code: { type: String, required: true },
    typeId: String,
    typeName: String,
    holderName: String,
    checkedInAt: { type: Date, default: null },
    void: { type: Boolean, default: false },
  },
  { _id: false }
);

// A booking = one purchase (1–10 tickets). Created as "pending" with a short seat hold,
// becomes "confirmed" when the (mock) payment succeeds or the total is ₹0.
const bookingSchema = new Schema(
  {
    bookingCode: { type: String, required: true, unique: true },
    eventId: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    items: { type: [itemSchema], default: [] },
    holders: { type: [String], default: [] },
    tickets: { type: [ticketSchema], default: [] },
    quantity: { type: Number, required: true, min: 1 },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    couponCode: { type: String, default: '' },
    total: { type: Number, default: 0 },
    status: { type: String, enum: ['pending', 'confirmed', 'cancelled', 'expired', 'failed'], default: 'pending' },
    expiresAt: { type: Date, default: null },
    payment: {
      status: { type: String, enum: ['none', 'not_required', 'paid', 'failed', 'refunded'], default: 'none' },
      method: { type: String, default: '' },
      reference: { type: String, default: '' }, // masked, e.g. "•••• 4444" or "ra***@okbank"
      txnId: { type: String, default: '' },
      paidAt: { type: Date, default: null },
      attempts: { type: Number, default: 0 },
      failureReason: { type: String, default: '' },
    },
    refund: {
      amount: { type: Number, default: 0 },
      at: { type: Date, default: null },
      reason: { type: String, default: '' },
    },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
      },
    },
  }
);

bookingSchema.index({ eventId: 1, status: 1 });
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ 'tickets.code': 1 });

module.exports = mongoose.model('Booking', bookingSchema);
