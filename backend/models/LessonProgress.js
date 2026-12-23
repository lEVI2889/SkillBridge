const mongoose = require('mongoose');

const lessonNoteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 5000 },
    timestampSeconds: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true }
);

const lessonProgressSchema = new mongoose.Schema(
  {
    learner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    enrollment: { type: mongoose.Schema.Types.ObjectId, ref: 'Enrollment', default: null },
    lessonId: { type: mongoose.Schema.Types.ObjectId, required: true },
    completed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
    lastPositionSeconds: { type: Number, min: 0, default: 0 },
    notes: { type: [lessonNoteSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'lesson_progress',
  }
);

lessonProgressSchema.index({ learner: 1, course: 1, lessonId: 1 }, { unique: true });
lessonProgressSchema.index({ learner: 1, course: 1 });

module.exports =
  mongoose.models.LessonProgress || mongoose.model('LessonProgress', lessonProgressSchema);