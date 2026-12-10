const mongoose = require('mongoose');
const JobPost = require('../models/JobPost');
const { JOB_TYPES } = require('../models/JobPost');
const Skill = require('../models/Skill');
const SavedJob = require('../models/SavedJob');
const {
  resolveLearnerSkills,
  computeJobMatch,
  isRemoteJob,
} = require('../services/jobMatcher');

const SKILL_POPULATE_FIELDS = '_id name slug category';

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

function dedupeIds(arr) {
  return [...new Set((arr || []).map((id) => String(id).trim()).filter(Boolean))];
}

/**
 * Strictly parse a non-negative finite number from a number or non-blank numeric string.
 * Rejects null, booleans, blank strings, arrays, objects, NaN, and Infinity.
 */
function parseStrictNonNegativeNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

/**
 * Validate job post payload and verify all referenced skill IDs exist in the shared Skill collection.
 * Returns { errors, sanitized } where errors is an object keyed by field name.
 */
async function validateJobPayload(body, { isCreate = true } = {}) {
  const errors = {};
  const sanitized = {};

  if (isCreate || body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      errors.title = 'Job title is required.';
    } else if (title.length > 150) {
      errors.title = 'Job title must be 150 characters or fewer.';
    } else {
      sanitized.title = title;
    }
  }

  if (isCreate || body.description !== undefined) {
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description) {
      errors.description = 'Job description is required.';
    } else if (description.length > 5000) {
      errors.description = 'Job description must be 5000 characters or fewer.';
    } else {
      sanitized.description = description;
    }
  }

  if (isCreate || body.location !== undefined) {
    const location = typeof body.location === 'string' ? body.location.trim() : '';
    if (!location) {
      errors.location = 'Location is required.';
    } else if (location.length > 150) {
      errors.location = 'Location must be 150 characters or fewer.';
    } else {
      sanitized.location = location;
    }
  }

  if (isCreate || body.jobType !== undefined) {
    const jobType = typeof body.jobType === 'string' ? body.jobType.trim() : '';
    if (!JOB_TYPES.includes(jobType)) {
      errors.jobType = `Job type must be one of: ${JOB_TYPES.join(', ')}.`;
    } else {
      sanitized.jobType = jobType;
    }
  }

  if (isCreate || body.salaryMin !== undefined || body.salaryMax !== undefined) {
    if (body.salaryMin !== undefined) {
      const minVal = parseStrictNonNegativeNumber(body.salaryMin);
      if (minVal === null) {
        errors.salaryMin = 'Minimum salary (BDT) must be a non-negative number.';
      } else {
        sanitized.salaryMin = minVal;
      }
    } else if (isCreate) {
      errors.salaryMin = 'Minimum salary (BDT) is required.';
    }

    if (body.salaryMax !== undefined) {
      const maxVal = parseStrictNonNegativeNumber(body.salaryMax);
      if (maxVal === null) {
        errors.salaryMax = 'Maximum salary (BDT) must be a non-negative number.';
      } else {
        sanitized.salaryMax = maxVal;
      }
    } else if (isCreate) {
      errors.salaryMax = 'Maximum salary (BDT) is required.';
    }

    if (
      sanitized.salaryMin !== undefined &&
      sanitized.salaryMax !== undefined &&
      sanitized.salaryMax < sanitized.salaryMin
    ) {
      errors.salaryMax = 'Maximum salary must be greater than or equal to minimum salary.';
    }
  }

  if (isCreate || body.deadline !== undefined) {
    const parsedDeadline = body.deadline ? new Date(body.deadline) : null;
    if (!parsedDeadline || Number.isNaN(parsedDeadline.getTime())) {
      errors.deadline = 'A valid application deadline date is required.';
    } else if (parsedDeadline.getTime() <= Date.now()) {
      errors.deadline = 'Application deadline must be in the future.';
    } else {
      sanitized.deadline = parsedDeadline;
    }
  }

  const hasReq = isCreate || body.requiredSkills !== undefined;
  const hasNice = body.niceToHaveSkills !== undefined;

  if (hasReq || hasNice) {
    const rawRequired = body.requiredSkills;
    const rawNice = body.niceToHaveSkills;

    if (hasReq && (!Array.isArray(rawRequired) || rawRequired.length === 0)) {
      errors.requiredSkills = 'Select at least one required skill from the skills catalog.';
    }
    if (hasNice && !Array.isArray(rawNice)) {
      errors.niceToHaveSkills = 'niceToHaveSkills must be an array of skill IDs.';
    }

    const reqIds = Array.isArray(rawRequired) ? dedupeIds(rawRequired) : undefined;
    const niceIdsRaw = Array.isArray(rawNice) ? dedupeIds(rawNice) : undefined;

    const allIds = [...new Set([...(reqIds || []), ...(niceIdsRaw || [])])];
    const invalidFormat = allIds.filter((id) => !isValidObjectId(id));

    if (invalidFormat.length > 0) {
      errors.skills = `Invalid skill ID format: ${invalidFormat.join(', ')}`;
    } else if (allIds.length > 0) {
      const existingSkills = await Skill.find({ _id: { $in: allIds } })
        .select('_id')
        .lean();
      const existingSet = new Set(existingSkills.map((s) => String(s._id)));
      const missingIds = allIds.filter((id) => !existingSet.has(id));

      if (missingIds.length > 0) {
        errors.skills = `Unknown skill ID(s) not found in shared Skill catalog: ${missingIds.join(', ')}`;
      }
    }

    if (!errors.requiredSkills && !errors.skills && reqIds !== undefined) {
      sanitized.requiredSkills = reqIds;
    }
    if (!errors.niceToHaveSkills && !errors.skills && niceIdsRaw !== undefined) {
      const reqSet = new Set(reqIds || []);
      sanitized.niceToHaveSkills = niceIdsRaw.filter((id) => !reqSet.has(id));
    }
  }

  return { errors, sanitized };
}

