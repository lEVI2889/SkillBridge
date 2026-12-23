const CVAnalysis = require('../../../models/CVAnalysis');
const Enrollment = require('../../../models/Enrollment');
const Review = require('../../../models/Review');
const Skill = require('../../../models/Skill');
const JobPost = require('../../../models/JobPost');
const { computeSkillGap } = require('../../../services/skillGapService');
const DemoHiringOutcome = require('../models/DemoHiringOutcome');
const EmploymentOutcome = require('../models/EmploymentOutcome');

function scopedDemoFilter(scope) {
  if (scope === 'demo') return { demo: true };
  if (scope === 'real') return { demo: { $ne: true } };
  return {};
}

async function getLearnerMissingSkills(learnerId) {
  const report = await computeSkillGap(learnerId);
  return {
    source: 'real',
    skills: Array.isArray(report?.gaps) ? report.gaps : [],
    summary: report?.summary || null,
  };
}

async function getLearnerSuggestedSkills(learnerId) {
  const scans = await CVAnalysis.find({ userId: String(learnerId) })
    .sort({ createdAt: -1 })
    .select('suggestedSkills')
    .lean();
  return {
    source: 'real',
    skills: [...new Map(
      scans.flatMap((scan) =>
        (scan.suggestedSkills || []).map((skill) => [
          String(skill.skillId || skill.slug || skill.name),
          skill,
        ])
      )
    ).values()],
  };
}

async function getCvScans(learnerId, options = {}) {
  const filter = {
    ...(learnerId ? { userId: String(learnerId) } : {}),
    ...scopedDemoFilter(options.scope),
  };
  if (options.from) filter.createdAt = { $gte: new Date(options.from) };
  if (options.to) {
    filter.createdAt = {
      ...(filter.createdAt || {}),
      $lte: new Date(options.to),
    };
  }
  const scans = await CVAnalysis.find(filter)
    .sort({ createdAt: -1 })
    .select('userId cvId cvName cvVersion createdAt overallScore targetRole suggestedSkills demo')
    .lean();
  return { source: 'real', scans };
}

async function getHiringOutcomes(learnerId, courseId = null, options = {}) {
  const scope = options.scope || 'all';
  const from = options.from ? new Date(options.from) : null;
  const to = options.to ? new Date(options.to) : null;
  const baseFilter = {
    ...(learnerId ? { learner: learnerId } : {}),
    ...(courseId
      ? { course: Array.isArray(courseId) ? { $in: courseId } : courseId }
      : {}),
  };
  const dateFilter = {};
  if (from || to) {
    dateFilter.outcomeDate = {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    };
  }
  const [real, demo] = await Promise.all([
    scope === 'demo'
      ? []
      : EmploymentOutcome.find({ ...baseFilter, ...dateFilter })
          .select('learner course status outcomeDate')
          .lean(),
    scope === 'real'
      ? []
      : DemoHiringOutcome.find({ ...baseFilter, ...dateFilter, demo: true })
          .select('learner course status outcomeDate')
          .lean(),
  ]);
  return {
    source: real.length && demo.length ? 'mixed' : demo.length ? 'demo' : 'real',
    outcomes: [
      ...real.map((item) => ({ ...item, source: 'real' })),
      ...demo.map((item) => ({ ...item, source: 'demo' })),
    ],
  };
}

async function getCourseProgress(learnerId, courseId) {
  const enrollment = await Enrollment.findOne({
    learner: learnerId,
    course: courseId,
  }).select('progressPercent status completedAt').lean();
  if (!enrollment) return { source: 'real', progressPercent: 0, status: null };
  const progressPercent =
    enrollment.status === 'completed'
      ? 100
      : Math.max(0, Math.min(100, Number(enrollment.progressPercent || 0)));
  return {
    source: 'real',
    progressPercent,
    status: enrollment.status,
    completedAt: enrollment.completedAt || null,
  };
}

async function getCourseRating(courseId) {
  const [summary] = await Review.aggregate([
    { $match: { targetType: 'course', targetId: courseId } },
    {
      $group: {
        _id: null,
        averageRating: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);
  return {
    source: 'real',
    averageRating: summary ? Math.round(summary.averageRating * 10) / 10 : null,
    count: summary?.count || 0,
  };
}

async function getSkillsByName(names = []) {
  const cleanNames = [...new Set(names.map((name) => String(name).trim()).filter(Boolean))];
  if (!cleanNames.length) return { source: 'real', skills: [] };
  const escaped = cleanNames.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = escaped.map((name) => new RegExp(`^${name}$`, 'i'));
  const skills = await Skill.find({
    $or: [{ name: { $in: regex } }, { aliases: { $in: regex } }],
  }).select('_id name slug aliases category').lean();
  return { source: 'real', skills };
}

async function getOpenJobsSkills() {
  const jobs = await JobPost.find({ status: 'open' })
    .select('requiredSkills niceToHaveSkills title')
    .populate('requiredSkills', '_id name slug category')
    .populate('niceToHaveSkills', '_id name slug category')
    .lean();
  return { source: 'real', jobs };
}

function integrationStatus() {
  return [
    'skillGap=REAL',
    'cvAnalysis=REAL',
    'courseRating=REAL',
    'courseProgress=REAL',
    'skills=REAL',
    'jobs=REAL',
    'hiringOutcomes=REAL+DEMO',
  ].join(', ');
}

module.exports = {
  getLearnerMissingSkills,
  getLearnerSuggestedSkills,
  getCvScans,
  getHiringOutcomes,
  getCourseProgress,
  getCourseRating,
  getSkillsByName,
  getOpenJobsSkills,
  integrationStatus,
};
