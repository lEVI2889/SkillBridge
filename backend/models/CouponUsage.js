const mongoose = require('mongoose');

const couponUsageSchema = new mongoose.Schema(
  {
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', required: true },
    status: {
      type: String,
      enum: ['reserved', 'redeemed', 'released'],
      default: 'reserved',
      index: true,
    },
  },
  { timestamps: true }
);

couponUsageSchema.index({ coupon: 1, user: 1, payment: 1 }, { unique: true });
couponUsageSchema.index({ coupon: 1, user: 1, status: 1 });

module.exports = mongoose.models.CouponUsage || mongoose.model('CouponUsage', couponUsageSchema);
