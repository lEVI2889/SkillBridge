const Payment = require("../models/Payment");
const User = require("../models/User");
const Enrollment = require("../models/Enrollment");
const Subscription = require("../models/Subscription");
const Coupon = require("../models/Coupon");
const RefundLog = require("../models/RefundLog");

function redactGatewayResponse(value) {
  if (!value || typeof value !== "object") return value;
  const secretKeys = /secret|password|passwd|signature|key|token|store_pass/i;
  const copy = Array.isArray(value) ? [] : {};
  for (const [key, nested] of Object.entries(value)) {
    copy[key] = secretKeys.test(key) ? "[REDACTED]" : typeof nested === "object" ? redactGatewayResponse(nested) : nested;
  }
  return copy;
}

async function listPayments(req, res) {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10)));
  const filter = {};
  if (["pending", "paid", "failed", "cancelled", "expired", "refunded"].includes(req.query.status)) filter.status = req.query.status;
  if (["sslcommerz", "aamarpay", "mock"].includes(req.query.provider)) filter.provider = req.query.provider;
  if (req.query.search) {
    const regex = { $regex: String(req.query.search).trim(), $options: "i" };
    const matchingUsers = await User.find({ $or: [{ email: regex }, { name: regex }] }).select("_id");
    filter.$or = [{ tranId: regex }, { receiptNumber: regex }, { user: { $in: matchingUsers.map((user) => user._id) } }];
  }
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) { const end = new Date(req.query.to); end.setHours(23, 59, 59, 999); filter.createdAt.$lte = end; }
  }
  const [payments, total] = await Promise.all([
    Payment.find(filter).populate("user", "name email").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Payment.countDocuments(filter),
  ]);
  res.json({ success: true, payments: payments.map((payment) => ({ ...payment.toObject(), gatewayResponse: redactGatewayResponse(payment.gatewayResponse) })), pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
}

async function refund(req, res) {
  const reason = String(req.body.reason || "").trim();
  if (!reason) return res.status(400).json({ success: false, message: "A refund reason is required." });
  const payment = await Payment.findById(req.params.id);
  if (!payment) return res.status(404).json({ success: false, message: "Payment not found." });
  if (payment.status === "refunded") {
    const existing = await RefundLog.findOne({ payment: payment._id }).sort({ refundedAt: -1 });
    return res.status(200).json({ success: true, alreadyRefunded: true, payment, refund: existing });
  }
  if (payment.status !== "paid") return res.status(409).json({ success: false, message: "Only paid payments can be manually refunded." });

  payment.status = "refunded";
  payment.gatewayResponse = { ...(payment.gatewayResponse || {}), manualRefund: { reason, refundedBy: req.user._id, refundedAt: new Date() } };
  await payment.save();
  await Enrollment.updateMany({ payment: payment._id }, { $set: { status: "revoked" } });
  if (payment.itemType === "premium") {
    await Subscription.updateMany({ payment: payment._id, status: "active" }, { $set: { status: "expired", expiresAt: new Date() } });
  }
  if (payment.coupon) {
    await Coupon.updateOne({ _id: payment.coupon, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
  }
  const refund = await RefundLog.create({ payment: payment._id, admin: req.user._id, reason });
  res.json({ success: true, payment, refund, warning: "Manual refund record only; no money was sent back through the gateway." });
}

module.exports = { listPayments, refund };
