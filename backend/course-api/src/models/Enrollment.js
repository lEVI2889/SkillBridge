const mongoose = require("mongoose");

const enrollmentSchema = new mongoose.Schema(
  {
    learner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    track: { type: mongoose.Schema.Types.ObjectId, ref: "CareerTrack", default: null },
    source: { type: String, enum: ["free", "purchase", "track", "premium"], default: "purchase" },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
    status: { type: String, enum: ["active", "completed", "refunded", "revoked", "cancelled"], default: "active", index: true },
    enrolledAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
    progressPercent: { type: Number, min: 0, max: 100, default: 0 },
  },
  { timestamps: true }
);

enrollmentSchema.index({ learner: 1, course: 1 }, { unique: true });
enrollmentSchema.index({ learner: 1, status: 1, enrolledAt: -1 });
enrollmentSchema.index({ course: 1, status: 1 });

module.exports = mongoose.models.Enrollment || mongoose.model("Enrollment", enrollmentSchema);
