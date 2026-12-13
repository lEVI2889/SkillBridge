const mongoose = require("mongoose");
const { isBdtAmount } = require("../utils/money");

const careerTrackSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, required: true, trim: true, maxlength: 10000 },
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    courses: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true }],
    thumbnail: {
      url: { type: String, trim: true, default: "" },
      publicId: { type: String, trim: true, default: null },
    },
    thumbnailUrl: { type: String, trim: true, default: "" },
    targetRole: { type: String, trim: true, maxlength: 160, default: "" },
    bundlePrice: { type: Number, min: 0, default: null },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isBdtAmount, message: "Track price must use BDT with at most two decimal places." },
    },
    isFree: { type: Boolean, default: false, required: true },
    status: {
      type: String,
      enum: ["draft", "pending_approval", "published", "rejected", "archived"],
      default: "draft",
      index: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 1000, default: "" },
    submittedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

careerTrackSchema.index({ instructor: 1, status: 1, updatedAt: -1 });
careerTrackSchema.index({ status: 1, updatedAt: -1 });
careerTrackSchema.pre("validate", function validateTrack(next) {
  if (new Set(this.courses.map(String)).size !== this.courses.length) {
    this.invalidate("courses", "A career track cannot contain duplicate courses.");
  }
  if (this.isFree && this.price !== 0) this.invalidate("price", "Free tracks must have a price of 0 BDT.");
  if (!this.isFree && this.price <= 0) this.invalidate("price", "Paid tracks must have a positive BDT price.");
  next();
});

module.exports = mongoose.models.CareerTrack || mongoose.model("CareerTrack", careerTrackSchema);
