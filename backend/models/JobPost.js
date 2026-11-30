const mongoose = require('mongoose');

const JOB_TYPES = ['full-time', 'part-time', 'internship', 'contract', 'remote'];
const JOB_STATUSES = ['open', 'closed'];

const jobPostSchema = new mongoose.Schema(
  {
    recruiter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recruiter reference is required'],
      index: true,
    },
    recruiterName: {
      type: String,
      trim: true,
      default: '',
    },
    title: {
      type: String,
      required: [true, 'Job title is required'],
      trim: true,
      maxlength: [150, 'Job title must be 150 characters or fewer'],
    },
    description: {
      type: String,
      required: [true, 'Job description is required'],
      trim: true,
      maxlength: [5000, 'Job description must be 5000 characters or fewer'],
    },
    salaryMin: {
      type: Number,
      required: [true, 'Minimum salary (BDT) is required'],
      min: [0, 'Minimum salary cannot be negative'],
    },
    salaryMax: {
      type: Number,
      required: [true, 'Maximum salary (BDT) is required'],
      min: [0, 'Maximum salary cannot be negative'],
      validate: {
        validator: function validateSalaryOrder(value) {
          return this.salaryMin == null || value >= this.salaryMin;
        },
        message: 'Maximum salary must be greater than or equal to minimum salary',
      },
    },
    currency: {
      type: String,
      default: 'BDT',
      immutable: true,
    },
    location: {
      type: String,
      required: [true, 'Location is required'],
      trim: true,
      maxlength: [150, 'Location must be 150 characters or fewer'],
    },
    jobType: {
      type: String,
      required: [true, 'Job type is required'],
      enum: {
        values: JOB_TYPES,
        message: `Job type must be one of: ${JOB_TYPES.join(', ')}`,
      },
    },
    deadline: {
      type: Date,
      required: [true, 'Application deadline is required'],
    },
    requiredSkills: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Skill',
      },
    ],
    niceToHaveSkills: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Skill',
      },
    ],
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'open',
      index: true,
    },
    source: {
      type: String,
      enum: ['recruiter', 'adzuna'],
      default: 'recruiter',
    },
    closedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'jobposts',
  }
);

const JobPost = mongoose.models.JobPost || mongoose.model('JobPost', jobPostSchema);

module.exports = JobPost;
module.exports.JOB_TYPES = JOB_TYPES;
module.exports.JOB_STATUSES = JOB_STATUSES;
