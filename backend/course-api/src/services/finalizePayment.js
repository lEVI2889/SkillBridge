const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const Enrollment = require("../models/Enrollment");
const CareerTrack = require("../models/CareerTrack");
const Subscription = require("../models/Subscription");
const User = require("../models/User");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Counter = require("../models/Counter");

async function nextReceiptNumber(session, paidAt = new Date()) {
  const year = paidAt.getUTCFullYear();
  const key = `receipt-${year}`;
  const options = { upsert: true, new: true, setDefaultsOnInsert: true };
  if (session) options.session = session;
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { sequence: 1 } },
    options
  );
  return `SB-${year}-${String(counter.sequence).padStart(6, "0")}`;
}

async function applyFulfillment(claimed, session = null) {
  const withSession = (query) => session ? query.session(session) : query;

  if (claimed.itemType === "course") {
    await Enrollment.updateOne(
      { learner: claimed.user, course: claimed.item },
      { $setOnInsert: { learner: claimed.user, course: claimed.item, source: "purchase", payment: claimed._id, status: "active", enrolledAt: new Date() } },
      { upsert: true, ...(session ? { session } : {}) }
    );
  } else if (claimed.itemType === "track") {
    const trackQuery = CareerTrack.findById(claimed.item);
    const track = await withSession(trackQuery);
    if (!track) throw Object.assign(new Error("Purchased career track no longer exists."), { status: 409 });
    await Enrollment.bulkWrite(track.courses.map((courseId) => ({
      updateOne: {
        filter: { learner: claimed.user, course: courseId },
        update: { $setOnInsert: { learner: claimed.user, course: courseId, track: track._id, source: "track", payment: claimed._id, status: "active", enrolledAt: new Date() } },
        upsert: true,
      },
    })), session ? { session } : {});
  } else if (claimed.itemType === "premium") {
    const userQuery = User.findById(claimed.user);
    const user = await withSession(userQuery);
    if (!user) throw Object.assign(new Error("Purchaser account no longer exists."), { status: 409 });
    const now = new Date();
    const startsAt = user.subscriptionStatus === "active" && user.subscriptionExpiresAt > now ? user.subscriptionExpiresAt : now;
    const durationDays = claimed.gatewayResponse?.plan === "yearly" ? 365 : 30;
    const expiresAt = new Date(startsAt.getTime() + durationDays * 86400000);
    await Subscription.create([{ user: claimed.user, payment: claimed._id, plan: claimed.gatewayResponse?.plan || "monthly", status: "active", startsAt: now, expiresAt }], session ? { session } : {});
    user.subscriptionStatus = "active";
    user.subscriptionExpiresAt = expiresAt;
    await user.save(session ? { session } : {});
  }

  if (claimed.coupon) {
    const usageResult = await CouponUsage.updateOne(
      { coupon: claimed.coupon, user: claimed.user, payment: claimed._id },
      { $set: { coupon: claimed.coupon, user: claimed.user, payment: claimed._id, status: "redeemed" } },
      { upsert: true, ...(session ? { session } : {}) }
    );
    await Coupon.updateOne({ _id: claimed.coupon }, { $inc: { usageCount: 1 } }, session ? { session } : {});
  }
}

async function finalizePayment({ paymentId, paymentMethod = "", valId = "", bankTranId = "", gatewayResponse = null }) {
  const existing = await Payment.findById(paymentId);
  if (!existing) throw Object.assign(new Error("Payment transaction not found."), { status: 404 });
  if (existing.status === "paid") return existing;

  if (mongoose.connection?.readyState === 1) {
    try {
      const session = await mongoose.startSession();
      let finalized;
      await session.withTransaction(async () => {
        const receiptNumber = await nextReceiptNumber(session);
        const claimed = await Payment.findOneAndUpdate(
          { _id: existing._id, status: "pending" },
          { $set: { status: "paid", paidAt: new Date(), receiptNumber, valId, bankTranId, paymentMethod, gatewayResponse } },
          { new: true, session }
        );
        if (!claimed) {
          finalized = await Payment.findById(existing._id).session(session);
          return;
        }
        await applyFulfillment(claimed, session);
        finalized = claimed;
      });
      await session.endSession();
      return finalized;
    } catch (error) {
      const transactionUnsupported = /replica set|mongos|Transaction numbers/i.test(error.message || "") || error.code === 20;
      if (!transactionUnsupported) throw error;
    }
  }

  const receiptNumber = await nextReceiptNumber();
  const claimed = await Payment.findOneAndUpdate(
    { _id: existing._id, status: "pending" },
    { $set: { status: "paid", paidAt: new Date(), receiptNumber, valId, bankTranId, paymentMethod, gatewayResponse } },
    { new: true }
  );
  if (!claimed) return Payment.findById(existing._id);
  await applyFulfillment(claimed);
  return claimed;
}

module.exports = { finalizePayment, nextReceiptNumber };
