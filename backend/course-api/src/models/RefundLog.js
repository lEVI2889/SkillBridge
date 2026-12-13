const mongoose = require("mongoose");

const refundLogSchema = new mongoose.Schema({
  payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", required: true, index: true },
  admin: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  reason: { type: String, required: true, trim: true, maxlength: 2000 },
  refundedAt: { type: Date, default: Date.now },
}, { timestamps: true });

refundLogSchema.index({ payment: 1, admin: 1 });

module.exports = mongoose.models.RefundLog || mongoose.model("RefundLog", refundLogSchema);
