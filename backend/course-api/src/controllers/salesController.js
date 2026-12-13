const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Payment = require("../models/Payment");

async function instructorSales(req, res) {
  const ownedCourses = await Course.find({ instructor: req.user._id }).select("_id");
  const ownedTracks = await CareerTrack.find({ instructor: req.user._id }).select("_id");
  const courseIds = ownedCourses.map((course) => course._id);
  const trackIds = ownedTracks.map((track) => track._id);

  const allFilter = {
    status: "paid",
    $or: [{ itemType: "course", item: { $in: courseIds } }, { itemType: "track", item: { $in: trackIds } }],
  };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [paid, month, couponCount] = await Promise.all([
    Payment.find(allFilter).select("amount paidAt couponCode coupon"),
    Payment.countDocuments({ ...allFilter, paidAt: { $gte: monthStart } }),
    Payment.countDocuments({ ...allFilter, coupon: { $ne: null } }),
  ]);
  const totalSales = paid.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const monthPayments = await Payment.find({ ...allFilter, paidAt: { $gte: monthStart } }).select("amount");
  const monthSales = monthPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10)));
  const filter = { ...allFilter };
  if (["paid", "refunded", "failed", "cancelled", "expired", "pending"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.from || req.query.to) {
    filter.createdAt = {};
    if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) { const end = new Date(req.query.to); end.setHours(23, 59, 59, 999); filter.createdAt.$lte = end; }
  }
  const [payments, total] = await Promise.all([
    Payment.find(filter).populate("user", "name email").sort({ paidAt: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Payment.countDocuments(filter),
  ]);

  res.json({
    success: true,
    summary: { totalSales, thisMonth: monthSales, numberOfOrders: paid.length, couponDiscountedOrders: couponCount },
    sales: payments,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

module.exports = { instructorSales };
