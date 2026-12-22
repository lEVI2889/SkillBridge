const mongoose = require('mongoose');

const verifiedSkillSchema = new mongoose.Schema(
  {
    skill: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Skill',
      default: null,
    },
    name: { type: String, trim: true, maxlength: 80, default: '' },
    slug: { type: String, trim: true, lowercase: true, default: '' },
    normalizedName: { type: String, trim: true, lowercase: true, default: '' },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null,
    },
    certificate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Certificate',
      default: null,
    },
    assessmentScore: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    scorePercent: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, default: '' },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: {
      type: String,
      enum: ['learner', 'instructor', 'recruiter', 'admin'],
      required: true,
    },
    subscriptionStatus: {
      type: String,
      enum: ['inactive', 'active', 'expired'],
      default: 'inactive',
    },
    subscriptionExpiresAt: { type: Date, default: null },
    // Tier A (Member 4): shareable public profile & verified skills
    publicSlug: { type: String, trim: true, lowercase: true, maxlength: 80 },
    headline: { type: String, trim: true, maxlength: 160, default: '' },
    bio: { type: String, trim: true, maxlength: 1000, default: '' },
    isProfilePublic: { type: Boolean, default: false },
    verifiedSkills: {
      type: [verifiedSkillSchema],
      default: [],
    },
  },
  { timestamps: true }
);

userSchema.index(
  { publicSlug: 1 },
  { unique: true, partialFilterExpression: { publicSlug: { $type: 'string' } } }
);
userSchema.index({ 'verifiedSkills.normalizedName': 1 });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);