function assertOwnership(job, userId) {
  return job.source !== 'adzuna' && Boolean(job.recruiter) && String(job.recruiter) === String(userId);
}

function buildLearnerSkillSummary(profile) {
  return {
    activeCvName: profile.activeCvName,
    cvSkillCount: profile.cvSkillCount,
    rawCvSkillCount: profile.rawCvSkillCount,
    verifiedSkillCount: profile.verifiedSkillCount,
    totalMappedSkillCount: profile.totalMappedSkillCount,
  };
}

function matchesKeyword(job, needle) {
  const fields = [
    job.title,
    job.description,
    job.companyName,
    job.recruiterName,
    job.location,
    ...(job.requiredSkills || []).map((s) => s?.name),
    ...(job.niceToHaveSkills || []).map((s) => s?.name),
  ];
  return fields.some((value) => String(value || '').toLowerCase().includes(needle));
}

function matchesSalaryRange(job, minSalary, maxSalary) {
  if (minSalary === null && maxSalary === null) return true;
  const jobMin = parseStrictNonNegativeNumber(job.salaryMin);
  const jobMax = parseStrictNonNegativeNumber(job.salaryMax);
  if (jobMin === null && jobMax === null) return false;
  const effectiveMin = jobMin !== null ? jobMin : jobMax;
  const effectiveMax = jobMax !== null ? jobMax : jobMin;
  if (minSalary !== null && effectiveMax < minSalary) return false;
  if (maxSalary !== null && effectiveMin > maxSalary) return false;
  return true;
}

