const mongoose = require('mongoose');
const { isBdtAmount } = require('../utils/money');

const couponSchema = new mongoose.Schema(
  {
    scope: { type: String, enum: ['instructor', 'platform'], default: 'instructor', index: true },
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 32,
    },
    discountType: { type: String, enum: ['percent', 'fixed'], required: true },
    discountValue: { type: Number, required: true, min: 0.01 },
    expiresAt: { type: Date, required: true },
    startsAt: { type: Date, default: () => new Date(0) },
    minPurchase: { type: Number, min: 0, default: 0 },
    applicablePlans: { type: [{ type: String, enum: ['monthly', 'yearly'] }], default: [] },
    maxUses: { type: Number, min: 1, default: null },
    // Kept for existing callers/data; new coupon APIs expose maxUses.
    usageLimit: { type: Number, min: 1, default: null },
    usageCount: { type: Number, min: 0, default: 0 },
    everUsed: { type: Boolean, default: false },
    reservedCount: { type: Number, min: 0, default: 0 },
    perUserLimit: { type: Number, min: 1, default: 1 },
    applicableCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
    applicableTracks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'CareerTrack' }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

couponSchema.index({ code: 1 }, { unique: true });
couponSchema.index({ instructor: 1, createdAt: -1 });
couponSchema.pre('validate', function validateDiscount(next) {
  if (this.scope === 'instructor' && !this.instructor) {
    this.invalidate('instructor', 'Instructor coupons require an instructor owner.');
  }
  if (this.scope === 'instructor' && !this.createdBy) this.createdBy = this.instructor;
  if (this.scope === 'platform') {
    this.instructor = null;
    if (this.applicableCourses?.length || this.applicableTracks?.length) {
      this.invalidate('applicableCourses', 'Platform coupons cannot be scoped to instructor items.');
    }
  }
  if (this.maxUses == null && this.usageLimit != null) this.maxUses = this.usageLimit;
  if (this.usageLimit == null && this.maxUses != null) this.usageLimit = this.maxUses;
  if (this.discountType === 'percent' && this.discountValue > 100) {
    this.invalidate('discountValue', 'Percentage discounts cannot exceed 100.');
  }
  if (this.discountType === 'fixed' && !isBdtAmount(this.discountValue)) {
    this.invalidate('discountValue', 'Fixed discounts must use BDT with at most two decimal places.');
  }
  next();
});

module.exports = mongoose.models.Coupon || mongoose.model('Coupon', couponSchema);
