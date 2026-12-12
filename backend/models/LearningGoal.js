const mongoose = require('mongoose');

const GOAL_STATUSES = ['learning', 'learned'];

const learningGoalSchema = new mongoose.Schema(
  {
    learner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    skill: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Skill',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: GOAL_STATUSES,
      default: 'learning',
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes must be 500 characters or fewer'],
      default: '',
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    learnedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'learninggoals',
  }
);

learningGoalSchema.index({ learner: 1, skill: 1 }, { unique: true });

const LearningGoal =
  mongoose.models.LearningGoal || mongoose.model('LearningGoal', learningGoalSchema);

module.exports = LearningGoal;
module.exports.GOAL_STATUSES = GOAL_STATUSES;
