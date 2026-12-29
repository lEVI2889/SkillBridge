// ============================================================
// FILE: models/MockInterview.js
// PURPOSE: Store AI Mock Interview sessions, tailored questions,
//          learner answers, AI grading, model answers & history
// ============================================================

const mongoose = require('mongoose');

const DIFFICULTY_LEVELS = ['junior', 'mid', 'senior'];
const QUESTION_CATEGORIES = ['technical', 'behavioral', 'skill-gap', 'project'];
const READINESS_LEVELS = ['needs_practice', 'almost_ready', 'interview_ready'];

const interviewQuestionSchema = new mongoose.Schema(
  {
    questionNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    category: {
      type: String,
      enum: QUESTION_CATEGORIES,
      default: 'technical',
    },
    focusSkill: {
      type: String,
      trim: true,
      default: '',
    },
    questionText: {
      type: String,
      required: true,
      trim: true,
    },
    userAnswer: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: '',
    },
    score: {
      type: Number,
      min: 0,
      max: 10,
      default: null,
    },
    feedback: {
      type: String,
      trim: true,
      default: '',
    },
    strengths: {
      type: [String],
      default: [],
    },
    improvements: {
      type: [String],
      default: [],
    },
    modelAnswer: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);

const mockInterviewSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: [true, 'Authenticated learner userId is required'],
      index: true,
    },
    cvId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CV',
      default: null,
    },
    cvName: {
      type: String,
      trim: true,
      default: '',
    },
    cvVersion: {
      type: Number,
      default: 1,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobPost',
      default: null,
    },
    jobTitle: {
      type: String,
      required: [true, 'Target job title is required'],
      trim: true,
      maxlength: 160,
    },
    companyName: {
      type: String,
      trim: true,
      default: '',
    },
    difficulty: {
      type: String,
      enum: DIFFICULTY_LEVELS,
      default: 'junior',
    },
    language: {
      type: String,
      enum: ['en', 'bn'],
      default: 'en',
    },
    status: {
      type: String,
      enum: ['in_progress', 'completed'],
      default: 'in_progress',
      index: true,
    },
    questions: {
      type: [interviewQuestionSchema],
      default: [],
    },
    missingSkillsTested: {
      type: [String],
      default: [],
    },
    overallScore: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    overallSummary: {
      type: String,
      trim: true,
      default: '',
    },
    readinessLevel: {
      type: String,
      enum: ['', ...READINESS_LEVELS],
      default: '',
    },
    modelUsed: {
      type: String,
      trim: true,
      default: 'gpt-4o-mini',
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'mockinterviews',
  }
);

mockInterviewSchema.index({ userId: 1, createdAt: -1 });

const MockInterview =
  mongoose.models.MockInterview || mongoose.model('MockInterview', mockInterviewSchema);

module.exports = MockInterview;
module.exports.DIFFICULTY_LEVELS = DIFFICULTY_LEVELS;
module.exports.QUESTION_CATEGORIES = QUESTION_CATEGORIES;
module.exports.READINESS_LEVELS = READINESS_LEVELS;
