// ============================================================
// FILE: models/CVAnalysis.js
// PURPOSE: Store AI CV scan reports & score history in MongoDB
// ============================================================
// HOW IT WORKS:
// Every time a learner analyzes a CV (in English or Bangla) via the
// OpenAI API, we save a snapshot here. Keeping a separate document
// per scan lets us:
//   1. Track monthly scan usage (Free vs. Premium limit)
//   2. Display score history across CV versions (v1, v2, v3...)
//   3. Reload past reports without calling OpenAI again
// ============================================================

const mongoose = require('mongoose');

// --- Line-by-line improvement suggestion sub-schema ---
const lineSuggestionSchema = new mongoose.Schema(
  {
    lineNumber: {
      type: Number,
      default: null,
    },
    originalLine: {
      type: String,
      trim: true,
      default: '',
    },
    issue: {
      type: String,
      required: true,
      trim: true,
    },
    recommendation: {
      type: String,
      required: true,
      trim: true,
    },
    suggestedRewrite: {
      type: String,
      trim: true,
      default: '',
    },
    severity: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
    },
  },
  { _id: false }
);

// --- Suggested skill sub-schema (links to Skill Page via slug) ---
const suggestedSkillSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    skillId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Skill',
      default: null,
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
    },
    reason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);

const cvAnalysisSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: [true, 'Authenticated learner userId is required'],
      index: true,
    },
    cvId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CV',
      required: true,
      index: true,
    },
    cvName: {
      type: String,
      required: true,
      trim: true,
    },
    cvVersion: {
      type: Number,
      default: 1,
    },
    targetRole: {
      type: String,
      trim: true,
      default: '',
    },
    language: {
      type: String,
      enum: ['en', 'bn'],
      default: 'en',
    },
    overallScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    breakdown: {
      formatting: { type: Number, required: true, min: 0, max: 100 },
      clarity: { type: Number, required: true, min: 0, max: 100 },
      impact: { type: Number, required: true, min: 0, max: 100 },
      skills: { type: Number, required: true, min: 0, max: 100 },
      atsFriendliness: { type: Number, required: true, min: 0, max: 100 },
    },
    summary: {
      type: String,
      trim: true,
      default: '',
    },
    suggestions: {
      type: [lineSuggestionSchema],
      default: [],
    },
    suggestedSkills: {
      type: [suggestedSkillSchema],
      default: [],
    },
    planAtScan: {
      type: String,
      enum: ['free', 'premium'],
      default: 'free',
    },
    demo: {
      type: Boolean,
      default: false,
      index: true,
    },
    modelUsed: {
      type: String,
      trim: true,
      default: 'gpt-4o-mini',
    },
  },
  {
    timestamps: true,
    collection: 'cvanalyses',
  }
);

cvAnalysisSchema.index({ userId: 1, createdAt: -1 });

const CVAnalysis =
  mongoose.models.CVAnalysis || mongoose.model('CVAnalysis', cvAnalysisSchema);

module.exports = CVAnalysis;
