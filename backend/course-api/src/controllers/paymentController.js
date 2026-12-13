const PDFDocument = require("pdfkit");
const crypto = require("crypto");
const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Enrollment = require("../models/Enrollment");
const Payment = require("../models/Payment");
const Subscription = require("../models/Subscription");
const { isBdtAmount } = require("../utils/money");
const { calculateOrder } = require("../services/pricing");
const { getProviderName, providerRedirect } = require("../services/paymentProvider");
const { finalizePayment } = require("../services/finalizePayment");
const mockProvider = require("../services/mockProvider");
const sslcommerz = require("../services/sslcommerz");
const aamarpay = require("../services/aamarpay");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function validateCoupon(req, res) {
  const order = await calculateOrder({
    user: req.user,
    itemType: req.body.itemType,
    itemId: req.body.itemId,
    couponCode: req.body.code,
  });
  res.json({
    success: true,
    valid: true,
    itemName: order.itemName,
    originalAmount: order.originalAmount,
    discountAmount: order.discountAmount,
    amount: order.finalAmount,
    finalAmount: order.finalAmount,
    ownedCourseWarning: order.ownedCourseWarning,
    ownedCourseIds: order.ownedCourseIds,
    currency: "BDT",
  });
}

async function pricing(req, res) {
  const premiumPrice = Number(process.env.PREMIUM_MONTHLY_BDT || process.env.PREMIUM_MONTHLY_PRICE_BDT);
  if (!isBdtAmount(premiumPrice) || premiumPrice <= 0) {
    return res.status(503).json({ success: false, message: "Premium subscription price is not configured." });
  }
  res.json({
    premiumMonthlyPrice: premiumPrice,
    premiumYearlyPrice: Number(process.env.PREMIUM_YEARLY_BDT),
    currency: "BDT",
    provider: getProviderName(),
  });
}

async function freeEnrollment(req, res) {
  const course = await Course.findOne({ _id: req.params.courseId, status: "published", isFree: true });
  if (!course) throw httpError(404, "Published free course not found.");
  const enrollment = await Enrollment.findOneAndUpdate(
    { learner: req.user._id, course: course._id },
    { $setOnInsert: { learner: req.user._id, course: course._id, source: "free", status: "active", enrolledAt: new Date() } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  res.status(200).json({ success: true, enrollment, message: "Enrollment complete." });
}

async function initiate(req, res) {
  if (!req.user.email) throw httpError(400, "Your account must have an email address before checkout.");
  const { itemType, itemId, couponCode, plan = "monthly", phone = "" } = req.body;
  const order = await calculateOrder({ user: req.user, itemType, itemId, couponCode, plan });
  const provider = getProviderName();
  const tranId = `SB${crypto.randomUUID().replace(/-/g, "")}`.slice(0, 32);

  const payment = await Payment.create({
    user: req.user._id,
    itemType,
    item: order.item?._id || null,
    itemId: order.item?._id || null,
    itemName: order.itemName,
    originalAmount: order.originalAmount,
    discountAmount: order.discountAmount,
    coupon: order.coupon?._id || null,
    couponCode: order.coupon?.code || "",
    amount: order.finalAmount,
    currency: "BDT",
    status: "pending",
    provider,
    tranId,
    gatewayResponse: { plan: itemType === "premium" ? plan : undefined },
  });

  if (order.finalAmount === 0) {
    await finalizePayment({
      paymentId: payment._id,
      paymentMethod: "coupon",
      gatewayResponse: { provider: "coupon", status: "VALID", plan: itemType === "premium" ? plan : undefined },
    });
    return res.status(200).json({ success: true, enrolled: true, paid: true, tranId, paymentId: payment._id, gatewayUrl: null });
  }

  const selectedProvider = provider === "sslcommerz" ? sslcommerz : provider === "aamarpay" ? aamarpay : mockProvider;
  try {
    const initiated = await selectedProvider.initiate(payment, order, {
      name: req.user.name || req.user.email,
      email: req.user.email,
      phone: String(phone),
    });
    return res.status(201).json({ success: true, gatewayUrl: initiated.gatewayUrl, tranId });
  } catch (error) {
    await Payment.findByIdAndUpdate(payment._id, { $set: { status: "failed", gatewayResponse: { message: error.message } } });
    throw error;
  }
}

async function findPaymentByTranId(tranId) {
  if (!tranId) throw httpError(400, "tranId is required.");
  return Payment.findOne({ tranId });
}

async function markVerificationFailure(payment, message, gatewayResponse) {
  if (!payment) return;
  await Payment.findOneAndUpdate(
    { _id: payment._id, status: "pending" },
    { $set: { status: "failed", gatewayResponse: gatewayResponse || { message } } }
  );
}

async function successCallback(req, res) {
  const callback = { ...req.query, ...req.body };
  const tranId = callback.tranId || callback.tran_id || callback.request_id;
  const payment = await findPaymentByTranId(tranId);
  if (!payment) return res.redirect(providerRedirect("failed", tranId || "unknown"));
  if (payment.status === "paid") return res.redirect(providerRedirect("success", payment.tranId));

  try {
    const provider = payment.provider === "sslcommerz" ? sslcommerz : payment.provider === "aamarpay" ? aamarpay : mockProvider;
    const verification = await provider.verify(payment, callback);
    await finalizePayment({
      paymentId: payment._id,
      paymentMethod: verification.payment_method || verification.method || callback.method || "",
      valId: callback.val_id || verification.val_id || "",
      bankTranId: callback.bank_tran_id || verification.bank_tran_id || "",
      gatewayResponse: verification,
    });
    return res.redirect(providerRedirect("success", payment.tranId));
  } catch (error) {
    await markVerificationFailure(payment, error.message, { message: error.message, callback });
    console.error("Payment verification failed:", error.message);
    return res.redirect(providerRedirect("failed", payment.tranId));
  }
}

async function failCallback(req, res) {
  const callback = { ...req.query, ...req.body };
  const tranId = callback.tranId || callback.tran_id || callback.request_id;
  const payment = await findPaymentByTranId(tranId);
  if (payment) await markVerificationFailure(payment, "Payment failed at the gateway.", callback);
  return res.redirect(providerRedirect("failed", tranId || "unknown"));
}

async function cancelCallback(req, res) {
  const callback = { ...req.query, ...req.body };
  const tranId = callback.tranId || callback.tran_id || callback.request_id;
  const payment = await findPaymentByTranId(tranId);
  if (payment) await Payment.findOneAndUpdate({ _id: payment._id, status: "pending" }, { $set: { status: "cancelled", gatewayResponse: callback } });
  return res.redirect(providerRedirect("cancelled", tranId || "unknown"));
}

async function ipnCallback(req, res) {
  return successCallback(req, res);
}

async function paymentStatus(req, res) {
  const payment = await Payment.findOne({ tranId: req.params.tranId, user: req.user._id });
  if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });
  res.json({ success: true, payment: { tranId: payment.tranId, status: payment.status, amount: payment.amount, currency: payment.currency, itemName: payment.itemName, receiptNumber: payment.receiptNumber } });
}

