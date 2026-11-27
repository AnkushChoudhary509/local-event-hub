const express = require('express');
const Coupon = require('../models/Coupon');
const Booking = require('../models/Booking');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireAdmin);

function clean(body, partial) {
  const errors = [];
  const f = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has('code')) {
    const code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) errors.push('Code must be 3–20 letters or digits');
    else f.code = code;
  }
  if (!partial || has('type')) {
    if (!['percent', 'flat'].includes(body.type)) errors.push('Type must be percent or flat');
    else f.type = body.type;
  }
  if (!partial || has('value')) {
    const v = Number(body.value);
    if (!Number.isInteger(v) || v < 1) errors.push('Value must be a whole number ≥ 1');
    else f.value = v;
  }
  const type = f.type || body.type;
  if (f.value !== undefined && type === 'percent' && f.value > 100) errors.push('A percentage cannot be more than 100');
  if (has('maxUses')) {
    const m = Number(body.maxUses || 0);
    if (!Number.isInteger(m) || m < 0) errors.push('Max uses must be 0 or more');
    else f.maxUses = m;
  }
  if (has('validUntil')) {
    if (!body.validUntil) f.validUntil = null;
    else { const d = new Date(body.validUntil); if (isNaN(d)) errors.push('Expiry date is not valid'); else { d.setHours(23, 59, 59, 999); f.validUntil = d; } }
  }
  if (has('eventId')) f.eventId = String(body.eventId || '');
  if (has('active')) f.active = Boolean(body.active);
  return { errors, f };
}

router.get('/', async (_req, res) => {
  try {
    const list = await Coupon.find().sort({ createdAt: -1 }).limit(200);
    const used = await Promise.all(list.map((c) => Booking.countDocuments({ couponCode: c.code, status: { $in: ['confirmed', 'pending'] } })));
    res.json({ items: list.map((c, i) => ({ ...c.toJSON(), used: used[i] })) });
  } catch (err) {
    console.error('List coupons error:', err);
    res.status(500).json({ message: 'Could not load coupons' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { errors, f } = clean(req.body, false);
    if (errors.length) return res.status(400).json({ message: errors[0] });
    res.status(201).json((await Coupon.create(f)).toJSON());
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ message: 'A coupon with this code already exists' });
    console.error('Create coupon error:', err);
    res.status(500).json({ message: 'Could not create the coupon' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const { errors, f } = clean(req.body, true);
    if (errors.length) return res.status(400).json({ message: errors[0] });
    const c = await Coupon.findByIdAndUpdate(req.params.id, { $set: f }, { new: true });
    if (!c) return res.status(404).json({ message: 'Coupon not found' });
    res.json(c.toJSON());
  } catch (err) {
    console.error('Update coupon error:', err);
    res.status(500).json({ message: 'Could not update the coupon' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const c = await Coupon.findByIdAndDelete(req.params.id);
    if (!c) return res.status(404).json({ message: 'Coupon not found' });
    res.json({ message: 'Coupon deleted' });
  } catch (err) {
    console.error('Delete coupon error:', err);
    res.status(500).json({ message: 'Could not delete the coupon' });
  }
});

module.exports = router;