function sortJobsList(jobs, sortBy, isLearner) {
  const sorted = [...jobs];
  if (sortBy === 'match' && isLearner) {
    sorted.sort((a, b) => {
      const diff = (b.match?.percentage ?? 0) - (a.match?.percentage ?? 0);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return sorted;
  }
  if (sortBy === 'salary') {
    sorted.sort((a, b) => {
      const bSal = parseStrictNonNegativeNumber(b.salaryMax) ?? parseStrictNonNegativeNumber(b.salaryMin) ?? -1;
      const aSal = parseStrictNonNegativeNumber(a.salaryMax) ?? parseStrictNonNegativeNumber(a.salaryMin) ?? -1;
      if (bSal !== aSal) return bSal - aSal;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return sorted;
  }
  return sorted;
}

async function listPublicJobs(req, res, next) {
  try {
    const requestedStatus = req.query.status === 'closed' ? 'closed' : 'open';
    const now = new Date();
    // Imported jobs with no closing date (deadline: null) stay open; elapsed closing dates are excluded from open results.
    const filter =
      requestedStatus === 'closed'
        ? {
            $or: [
              { status: 'closed' },
              { source: 'adzuna', deadline: { $ne: null, $lte: now } },
            ],
          }
        : {
            $or: [
              { source: { $ne: 'adzuna' }, status: 'open' },
              {
                source: 'adzuna',
                status: 'open',
                $or: [{ deadline: null }, { deadline: { $gt: now } }],
              },
            ],
          };

    const isLearner = req.user?.role === 'learner' && isValidObjectId(req.user?.id);
    const jobsPromise = JobPost.find(filter)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .sort({ createdAt: -1 })
      .lean();

    const [rawJobs, learnerProfile, savedDocs] = await Promise.all([
      jobsPromise,
      isLearner ? resolveLearnerSkills(req.user.id) : Promise.resolve(null),
      isLearner
        ? SavedJob.find({ learner: req.user.id }).select('job').lean()
        : Promise.resolve([]),
    ]);

    const savedIdSet = new Set(savedDocs.map((doc) => String(doc.job)));

    let jobs = rawJobs.map((job) => {
      if (!isLearner) return job;
      return {
        ...job,
        match: computeJobMatch(job, learnerProfile),
        isSaved: savedIdSet.has(String(job._id)),
      };
    });

    const keyword = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const locationFilter =
      typeof req.query.location === 'string' ? req.query.location.trim().toLowerCase() : '';
    const workMode =
      typeof req.query.workMode === 'string' ? req.query.workMode.trim().toLowerCase() : '';
    const jobTypeFilter =
      typeof req.query.jobType === 'string' ? req.query.jobType.trim() : '';
    const minSalary = parseStrictNonNegativeNumber(req.query.minSalary);
    const maxSalary = parseStrictNonNegativeNumber(req.query.maxSalary);
    const minMatchRaw = parseStrictNonNegativeNumber(req.query.minMatch);
    const minMatch =
      minMatchRaw !== null ? Math.max(0, Math.min(100, minMatchRaw)) : null;
    const savedOnly = String(req.query.savedOnly || '') === 'true';

    if (savedOnly && !isLearner) {
      jobs = [];
    } else {
      jobs = jobs.filter((job) => {
        if (savedOnly && !job.isSaved) return false;
        if (keyword && !matchesKeyword(job, keyword)) return false;
        if (locationFilter && !String(job.location || '').toLowerCase().includes(locationFilter)) {
          return false;
        }
        if (workMode === 'remote' && !isRemoteJob(job)) return false;
        if (workMode === 'onsite' && isRemoteJob(job)) return false;
        if (jobTypeFilter && JOB_TYPES.includes(jobTypeFilter) && job.jobType !== jobTypeFilter) {
          return false;
        }
        if (!matchesSalaryRange(job, minSalary, maxSalary)) return false;
        if (isLearner && minMatch !== null && minMatch > 0 && (job.match?.percentage ?? 0) < minMatch) {
          return false;
        }
        return true;
      });
    }

    const requestedSort =
      typeof req.query.sort === 'string' ? req.query.sort.trim().toLowerCase() : '';
    const effectiveSort = ['match', 'newest', 'salary'].includes(requestedSort)
      ? requestedSort
      : isLearner
        ? 'match'
        : 'newest';

    jobs = sortJobsList(jobs, effectiveSort, isLearner);

    if (!isLearner) {
      return res.json({ jobs });
    }

    return res.json({
      jobs,
      learnerSkillSummary: buildLearnerSkillSummary(learnerProfile),
      savedCount: savedIdSet.size,
    });
  } catch (err) {
    return next(err);
  }
}

async function listMyJobs(req, res, next) {
  try {
    const jobs = await JobPost.find({ recruiter: req.user.id, source: { $ne: 'adzuna' } })
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .sort({ createdAt: -1 })
      .lean();

    res.json({ jobs });
  } catch (err) {
    next(err);
  }
}

async function getJobById(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const job = await JobPost.findById(req.params.id)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .lean();

    if (!job) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    if (req.user?.role === 'learner' && isValidObjectId(req.user?.id)) {
      const [learnerProfile, savedDoc] = await Promise.all([
        resolveLearnerSkills(req.user.id),
        SavedJob.exists({ learner: req.user.id, job: job._id }),
      ]);
      return res.json({
        job: {
          ...job,
          match: computeJobMatch(job, learnerProfile),
          isSaved: Boolean(savedDoc),
        },
      });
    }

    return res.json({ job });
  } catch (err) {
    return next(err);
  }
}

async function listSavedJobs(req, res, next) {
  try {
    const [savedDocs, learnerProfile] = await Promise.all([
      SavedJob.find({ learner: req.user.id }).sort({ createdAt: -1 }).lean(),
      resolveLearnerSkills(req.user.id),
    ]);

    const jobIds = savedDocs.map((doc) => doc.job);
    const jobDocs = jobIds.length
      ? await JobPost.find({ _id: { $in: jobIds } })
          .populate('requiredSkills', SKILL_POPULATE_FIELDS)
          .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
          .lean()
      : [];

    const jobById = new Map(jobDocs.map((job) => [String(job._id), job]));
    const jobs = [];
    for (const saved of savedDocs) {
      const job = jobById.get(String(saved.job));
      if (!job) continue;
      jobs.push({
        ...job,
        match: computeJobMatch(job, learnerProfile),
        isSaved: true,
        savedAt: saved.createdAt,
      });
    }

    return res.json({
      jobs,
      learnerSkillSummary: buildLearnerSkillSummary(learnerProfile),
      savedCount: jobs.length,
    });
  } catch (err) {
    return next(err);
  }
}

async function saveJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const exists = await JobPost.exists({ _id: req.params.id });
    if (!exists) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    await SavedJob.findOneAndUpdate(
      { learner: req.user.id, job: req.params.id },
      { $setOnInsert: { learner: req.user.id, job: req.params.id } },
      { upsert: true, new: true }
    );

    return res.json({ saved: true, jobId: String(req.params.id) });
  } catch (err) {
    return next(err);
  }
}

async function unsaveJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    await SavedJob.deleteOne({ learner: req.user.id, job: req.params.id });
    return res.json({ saved: false, jobId: String(req.params.id) });
  } catch (err) {
    return next(err);
  }
}