async function expirePendingPayments() {
  const cutoff = new Date(Date.now() - 30 * 60 * 1000);
  const result = await Payment.updateMany(
    { status: "pending", createdAt: { $lte: cutoff } },
    { $set: { status: "expired", gatewayResponse: { message: "Pending payment expired after 30 minutes." } } }
  );
  return result.modifiedCount;
}

async function myEnrollments(req, res) {
  const enrollments = await Enrollment.find({ learner: req.user._id })
    .populate({ path: "course", select: "title description thumbnailUrl level price isFree status instructor" })
    .populate("track", "title")
    .sort({ enrolledAt: -1 });
  const search = String(req.query.search || "").trim().toLowerCase();
  const filtered = search ? enrollments.filter((entry) => entry.course?.title?.toLowerCase().includes(search)) : enrollments;
  res.json({ success: true, enrollments: filtered });
}

async function myPayments(req, res) {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10)));
  const filter = { user: req.user._id };
  if (["pending", "paid", "failed", "cancelled", "expired", "refunded"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.search) filter.tranId = { $regex: String(req.query.search).trim(), $options: "i" };
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) {
      const end = new Date(req.query.to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  const [payments, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Payment.countDocuments(filter),
  ]);
  res.json({ success: true, payments, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

function canDownloadReceipt(status) {
  return status === "paid" || status === "refunded";
}

async function getReceiptDetails(payment) {
  let itemTitle = payment.itemName || "N/A";
  const itemId = payment.item || payment.itemId;
  if (payment.itemType === "course" && itemId) {
    const course = await Course.findById(itemId).select("title").lean();
    itemTitle = course?.title || itemTitle;
  } else if (payment.itemType === "track" && itemId) {
    const track = await CareerTrack.findById(itemId).select("title").lean();
    itemTitle = track?.title || itemTitle;
  } else if (payment.itemType === "premium") {
    const subscription = await Subscription.findOne({ payment: payment._id }).select("plan").lean();
    const plan = subscription?.plan || payment.gatewayResponse?.plan;
    if (plan) itemTitle = `SkillBridge Premium (${plan})`;
  }

  const date = payment.paidAt || payment.createdAt;
  const parsedDate = date ? new Date(date) : null;
  const dateLabel = parsedDate && Number.isFinite(parsedDate.getTime()) ? parsedDate.toLocaleString() : "N/A";
  const amount = Number(payment.amount);
  const originalAmount = Number(payment.originalAmount ?? payment.amount);
  const discountAmount = Number(payment.discountAmount ?? 0);
  const formatAmount = (value) => Number.isFinite(value) ? value.toFixed(2) : "0.00";
  const user = payment.user && typeof payment.user === "object" && payment.user._id ? payment.user : null;
  return {
    receiptNumber: payment.receiptNumber || "N/A",
    date: dateLabel,
    learnerName: user?.name || "N/A",
    learnerEmail: user?.email || "N/A",
    itemTitle,
    originalAmount: formatAmount(originalAmount),
    couponCode: payment.couponCode || "None",
    discountAmount: formatAmount(discountAmount),
    total: formatAmount(amount),
    paymentMethod: payment.paymentMethod || "N/A",
    tranId: payment.tranId || payment.transactionId || "N/A",
    status: payment.status === "refunded" ? "REFUNDED" : "PAID",
  };
}

async function receiptView(req, res) {
  const payment = await Payment.findById(req.params.id).populate("user", "name email");
  if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });
  const ownerId = payment.user?._id || payment.user;
  if (req.user.role !== "admin" && String(ownerId) !== String(req.user._id)) {
    return res.status(403).json({ success: false, message: "You can only view your own receipt." });
  }
  if (!canDownloadReceipt(payment.status)) return res.status(409).json({ success: false, message: "Only paid or refunded payments have receipts." });
  const details = await getReceiptDetails(payment);
  res.json({
    success: true,
    receipt: {
      receiptNumber: details.receiptNumber,
      date: details.date,
      learner: { name: details.learnerName, email: details.learnerEmail },
      itemTitle: details.itemTitle,
      itemType: payment.itemType,
      originalAmount: details.originalAmount,
      couponCode: details.couponCode,
      discountAmount: details.discountAmount,
      total: details.total,
      paymentMethod: details.paymentMethod,
      tranId: details.tranId,
      status: details.status,
    },
  });
}

async function receipt(req, res) {
  const payment = await Payment.findById(req.params.id).populate("user", "name email");
  if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });
  const ownerId = payment.user?._id || payment.user;
  if (req.user.role !== "admin" && String(ownerId) !== String(req.user._id)) {
    return res.status(403).json({ success: false, message: "You can only download your own receipt." });
  }
  if (!canDownloadReceipt(payment.status)) return res.status(409).json({ success: false, message: "Only paid or refunded payments have receipts." });
  const details = await getReceiptDetails(payment);

  res.setHeader("Content-Type", "application/pdf");
  const filenameReceipt = details.receiptNumber === "N/A" ? payment._id : details.receiptNumber;
  res.setHeader("Content-Disposition", `attachment; filename="skillbridge-receipt-${filenameReceipt}.pdf"`);
  const pdf = new PDFDocument({ size: "A4", margin: 55 });
  pdf.pipe(res);
  const row = (label, value, y) => pdf.fontSize(11).fillColor("#1f2937").text(`${label}: ${value}`, 55, y, { width: 485, lineBreak: false, ellipsis: true });
  pdf.fontSize(22).fillColor("#111827").text("SkillBridge", 55, 55);
  pdf.fontSize(12).fillColor("#4b5563").text("Payment Receipt", 55, 84);
  pdf.moveTo(55, 110).lineTo(540, 110).strokeColor("#d1d5db").stroke();
  row("Receipt number", details.receiptNumber, 128);
  row("Date", details.date, 150);
  row("Learner", details.learnerName, 184);
  row("Email", details.learnerEmail, 206);
  row("Item", details.itemTitle, 240);
  pdf.moveTo(55, 270).lineTo(540, 270).strokeColor("#d1d5db").stroke();
  pdf.fontSize(13).fillColor("#111827").text("Price breakdown (BDT)", 55, 288);
  row("Original price", details.originalAmount, 316);
  row("Coupon", details.couponCode, 338);
  row("Discount", details.discountAmount, 360);
  row("Total", details.total, 382);
  pdf.moveTo(55, 414).lineTo(540, 414).strokeColor("#d1d5db").stroke();
  row("Payment method", details.paymentMethod, 434);
  row("Transaction ID", details.tranId, 456);
  pdf.fontSize(16).fillColor(details.status === "REFUNDED" ? "#b91c1c" : "#047857").text(details.status, 55, 495);
  pdf.end();
}

module.exports = {
  pricing,
  validateCoupon,
  freeEnrollment,
  initiate,
  paymentStatus,
  successCallback,
  failCallback,
  cancelCallback,
  ipnCallback,
  myEnrollments,
  myPayments,
  receipt,
  receiptView,
  expirePendingPayments,
};
