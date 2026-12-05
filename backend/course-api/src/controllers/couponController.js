const Coupon = require("../models/Coupon");
const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");

async function listMine(req, res) {
  res.json({ coupons: await Coupon.find({ instructor: req.user._id }).sort({ createdAt: -1 }) });
}

async function create(req, res) {
  const coupon = await saveCoupon(req, null);
  res.status(201).json({ coupon });
}

async function update(req, res) {
  const coupon = await Coupon.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!coupon) return res.status(404).json({ message: "Coupon not found." });
  if (coupon.reservedCount > 0) return res.status(409).json({ message: "Coupons with pending checkouts cannot be edited." });
  await saveCoupon(req, coupon);
  res.json({ coupon });
}

async function saveCoupon(req, coupon) {
  const {
    code, discountType, discountValue, expiresAt, usageLimit = null, perUserLimit = 1,
    applicableCourses = [], applicableTracks = [], isActive = true,
  } = req.body;
  if (!(expiresAt instanceof Date) || Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
    const error = new Error("Coupon expiry must be a future date.");
    error.status = 400;
    throw error;
  }
  if (!Array.isArray(applicableCourses) || !Array.isArray(applicableTracks)) {
    const error = new Error("Applicable courses and tracks must be lists.");
    error.status = 400;
    throw error;
  }
  const courseIds = [...new Set(applicableCourses.map(String))];
  const trackIds = [...new Set(applicableTracks.map(String))];
  if (courseIds.length !== applicableCourses.length || trackIds.length !== applicableTracks.length) {
    const error = new Error("Applicable items cannot be duplicated.");
    error.status = 400;
    throw error;
  }
  if (await Course.countDocuments({ _id: { $in: courseIds }, instructor: req.user._id }) !== courseIds.length
    || await CareerTrack.countDocuments({ _id: { $in: trackIds }, instructor: req.user._id }) !== trackIds.length) {
    const error = new Error("Coupons may apply only to your courses and career tracks.");
    error.status = 400;
    throw error;
  }
  const record = coupon || new Coupon({ instructor: req.user._id });
  Object.assign(record, {
    code, discountType, discountValue, expiresAt, usageLimit, perUserLimit,
    applicableCourses: courseIds, applicableTracks: trackIds, isActive,
  });
  await record.save();
  return record;
}

async function remove(req, res) {
  const coupon = await Coupon.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!coupon) return res.status(404).json({ message: "Coupon not found." });
  if (coupon.reservedCount) return res.status(409).json({ message: "Wait for pending checkouts to finish before deleting this coupon." });
  coupon.isActive = false;
  await coupon.save();
  res.json({ message: "Coupon deactivated." });
}

module.exports = { listMine, create, update, remove };
