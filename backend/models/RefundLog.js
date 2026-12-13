const mongoose = require('mongoose');

const refundLogSchema = new mongoose.Schema(
  {
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      index: true,
    },
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: [500, 'Refund reason must be 500 characters or fewer'],
    },
    refundedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'refundlogs',
  }
);

module.exports = mongoose.models.RefundLog || mongoose.model('RefundLog', refundLogSchema);
