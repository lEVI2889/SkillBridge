const mongoose = require('mongoose');

const REVIEW_TARGET_TYPES = ['course', 'instructor', 'job'];

const ownerReplySchema = new mongoose.Schema(
  {
    body: {
      type: String,
      required: [true, 'Reply text is required'],
      trim: true,
      minlength: [2, 'Reply must be at least 2 characters'],
      maxlength: [1500, 'Reply must be 1500 characters or fewer'],
    },
    repliedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    repliedByName: {
      type: String,
      trim: true,
      default: '',
    },
    repliedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const reviewSchema = new mongoose.Schema(
  {
    targetType: {
      type: String,
      enum: REVIEW_TARGET_TYPES,
      required: [true, 'Review target type is required'],
      index: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Review target ID is required'],
      index: true,
    },
    reviewer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reviewer is required'],
      index: true,
    },
    reviewerName: {
      type: String,
      trim: true,
      default: '',
    },
    reviewerRole: {
      type: String,
      trim: true,
      default: '',
    },
    isDemo: {
      type: Boolean,
      default: false,
    },
    rating: {
      type: Number,
      required: [true, 'Rating is required'],
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
      validate: {
        validator: Number.isInteger,
        message: 'Rating must be a whole number between 1 and 5',
      },
    },
    title: {
      type: String,
      trim: true,
      maxlength: [140, 'Review headline must be 140 characters or fewer'],
      default: '',
    },
    comment: {
      type: String,
      required: [true, 'Review comment is required'],
      trim: true,
      minlength: [10, 'Review comment must be at least 10 characters'],
      maxlength: [2000, 'Review comment must be 2000 characters or fewer'],
    },
    ownerReply: {
      type: ownerReplySchema,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'reviews',
  }
);

reviewSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
reviewSchema.index({ targetType: 1, targetId: 1, reviewer: 1 }, { unique: true });

const Review = mongoose.models.Review || mongoose.model('Review', reviewSchema);

module.exports = Review;
module.exports.REVIEW_TARGET_TYPES = REVIEW_TARGET_TYPES;