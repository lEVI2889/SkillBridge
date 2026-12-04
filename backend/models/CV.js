const mongoose = require('mongoose');

const cvSkillSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  level: {
    type: String,
    enum: ['Beginner', 'Intermediate', 'Advanced'],
    default: 'Beginner',
  },
});

const cvSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: [true, 'Authenticated learner userId is required'],
      index: true,
    },
    fileName: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      required: true,
    },
    filePath: {
      type: String,
      required: true,
    },
    storedFileName: {
      type: String,
      required: true,
    },
    fileType: {
      type: String,
      enum: ['pdf', 'docx'],
      required: true,
    },
    fileSize: {
      type: Number,
    },
    extractedText: {
      type: String,
      default: '',
    },
    extractionStatus: {
      type: String,
      enum: ['extracted', 'empty', 'failed'],
      default: 'extracted',
    },
    extractionError: {
      type: String,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: false,
    },
    targetRole: {
      type: String,
      default: '',
      trim: true,
    },
    skills: [cvSkillSchema],
    version: {
      type: Number,
      default: 1,
    },
  },
  {
    timestamps: true,
    collection: 'cvs',
  }
);

const CV = mongoose.models.CV || mongoose.model('CV', cvSchema);

module.exports = CV;
