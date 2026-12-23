// ============================================================
// FILE: models/HiringPipeline.js
// PURPOSE: Store recruiter candidate shortlists, interview invites,
//          candidate privacy consent (accept/decline), and outcomes
// ============================================================

const mongoose = require('mongoose');

const PIPELINE_STAGES = ['shortlisted', 'invited', 'interviewed', 'hired', 'rejected'];
const CANDIDATE_RESPONSES = ['none', 'pending', 'accepted', 'declined'];

const hiringPipelineSchema = new mongoose.Schema(
  {
    recruiter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    recruiterName: {
      type: String,
      trim: true,
      default: '',
    },
    companyName: {
      type: String,
      trim: true,
      default: '',
    },
    candidate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobPost',
      default: null,
    },
    jobTitle: {
      type: String,
      trim: true,
      default: '',
    },
    stage: {
      type: String,
      enum: PIPELINE_STAGES,
      default: 'shortlisted',
      index: true,
    },
    matchPercentageAtShortlist: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    inviteMessage: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    interviewScheduledAt: {
      type: Date,
      default: null,
    },
    invitedAt: {
      type: Date,
      default: null,
    },
    candidateResponse: {
      type: String,
      enum: CANDIDATE_RESPONSES,
      default: 'none',
    },
    respondedAt: {
      type: Date,
      default: null,
    },
    outcomeNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    outcomeRecordedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'hiringpipelines',
  }
);

hiringPipelineSchema.index({ recruiter: 1, candidate: 1, job: 1 }, { unique: true });

const HiringPipeline =
  mongoose.models.HiringPipeline || mongoose.model('HiringPipeline', hiringPipelineSchema);

module.exports = HiringPipeline;
module.exports.PIPELINE_STAGES = PIPELINE_STAGES;
module.exports.CANDIDATE_RESPONSES = CANDIDATE_RESPONSES;
