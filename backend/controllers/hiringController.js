// ============================================================
// FILE: controllers/hiringController.js
// PURPOSE: Business logic for Module 3 Tier B
//          - Anonymized candidate search & ranking
//          - Verified skill & assessment score filtering
//          - Shortlisting, interview invites & hiring outcomes
//          - Candidate privacy consent (contact shown ONLY after accept)
// ============================================================

const crypto = require('crypto');
const mongoose = require('mongoose');
const CV = require('../models/CV');
const User = require('../models/User');
const Skill = require('../models/Skill');
const JobPost = require('../models/JobPost');
const HiringPipeline = require('../models/HiringPipeline');
const { DEV_PERSONAS } = require('../routes/authRoutes');
const { buildSkillCatalogLookup, computeJobMatch } = require('../services/jobMatcher');

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));

/**
 * Generate a stable, non-identifying anonymous code for a candidate.
 * Never exposes real name, email, or database ObjectId directly as text.
 */
function buildAnonymousLabel(candidateId) {
  const hash = crypto
    .createHash('sha256')
    .update(String(candidateId))
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `Candidate #${hash}`;
}

function resolveCompanyName(user, jobDoc = null) {
  if (jobDoc?.companyName) return jobDoc.companyName;
  const persona = DEV_PERSONAS.find((p) => String(p.id) === String(user?.id));
  if (persona?.company) return persona.company;
  return user?.name || 'Hiring Partner';
}

function resolveCandidateContact(userDoc, candidateId) {
  if (userDoc && (userDoc.name || userDoc.email)) {
    return {
      name: userDoc.name || 'SkillBridge Learner',
      email: userDoc.email || '',
    };
  }
  const persona = DEV_PERSONAS.find((p) => String(p.id) === String(candidateId));
  if (persona) {
    return { name: persona.name, email: persona.email };
  }
  return { name: 'SkillBridge Learner', email: '' };
}

/**
 * Build candidate skill profile + anonymized metadata from User & active CV.
 */
function buildCandidateSummary(candidateId, userDoc, activeCv, skillCatalogById, skillLookup) {
  const cvSkillsRaw = Array.isArray(activeCv?.skills) ? activeCv.skills : [];
  const cvSkillIds = new Set();
  const cvSkills = [];

  for (const s of cvSkillsRaw) {
    const slug = s?.name ? Skill.normalizeSkillSlug(s.name) : '';
    const catalogMatch = slug ? skillLookup.get(slug) : null;
    if (catalogMatch?._id) {
      cvSkillIds.add(String(catalogMatch._id));
    }
    if (s?.name) {
      cvSkills.push({ name: s.name, level: s.level || 'Beginner' });
    }
  }

  const verifiedSkillIds = new Set();
  const verifiedSkills = [];
  let scoreSum = 0;
  let scoreCount = 0;
  let highestAssessmentScore = null;

  for (const entry of userDoc?.verifiedSkills || []) {
    const rawId = entry?.skill?._id || entry?.skill;
    if (!rawId) continue;
    const idStr = String(rawId);
    verifiedSkillIds.add(idStr);

    const catalogSkill = skillCatalogById.get(idStr);
    const score =
      typeof entry.assessmentScore === 'number' && Number.isFinite(entry.assessmentScore)
        ? entry.assessmentScore
        : typeof entry.scorePercent === 'number' && Number.isFinite(entry.scorePercent)
          ? entry.scorePercent
          : null;

    if (score !== null) {
      scoreSum += score;
      scoreCount += 1;
      highestAssessmentScore =
        highestAssessmentScore === null ? score : Math.max(highestAssessmentScore, score);
    }

    verifiedSkills.push({
      skillId: idStr,
      name: catalogSkill?.name || 'Verified Skill',
      slug: catalogSkill?.slug || '',
      category: catalogSkill?.category || 'General',
      assessmentScore: score,
      verifiedAt: entry.verifiedAt || null,
    });
  }

  const averageAssessmentScore = scoreCount > 0 ? Math.round(scoreSum / scoreCount) : null;

  return {
    candidateId: String(candidateId),
    anonymousLabel: buildAnonymousLabel(candidateId),
    targetRole: activeCv?.targetRole || '',
    hasActiveCV: Boolean(activeCv),
    cvSkills,
    verifiedSkills,
    verifiedSkillCount: verifiedSkills.length,
    highestAssessmentScore,
    averageAssessmentScore,
    profile: {
      cvSkillIds,
      verifiedSkillIds,
    },
  };
}

