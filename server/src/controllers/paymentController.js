const axios = require("axios");
const PDFDocument = require("pdfkit");
const mongoose = require("mongoose");
const crypto = require("crypto");
const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Enrollment = require("../models/Enrollment");
const Payment = require("../models/Payment");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const CouponUserLimit = require("../models/CouponUserLimit");
const Subscription = require("../models/Subscription");
const User = require("../models/User");
const { roundBdt, isBdtAmount } = require("../utils/money");

const gatewayBase = process.env.SSL_COMMERZ_IS_LIVE === "true"
  ? "https://securepay.sslcommerz.com"
  : "https://sandbox.sslcommerz.com";

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function getProduct(itemType, itemId) {
  if (itemType === "premium") {
    const price = Number(process.env.PREMIUM_MONTHLY_PRICE_BDT);
    if (!isBdtAmount(price) || price <= 0) throw httpError(500, "Premium subscription price is not configured as a valid BDT amount.");
    return { itemId: null, itemName: "SkillBridge Premium (1 month)", price, isFree: false, instructor: null };
  }
  if (!mongoose.isValidObjectId(itemId)) throw httpError(400, "A valid itemId is required.");
  if (itemType === "course") {
    const course = await Course.findOne({ _id: itemId, status: "approved" });
    if (!course) throw httpError(404, "Published course not found.");
    return { itemId: course._id, itemName: course.title, price: course.price, isFree: course.isFree, instructor: course.instructor, product: course };
  }
  if (itemType === "careerTrack") {
    const track = await CareerTrack.findOne({ _id: itemId, status: "approved" });
    if (!track) throw httpError(404, "Published career track not found.");
    const publishedCourses = await Course.countDocuments({ _id: { $in: track.courses }, status: "approved" });
    if (publishedCourses !== track.courses.length) throw httpError(409, "This career track is not currently purchasable.");
    return { itemId: track._id, itemName: track.title, price: track.price, isFree: track.isFree, instructor: track.instructor, product: track };
  }
  throw httpError(400, "itemType must be course, careerTrack, or premium.");
}

async function existingEnrollment(userId, itemType, product) {
  if (itemType === "course") return Enrollment.exists({ learner: userId, course: product._id, status: { $in: ["active", "completed"] } });
  if (itemType === "careerTrack") {
    const ids = product.courses;
    const count = await Enrollment.countDocuments({ learner: userId, course: { $in: ids }, status: { $in: ["active", "completed"] } });
    return count === ids.length;
  }
  return false;
}

async function couponDiscount({ code, itemType, product, userId, price, session }) {
  if (!code) return { coupon: null, discountAmount: 0 };
  if (itemType === "premium") throw httpError(400, "Coupons cannot be used for premium subscriptions.");
  const coupon = await Coupon.findOne({ code: String(code).trim().toUpperCase(), isActive: true }).session(session || null);
  if (!coupon) throw httpError(400, "Coupon code is invalid or inactive.");
  if (coupon.expiresAt <= new Date()) throw httpError(400, "This coupon has expired.");
  if (coupon.instructor.toString() !== product.instructor.toString()) throw httpError(400, "This coupon is not valid for this item.");
  const applicableIds = itemType === "course" ? coupon.applicableCourses : coupon.applicableTracks;
  if (applicableIds.length && !applicableIds.some((id) => id.equals(product._id))) {
    throw httpError(400, "This coupon is not valid for this item.");
  }
  if (coupon.usageLimit != null && coupon.usageCount + coupon.reservedCount >= coupon.usageLimit) {
    throw httpError(400, "This coupon has reached its usage limit.");
  }
  const useCount = await CouponUsage.countDocuments({
    coupon: coupon._id, user: userId, status: { $in: ["reserved", "redeemed"] },
  }).session(session || null);
  if (useCount >= coupon.perUserLimit) throw httpError(400, "You have reached this coupon's per-user limit.");
  const discountAmount = roundBdt(Math.min(price, coupon.discountType === "percent"
    ? roundBdt(price * coupon.discountValue / 100)
    : coupon.discountValue));
  return { coupon, discountAmount };
}

