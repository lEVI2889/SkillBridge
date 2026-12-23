const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const { isBdtAmount } = require('../utils/money');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function couponResponse(coupon, usedBy = []) {
  const result = typeof coupon.toObject === 'function' ? coupon.toObject() : { ...coupon };
  return { ...result, maxUses: result.maxUses ?? result.usageLimit ?? null, usedCount: result.usageCount || 0, usedBy };
}

async function validateOwnedTargets(ids = [], Model, label, instructorId) {
  if (!Array.isArray(ids)) throw httpError(400, `Applicable ${label} must be an array.`);
  const normalized = ids.map((item) => String(item || '').trim());
  if (normalized.some((id) => !id || !mongoose.isValidObjectId(id))) {
    throw httpError(400, `Each applicable ${label} item must be a valid identifier.`);
  }
  const uniqueIds = [...new Set(normalized)];
  if (uniqueIds.length !== normalized.length) {
    throw httpError(400, `Applicable ${label} cannot contain duplicates.`);
  }
  if (!uniqueIds.length) return [];
  const found = await Model.find({ _id: { $in: uniqueIds } }).select('_id instructor').lean();
  if (found.length !== uniqueIds.length) {
    throw httpError(400, `One or more selected ${label} items do not exist.`);
  }
  if (found.some((doc) => String(doc.instructor) !== String(instructorId))) {
    throw httpError(403, `Forbidden: coupons may apply only to your own ${label}.`);
  }
  return uniqueIds;
}

async function saveCoupon(req, existingCoupon, scope) {
  const {
    code,
    discountType,
    discountValue,
    startsAt,
    expiresAt,
    maxUses,
    usageLimit,
    perUserLimit = 1,
    minPurchase = 0,
    applicableCourses = [],
    applicableTracks = [],
    applicablePlans = [],
    isActive = true,
  } = req.body;
  const startDate = startsAt ? new Date(startsAt) : new Date(0);
  const expiryDate = new Date(expiresAt);
  const numericValue = Number(discountValue);
  const minimum = Number(minPurchase);
  const uses = maxUses === undefined ? usageLimit : maxUses;

  if (Number.isNaN(startDate.getTime())) throw httpError(400, 'Provide a valid start date.');
  if (Number.isNaN(expiryDate.getTime()) || expiryDate <= new Date()) {
    throw httpError(400, 'Coupon expiry must be a future date.');
  }
  if (startDate >= expiryDate) throw httpError(400, 'Coupon start must be before its expiry.');
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw httpError(400, 'Discount value must be positive.');
  }
  if (discountType === 'percent' && numericValue > 100) {
    throw httpError(400, 'Percentage discounts cannot exceed 100.');
  }
  if (discountType === 'fixed' && !isBdtAmount(numericValue)) {
    throw httpError(400, 'Fixed discounts must use BDT with at most two decimal places.');
  }
  if (!Number.isFinite(minimum) || minimum < 0 || !isBdtAmount(minimum)) {
    throw httpError(400, 'Minimum purchase must be a non-negative BDT amount with at most two decimals.');
  }
  if (uses !== null && uses !== '' && (!Number.isInteger(Number(uses)) || Number(uses) < 1)) {
    throw httpError(400, 'Max uses must be a positive whole number or unlimited.');
  }
  if (!Number.isInteger(Number(perUserLimit)) || Number(perUserLimit) < 1) {
    throw httpError(400, 'Per-user limit must be a positive whole number.');
  }
  if (scope === 'platform') {
    if (!Array.isArray(applicablePlans) || !applicablePlans.length ||
      applicablePlans.some((plan) => !['monthly', 'yearly'].includes(plan)) ||
      new Set(applicablePlans).size !== applicablePlans.length) {
      throw httpError(400, 'Select monthly, yearly, or both Premium plans.');
    }
    if (applicableCourses.length || applicableTracks.length) {
      throw httpError(400, 'Platform coupons apply only to Premium, not courses or tracks.');
    }
  } else if (applicablePlans.length) {
    throw httpError(400, 'Instructor coupons cannot select Premium plans.');
  }

  const courseIds = scope === 'instructor'
    ? await validateOwnedTargets(applicableCourses, Course, 'courses', req.user.id)
    : [];
  const trackIds = scope === 'instructor'
    ? await validateOwnedTargets(applicableTracks, CareerTrack, 'career tracks', req.user.id)
    : [];

  const record = existingCoupon || new Coupon({
    scope,
    instructor: scope === 'instructor' ? req.user.id : null,
    createdBy: req.user.id,
  });
  Object.assign(record, {
    scope,
    instructor: scope === 'instructor' ? req.user.id : null,
    createdBy: record.createdBy || req.user.id,
    code: String(code).trim().toUpperCase(),
    discountType,
    discountValue: numericValue,
    startsAt: startDate,
    expiresAt: expiryDate,
    minPurchase: minimum,
    maxUses: uses === '' || uses === undefined ? null : uses,
    usageLimit: uses === '' || uses === undefined ? null : uses,
    perUserLimit: Number(perUserLimit),
    applicableCourses: courseIds,
    applicableTracks: trackIds,
    applicablePlans: scope === 'platform' ? applicablePlans : [],
    isActive: Boolean(isActive),
  });
  await record.save();
  return record;
}

