const mongoose = require('../../../node_modules/mongoose');

const employmentOutcomeSchema = new mongoose.Schema(
  {
    learner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: ['interviewed', 'hired'], required: true },
    interviewedAt: { type: Date, required: true },
    hiredAt: { type: Date, default: null },
    outcomeDate: { type: Date, required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'employment_outcomes' }
);

employmentOutcomeSchema.index({ learner: 1, course: 1 }, { unique: true });
employmentOutcomeSchema.index({ course: 1, outcomeDate: -1 });

module.exports =
  mongoose.models.EmploymentOutcome ||
  mongoose.model('EmploymentOutcome', employmentOutcomeSchema);
