const mongoose = require('mongoose');

const timeWindowSchema = new mongoose.Schema(
  {
    startTime: { type: String, required: true, trim: true }, // HH:mm
    endTime: { type: String, required: true, trim: true },   // HH:mm
  },
  { _id: false }
);

const weeklyAvailabilitySchema = new mongoose.Schema(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 }, // 0 = Sun ... 6 = Sat
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const dateOverrideSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, trim: true }, // YYYY-MM-DD
    isUnavailable: { type: Boolean, default: true },
    reason: { type: String, trim: true, maxlength: 120, default: '' },
    windows: { type: [timeWindowSchema], default: [] },
  },
  { _id: false }
);

const mentorProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 160 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 90 },
    headline: { type: String, trim: true, maxlength: 160, default: '' },
    bio: { type: String, trim: true, maxlength: 1500, default: '' },
    expertise: { type: [String], default: [] },
    normalizedExpertise: { type: [String], default: [] },
    languages: { type: [String], default: ['English'] },
    timezone: { type: String, required: true, trim: true, default: 'Asia/Dhaka' },
    sessionDurations: { type: [Number], default: [30, 60] },
    bufferMinutes: { type: Number, min: 0, max: 120, default: 10 },
    minNoticeHours: { type: Number, min: 0, max: 168, default: 2 },
    maxDaysAhead: { type: Number, min: 1, max: 90, default: 30 },
    autoConfirm: { type: Boolean, default: false },
    meetingLink: { type: String, trim: true, maxlength: 300, default: '' },
    hourlyRateBdt: { type: Number, min: 0, default: 0 },
    isActive: { type: Boolean, default: true },
    weeklyAvailability: { type: [weeklyAvailabilitySchema], default: [] },
    dateOverrides: { type: [dateOverrideSchema], default: [] },
  },
  { timestamps: true }
);

mentorProfileSchema.index({ isActive: 1, normalizedExpertise: 1 });

module.exports = mongoose.models.MentorProfile || mongoose.model('MentorProfile', mentorProfileSchema);