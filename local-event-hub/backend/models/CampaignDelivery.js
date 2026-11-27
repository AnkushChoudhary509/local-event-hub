const mongoose = require('mongoose');

const deliverySchema = new mongoose.Schema(
  {
    campaignId: { type: String, required: true },
    userId: { type: String, required: true },
    channel: { type: String, enum: ['email', 'inApp', 'whatsapp'], required: true },
    status: { type: String, enum: ['pending', 'sent', 'delivered', 'failed', 'skipped'], default: 'pending' },
    error: { type: String, default: '' },
  },
  { timestamps: true }
);
// A member gets at most one message per channel per campaign
deliverySchema.index({ campaignId: 1, userId: 1, channel: 1 }, { unique: true });
deliverySchema.index({ status: 1, campaignId: 1 });

module.exports = mongoose.model('CampaignDelivery', deliverySchema);
