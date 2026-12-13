const mongoose = require("mongoose");
const { isBdtAmount } = require("../utils/money");

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    itemType: { type: String, enum: ["course", "track", "premium"], required: true },
    item: { type: mongoose.Schema.Types.ObjectId, default: null },
    itemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    itemName: { type: String, required: true, trim: true },
    originalAmount: { type: Number, required: true, min: 0, default: 0 },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isBdtAmount, message: "Payment amount must use BDT with at most two decimal places." },
    },
    currency: { type: String, enum: ["BDT"], default: "BDT" },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", default: null },
    couponCode: { type: String, trim: true, uppercase: true, default: "" },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isBdtAmount, message: "Discount must use BDT with at most two decimal places." },
    },
    status: {
      type: String,
      enum: ["pending", "paid", "failed", "cancelled", "expired", "refunded"],
      default: "pending",
      index: true,
    },
    provider: { type: String, enum: ["sslcommerz", "aamarpay", "mock"], required: true, default: "mock" },
    tranId: { type: String, required: true },
    valId: { type: String, default: "" },
    bankTranId: { type: String, default: "" },
    paymentMethod: { type: String, default: "" },
    gatewayValidationId: { type: String, default: "" },
    gatewayResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    checkoutExpiresAt: { type: Date, default: null, index: true },
    paidAt: { type: Date, default: null },
    receiptNumber: { type: String, unique: true, sparse: true },
  },
  { timestamps: true }
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ tranId: 1 }, { unique: true });
paymentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
