const mongoose = require('mongoose');

const couponUserLimitSchema = new mongoose.Schema(
  {
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    usageCount: { type: Number, min: 0, default: 0 },
    reservedCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true }
);

couponUserLimitSchema.index({ coupon: 1, user: 1 }, { unique: true });

module.exports =
  mongoose.models.CouponUserLimit || mongoose.model('CouponUserLimit', couponUserLimitSchema);
