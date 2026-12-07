const mongoose = require('mongoose');

const JOB_TYPES = ['full-time', 'part-time', 'internship', 'contract', 'remote'];
const JOB_STATUSES = ['open', 'closed'];

function isAdzunaContext(ctx) {
  if (ctx && typeof ctx.getUpdate === 'function') {
    const u = ctx.getUpdate() || {};
    const q = typeof ctx.getQuery === 'function' ? ctx.getQuery() || {} : {};
    const src = u.source || u.$set?.source || u.$setOnInsert?.source || q.source;
    return src === 'adzuna';
  }
  return Boolean(ctx && ctx.source === 'adzuna');
}

const jobPostSchema = new mongoose.Schema(
  {
    recruiter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      required: [
        function requireRecruiterOwner() {
          return !isAdzunaContext(this);
        },
        'Recruiter reference is required',
      ],
      index: true,
    },
    recruiterName: {
      type: String,
      trim: true,
      default: '',
    },
    companyName: {
      type: String,
      trim: true,
      maxlength: [150, 'Company name must be 150 characters or fewer'],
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
      default: '',
      required: [
        function requireDescription() {
          return !isAdzunaContext(this);
        },
        'Job description is required',
      ],
      trim: true,
      maxlength: [5000, 'Job description must be 5000 characters or fewer'],
    },
    salaryMin: {
      type: Number,
      default: null,
      required: [
        function requireSalaryMin() {
          return !isAdzunaContext(this);
        },
        'Minimum salary (BDT) is required',
      ],
      min: [0, 'Minimum salary cannot be negative'],
    },
    salaryMax: {
      type: Number,
      default: null,
      required: [
        function requireSalaryMax() {
          return !isAdzunaContext(this);
        },
        'Maximum salary (BDT) is required',
      ],
      min: [0, 'Maximum salary cannot be negative'],
      validate: {
        validator: function validateSalaryOrder(value) {
          if (value == null) return true;
          if (typeof this.getUpdate === 'function') {
            const u = this.getUpdate() || {};
            const minVal = u.salaryMin !== undefined ? u.salaryMin : u.$set?.salaryMin;
            return minVal == null || value >= minVal;
          }
          return this.salaryMin == null || value >= this.salaryMin;
        },
        message: 'Maximum salary must be greater than or equal to minimum salary',
      },
    },
    currency: {
      type: String,
      default: 'BDT',
      trim: true,
    },
    salaryIsPredicted: {
      type: Boolean,
      default: false,
    },
    location: {
      type: String,
      default: '',
      required: [
        function requireLocation() {
          return !isAdzunaContext(this);
        },
        'Location is required',
      ],
      trim: true,
      maxlength: [150, 'Location must be 150 characters or fewer'],
    },
    jobType: {
      type: String,
      default: null,
      required: [
        function requireJobType() {
          return !isAdzunaContext(this);
        },
        'Job type is required',
      ],
      validate: {
        validator: function validateJobType(value) {
          if (value == null) return isAdzunaContext(this);
          return JOB_TYPES.includes(value);
        },
        message: `Job type must be one of: ${JOB_TYPES.join(', ')}`,
      },
    },
    deadline: {
      type: Date,
      default: null,
      required: [
        function requireDeadline() {
          return !isAdzunaContext(this);
        },
        'Application deadline is required',
      ],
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
      index: true,
    },
    externalId: {
      type: String,
      trim: true,
    },
    externalUrl: {
      type: String,
      trim: true,
      default: null,
    },
    externalMarket: {
      type: String,
      trim: true,
      lowercase: true,
      default: null,
    },
    marketLabel: {
      type: String,
      trim: true,
      default: '',
    },
    providerCreatedAt: {
      type: Date,
      default: null,
    },
    importedAt: {
      type: Date,
      default: null,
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

// Database-enforced deduplication for imported provider listings while leaving recruiter posts unindexed
jobPostSchema.index(
  { source: 1, externalMarket: 1, externalId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalId: { $type: 'string' } },
  }
);

const JobPost = mongoose.models.JobPost || mongoose.model('JobPost', jobPostSchema);

module.exports = JobPost;
module.exports.JOB_TYPES = JOB_TYPES;
module.exports.JOB_STATUSES = JOB_STATUSES;
