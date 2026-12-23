const mongoose = require('mongoose');

const answerSchema = new mongoose.Schema(
  {
    questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    selectedIndex: { type: Number, min: 0, default: null },
    isCorrect: { type: Boolean, default: false },
  },
  { _id: false }
);

const assessmentAttemptSchema = new mongoose.Schema(
  {
    learner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true },
    attemptNumber: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['in_progress', 'submitted', 'expired'],
      default: 'in_progress',
      index: true,
    },
    startedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    durationMinutes: { type: Number, required: true, min: 1 },
    passScorePercent: { type: Number, required: true, min: 1, max: 100 },
    totalQuestions: { type: Number, required: true, min: 1 },
    correctCount: { type: Number, min: 0, default: 0 },
    scorePercent: { type: Number, min: 0, max: 100, default: 0 },
    passed: { type: Boolean, default: false },
    answers: { type: [answerSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'assessment_attempts',
  }
);

assessmentAttemptSchema.index({ learner: 1, course: 1, startedAt: -1 });
assessmentAttemptSchema.index({ learner: 1, assessment: 1, status: 1 });
assessmentAttemptSchema.index({ course: 1, passed: 1, scorePercent: -1 });

module.exports =
  mongoose.models.AssessmentAttempt ||
  mongoose.model('AssessmentAttempt', assessmentAttemptSchema);