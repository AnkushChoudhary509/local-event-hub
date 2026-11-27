const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, default: '', maxlength: 1000 },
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
reviewSchema.index({ eventId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Review', reviewSchema);