function serializePipelineForRecruiter(pipelineDoc, candidateSummary, userDoc) {
  const accepted = pipelineDoc.candidateResponse === 'accepted';
  return {
    _id: pipelineDoc._id,
    candidateId: String(pipelineDoc.candidate),
    anonymousLabel: candidateSummary?.anonymousLabel || buildAnonymousLabel(pipelineDoc.candidate),
    jobId: pipelineDoc.job ? String(pipelineDoc.job) : null,
    jobTitle: pipelineDoc.jobTitle || 'General Talent Pool',
    stage: pipelineDoc.stage,
    matchPercentageAtShortlist: pipelineDoc.matchPercentageAtShortlist ?? 0,
    inviteMessage: pipelineDoc.inviteMessage || '',
    interviewScheduledAt: pipelineDoc.interviewScheduledAt || null,
    invitedAt: pipelineDoc.invitedAt || null,
    candidateResponse: pipelineDoc.candidateResponse,
    respondedAt: pipelineDoc.respondedAt || null,
    outcomeNotes: pipelineDoc.outcomeNotes || '',
    outcomeRecordedAt: pipelineDoc.outcomeRecordedAt || null,
    createdAt: pipelineDoc.createdAt,
    updatedAt: pipelineDoc.updatedAt,
    targetRole: candidateSummary?.targetRole || '',
    verifiedSkills: candidateSummary?.verifiedSkills || [],
    highestAssessmentScore: candidateSummary?.highestAssessmentScore ?? null,
    cvSkills: candidateSummary?.cvSkills || [],
    contactRevealed: accepted,
    // Strictly hide contact details until candidate explicitly accepts the invite
    contactDetails: accepted ? resolveCandidateContact(userDoc, pipelineDoc.candidate) : null,
  };
}

async function loadCandidatePoolData() {
  const [users, cvs, catalogSkills] = await Promise.all([
    User.find({ role: 'learner' })
      .select('_id name email verifiedSkills')
      .lean(),
    CV.find({})
      .select('userId fileName targetRole skills isActive updatedAt createdAt')
      .sort({ isActive: -1, updatedAt: -1, createdAt: -1 })
      .lean(),
    Skill.find({})
      .select('_id name slug normalizedName aliases category')
      .lean(),
  ]);

  const userById = new Map();
  for (const u of users) {
    userById.set(String(u._id), u);
  }

  // Pick the learner's active CV, falling back to latest CV
  const cvByUserId = new Map();
  for (const cv of cvs) {
    const uid = String(cv.userId || '');
    if (!isValidId(uid)) continue;
    if (!cvByUserId.has(uid)) {
      cvByUserId.set(uid, cv);
    }
  }

  const candidateIds = new Set([...userById.keys(), ...cvByUserId.keys()]);
  const skillCatalogById = new Map(catalogSkills.map((s) => [String(s._id), s]));
  const skillLookup = buildSkillCatalogLookup(catalogSkills);

  return { candidateIds, userById, cvByUserId, skillCatalogById, skillLookup };
}

