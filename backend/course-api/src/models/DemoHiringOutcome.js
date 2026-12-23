const mongoose = require('../../../node_modules/mongoose');

const demoHiringOutcomeSchema = new mongoose.Schema(
  {
    demo: { type: Boolean, default: true, immutable: true },
    learner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: ['interviewed', 'hired'], required: true },
    outcomeDate: { type: Date, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'demo_hiring_outcomes' }
);

demoHiringOutcomeSchema.index({ learner: 1, course: 1, status: 1 });

module.exports =
  mongoose.models.DemoHiringOutcome ||
  mongoose.model('DemoHiringOutcome', demoHiringOutcomeSchema);
