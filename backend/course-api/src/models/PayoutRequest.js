const mongoose = require('../../../node_modules/mongoose');

const payoutHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { _id: false }
);

const payoutRequestSchema = new mongoose.Schema(
  {
    instructor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ['bKash', 'Nagad', 'Bank'], required: true },
    accountDetails: { type: String, required: true, trim: true, maxlength: 500 },
    note: { type: String, trim: true, maxlength: 1000, default: '' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled', 'paid'],
      default: 'pending',
      index: true,
    },
    demo: { type: Boolean, default: false, index: true },
    adminNote: { type: String, trim: true, maxlength: 1000, default: '' },
    requestedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    paidAt: { type: Date, default: null },
    payoutReference: { type: String, trim: true, maxlength: 200, default: '' },
    history: { type: [payoutHistorySchema], default: [] },
  },
  { timestamps: true }
);

payoutRequestSchema.index({ instructor: 1, status: 1 });
payoutRequestSchema.index(
  { instructor: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
  }
);

module.exports =
  mongoose.models.PayoutRequest ||
  mongoose.model('PayoutRequest', payoutRequestSchema);