// GET /api/hiring/candidates
exports.searchCandidates = async (req, res, next) => {
  try {
    const recruiterId = String(req.user.id);
    const { jobId, verifiedSkillIds, minAssessmentScore, minMatch, q } = req.query;

    let selectedJob = null;
    if (jobId && String(jobId).trim() !== '') {
      if (!isValidId(jobId)) {
        return res.status(400).json({ message: 'Invalid job ID format.' });
      }
      selectedJob = await JobPost.findById(jobId)
        .populate('requiredSkills', '_id name slug category')
        .populate('niceToHaveSkills', '_id name slug category')
        .lean();
      if (!selectedJob) {
        return res.status(404).json({ message: 'Selected job not found.' });
      }
    }

    const requestedVerifiedIds = String(verifiedSkillIds || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sid of requestedVerifiedIds) {
      if (!isValidId(sid)) {
        return res.status(400).json({ message: `Invalid skill ID filter: ${sid}` });
      }
    }

    const minScoreNum =
      minAssessmentScore !== undefined && String(minAssessmentScore).trim() !== ''
        ? Number(minAssessmentScore)
        : null;
    if (minScoreNum !== null && (!Number.isFinite(minScoreNum) || minScoreNum < 0 || minScoreNum > 100)) {
      return res.status(400).json({ message: 'minAssessmentScore must be between 0 and 100.' });
    }

    const minMatchNum =
      minMatch !== undefined && String(minMatch).trim() !== '' ? Number(minMatch) : null;
    if (minMatchNum !== null && (!Number.isFinite(minMatchNum) || minMatchNum < 0 || minMatchNum > 100)) {
      return res.status(400).json({ message: 'minMatch must be between 0 and 100.' });
    }

    const keyword = String(q || '').trim().toLowerCase();

    const { candidateIds, userById, cvByUserId, skillCatalogById, skillLookup } =
      await loadCandidatePoolData();

    // Load recruiter's pipeline records for quick status/privacy attachment
    const pipelineFilter = {
      recruiter: recruiterId,
      job: selectedJob ? selectedJob._id : null,
    };
    const pipelines = await HiringPipeline.find(pipelineFilter).lean();
    const pipelineByCandidateId = new Map(pipelines.map((p) => [String(p.candidate), p]));

    // Build synthetic job when no jobId selected but verified skill filters are selected
    const syntheticSkillJob =
      !selectedJob && requestedVerifiedIds.length > 0
        ? {
            requiredSkills: requestedVerifiedIds
              .map((id) => skillCatalogById.get(id))
              .filter(Boolean),
            niceToHaveSkills: [],
          }
        : null;

    const results = [];

    for (const cid of candidateIds) {
      const userDoc = userById.get(cid) || null;
      const activeCv = cvByUserId.get(cid) || null;
      const summary = buildCandidateSummary(
        cid,
        userDoc,
        activeCv,
        skillCatalogById,
        skillLookup
      );

      // Filter 1: All requested verified skills must be verified on the candidate
      if (requestedVerifiedIds.length > 0) {
        const hasAll = requestedVerifiedIds.every((id) =>
          summary.profile.verifiedSkillIds.has(id)
        );
        if (!hasAll) continue;
      }

      // Filter 2: Minimum assessment score
      if (minScoreNum !== null) {
        if (requestedVerifiedIds.length > 0) {
          const allMeetScore = requestedVerifiedIds.every((id) => {
            const match = summary.verifiedSkills.find((vs) => vs.skillId === id);
            return match && match.assessmentScore !== null && match.assessmentScore >= minScoreNum;
          });
          if (!allMeetScore) continue;
        } else if (
          summary.highestAssessmentScore === null ||
          summary.highestAssessmentScore < minScoreNum
        ) {
          continue;
        }
      }

      // Filter 3: Non-identifying keyword filter (targetRole + skill names only)
      if (keyword) {
        const searchableText = [
          summary.targetRole,
          ...summary.cvSkills.map((s) => s.name),
          ...summary.verifiedSkills.map((s) => s.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!searchableText.includes(keyword)) continue;
      }

      // Compute match percentage
      let matchPercentage = 0;
      let matchedSkills = [];
      let missingSkills = [];

      if (selectedJob) {
        const match = computeJobMatch(selectedJob, summary.profile);
        matchPercentage = match.percentage;
        matchedSkills = match.matchedSkills;
        missingSkills = match.missingSkills;
      } else if (syntheticSkillJob) {
        const match = computeJobMatch(syntheticSkillJob, summary.profile);
        matchPercentage = match.percentage;
        matchedSkills = match.matchedSkills;
        missingSkills = match.missingSkills;
      } else {
        // Overall talent readiness index when browsing general pool without a job selected
        const verifiedPoints = summary.verifiedSkillCount * 20;
        const cvPoints = summary.cvSkills.length * 8;
        matchPercentage = Math.min(100, verifiedPoints + cvPoints);
      }

      if (minMatchNum !== null && matchPercentage < minMatchNum) {
        continue;
      }

      const existingPipeline = pipelineByCandidateId.get(cid) || null;
      const accepted = existingPipeline?.candidateResponse === 'accepted';

      results.push({
        candidateId: summary.candidateId,
        anonymousLabel: summary.anonymousLabel,
        targetRole: summary.targetRole,
        hasActiveCV: summary.hasActiveCV,
        matchPercentage,
        matchedSkills,
        missingSkills,
        verifiedSkills: summary.verifiedSkills,
        verifiedSkillCount: summary.verifiedSkillCount,
        highestAssessmentScore: summary.highestAssessmentScore,
        averageAssessmentScore: summary.averageAssessmentScore,
        cvSkills: summary.cvSkills,
        pipeline: existingPipeline
          ? {
              _id: existingPipeline._id,
              stage: existingPipeline.stage,
              candidateResponse: existingPipeline.candidateResponse,
              contactRevealed: accepted,
              contactDetails: accepted ? resolveCandidateContact(userDoc, cid) : null,
            }
          : null,
      });
    }

    // Rank by match %, then assessment score, then verified skill count
    results.sort((a, b) => {
      if (b.matchPercentage !== a.matchPercentage) return b.matchPercentage - a.matchPercentage;
      const scoreA = a.highestAssessmentScore ?? -1;
      const scoreB = b.highestAssessmentScore ?? -1;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.verifiedSkillCount - a.verifiedSkillCount;
    });

    return res.json({
      success: true,
      count: results.length,
      jobId: selectedJob ? String(selectedJob._id) : null,
      jobTitle: selectedJob ? selectedJob.title : null,
      candidates: results,
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/hiring/pipeline
exports.getRecruiterPipeline = async (req, res, next) => {
  try {
    const recruiterId = String(req.user.id);
    const { stage } = req.query;
    const filter = { recruiter: recruiterId };
    if (stage && HiringPipeline.PIPELINE_STAGES.includes(String(stage))) {
      filter.stage = String(stage);
    }

    const [records, pool] = await Promise.all([
      HiringPipeline.find(filter).sort({ updatedAt: -1 }).lean(),
      loadCandidatePoolData(),
    ]);

    const items = records.map((rec) => {
      const cid = String(rec.candidate);
      const userDoc = pool.userById.get(cid) || null;
      const activeCv = pool.cvByUserId.get(cid) || null;
      const summary = buildCandidateSummary(
        cid,
        userDoc,
        activeCv,
        pool.skillCatalogById,
        pool.skillLookup
      );
      return serializePipelineForRecruiter(rec, summary, userDoc);
    });

    return res.json({
      success: true,
      count: items.length,
      pipeline: items,
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/hiring/shortlist
exports.shortlistCandidate = async (req, res, next) => {
  try {
    const recruiterId = String(req.user.id);
    const { candidateId, jobId = null, matchPercentage = 0 } = req.body || {};

    if (!candidateId || !isValidId(candidateId)) {
      return res.status(400).json({ message: 'Valid candidateId is required.' });
    }

    let jobDoc = null;
    if (jobId) {
      if (!isValidId(jobId)) {
        return res.status(400).json({ message: 'Invalid jobId format.' });
      }
      jobDoc = await JobPost.findById(jobId).lean();
      if (!jobDoc) {
        return res.status(404).json({ message: 'Selected job post not found.' });
      }
    }

    const existing = await HiringPipeline.findOne({
      recruiter: recruiterId,
      candidate: candidateId,
      job: jobDoc ? jobDoc._id : null,
    });

    if (existing) {
      return res.status(409).json({
        message: 'Candidate is already in your hiring pipeline for this job.',
        pipelineId: existing._id,
      });
    }

    const clampedMatch = Math.max(0, Math.min(100, Math.round(Number(matchPercentage) || 0)));

    const created = await HiringPipeline.create({
      recruiter: recruiterId,
      recruiterName: req.user.name || 'Hiring Partner',
      companyName: resolveCompanyName(req.user, jobDoc),
      candidate: candidateId,
      job: jobDoc ? jobDoc._id : null,
      jobTitle: jobDoc ? jobDoc.title : 'General Talent Pool',
      stage: 'shortlisted',
      matchPercentageAtShortlist: clampedMatch,
    });

    const pool = await loadCandidatePoolData();
    const userDoc = pool.userById.get(String(candidateId)) || null;
    const summary = buildCandidateSummary(
      candidateId,
      userDoc,
      pool.cvByUserId.get(String(candidateId)) || null,
      pool.skillCatalogById,
      pool.skillLookup
    );

    return res.status(201).json({
      success: true,
      message: `${summary.anonymousLabel} shortlisted!`,
      data: serializePipelineForRecruiter(created, summary, userDoc),
    });
  } catch (err) {
    return next(err);
  }
};

// POST /api/hiring/pipeline/:id/invite
exports.sendInterviewInvite = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid pipeline record ID.' });
    }

    const pipeline = await HiringPipeline.findById(req.params.id);
    if (!pipeline) {
      return res.status(404).json({ message: 'Pipeline entry not found.' });
    }
    if (String(pipeline.recruiter) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you do not own this pipeline entry.' });
    }

    const { inviteMessage, interviewScheduledAt } = req.body || {};
    if (!inviteMessage || typeof inviteMessage !== 'string' || !inviteMessage.trim()) {
      return res.status(400).json({ message: 'Interview invite message is required.' });
    }

    let scheduledDate = null;
    if (interviewScheduledAt) {
      const parsed = new Date(interviewScheduledAt);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ message: 'Invalid interview date/time format.' });
      }
      scheduledDate = parsed;
    }

    pipeline.inviteMessage = inviteMessage.trim();
    pipeline.interviewScheduledAt = scheduledDate;
    pipeline.invitedAt = new Date();
    pipeline.stage = 'invited';
    if (pipeline.candidateResponse === 'none' || pipeline.candidateResponse === 'declined') {
      pipeline.candidateResponse = 'pending';
      pipeline.respondedAt = null;
    }
    await pipeline.save();

    const pool = await loadCandidatePoolData();
    const cid = String(pipeline.candidate);
    const userDoc = pool.userById.get(cid) || null;
    const summary = buildCandidateSummary(
      cid,
      userDoc,
      pool.cvByUserId.get(cid) || null,
      pool.skillCatalogById,
      pool.skillLookup
    );

    return res.json({
      success: true,
      message: `Interview invite sent to ${summary.anonymousLabel}. Contact details remain hidden until they accept.`,
      data: serializePipelineForRecruiter(pipeline, summary, userDoc),
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/hiring/pipeline/:id/outcome
exports.recordHiringOutcome = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid pipeline record ID.' });
    }

    const pipeline = await HiringPipeline.findById(req.params.id);
    if (!pipeline) {
      return res.status(404).json({ message: 'Pipeline entry not found.' });
    }
    if (String(pipeline.recruiter) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you do not own this pipeline entry.' });
    }

    const { outcome, outcomeNotes = '' } = req.body || {};
    if (!['interviewed', 'hired', 'rejected'].includes(outcome)) {
      return res.status(400).json({
        message: 'Outcome must be one of: interviewed, hired, rejected.',
      });
    }

    if ((outcome === 'interviewed' || outcome === 'hired') && pipeline.candidateResponse !== 'accepted') {
      return res.status(400).json({
        message:
          'Candidate must accept the interview invite before recording interviewed or hired outcome.',
      });
    }

    pipeline.stage = outcome;
    pipeline.outcomeNotes = String(outcomeNotes || '').trim();
    pipeline.outcomeRecordedAt = new Date();
    await pipeline.save();

    const pool = await loadCandidatePoolData();
    const cid = String(pipeline.candidate);
    const userDoc = pool.userById.get(cid) || null;
    const summary = buildCandidateSummary(
      cid,
      userDoc,
      pool.cvByUserId.get(cid) || null,
      pool.skillCatalogById,
      pool.skillLookup
    );

    return res.json({
      success: true,
      message: `Hiring outcome recorded as "${outcome}".`,
      data: serializePipelineForRecruiter(pipeline, summary, userDoc),
    });
  } catch (err) {
    return next(err);
  }
};

// DELETE /api/hiring/pipeline/:id
exports.removeFromPipeline = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid pipeline record ID.' });
    }

    const pipeline = await HiringPipeline.findById(req.params.id);
    if (!pipeline) {
      return res.status(404).json({ message: 'Pipeline entry not found.' });
    }
    if (String(pipeline.recruiter) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you do not own this pipeline entry.' });
    }

    await HiringPipeline.deleteOne({ _id: pipeline._id });
    return res.json({
      success: true,
      message: 'Candidate removed from hiring pipeline.',
      id: String(pipeline._id),
    });
  } catch (err) {
    return next(err);
  }
};

// GET /api/hiring/my-invites  (Learner)
exports.getMyInvites = async (req, res, next) => {
  try {
    const candidateId = String(req.user.id);
    const invites = await HiringPipeline.find({
      candidate: candidateId,
      candidateResponse: { $ne: 'none' },
    })
      .sort({ invitedAt: -1, updatedAt: -1 })
      .lean();

    return res.json({
      success: true,
      count: invites.length,
      invites,
    });
  } catch (err) {
    return next(err);
  }
};

// PATCH /api/hiring/my-invites/:id/respond  (Learner)
exports.respondToInvite = async (req, res, next) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid invite ID.' });
    }

    const pipeline = await HiringPipeline.findById(req.params.id);
    if (!pipeline) {
      return res.status(404).json({ message: 'Interview invite not found.' });
    }
    if (String(pipeline.candidate) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: this invite does not belong to you.' });
    }
    if (pipeline.candidateResponse === 'none') {
      return res.status(400).json({ message: 'No interview invite has been sent yet.' });
    }

    const { decision } = req.body || {};
    if (!['accepted', 'declined'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be "accepted" or "declined".' });
    }

    pipeline.candidateResponse = decision;
    pipeline.respondedAt = new Date();
    await pipeline.save();

    return res.json({
      success: true,
      message:
        decision === 'accepted'
          ? 'Invite accepted! Your name and email are now shared with this hiring partner.'
          : 'Invite declined. Your contact details remain private.',
      invite: pipeline,
    });
  } catch (err) {
    return next(err);
  }
};
