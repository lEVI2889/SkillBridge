const mongoose = require('mongoose');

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
  },
  { timestamps: true }
);

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
