const Coupon = require("../models/Coupon");
const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const CouponUsage = require("../models/CouponUsage");

async function listMine(req, res) {
  const coupons = await Coupon.find({ instructor: req.user._id }).sort({ createdAt: -1 });
  const withUsage = await Promise.all(coupons.map(async (coupon) => {
    const usages = await CouponUsage.find({ coupon: coupon._id, status: "redeemed" }).populate("user", "name email").sort({ updatedAt: -1 }).limit(100);
    const now = new Date();
    let status = coupon.isActive ? "Active" : "Inactive";
    if (coupon.startsAt && now < coupon.startsAt) status = "Scheduled";
    else if (coupon.expiresAt <= now) status = "Expired";
    else if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit) status = "Exhausted";
    return { ...coupon.toObject(), usageStatus: status, usedBy: usages.map((usage) => ({ learner: usage.user, date: usage.updatedAt })) };
  }));
  res.json({ success: true, coupons: withUsage });
}

async function create(req, res) {
  const coupon = await saveCoupon(req, null);
  res.status(201).json({ coupon });
}

async function update(req, res) {
  const coupon = await Coupon.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!coupon) return res.status(404).json({ message: "Coupon not found." });
  if (coupon.reservedCount > 0) return res.status(409).json({ success: false, message: "Coupons with pending checkouts cannot be edited." });
  if (coupon.usageCount > 0 && Number(req.body.discountValue) !== Number(coupon.discountValue)) {
    return res.status(409).json({ success: false, message: "The discount value cannot change after coupon use." });
  }
  await saveCoupon(req, coupon);
  res.json({ coupon });
}

async function saveCoupon(req, coupon) {
  const {
    code, discountType, discountValue, expiresAt, startsAt = null, minPurchase = 0, usageLimit = null, perUserLimit = 1,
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
  if (discountType === "percent" && (discountValue < 1 || discountValue > 100)) {
    throw Object.assign(new Error("Percentage discount must be between 1 and 100."), { status: 400 });
  }
  if (discountType === "fixed") {
    if (courseIds.length === 1) {
      const course = await Course.findById(courseIds[0]).select("price");
      if (course && discountValue > Number(course.price)) throw Object.assign(new Error("Fixed discount cannot exceed the selected course price."), { status: 400 });
    }
    if (trackIds.length === 1) {
      const track = await CareerTrack.findById(trackIds[0]).select("price bundlePrice");
      const trackPrice = track ? Number(track.bundlePrice ?? track.price) : 0;
      if (track && discountValue > trackPrice) throw Object.assign(new Error("Fixed discount cannot exceed the selected track price."), { status: 400 });
    }
  }
  if (startsAt && new Date(startsAt) > new Date(expiresAt)) throw Object.assign(new Error("Coupon start date must be before expiry."), { status: 400 });

  const record = coupon || new Coupon({ instructor: req.user._id });
  Object.assign(record, {
    code, discountType, discountValue, expiresAt, startsAt: startsAt ? new Date(startsAt) : null, minPurchase: Number(minPurchase || 0), usageLimit, perUserLimit,
    applicableCourses: courseIds, applicableTracks: trackIds, isActive,
  });
  await record.save();
  return record;
}

async function remove(req, res) {
  const coupon = await Coupon.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!coupon) return res.status(404).json({ message: "Coupon not found." });
  if (coupon.reservedCount) return res.status(409).json({ success: false, message: "Wait for pending checkouts to finish before deleting or deactivating this coupon." });
  if (coupon.usageCount === 0) {
    await coupon.deleteOne();
    return res.status(200).json({ success: true, action: "deleted", message: "Unused coupon deleted." });
  }
  coupon.isActive = false;
  await coupon.save();
  res.json({ success: true, action: "deactivated", message: "Used coupon deactivated.", coupon });
}

module.exports = { listMine, create, update, remove };