async function validateCoupon(req, res) {
  const product = await getProduct(req.body.itemType, req.body.itemId);
  if (await existingEnrollment(req.user._id, req.body.itemType, product.product)) {
    throw httpError(409, "You already have access to this item.");
  }
  const result = await couponDiscount({
    code: req.body.code, itemType: req.body.itemType, product, userId: req.user._id, price: product.price,
  });
  res.json({
    valid: true,
    itemName: product.itemName,
    originalAmount: product.price,
    discountAmount: result.discountAmount,
    amount: Math.max(0, product.price - result.discountAmount),
    currency: "BDT",
  });
}

function pricing(req, res) {
  const premiumPrice = Number(process.env.PREMIUM_MONTHLY_PRICE_BDT);
  if (!isBdtAmount(premiumPrice) || premiumPrice <= 0) {
    return res.status(503).json({ message: "Premium subscription price is not configured." });
  }
  res.json({ premiumMonthlyPrice: premiumPrice, currency: "BDT" });
}

async function reserveCoupon(coupon, userId, payment) {
  if (!coupon) return;
  const updated = await Coupon.findOneAndUpdate(
    {
      _id: coupon._id,
      isActive: true,
      expiresAt: { $gt: new Date() },
      $or: [{ usageLimit: null }, { $expr: { $lt: [{ $add: ["$usageCount", "$reservedCount"] }, "$usageLimit"] } }],
    },
    { $inc: { reservedCount: 1 } },
    { new: true, session: payment.$session() }
  );
  if (!updated) throw httpError(409, "Coupon became unavailable. Please try another coupon.");
  try {
    await CouponUserLimit.updateOne(
      { coupon: coupon._id, user: userId },
      { $setOnInsert: { usageCount: 0, reservedCount: 0 } },
      { upsert: true, session: payment.$session() }
    );
  } catch (error) {
    if (error.code === 11000) throw httpError(409, "You have another checkout using this coupon. Please retry shortly.");
    throw error;
  }
  const userLimit = await CouponUserLimit.findOneAndUpdate(
    {
      coupon: coupon._id,
      user: userId,
      $expr: { $lt: [{ $add: ["$usageCount", "$reservedCount"] }, coupon.perUserLimit] },
    },
    { $inc: { reservedCount: 1 } },
    { new: true, session: payment.$session() }
  );
  if (!userLimit) throw httpError(409, "You have reached this coupon's per-user limit.");
  await CouponUsage.create([{
    coupon: coupon._id, user: userId, payment: payment._id, status: "reserved",
  }], { session: payment.$session() });
}

async function releaseCoupon(payment, session, redeem = false) {
  if (!payment.coupon) return;
  const usage = await CouponUsage.findOneAndUpdate(
    { payment: payment._id, status: "reserved" },
    { $set: { status: redeem ? "redeemed" : "released" } },
    { new: true, session }
  );
  if (usage) {
    await Coupon.updateOne(
      { _id: payment.coupon, reservedCount: { $gt: 0 } },
      { $inc: { reservedCount: -1, ...(redeem ? { usageCount: 1 } : {}) } },
      { session }
    );
    await CouponUserLimit.updateOne(
      { coupon: payment.coupon, user: usage.user, reservedCount: { $gt: 0 } },
      { $inc: { reservedCount: -1, ...(redeem ? { usageCount: 1 } : {}) } },
      { session }
    );
    return;
  }
  if (!redeem) return;
  const releasedUsage = await CouponUsage.findOneAndUpdate(
    { payment: payment._id, status: "released" },
    { $set: { status: "redeemed" } },
    { new: true, session }
  );
  if (!releasedUsage) return;
  await Coupon.updateOne({ _id: payment.coupon }, { $inc: { usageCount: 1 } }, { session });
  await CouponUserLimit.updateOne(
    { coupon: payment.coupon, user: releasedUsage.user },
    { $inc: { usageCount: 1 } },
    { session }
  );
}

