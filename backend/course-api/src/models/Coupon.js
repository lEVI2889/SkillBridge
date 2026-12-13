const mongoose = require("mongoose");
const { isBdtAmount } = require("../utils/money");

const couponSchema = new mongoose.Schema(
  {
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true, minlength: 3, maxlength: 32 },
    discountType: { type: String, enum: ["percent", "fixed"], required: true },
    discountValue: { type: Number, required: true, min: 0 },
    startsAt: { type: Date, default: null },
    minPurchase: { type: Number, min: 0, default: 0 },
    expiresAt: { type: Date, required: true },
    usageLimit: { type: Number, min: 1, default: null },
    usageCount: { type: Number, min: 0, default: 0 },
    reservedCount: { type: Number, min: 0, default: 0 },
    perUserLimit: { type: Number, min: 1, default: 1 },
    applicableCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
    applicableTracks: [{ type: mongoose.Schema.Types.ObjectId, ref: "CareerTrack" }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

couponSchema.index({ code: 1 }, { unique: true });
couponSchema.index({ instructor: 1, createdAt: -1 });
couponSchema.pre("validate", function validateDiscount(next) {
  if (this.discountType === "percent" && this.discountValue > 100) {
    this.invalidate("discountValue", "Percentage discounts cannot exceed 100.");
  }
  if (this.discountType === "fixed" && !isBdtAmount(this.discountValue)) {
    this.invalidate("discountValue", "Fixed discounts must use BDT with at most two decimal places.");
  }
  next();
});

module.exports = mongoose.models.Coupon || mongoose.model("Coupon", couponSchema);
