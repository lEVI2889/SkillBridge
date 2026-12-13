const mongoose = require("mongoose");
const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Enrollment = require("../models/Enrollment");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const { roundBdt } = require("../utils/money");

function pricingError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function calculateOrder({ user, itemType, itemId, couponCode, plan }) {
  if (!["course", "track", "premium"].includes(itemType)) {
    throw pricingError(400, "Invalid itemType. Choose course, track, or premium.");
  }

  let item = null;
  let originalAmount = 0;
  let itemName = "";
  let instructor = null;
  let itemsToEnroll = [];
  let ownedCourseIds = [];

  if (itemType === "premium") {
    const key = plan === "yearly" ? "PREMIUM_YEARLY_BDT" : "PREMIUM_MONTHLY_BDT";
    originalAmount = roundBdt(Number(process.env[key]));
    if (!Number.isFinite(originalAmount) || originalAmount <= 0) {
      throw pricingError(503, `${plan === "yearly" ? "Yearly" : "Monthly"} premium price is not configured.`);
    }
    itemName = `SkillBridge Premium (${plan === "yearly" ? "yearly" : "monthly"})`;
  } else {
    if (!mongoose.isValidObjectId(itemId)) throw pricingError(400, "A valid itemId is required.");
    if (itemType === "course") {
      item = await Course.findOne({ _id: itemId, status: "published" });
      if (!item) throw pricingError(404, "Published course not found.");
      originalAmount = roundBdt(Number(item.isFree ? 0 : item.price));
      itemName = item.title;
      instructor = item.instructor;
      itemsToEnroll = [item._id];
    } else {
      item = await CareerTrack.findOne({ _id: itemId, status: "published" }).populate("courses", "_id title price status");
      if (!item) throw pricingError(404, "Published career track not found.");
      originalAmount = roundBdt(Number(item.isFree ? 0 : (item.bundlePrice ?? item.price)));
      itemName = item.title;
      instructor = item.instructor;
      const courseIds = item.courses.map((course) => course._id);
      const publishedCount = await Course.countDocuments({ _id: { $in: courseIds }, status: "published" });
      if (publishedCount !== courseIds.length) throw pricingError(409, "This track contains a course that is not published.");

      const owned = await Enrollment.find({ learner: user._id, course: { $in: courseIds }, status: { $in: ["active", "completed"] } }).select("course");
      ownedCourseIds = owned.map((entry) => String(entry.course));
      itemsToEnroll = courseIds.filter((courseId) => !ownedCourseIds.includes(String(courseId)));
    }
  }

  let coupon = null;
  let discountAmount = 0;
  if (couponCode) {
    if (itemType === "premium") throw pricingError(400, "Coupons are not valid for premium subscriptions.");
    coupon = await Coupon.findOne({ code: String(couponCode).trim().toUpperCase() });
    if (!coupon) throw pricingError(400, "Coupon code is invalid.");
    if (!coupon.isActive) throw pricingError(400, "This coupon is inactive.");
    const now = new Date();
    if (coupon.startsAt && now < coupon.startsAt) throw pricingError(400, "This coupon has not started yet.");
    if (!coupon.expiresAt || now > coupon.expiresAt) throw pricingError(400, "This coupon has expired.");
    if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit) throw pricingError(400, "This coupon has reached its usage limit.");
    const userUsage = await CouponUsage.countDocuments({ coupon: coupon._id, user: user._id, status: { $in: ["reserved", "redeemed"] } });
    if (userUsage >= coupon.perUserLimit) throw pricingError(400, "You have reached this coupon's per-user limit.");
    if (Number(originalAmount) < Number(coupon.minPurchase || 0)) throw pricingError(400, `Minimum purchase for this coupon is BDT ${roundBdt(coupon.minPurchase).toFixed(2)}.`);
    if (String(coupon.instructor) !== String(instructor)) throw pricingError(400, "This coupon was not created by the owner of this item.");

    if (itemType === "course") {
      if (coupon.applicableCourses?.length && !coupon.applicableCourses.some((id) => String(id) === String(item._id))) {
        throw pricingError(400, "This coupon is not applicable to this course.");
      }
    } else if (coupon.applicableTracks?.length && !coupon.applicableTracks.some((id) => String(id) === String(item._id))) {
      throw pricingError(400, "This coupon is not applicable to this track.");
    }

    discountAmount = coupon.discountType === "percent"
      ? roundBdt(originalAmount * Number(coupon.discountValue) / 100)
      : roundBdt(Number(coupon.discountValue));
    discountAmount = roundBdt(Math.min(originalAmount, discountAmount));
  }

  if (itemType === "course") {
    const existing = await Enrollment.exists({ learner: user._id, course: item._id, status: { $in: ["active", "completed"] } });
    if (existing) throw pricingError(409, "You already own this course.");
  } else if (itemType === "track" && !itemsToEnroll.length) {
    throw pricingError(409, "You already own every course in this track.");
  }

  const finalAmount = roundBdt(Math.max(0, originalAmount - discountAmount));
  if (finalAmount > 0 && finalAmount < 10) {
    throw pricingError(400, "The final amount is below the gateway minimum of BDT 10.00.");
  }

  return {
    originalAmount,
    discountAmount,
    finalAmount,
    coupon,
    item,
    itemName,
    itemsToEnroll,
    ownedCourseIds,
    ownedCourseWarning: itemType === "track" && ownedCourseIds.length > 0,
    errors: [],
  };
}

module.exports = { calculateOrder, roundBdt };
