const Event = require('../models/Event');
const Registration = require('../models/Registration');

// Registration is the source of truth; event.attendees is a denormalised copy for the UI.
// Re-checks after saving so two simultaneous requests still end in a consistent state.
async function syncAttendees(eventId) {
  let event;
  for (let i = 0; i < 4; i++) {
    const regs = await Registration.find({ eventId }).sort({ createdAt: 1 });
    event = await Event.findById(eventId);
    event.attendees = regs.map((r) => ({ id: r.userId, name: r.userName }));
    await event.save();
    if ((await Registration.countDocuments({ eventId })) === regs.length) break;
  }
  return event;
}

module.exports = { syncAttendees };
