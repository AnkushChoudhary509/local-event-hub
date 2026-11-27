const mongoose = require('mongoose');

// Stores uploaded images directly in MongoDB Atlas so they survive redeploys
// and need no disk, bucket, or extra service.
const imageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
    ownerId: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Image', imageSchema);
