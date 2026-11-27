const mongoose = require('mongoose');

const { Schema } = mongoose;

const commentSchema = new Schema(
  {
    id: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const attendeeSchema = new Schema(
  { id: { type: String, required: true }, name: { type: String, required: true } },
  { _id: false }
);

const videoSchema = new Schema(
  {
    title: { type: String, trim: true, maxlength: 100, default: 'Video' },
    url: { type: String, required: true },
    videoId: { type: String, required: true },
  },
  { _id: false }
);

const ticketTypeSchema = new Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 50 },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, default: 0, min: 0 }, // 0 = limited only by the event capacity
    description: { type: String, default: '', trim: true, maxlength: 120 },
  },
  { _id: false }
);

const tri = { type: String, enum: ['yes', 'no', 'unknown'], default: 'unknown' };

const STATUSES = ['pending', 'published', 'unpublished', 'rejected', 'cancelled', 'completed'];

const eventSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    // `location` is the venue name (kept for backward compatibility)
    location: { type: String, required: true, trim: true },
    address: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    locality: { type: String, default: '', trim: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    category: { type: String, default: 'community' },
    date: { type: Date, required: true },
    endDate: { type: Date, default: null },
    // price 0 === free. It is always stored as a number, never left empty.
    price: { type: Number, default: 0, min: 0 },
    isFree: { type: Boolean, default: true },
    capacity: { type: Number, default: 0, min: 0 }, // 0 = unlimited
    // Optional ticket tiers. When present, `price` is kept equal to the cheapest tier so filters keep working.
    ticketTypes: { type: [ticketTypeSchema], default: [] },
    ticketsSold: { type: Number, default: 0, min: 0 },
    studentDiscount: { type: Boolean, default: false },
    ageRestriction: { type: String, default: '', trim: true },
    contactName: { type: String, default: '', trim: true },
    contactPhone: { type: String, default: '', trim: true },
    contactEmail: { type: String, default: '', trim: true },
    registrationUrl: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '' },
    gallery: { type: [String], default: [] },
    videos: { type: [videoSchema], default: [] },
    accessibility: {
      wheelchair: tri,
      accessibleWashroom: tri,
      parking: tri,
      publicTransport: tri,
      seating: tri,
      familyFriendly: tri,
      specialAssistance: tri,
      notes: { type: String, default: '', trim: true },
      // Only information an admin has verified is shown as confirmed
      verified: { type: Boolean, default: false },
    },
    translations: {
      hi: { title: { type: String, default: '' }, description: { type: String, default: '' } },
      pa: { title: { type: String, default: '' }, description: { type: String, default: '' } },
    },
    status: { type: String, enum: STATUSES, default: 'published' },
    organizerId: { type: String, required: true },
    organizerName: { type: String, required: true },
    attendees: { type: [attendeeSchema], default: [] },
    registrationCount: { type: Number, default: 0 },
    likes: { type: [String], default: [] },
    saveCount: { type: Number, default: 0 },
    popularity: { type: Number, default: 0 },
    reportCount: { type: Number, default: 0 },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    comments: { type: [commentSchema], default: [] },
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

eventSchema.index({ status: 1, date: 1 });
eventSchema.index({ city: 1, category: 1 });
eventSchema.index({ popularity: -1 });
eventSchema.index({ organizerId: 1 });

eventSchema.pre('save', function derive(next) {
  if (this.ticketTypes && this.ticketTypes.length) this.price = Math.min(...this.ticketTypes.map((t) => t.price));
  this.isFree = !(this.price > 0);
  this.registrationCount = this.attendees.length;
  this.popularity = this.attendees.length * 3 + this.likes.length + this.saveCount * 2;
  next();
});

const Event = mongoose.model('Event', eventSchema);
Event.STATUSES = STATUSES;
module.exports = Event;
