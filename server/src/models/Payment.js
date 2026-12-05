const mongoose = require("mongoose");
const { isBdtAmount } = require("../utils/money");

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    itemType: { type: String, enum: ["course", "careerTrack", "premium"], required: true },
    itemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    itemName: { type: String, required: true, trim: true },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isBdtAmount, message: "Payment amount must use BDT with at most two decimal places." },
    },
    currency: { type: String, enum: ["BDT"], default: "BDT" },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", default: null },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: isBdtAmount, message: "Discount must use BDT with at most two decimal places." },
    },
    status: {
      type: String,
      enum: ["pending", "success", "failed", "cancelled"],
      default: "pending",
      index: true,
    },
    transactionId: { type: String, required: true, unique: true },
    gatewayValidationId: { type: String, default: "" },
    gatewayResponse: { type: mongoose.Schema.Types.Mixed, default: null },
    checkoutExpiresAt: { type: Date, default: null, index: true },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