async function createJob(req, res, next) {
  try {
    const { errors, sanitized } = await validateJobPayload(req.body || {}, { isCreate: true });
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: 'Validation failed.', errors });
    }

    const created = await JobPost.create({
      ...sanitized,
      recruiter: req.user.id,
      recruiterName: req.user.name || '',
      currency: 'BDT',
      status: 'open',
      source: 'recruiter',
      closedAt: null,
    });

    const job = await JobPost.findById(created._id)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .lean();

    res.status(201).json({ job });
  } catch (err) {
    next(err);
  }
}

async function updateJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const job = await JobPost.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    if (!assertOwnership(job, req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you can only edit your own job posts.' });
    }

    const { errors, sanitized } = await validateJobPayload(req.body || {}, { isCreate: false });

    // Validate cross-field salary order when only one bound is updated
    const effectiveMin = sanitized.salaryMin !== undefined ? sanitized.salaryMin : job.salaryMin;
    const effectiveMax = sanitized.salaryMax !== undefined ? sanitized.salaryMax : job.salaryMax;
    if (effectiveMax < effectiveMin) {
      errors.salaryMax = 'Maximum salary must be greater than or equal to minimum salary.';
    }

    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: 'Validation failed.', errors });
    }

    Object.assign(job, sanitized);
    const effectiveReqSet = new Set((job.requiredSkills || []).map(String));
    job.niceToHaveSkills = (job.niceToHaveSkills || []).filter(
      (id) => !effectiveReqSet.has(String(id))
    );

    await job.save();

    const updated = await JobPost.findById(job._id)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .lean();

    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
}

async function closeJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const job = await JobPost.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    if (!assertOwnership(job, req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you can only close your own job posts.' });
    }

    job.status = 'closed';
    job.closedAt = new Date();
    await job.save();

    const updated = await JobPost.findById(job._id)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .lean();

    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
}

async function reopenJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const job = await JobPost.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    if (!assertOwnership(job, req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you can only reopen your own job posts.' });
    }

    if (req.body && req.body.deadline !== undefined) {
      const nextDeadline = new Date(req.body.deadline);
      if (Number.isNaN(nextDeadline.getTime()) || nextDeadline.getTime() <= Date.now()) {
        return res.status(400).json({
          message: 'Validation failed.',
          errors: { deadline: 'Application deadline must be a valid future date.' },
        });
      }
      job.deadline = nextDeadline;
    } else if (new Date(job.deadline).getTime() <= Date.now()) {
      return res.status(400).json({
        message: 'Cannot reopen a job post whose deadline has already passed. Please update the deadline first.',
      });
    }

    job.status = 'open';
    job.closedAt = null;
    await job.save();

    const updated = await JobPost.findById(job._id)
      .populate('requiredSkills', SKILL_POPULATE_FIELDS)
      .populate('niceToHaveSkills', SKILL_POPULATE_FIELDS)
      .lean();

    res.json({ job: updated });
  } catch (err) {
    next(err);
  }
}

async function deleteJob(req, res, next) {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job post ID.' });
    }

    const job = await JobPost.findById(req.params.id);
    if (!job) {
      return res.status(404).json({ message: 'Job post not found.' });
    }

    if (!assertOwnership(job, req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you can only delete your own job posts.' });
    }

    await job.deleteOne();
    await SavedJob.deleteMany({ job: job._id });
    res.json({ message: 'Job post deleted.', id: String(job._id) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPublicJobs,
  listMyJobs,
  getJobById,
  listSavedJobs,
  saveJob,
  unsaveJob,
  createJob,
  updateJob,
  closeJob,
  reopenJob,
  deleteJob,
};
