const mongoose = require('mongoose');

const googleSyncSchema = new mongoose.Schema(
  {
    mentorEventId: { type: String, default: '' },
    mentorHtmlLink: { type: String, default: '' },
    learnerEventId: { type: String, default: '' },
    learnerHtmlLink: { type: String, default: '' },
    conferenceLink: { type: String, default: '' },
    syncStatus: {
      type: String,
      enum: ['none', 'synced', 'failed', 'deleted'],
      default: 'none',
    },
    lastSyncError: { type: String, default: '' },
    lastSyncedAt: { type: Date, default: null },
  },
  { _id: false }
);

const mentorshipSessionSchema = new mongoose.Schema(
  {
    mentorProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MentorProfile',
      required: true,
    },
    mentorUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    mentorName: { type: String, required: true, trim: true, maxlength: 100 },
    mentorEmail: { type: String, required: true, lowercase: true, trim: true },
    learnerUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    learnerName: { type: String, required: true, trim: true, maxlength: 100 },
    learnerEmail: { type: String, required: true, lowercase: true, trim: true },
    topic: { type: String, required: true, trim: true, maxlength: 140 },
    learnerNotes: { type: String, trim: true, maxlength: 1500, default: '' },
    mentorNotes: { type: String, trim: true, maxlength: 1500, default: '' },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    durationMinutes: { type: Number, required: true, min: 15, max: 180 },
    timezone: { type: String, required: true, trim: true, default: 'Asia/Dhaka' },
    mentorTimezone: { type: String, required: true, trim: true, default: 'Asia/Dhaka' },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'declined', 'cancelled', 'completed'],
      default: 'pending',
    },
    meetingUrl: { type: String, trim: true, maxlength: 500, default: '' },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: '' },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    confirmedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    rescheduledCount: { type: Number, default: 0 },
    googleCalendar: { type: googleSyncSchema, default: () => ({}) },
    icsUid: { type: String, required: true, unique: true, trim: true },
    icsSequence: { type: Number, default: 0 },
  },
  { timestamps: true }
);

mentorshipSessionSchema.index({ mentorUser: 1, startAt: 1, endAt: 1, status: 1 });
mentorshipSessionSchema.index({ learnerUser: 1, startAt: -1 });
mentorshipSessionSchema.index({ mentorProfile: 1, startAt: 1, status: 1 });

module.exports =
  mongoose.models.MentorshipSession || mongoose.model('MentorshipSession', mentorshipSessionSchema);