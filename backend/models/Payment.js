const mongoose = require('mongoose');
const { isBdtAmount } = require('../utils/money');

const bundleCourseSnapshotSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    title: { type: String, trim: true, default: '' },
    price: { type: Number, min: 0, default: 0 },
    isFree: { type: Boolean, default: false },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    itemType: { type: String, enum: ['course', 'careerTrack', 'premium'], required: true },
    itemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    itemName: { type: String, required: true, trim: true },
    // Immutable checkout-time snapshot of bundled course order and original unit price
    bundleCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
    bundleCourseSnapshots: { type: [bundleCourseSnapshotSchema], default: [] },
    unitPrice: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isBdtAmount,
        message: 'Unit price must use BDT with at most two decimal places.',
      },
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: isBdtAmount,
        message: 'Payment amount must use BDT with at most two decimal places.',
      },
    },
    currency: { type: String, enum: ['BDT'], default: 'BDT' },
    coupon: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', default: null },
    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: isBdtAmount,
        message: 'Discount must use BDT with at most two decimal places.',
      },
    },
    status: {
      type: String,
      enum: ['pending', 'success', 'failed', 'cancelled', 'refunded'],
      default: 'pending',
      index: true,
    },
    demo: { type: Boolean, default: false, index: true },
    provider: {
      type: String,
      enum: ['stripe', 'sslcommerz', 'mock', 'free'],
      default: 'stripe',
      index: true,
    },
    stripeSessionId: { type: String, trim: true, default: '' },
    stripePaymentIntentId: { type: String, trim: true, default: '' },
    chargedAmount: { type: Number, default: null, min: 0 },
    chargeCurrency: { type: String, trim: true, lowercase: true, default: '' },
    exchangeRate: { type: Number, default: null, min: 0 },
    subscriptionPlan: {
      type: String,
      enum: ['monthly', 'yearly', null],
      default: null,
    },
    transactionId: { type: String, required: true, unique: true },
    gatewayInitState: {
      type: String,
      enum: ['local_only', 'init_attempted', 'initialized', 'unknown'],
      default: 'unknown',
      index: true,
    },
    gatewayInitAttemptedAt: { type: Date, default: null },
    gatewaySessionInitialized: { type: Boolean, default: false },
    gatewayValidationId: { type: String, default: '' },
    gatewayResponse: { type: mongoose.Schema.Types.Mixed, default: {} },
    checkoutExpiresAt: { type: Date, default: null, index: true },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