async function checkout(req, res) {
  const { itemType, itemId, couponCode, phone } = req.body;
  if (!["course", "careerTrack", "premium"].includes(itemType)) throw httpError(400, "Invalid itemType.");
  if (!req.user.email) throw httpError(400, "Your account must have an email address before checkout.");
  const product = await getProduct(itemType, itemId);
  if (await existingEnrollment(req.user._id, itemType, product.product)) {
    throw httpError(409, "You already have access to this item.");
  }
  if (product.isFree && itemType !== "premium") {
    const enrollment = itemType === "course"
      ? await Enrollment.findOneAndUpdate(
        { learner: req.user._id, course: product.itemId },
        { $setOnInsert: { learner: req.user._id, course: product.itemId, status: "active", enrolledAt: new Date() } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      )
      : await fulfillFreeTrack(req.user._id, product.product);
    return res.status(200).json({ enrolled: true, enrollment, message: "Enrollment complete." });
  }
  if (!/^[0-9+()\-\s]{8,20}$/.test(String(phone || ""))) throw httpError(400, "Enter a valid phone number for the payment gateway.");

  const tx = `SB${Date.now()}${crypto.randomBytes(5).toString("hex")}`.slice(0, 30);
  const pendingTimeoutMinutes = Number(process.env.PAYMENT_PENDING_TIMEOUT_MINUTES || 60);
  if (!Number.isInteger(pendingTimeoutMinutes) || pendingTimeoutMinutes < 1) {
    throw httpError(500, "Payment pending timeout must be a positive whole number of minutes.");
  }
  const checkoutExpiresAt = new Date(Date.now() + pendingTimeoutMinutes * 60000);
  const session = await mongoose.startSession();
  let payment;
  let coupon;
  let discountAmount = 0;
  let amount;
  try {
    await session.withTransaction(async () => {
      const couponResult = await couponDiscount({
        code: couponCode, itemType, product, userId: req.user._id, price: product.price, session,
      });
      coupon = couponResult.coupon;
      discountAmount = couponResult.discountAmount;
      amount = roundBdt(product.price - discountAmount);
      if (amount <= 0) {
        payment = await Payment.create([{
          user: req.user._id, itemType, itemId: product.itemId, itemName: product.itemName,
          amount: 0, coupon: coupon?._id || null, discountAmount, status: "pending", transactionId: tx, checkoutExpiresAt,
        }], { session }).then((docs) => docs[0]);
        await reserveCoupon(coupon, req.user._id, payment);
        payment.status = "success";
        payment.paidAt = new Date();
        await payment.save({ session });
        await fulfillPayment(payment, session);
        return;
      }

      payment = await Payment.create([{
        user: req.user._id, itemType, itemId: product.itemId, itemName: product.itemName,
        amount, coupon: coupon?._id || null, discountAmount, transactionId: tx, checkoutExpiresAt,
      }], { session }).then((docs) => docs[0]);
      await reserveCoupon(coupon, req.user._id, payment);
    });
  } finally {
    await session.endSession();
  }
  if (payment.status === "success") {
    return res.json({ enrolled: true, paymentId: payment._id, message: "Coupon covered the full price; access is active." });
  }

  const apiBase = process.env.API_BASE_URL;
  const clientUrl = process.env.CLIENT_URL;
  if (!apiBase || !clientUrl || !process.env.SSL_COMMERZ_STORE_ID || !process.env.SSL_COMMERZ_STORE_PASSWORD) {
    await updateFailure(payment, "Gateway is not configured.");
    throw httpError(503, "Payment gateway is not fully configured.");
  }
  const payload = {
    store_id: process.env.SSL_COMMERZ_STORE_ID,
    store_passwd: process.env.SSL_COMMERZ_STORE_PASSWORD,
    total_amount: amount.toFixed(2),
    currency: "BDT",
    tran_id: payment.transactionId,
    success_url: `${apiBase}/api/payments/callback/success`,
    fail_url: `${apiBase}/api/payments/callback/fail`,
    cancel_url: `${apiBase}/api/payments/callback/cancel`,
    ipn_url: `${apiBase}/api/payments/callback/ipn`,
    cus_name: req.user.name || req.user.email,
    cus_email: req.user.email,
    cus_add1: "Bangladesh",
    cus_city: "Dhaka",
    cus_postcode: "1200",
    cus_country: "Bangladesh",
    cus_phone: String(phone),
    product_name: product.itemName,
    product_category: itemType,
    product_profile: "non-physical-goods",
    shipping_method: "NO",
    num_of_item: 1,
  };
  try {
    const { data } = await axios.post(`${gatewayBase}/gwprocess/v4/api.php`, new URLSearchParams(payload), {
      timeout: 15000,
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    if (data.status !== "SUCCESS" || !data.GatewayPageURL) throw new Error(data.failedreason || "Gateway did not return a checkout URL.");
    return res.status(201).json({ paymentId: payment._id, transactionId: payment.transactionId, gatewayUrl: data.GatewayPageURL });
  } catch (error) {
    console.error("SSLCommerz checkout initialization failed:", error.message);
    await updateFailure(payment, "Gateway initialization failed.");
    throw httpError(502, "Could not initialize payment with SSLCommerz.");
  }
}

async function fulfillFreeTrack(userId, track) {
  const session = await mongoose.startSession();
  try {
    let enrollments = [];
    await session.withTransaction(async () => {
      const docs = await Enrollment.bulkWrite(track.courses.map((courseId) => ({
        updateOne: {
          filter: { learner: userId, course: courseId },
          update: { $setOnInsert: { learner: userId, course: courseId, careerTrack: track._id, status: "active" } },
          upsert: true,
        },
      })), { session });
      enrollments = await Enrollment.find({ learner: userId, course: { $in: track.courses } }).session(session);
    });
    return enrollments;
  } finally {
    await session.endSession();
  }
}

async function fulfillPayment(payment, session) {
  if (payment.itemType === "course") {
    await Enrollment.updateOne(
      { learner: payment.user, course: payment.itemId },
      { $setOnInsert: { learner: payment.user, course: payment.itemId, payment: payment._id, status: "active", enrolledAt: new Date() } },
      { upsert: true, session }
    );
  } else if (payment.itemType === "careerTrack") {
    const track = await CareerTrack.findById(payment.itemId).session(session);
    if (!track) throw httpError(409, "Purchased career track no longer exists.");
    await Enrollment.bulkWrite(track.courses.map((courseId) => ({
      updateOne: {
        filter: { learner: payment.user, course: courseId },
        update: { $setOnInsert: { learner: payment.user, course: courseId, careerTrack: track._id, payment: payment._id, status: "active", enrolledAt: new Date() } },
        upsert: true,
      },
    })), { session });
  } else if (payment.itemType === "premium") {
    const currentUser = await User.findById(payment.user).session(session);
    if (!currentUser) throw httpError(409, "Purchaser account no longer exists.");
    const now = new Date();
    const start = currentUser.subscriptionStatus === "active" && currentUser.subscriptionExpiresAt > now
      ? currentUser.subscriptionExpiresAt
      : now;
    const durationDays = Number(process.env.PREMIUM_DURATION_DAYS || 30);
    const expiresAt = new Date(start.getTime() + durationDays * 86400000);
    await Subscription.create([{
      user: payment.user, payment: payment._id, status: "active", startsAt: now, expiresAt,
    }], { session });
    currentUser.subscriptionStatus = "active";
    currentUser.subscriptionExpiresAt = expiresAt;
    await currentUser.save({ session });
  }
  await releaseCoupon(payment, session, true);
}

async function verifyGatewayPayment(payment, callbackData) {
  if (!callbackData.val_id) throw httpError(400, "SSLCommerz validation id is required.");
  const { data } = await axios.get(`${gatewayBase}/validator/api/validationserverAPI.php`, {
    params: {
      val_id: callbackData.val_id,
      store_id: process.env.SSL_COMMERZ_STORE_ID,
      store_passwd: process.env.SSL_COMMERZ_STORE_PASSWORD,
      format: "json",
    },
    timeout: 15000,
  });
  const validStatus = ["VALID", "VALIDATED"].includes(String(data.status).toUpperCase());
  const validTransaction = data.tran_id === payment.transactionId;
  const validAmount = Number(data.amount).toFixed(2) === Number(payment.amount).toFixed(2);
  const validCurrency = data.currency === "BDT";
  if (!validStatus || !validTransaction || !validAmount || !validCurrency) {
    throw httpError(400, "SSLCommerz payment could not be validated.");
  }
  return data;
}

async function finishSuccess(callbackData) {
  const payment = await Payment.findOne({ transactionId: callbackData.tran_id });
  if (!payment) throw httpError(404, "Payment transaction not found.");
  if (payment.status === "success") return payment;
  const validation = await verifyGatewayPayment(payment, callbackData);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $in: ["pending", "failed", "cancelled"] } },
        { $set: { status: "success", paidAt: new Date(), gatewayValidationId: callbackData.val_id, gatewayResponse: validation } },
        { new: true, session }
      );
      if (claimed) await fulfillPayment(claimed, session);
    });
  } finally {
    await session.endSession();
  }
  const finalized = await Payment.findById(payment._id);
  if (finalized.status !== "success") throw httpError(409, "Payment was already processed in another state.");
  return finalized;
}