async function withUsage(coupons) {
  if (!coupons.length) return [];
  const ids = coupons.map((coupon) => coupon._id);
  const usages = await CouponUsage.find({ coupon: { $in: ids }, status: 'redeemed' })
    .populate('user', 'name email')
    .sort({ createdAt: -1 })
    .lean();
  const byCoupon = new Map();
  for (const usage of usages) {
    const key = String(usage.coupon);
    if (!byCoupon.has(key)) byCoupon.set(key, []);
    byCoupon.get(key).push({
      userId: usage.user?._id,
      name: usage.user?.name || 'Learner',
      email: usage.user?.email || '',
      usedAt: usage.createdAt,
    });
  }
  return coupons.map((coupon) => couponResponse(coupon, byCoupon.get(String(coupon._id)) || []));
}

async function listMine(req, res) {
  const coupons = await Coupon.find({
    instructor: req.user.id,
    $or: [{ scope: 'instructor' }, { scope: { $exists: false } }],
  }).sort({ createdAt: -1 });
  res.json({ coupons: await withUsage(coupons) });
}

async function create(req, res) {
  if (req.body.scope && req.body.scope !== 'instructor') {
    throw httpError(403, 'Only admins can create platform coupons.');
  }
  const coupon = await saveCoupon(req, null, 'instructor');
  res.status(201).json({ coupon: couponResponse(coupon) });
}

async function update(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ message: 'Coupon not found.' });
  if (coupon.scope !== 'instructor' || String(coupon.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this instructor coupon.' });
  }
  if (coupon.reservedCount > 0) {
    return res.status(409).json({ message: 'Coupons with pending checkouts cannot be edited right now.' });
  }
  const saved = await saveCoupon(req, coupon, 'instructor');
  return res.json({ coupon: couponResponse(saved) });
}

async function remove(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ message: 'Coupon not found.' });
  if (coupon.scope !== 'instructor' || String(coupon.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this instructor coupon.' });
  }
  if (coupon.reservedCount > 0) {
    return res.status(409).json({ message: 'Wait for pending checkouts to finish before deactivating this coupon.' });
  }
  coupon.isActive = false;
  await coupon.save();
  return res.json({ message: 'Coupon deactivated.', coupon: couponResponse(coupon) });
}

async function listAll(req, res) {
  const filter = {};
  if (req.query.scope && ['instructor', 'platform'].includes(req.query.scope)) {
    filter.scope = req.query.scope;
  }
  if (req.query.ownerId) {
    if (!mongoose.isValidObjectId(req.query.ownerId)) {
      throw httpError(400, 'Invalid coupon owner ID.');
    }
    filter.$or = [
      { instructor: req.query.ownerId },
      { createdBy: req.query.ownerId },
    ];
  }
  const coupons = await Coupon.find(filter)
    .populate('instructor', 'name email')
    .populate('createdBy', 'name email')
    .sort({ createdAt: -1 });
  res.json({ coupons: await withUsage(coupons) });
}

async function createPlatform(req, res) {
  if (req.body.scope && req.body.scope !== 'platform') {
    throw httpError(400, 'Admin coupon creation requires platform scope.');
  }
  const coupon = await saveCoupon(req, null, 'platform');
  res.status(201).json({ coupon: couponResponse(coupon) });
}

async function updatePlatform(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ message: 'Coupon not found.' });
  if (coupon.scope !== 'platform') {
    return res.status(403).json({ message: 'Instructor coupons are read-only in the admin manager.' });
  }
  if (coupon.reservedCount > 0) {
    return res.status(409).json({ message: 'Coupons with pending checkouts cannot be edited right now.' });
  }
  const saved = await saveCoupon(req, coupon, 'platform');
  return res.json({ coupon: couponResponse(saved) });
}

async function removePlatform(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) return res.status(404).json({ message: 'Coupon not found.' });
  if (coupon.scope !== 'platform') {
    return res.status(403).json({ message: 'Instructor coupons are read-only in the admin manager.' });
  }
  if (coupon.reservedCount > 0) {
    return res.status(409).json({ message: 'Wait for pending checkouts to finish before removing this coupon.' });
  }
  const used = coupon.everUsed || coupon.usageCount > 0 || await CouponUsage.exists({
    coupon: coupon._id,
    status: 'redeemed',
  });
  if (used) {
    coupon.isActive = false;
    await coupon.save();
    return res.json({ message: 'Coupon has been used; it was deactivated instead of deleted.', coupon: couponResponse(coupon) });
  }
  await coupon.deleteOne();
  return res.json({ message: 'Unused platform coupon deleted.' });
}

module.exports = {
  listMine,
  create,
  update,
  remove,
  listAll,
  createPlatform,
  updatePlatform,
  removePlatform,
};
