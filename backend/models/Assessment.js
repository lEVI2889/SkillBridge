const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  prompt: { type: String, required: true, trim: true, maxlength: 1000 },
  options: { type: [String], required: true, default: [] },
  correctIndex: { type: Number, required: true, min: 0 },
  explanation: { type: String, trim: true, maxlength: 1000, default: '' },
});

questionSchema.pre('validate', function validateQuestion(next) {
  if (Array.isArray(this.options)) {
    this.options = this.options.map((opt) => String(opt || '').trim()).filter(Boolean);
  }
  if (!Array.isArray(this.options) || this.options.length < 2 || this.options.length > 6) {
    this.invalidate('options', 'Each question must have between 2 and 6 non-empty options.');
  } else if (
    !Number.isInteger(this.correctIndex) ||
    this.correctIndex < 0 ||
    this.correctIndex >= this.options.length
  ) {
    this.invalidate('correctIndex', 'correctIndex must match a valid option index.');
  }
  next();
});

const assessmentSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, unique: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    durationMinutes: { type: Number, required: true, min: 1, max: 180, default: 15 },
    passScorePercent: { type: Number, required: true, min: 1, max: 100, default: 70 },
    maxAttempts: { type: Number, min: 1, max: 20, default: null },
    isPublished: { type: Boolean, default: false },
    questions: { type: [questionSchema], default: [] },
  },
  {
    timestamps: true,
    collection: 'assessments',
  }
);

assessmentSchema.pre('validate', function validatePublished(next) {
  if (this.isPublished && (!Array.isArray(this.questions) || this.questions.length === 0)) {
    this.invalidate('questions', 'A published assessment must include at least one question.');
  }
  next();
});

module.exports = mongoose.models.Assessment || mongoose.model('Assessment', assessmentSchema);