async function updateFailure(payment, gatewayResponse, status = "failed") {
  if (!payment) return;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const updated = await Payment.findOneAndUpdate(
        { _id: payment._id, status: "pending" },
        { $set: { status, gatewayResponse: typeof gatewayResponse === "string" ? { message: gatewayResponse } : gatewayResponse } },
        { new: true, session }
      );
      if (updated) await releaseCoupon(updated, session, false);
    });
  } finally {
    await session.endSession();
  }
}

async function expirePendingPayments() {
  const expired = await Payment.find({
    status: "pending",
    checkoutExpiresAt: { $lte: new Date() },
  }).select("_id").limit(100);
  for (const payment of expired) {
    await updateFailure(payment, { message: "Checkout expired before payment was confirmed." }, "failed");
  }
  return expired.length;
}

function callbackRedirect(res, status, paymentId = "") {
  return res.redirect(`${process.env.CLIENT_URL}/payment/${status}${paymentId ? `?payment=${paymentId}` : ""}`);
}

async function successCallback(req, res) {
  try {
    const payment = await finishSuccess(req.body);
    callbackRedirect(res, "success", payment._id);
  } catch (error) {
    console.error("SSLCommerz success callback validation failed:", error.message);
    const payment = await Payment.findOne({ transactionId: req.body.tran_id });
    if (error.status === 400 && payment) await updateFailure(payment, { message: error.message }, "failed");
    callbackRedirect(res, error.status === 400 || error.status === 404 ? "failed" : "pending", payment?._id);
  }
}

