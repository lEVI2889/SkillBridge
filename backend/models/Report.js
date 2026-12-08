const mongoose = require('mongoose');

const REPORT_TARGET_TYPES = ['course', 'job', 'review', 'forum_post'];

const REPORT_CATEGORIES = [
  'spam',
  'harassment',
  'misinformation',
  'inappropriate_content',
  'fraud_or_scam',
  'copyright',
  'other',
];

const REPORT_STATUSES = ['open', 'under_review', 'resolved', 'dismissed'];

const evidenceItemSchema = new mongoose.Schema(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, trim: true, default: '' },
    format: { type: String, trim: true, default: '' },
    bytes: { type: Number, min: 0, default: 0 },
  },
  { _id: false }
);

const reportSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: REPORT_TARGET_TYPES,
      required: [true, 'Report target type is required'],
      index: true,
    },
    targetId: {
      type: String,
      required: [true, 'Report target ID is required'],
      trim: true,
      index: true,
    },
    targetSnapshot: {
      title: { type: String, trim: true, default: '' },
      subtitle: { type: String, trim: true, default: '' },
      authorName: { type: String, trim: true, default: '' },
      source: { type: String, trim: true, default: '' },
    },
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter is required'],
      index: true,
    },
    reporterName: {
      type: String,
      trim: true,
      default: '',
    },
    reporterRole: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      enum: REPORT_CATEGORIES,
      required: [true, 'Report category is required'],
      index: true,
    },
    description: {
      type: String,
      required: [true, 'Report description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [2000, 'Description must be 2000 characters or fewer'],
    },
    evidence: {
      type: [evidenceItemSchema],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= 4,
        message: 'A report can include up to 4 evidence screenshots.',
      },
    },
    status: {
      type: String,
      enum: REPORT_STATUSES,
      default: 'open',
      index: true,
    },
    adminNote: {
      type: String,
      trim: true,
      maxlength: [1000, 'Admin note must be 1000 characters or fewer'],
      default: '',
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'reports',
  }
);

reportSchema.index({ targetType: 1, targetId: 1, status: 1, createdAt: -1 });
reportSchema.index(
  { targetType: 1, targetId: 1, reporter: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['open', 'under_review'] } },
  }
);

const Report = mongoose.models.Report || mongoose.model('Report', reportSchema);

module.exports = Report;
module.exports.REPORT_TARGET_TYPES = REPORT_TARGET_TYPES;
module.exports.REPORT_CATEGORIES = REPORT_CATEGORIES;
module.exports.REPORT_STATUSES = REPORT_STATUSES;