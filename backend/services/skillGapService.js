const JobPost = require('../models/JobPost');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');
const Course = require('../models/Course');
const Review = require('../models/Review');
const LearningGoal = require('../models/LearningGoal');
const { readDB } = require('../modules/discussions/store/jsonStore');
const { resolveLearnerSkills, computeJobMatch } = require('./jobMatcher');

const SKILL_FIELDS = '_id name slug category';

function buildOpenJobsFilter(now = new Date()) {
  return {
    $or: [
      { source: { $ne: 'adzuna' }, status: 'open' },
      {
        source: 'adzuna',
        status: 'open',
        $or: [{ deadline: null }, { deadline: { $gt: now } }],
      },
    ],
  };
}

function toFiniteNonNegative(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function isBangladeshBdtJob(job) {
  const currency = String(job?.currency || '').trim().toUpperCase();
  if (currency === 'BDT') return true;
  if (!currency && job?.source !== 'adzuna') return true;
  return false;
}

/**
 * Aggregate Bangladesh BDT salary statistics strictly from BDT-denominated jobs.
 * Excludes foreign-currency Adzuna listings (e.g. GBP/USD) to keep local averages accurate.
 */
function computeBangladeshSalaryStats(jobs) {
  let sampleCount = 0;
  let sumMin = 0;
  let sumMax = 0;
  let overallMin = Infinity;
  let overallMax = -Infinity;

  for (const job of jobs || []) {
    if (!isBangladeshBdtJob(job)) continue;
    const jobMin = toFiniteNonNegative(job.salaryMin);
    const jobMax = toFiniteNonNegative(job.salaryMax);
    if (jobMin === null && jobMax === null) continue;

    const effectiveMin = jobMin !== null ? jobMin : jobMax;
    const effectiveMax = jobMax !== null ? jobMax : jobMin;

    sampleCount += 1;
    sumMin += effectiveMin;
    sumMax += effectiveMax;
    if (effectiveMin < overallMin) overallMin = effectiveMin;
    if (effectiveMax > overallMax) overallMax = effectiveMax;
  }

  if (sampleCount === 0) {
    return {
      currency: 'BDT',
      avgMin: null,
      avgMax: null,
      minSalary: null,
      maxSalary: null,
      sampleCount: 0,
    };
  }

  return {
    currency: 'BDT',
    avgMin: Math.round(sumMin / sampleCount),
    avgMax: Math.round(sumMax / sampleCount),
    minSalary: overallMin,
    maxSalary: overallMax,
    sampleCount,
  };
}

/**
 * Read related forum threads for a skill from the discussions JSON store.
 */
function findRelatedDiscussions(skillId, catalogSkills = [], limit = 6) {
  const targetId = String(skillId || '');
  if (!targetId) return [];

  try {
    const db = readDB(catalogSkills);
    const threads = Array.isArray(db?.threads) ? db.threads : [];

    const matching = threads.filter((thread) => {
      if (String(thread.skillId || '') === targetId) return true;
      return (thread.skillTags || []).map(String).includes(targetId);
    });

    matching.sort((a, b) => {
      const voteDiff = (b.upvoteCount || 0) - (a.upvoteCount || 0);
      if (voteDiff !== 0) return voteDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return matching.slice(0, limit).map((thread) => ({
      _id: thread._id,
      title: thread.title,
      category: thread.category,
      authorName: thread.authorSnapshot?.name || 'Community Member',
      authorRole: thread.authorSnapshot?.role || 'learner',
      replyCount: thread.replyCount || 0,
      upvoteCount: thread.upvoteCount || 0,
      hasAcceptedAnswer: Boolean(thread.acceptedReplyId),
      createdAt: thread.createdAt,
    }));
  } catch {
    return [];
  }
}

function formatUnlockHeadline(skillName, unlockedJobCount) {
  return `Learn ${skillName} to unlock ${unlockedJobCount} more ${
    unlockedJobCount === 1 ? 'job' : 'jobs'
  }`;
}

function compactJobSummary(job) {
  return {
    _id: job._id,
    title: job.title,
    companyName: job.companyName || '',
    recruiterName: job.recruiterName || '',
    location: job.location || '',
    jobType: job.jobType || null,
    salaryMin: job.salaryMin ?? null,
    salaryMax: job.salaryMax ?? null,
    currency: job.currency || 'BDT',
    source: job.source || 'recruiter',
    externalMarket: job.externalMarket || null,
    marketLabel: job.marketLabel || '',
  };
}

/**
 * Compute ranked missing skills for a learner based on how many open jobs each skill unlocks.
 * Excludes skills on the learner's active CV, verifiedSkills, and goals marked "learned".
 */
async function computeSkillGap(userId) {
  const openFilter = buildOpenJobsFilter();

  const [openJobs, learnerProfile, goalDocs, approvedCourses] = await Promise.all([
    JobPost.find(openFilter)
      .populate('requiredSkills', SKILL_FIELDS)
      .populate('niceToHaveSkills', SKILL_FIELDS)
      .sort({ createdAt: -1 })
      .lean(),
    resolveLearnerSkills(userId),
    LearningGoal.find({ learner: userId })
      .populate('skill', '_id name slug category description')
      .sort({ status: 1, updatedAt: -1 })
      .lean(),
    Course.find({ status: 'approved' }).select('_id skills').lean(),
  ]);

  const goals = goalDocs.filter((doc) => Boolean(doc.skill));
  const goalBySkillId = new Map(goals.map((doc) => [String(doc.skill._id), doc]));
  const learnedGoalSkillIds = new Set(
    goals.filter((doc) => doc.status === 'learned').map((doc) => String(doc.skill._id))
  );

  const ownedSkillIds = new Set([...learnerProfile.allSkillIds, ...learnedGoalSkillIds]);

  const courseCountBySkillId = new Map();
  for (const course of approvedCourses) {
    const uniqueSkills = new Set((course.skills || []).map(String));
    for (const sId of uniqueSkills) {
      courseCountBySkillId.set(sId, (courseCountBySkillId.get(sId) || 0) + 1);
    }
  }

  const buckets = new Map();

  for (const job of openJobs) {
    const jobSkillSlots = [];
    const seenOnJob = new Set();

    for (const skill of job.requiredSkills || []) {
      if (!skill?._id) continue;
      const idStr = String(skill._id);
      if (seenOnJob.has(idStr)) continue;
      seenOnJob.add(idStr);
      jobSkillSlots.push({ skill, idStr, isRequired: true });
    }

    for (const skill of job.niceToHaveSkills || []) {
      if (!skill?._id) continue;
      const idStr = String(skill._id);
      if (seenOnJob.has(idStr)) continue;
      seenOnJob.add(idStr);
      jobSkillSlots.push({ skill, idStr, isRequired: false });
    }

    const missingRequiredIds = jobSkillSlots
      .filter((slot) => slot.isRequired && !ownedSkillIds.has(slot.idStr))
      .map((slot) => slot.idStr);

    for (const slot of jobSkillSlots) {
      if (ownedSkillIds.has(slot.idStr)) continue;

      let bucket = buckets.get(slot.idStr);
      if (!bucket) {
        bucket = {
          skill: {
            _id: slot.skill._id,
            name: slot.skill.name,
            slug: slot.skill.slug,
            category: slot.skill.category || 'General',
          },
          jobs: [],
          requiredByCount: 0,
          niceToHaveByCount: 0,
          directQualifyCount: 0,
        };
        buckets.set(slot.idStr, bucket);
      }

      bucket.jobs.push(job);
      if (slot.isRequired) {
        bucket.requiredByCount += 1;
        if (missingRequiredIds.length === 1 && missingRequiredIds[0] === slot.idStr) {
          bucket.directQualifyCount += 1;
        }
      } else {
        bucket.niceToHaveByCount += 1;
      }
    }
  }

  const gaps = Array.from(buckets.values()).map((bucket) => {
    const idStr = String(bucket.skill._id);
    const unlockedJobCount = bucket.jobs.length;
    return {
      skill: bucket.skill,
      unlockedJobCount,
      requiredByCount: bucket.requiredByCount,
      niceToHaveByCount: bucket.niceToHaveByCount,
      directQualifyCount: bucket.directQualifyCount,
      headline: formatUnlockHeadline(bucket.skill.name, unlockedJobCount),
      bangladeshSalary: computeBangladeshSalaryStats(bucket.jobs),
      recommendedCourseCount: courseCountBySkillId.get(idStr) || 0,
      goalStatus: goalBySkillId.get(idStr)?.status || null,
      sampleJobs: bucket.jobs.slice(0, 3).map(compactJobSummary),
    };
  });

  gaps.sort((a, b) => {
    if (b.unlockedJobCount !== a.unlockedJobCount) {
      return b.unlockedJobCount - a.unlockedJobCount;
    }
    if (b.requiredByCount !== a.requiredByCount) {
      return b.requiredByCount - a.requiredByCount;
    }
    if (b.directQualifyCount !== a.directQualifyCount) {
      return b.directQualifyCount - a.directQualifyCount;
    }
    const salDiff = (b.bangladeshSalary.avgMax ?? -1) - (a.bangladeshSalary.avgMax ?? -1);
    if (salDiff !== 0) return salDiff;
    return a.skill.name.localeCompare(b.skill.name);
  });

  const learningGoalCount = goals.filter((g) => g.status === 'learning').length;
  const learnedGoalCount = goals.filter((g) => g.status === 'learned').length;

  return {
    summary: {
      totalOpenJobs: openJobs.length,
      missingSkillCount: gaps.length,
      ownedSkillCount: ownedSkillIds.size,
      cvSkillCount: learnerProfile.cvSkillCount,
      verifiedSkillCount: learnerProfile.verifiedSkillCount,
      activeCvName: learnerProfile.activeCvName,
      learningGoalCount,
      learnedGoalCount,
    },
    gaps,
    goals,
  };
}

/**
 * Fetch comprehensive Skill Page details: demand, BD salary averages, jobs unlocked,
 * recommended courses (with ratings), related forum discussions, and learner goal status.
 */
async function getSkillPageDetails(rawSlug, learnerUserId = null) {
  const slug = normalizeSkillSlug(rawSlug);
  if (!slug) {
    const err = new Error('Invalid skill identifier.');
    err.status = 400;
    throw err;
  }

  const skill = await Skill.findOne({ slug })
    .select('_id name slug category aliases description')
    .lean();

  if (!skill) {
    return null;
  }

  const openFilter = buildOpenJobsFilter();

  const [
    totalOpenJobs,
    taggedJobs,
    coursesRaw,
    catalogSkills,
    learnerProfile,
    learningGoalDoc,
  ] = await Promise.all([
    JobPost.countDocuments(openFilter),
    JobPost.find({
      ...openFilter,
      $and: [{ $or: [{ requiredSkills: skill._id }, { niceToHaveSkills: skill._id }] }],
    })
      .populate('requiredSkills', SKILL_FIELDS)
      .populate('niceToHaveSkills', SKILL_FIELDS)
      .sort({ createdAt: -1 })
      .lean(),
    Course.find({ status: 'approved', skills: skill._id })
      .select('title level price isFree instructorName thumbnailUrl')
      .sort({ createdAt: -1 })
      .limit(6)
      .lean(),
    Skill.find({}).select('_id slug').lean(),
    learnerUserId ? resolveLearnerSkills(learnerUserId) : Promise.resolve(null),
    learnerUserId
      ? LearningGoal.findOne({ learner: learnerUserId, skill: skill._id })
          .select('status startedAt learnedAt notes')
          .lean()
      : Promise.resolve(null),
  ]);

  const courseIds = coursesRaw.map((c) => c._id);
  const ratingMap = new Map();
  if (courseIds.length > 0) {
    const ratingStats = await Review.aggregate([
      { $match: { targetType: 'course', targetId: { $in: courseIds } } },
      {
        $group: {
          _id: '$targetId',
          averageRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 },
        },
      },
    ]);
    for (const stat of ratingStats) {
      ratingMap.set(String(stat._id), {
        averageRating: Math.round(stat.averageRating * 10) / 10,
        reviewCount: stat.reviewCount,
      });
    }
  }

  const relatedCourses = coursesRaw.map((course) => {
    const rating = ratingMap.get(String(course._id));
    return {
      ...course,
      averageRating: rating ? rating.averageRating : null,
      reviewCount: rating ? rating.reviewCount : 0,
    };
  });

  const skillIdStr = String(skill._id);
  let requiredCount = 0;
  let niceToHaveCount = 0;

  let projectedProfile = null;
  let learnerAlreadyHasSkill = false;
  if (learnerProfile) {
    const learnedViaGoal = learningGoalDoc?.status === 'learned';
    learnerAlreadyHasSkill = learnerProfile.allSkillIds.has(skillIdStr) || learnedViaGoal;
    projectedProfile = {
      cvSkillIds: new Set([...learnerProfile.cvSkillIds, skillIdStr]),
      verifiedSkillIds: learnerProfile.verifiedSkillIds,
    };
  }

  const unlockedJobs = taggedJobs.slice(0, 12).map((job) => {
    const isRequired = (job.requiredSkills || []).some((s) => String(s._id || s) === skillIdStr);
    if (isRequired) {
      requiredCount += 1;
    } else {
      niceToHaveCount += 1;
    }

    const base = compactJobSummary(job);
    if (!learnerProfile) {
      return {
        ...base,
        isRequired,
      };
    }

    const currentMatch = computeJobMatch(job, learnerProfile);
    const projectedMatch = learnerAlreadyHasSkill
      ? currentMatch
      : computeJobMatch(job, projectedProfile);

    return {
      ...base,
      isRequired,
      learnerAlreadyHasSkill,
      currentMatchPercentage: currentMatch.percentage,
      projectedMatchPercentage: projectedMatch.percentage,
    };
  });

  // Count remaining tagged jobs beyond top 12 accurately for demand stats
  for (const job of taggedJobs.slice(12)) {
    const isRequired = (job.requiredSkills || []).some((s) => String(s._id || s) === skillIdStr);
    if (isRequired) {
      requiredCount += 1;
    } else {
      niceToHaveCount += 1;
    }
  }

  const bangladeshSalary = computeBangladeshSalaryStats(taggedJobs);
  const relatedJobs = taggedJobs.slice(0, 6).map(compactJobSummary);
  const relatedDiscussions = findRelatedDiscussions(skill._id, catalogSkills, 6);

  return {
    skill,
    demand: {
      openJobCount: taggedJobs.length,
      totalOpenJobs,
      demandPercent: totalOpenJobs > 0 ? Math.round((taggedJobs.length / totalOpenJobs) * 100) : 0,
      requiredCount,
      niceToHaveCount,
    },
    bangladeshSalary,
    relatedJobs,
    unlockedJobs,
    relatedCourses,
    relatedDiscussions,
    learningGoal: learningGoalDoc || null,
  };
}

module.exports = {
  buildOpenJobsFilter,
  isBangladeshBdtJob,
  computeBangladeshSalaryStats,
  findRelatedDiscussions,
  formatUnlockHeadline,
  computeSkillGap,
  getSkillPageDetails,
};
