const mongoose = require("mongoose");

// Separate subscription ledger; successful premium payments also sync the shared User fields.
const subscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", required: true, unique: true },
    plan: { type: String, enum: ["monthly", "yearly"], required: true, default: "monthly" },
    status: { type: String, enum: ["active", "expired", "cancelled"], default: "active", index: true },
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

subscriptionSchema.index({ user: 1, status: 1, expiresAt: -1 });

module.exports = mongoose.models.Subscription || mongoose.model("Subscription", subscriptionSchema);