async function failureCallback(req, res) {
  const payment = await Payment.findOne({ transactionId: req.body.tran_id });
  await updateFailure(payment, req.body, "failed");
  callbackRedirect(res, "failed", payment?._id);
}

async function cancelCallback(req, res) {
  const payment = await Payment.findOne({ transactionId: req.body.tran_id });
  await updateFailure(payment, req.body, "cancelled");
  callbackRedirect(res, "cancelled", payment?._id);
}

async function ipnCallback(req, res) {
  if (String(req.body.status).toUpperCase() === "VALID" || req.body.val_id) {
    await finishSuccess(req.body);
  }
  res.status(200).json({ received: true });
}

async function myEnrollments(req, res) {
  const enrollments = await Enrollment.find({ learner: req.user._id })
    .populate({ path: "course", select: "title description thumbnailUrl level price isFree status instructor" })
    .populate("careerTrack", "title")
    .sort({ enrolledAt: -1 });
  res.json({ enrollments });
}

async function myPayments(req, res) {
  const payments = await Payment.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ payments });
}

async function receipt(req, res) {
  const payment = await Payment.findOne({ _id: req.params.id, user: req.user._id });
  if (!payment) return res.status(404).json({ message: "Payment not found." });
  if (payment.status !== "success") return res.status(409).json({ message: "A receipt is available only for successful payments." });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="skillbridge-receipt-${payment.transactionId}.pdf"`);
  const pdf = new PDFDocument({ size: "A4", margin: 55 });
  pdf.pipe(res);
  pdf.fontSize(22).text("SkillBridge payment receipt");
  pdf.moveDown();
  pdf.fontSize(12).text(`Transaction: ${payment.transactionId}`);
  pdf.text(`Paid at: ${payment.paidAt?.toISOString() || payment.updatedAt.toISOString()}`);
  pdf.text(`Item: ${payment.itemName}`);
  pdf.text(`Payment status: ${payment.status}`);
  pdf.text(`Amount: BDT ${payment.amount.toFixed(2)}`);
  pdf.text(`Discount: BDT ${payment.discountAmount.toFixed(2)}`);
  pdf.text(`Total paid: BDT ${payment.amount.toFixed(2)}`);
  pdf.text("Currency: BDT");
  pdf.end();
}

module.exports = {
  pricing, validateCoupon, checkout, successCallback, failureCallback, cancelCallback, ipnCallback,
  myEnrollments, myPayments, receipt, expirePendingPayments,
};
