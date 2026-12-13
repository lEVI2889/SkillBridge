const mongoose = require("mongoose");
const { isBdtAmount } = require("../utils/money");

const attachmentSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true },
    url: { type: String, trim: true },
    publicId: { type: String, trim: true, default: null },
    size: { type: Number, min: 0, default: 0 },
    mimeType: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const lessonSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 160 },
    type: { type: String, enum: ["video", "text", "attachments"] },
    videoUrl: { type: String, trim: true },
    videoPublicId: { type: String, trim: true, default: null },
    textContent: { type: String, maxlength: 50000 },
    attachments: { type: [attachmentSchema], default: [] },
    durationMinutes: { type: Number, min: 0, default: 0 },
    order: { type: Number, required: true, min: 0 },
    isPreview: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const sectionSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 160 },
    order: { type: Number, required: true, min: 0 },
    lessons: { type: [lessonSchema], default: [] },
  },
  { timestamps: true }
);

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: 180, default: "" },
    description: { type: String, trim: true, maxlength: 10000, default: "" },
    level: { type: String, enum: ["beginner", "intermediate", "advanced", "all-levels"], default: "beginner" },
    skills: [{ type: mongoose.Schema.Types.ObjectId, ref: "Skill", default: [] }],
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    thumbnail: {
      url: { type: String, trim: true, default: "" },
      publicId: { type: String, trim: true, default: null },
    },
    thumbnailUrl: { type: String, trim: true, default: "" },
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: isBdtAmount, message: "Course price must use BDT with at most two decimal places." },
    },
    isFree: { type: Boolean, required: true, default: false },
    sections: { type: [sectionSchema], default: [] },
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

courseSchema.index({ status: 1, publishedAt: -1 });
courseSchema.index({ instructor: 1, status: 1, updatedAt: -1 });
courseSchema.index({ skills: 1, status: 1 });
courseSchema.pre("validate", function validatePrice(next) {
  if (this.isFree && this.price !== 0) this.invalidate("price", "Free courses must have a price of 0 BDT.");
  if (!this.isFree && this.price <= 0) this.invalidate("price", "Paid courses must have a positive BDT price.");
  next();
});

module.exports = mongoose.models.Course || mongoose.model("Course", courseSchema);
