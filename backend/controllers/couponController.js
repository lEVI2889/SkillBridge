const mongoose = require('mongoose');
const Coupon = require('../models/Coupon');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const { isBdtAmount } = require('../utils/money');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function validateOwnedTargets(ids = [], Model, label, instructorId) {
  if (!Array.isArray(ids)) {
    throw httpError(400, `Applicable ${label} must be an array.`);
  }
  const normalized = ids.map((item) => String(item || '').trim());
  if (normalized.some((id) => !id || !mongoose.isValidObjectId(id))) {
    throw httpError(400, `Each applicable ${label} item must be a valid identifier.`);
  }
  const uniqueIds = [...new Set(normalized)];
  if (uniqueIds.length !== normalized.length) {
    throw httpError(400, `Applicable ${label} cannot contain duplicates.`);
  }
  if (!uniqueIds.length) return [];

  const found = await Model.find({ _id: { $in: uniqueIds } })
    .select('_id instructor')
    .lean();
  if (found.length !== uniqueIds.length) {
    throw httpError(400, `One or more selected ${label} items do not exist.`);
  }
  if (found.some((doc) => String(doc.instructor) !== String(instructorId))) {
    throw httpError(403, `Forbidden: coupons may apply only to your own ${label}.`);
  }
  return uniqueIds;
}

async function saveCoupon(req, existingCoupon) {
  const {
    code,
    discountType,
    discountValue,
    expiresAt,
    usageLimit = null,
    perUserLimit = 1,
    applicableCourses = [],
    applicableTracks = [],
    isActive = true,
  } = req.body;

  if (!(expiresAt instanceof Date) || Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
    throw httpError(400, 'Coupon expiry must be a future date.');
  }

  const numericValue = Number(discountValue);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    throw httpError(400, 'Discount value must be positive.');
  }
  if (discountType === 'percent' && numericValue > 100) {
    throw httpError(400, 'Percentage discounts cannot exceed 100.');
  }
  if (discountType === 'fixed' && !isBdtAmount(numericValue)) {
    throw httpError(400, 'Fixed discounts must use BDT with at most two decimal places.');
  }

  const courseIds = await validateOwnedTargets(
    applicableCourses,
    Course,
    'courses',
    req.user.id
  );
  const trackIds = await validateOwnedTargets(
    applicableTracks,
    CareerTrack,
    'career tracks',
    req.user.id
  );

  const record = existingCoupon || new Coupon({ instructor: req.user.id });
  Object.assign(record, {
    code: String(code).trim().toUpperCase(),
    discountType,
    discountValue: numericValue,
    expiresAt,
    usageLimit: usageLimit === '' ? null : usageLimit,
    perUserLimit,
    applicableCourses: courseIds,
    applicableTracks: trackIds,
    isActive: Boolean(isActive),
  });

  await record.save();
  return record;
}

async function listMine(req, res) {
  const coupons = await Coupon.find({ instructor: req.user.id }).sort({ createdAt: -1 });
  res.json({ coupons });
}

async function create(req, res) {
  const coupon = await saveCoupon(req, null);
  res.status(201).json({ coupon });
}

async function update(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return res.status(404).json({ message: 'Coupon not found.' });
  }
  if (String(coupon.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this coupon.' });
  }
  if (coupon.reservedCount > 0) {
    return res
      .status(409)
      .json({ message: 'Coupons with pending checkouts cannot be edited right now.' });
  }
  await saveCoupon(req, coupon);
  return res.json({ coupon });
}

async function remove(req, res) {
  const coupon = await Coupon.findById(req.params.id);
  if (!coupon) {
    return res.status(404).json({ message: 'Coupon not found.' });
  }
  if (String(coupon.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this coupon.' });
  }
  if (coupon.reservedCount > 0) {
    return res
      .status(409)
      .json({ message: 'Wait for pending checkouts to finish before deactivating this coupon.' });
  }
  coupon.isActive = false;
  await coupon.save();
  return res.json({ message: 'Coupon deactivated.', coupon });
}

module.exports = {
  listMine,
  create,
  update,
  remove,
};
