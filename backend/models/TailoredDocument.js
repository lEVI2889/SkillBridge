// ============================================================
// FILE: models/TailoredDocument.js
// PURPOSE: Store AI-generated job-tailored CV summaries,
//          rewritten bullet points, and cover letters in MongoDB
// ============================================================

const mongoose = require('mongoose');

const rewrittenBulletSchema = new mongoose.Schema(
  {
    originalBullet: {
      type: String,
      trim: true,
      default: '',
    },
    rewrittenBullet: {
      type: String,
      required: true,
      trim: true,
    },
    impactNote: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);

const tailoredDocumentSchema = new mongoose.Schema(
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
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobPost',
      required: true,
    },
    jobTitle: {
      type: String,
      required: true,
      trim: true,
    },
    companyName: {
      type: String,
      trim: true,
      default: '',
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    tailoredSummary: {
      type: String,
      required: true,
      trim: true,
    },
    rewrittenBullets: {
      type: [rewrittenBulletSchema],
      default: [],
    },
    coverLetter: {
      type: String,
      required: true,
      trim: true,
    },
    tone: {
      type: String,
      enum: ['professional', 'enthusiastic', 'concise'],
      default: 'professional',
    },
    language: {
      type: String,
      enum: ['en', 'bn'],
      default: 'en',
    },
    modelUsed: {
      type: String,
      trim: true,
      default: 'gpt-4o-mini',
    },
  },
  {
    timestamps: true,
    collection: 'tailoreddocuments',
  }
);

tailoredDocumentSchema.index({ userId: 1, updatedAt: -1 });

const TailoredDocument =
  mongoose.models.TailoredDocument ||
  mongoose.model('TailoredDocument', tailoredDocumentSchema);

module.exports = TailoredDocument;
