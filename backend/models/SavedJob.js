const mongoose = require('mongoose');

const savedJobSchema = new mongoose.Schema(
  {
    learner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    job: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobPost',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
    collection: 'savedjobs',
  }
);

savedJobSchema.index({ learner: 1, job: 1 }, { unique: true });

module.exports = mongoose.models.SavedJob || mongoose.model('SavedJob', savedJobSchema);
