const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true },
    eventTitle: { type: String, default: '' },
    userId: { type: String, required: true },
    userName: { type: String, default: '' },
    reason: { type: String, enum: ['fake', 'misleading', 'spam', 'inappropriate', 'other'], required: true },
    details: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['open', 'dismissed', 'actioned'], default: 'open' },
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
reportSchema.index({ eventId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model('Report', reportSchema);
