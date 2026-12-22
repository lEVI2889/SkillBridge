const mongoose = require('mongoose');

const awardedSkillSchema = new mongoose.Schema(
  {
    skill: { type: mongoose.Schema.Types.ObjectId, ref: 'Skill', default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, trim: true, lowercase: true },
    normalizedName: { type: String, required: true, trim: true, lowercase: true },
  },
  { _id: false }
);

const certificateSchema = new mongoose.Schema(
  {
    certificateCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    learner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    assessment: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true },
    attempt: { type: mongoose.Schema.Types.ObjectId, ref: 'AssessmentAttempt', required: true },
    learnerName: { type: String, required: true, trim: true, maxlength: 160 },
    learnerEmail: { type: String, trim: true, default: '' },
    courseTitle: { type: String, required: true, trim: true, maxlength: 180 },
    courseLevel: { type: String, trim: true, default: '' },
    instructorName: { type: String, trim: true, default: '' },
    skillsAwarded: { type: [awardedSkillSchema], default: [] },
    scorePercent: { type: Number, required: true, min: 0, max: 100 },
    passScorePercent: { type: Number, required: true, min: 1, max: 100 },
    issuedAt: { type: Date, required: true, default: Date.now },
  },
  {
    timestamps: true,
    collection: 'certificates',
  }
);

certificateSchema.index({ learner: 1, course: 1 }, { unique: true });
certificateSchema.index({ course: 1, issuedAt: -1 });

module.exports = mongoose.models.Certificate || mongoose.model('Certificate', certificateSchema);