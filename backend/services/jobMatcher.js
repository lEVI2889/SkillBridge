const mongoose = require('mongoose');
const CV = require('../models/CV');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');
const User = require('../models/User');

const REQUIRED_SKILL_WEIGHT = 2.0;
const NICE_TO_HAVE_SKILL_WEIGHT = 1.0;
const VERIFIED_SKILL_CREDIT = 1.0;
const UNVERIFIED_SKILL_CREDIT = 0.7;

/**
 * Determine whether a job should be classified as remote based on jobType or location text.
 */
function isRemoteJob(job) {
  if (!job) return false;
  if (job.jobType === 'remote') return true;
  return /\bremote\b/i.test(String(job.location || ''));
}

/**
 * Build a slug-keyed lookup map across skill slug, name, normalizedName, and aliases.
 */
function buildSkillCatalogLookup(catalogSkills) {
  const bySlug = new Map();
  for (const skill of catalogSkills || []) {
    const candidates = [skill.slug, skill.name, skill.normalizedName, ...(skill.aliases || [])];
    for (const item of candidates) {
      const slug = normalizeSkillSlug(item);
      if (slug && !bySlug.has(slug)) {
        bySlug.set(slug, skill);
      }
    }
  }
  return bySlug;
}

/**
 * Resolve a learner's active (or latest) CV skills and verifiedSkills against the shared Skill catalog.
 */
async function resolveLearnerSkills(userId) {
  const userIdStr = String(userId || '').trim();
  const emptyProfile = {
    activeCvId: null,
    activeCvName: '',
    cvSkillCount: 0,
    rawCvSkillCount: 0,
    verifiedSkillCount: 0,
    totalMappedSkillCount: 0,
    cvSkillIds: new Set(),
    verifiedSkillIds: new Set(),
    allSkillIds: new Set(),
  };

  if (!userIdStr) {
    return emptyProfile;
  }

  const cvPromise = CV.findOne({ userId: userIdStr, isActive: true })
    .lean()
    .then((active) => {
      if (active) return active;
      return CV.findOne({ userId: userIdStr }).sort({ updatedAt: -1, createdAt: -1 }).lean();
    });

  const userPromise = mongoose.Types.ObjectId.isValid(userIdStr)
    ? User.findById(userIdStr).select('verifiedSkills').lean()
    : Promise.resolve(null);

  const catalogPromise = Skill.find({})
    .select('_id name slug normalizedName aliases category')
    .lean();

  const [cv, user, catalogSkills] = await Promise.all([cvPromise, userPromise, catalogPromise]);

  const lookup = buildSkillCatalogLookup(catalogSkills);
  const cvSkillIds = new Set();
  const rawCvSkills = Array.isArray(cv?.skills) ? cv.skills : [];

  for (const entry of rawCvSkills) {
    const slug = normalizeSkillSlug(entry?.name);
    if (!slug) continue;
    const matched = lookup.get(slug);
    if (matched?._id) {
      cvSkillIds.add(String(matched._id));
    }
  }

  const catalogIdSet = new Set((catalogSkills || []).map((s) => String(s._id)));
  const verifiedSkillIds = new Set();
  for (const entry of user?.verifiedSkills || []) {
    const rawId = entry?.skill?._id || entry?.skill;
    if (!rawId) continue;
    const idStr = String(rawId);
    if (catalogIdSet.size === 0 || catalogIdSet.has(idStr)) {
      verifiedSkillIds.add(idStr);
    }
  }

  const allSkillIds = new Set([...cvSkillIds, ...verifiedSkillIds]);

  return {
    activeCvId: cv?._id ? String(cv._id) : null,
    activeCvName: cv?.fileName || '',
    cvSkillCount: cvSkillIds.size,
    rawCvSkillCount: rawCvSkills.length,
    verifiedSkillCount: verifiedSkillIds.size,
    totalMappedSkillCount: allSkillIds.size,
    cvSkillIds,
    verifiedSkillIds,
    allSkillIds,
  };
}

function normalizeSkillEntry(skill, tier) {
  if (!skill) return null;
  if (typeof skill === 'object' && skill._id) {
    return {
      _id: skill._id,
      name: skill.name || '',
      slug: skill.slug || normalizeSkillSlug(skill.name || ''),
      category: skill.category || 'General',
      tier,
    };
  }
  const idStr = String(skill);
  return {
    _id: idStr,
    name: '',
    slug: '',
    category: 'General',
    tier,
  };
}

/**
 * Compute weighted job match percentage plus matched/missing skill breakdowns.
 * Required skills carry weight 2.0, nice-to-have carry 1.0.
 * Verified skills earn full credit (1.0), unverified CV skills earn 0.7.
 */
function computeJobMatch(job, learnerSkillProfile) {
  const cvSkillIds = learnerSkillProfile?.cvSkillIds || new Set();
  const verifiedSkillIds = learnerSkillProfile?.verifiedSkillIds || new Set();

  const seenSkillIds = new Set();
  const slots = [];

  for (const skill of job?.requiredSkills || []) {
    const normalized = normalizeSkillEntry(skill, 'required');
    if (!normalized) continue;
    const idStr = String(normalized._id);
    if (seenSkillIds.has(idStr)) continue;
    seenSkillIds.add(idStr);
    slots.push({ ...normalized, idStr, weight: REQUIRED_SKILL_WEIGHT });
  }

  for (const skill of job?.niceToHaveSkills || []) {
    const normalized = normalizeSkillEntry(skill, 'niceToHave');
    if (!normalized) continue;
    const idStr = String(normalized._id);
    if (seenSkillIds.has(idStr)) continue;
    seenSkillIds.add(idStr);
    slots.push({ ...normalized, idStr, weight: NICE_TO_HAVE_SKILL_WEIGHT });
  }

  if (slots.length === 0) {
    return {
      percentage: 0,
      hasSkillTags: false,
      matchedSkills: [],
      missingSkills: [],
      verifiedMatchCount: 0,
      unverifiedMatchCount: 0,
      requiredMatched: 0,
      requiredTotal: 0,
    };
  }

  let totalWeight = 0;
  let earnedWeight = 0;
  let verifiedMatchCount = 0;
  let unverifiedMatchCount = 0;
  let requiredMatched = 0;
  let requiredTotal = 0;
  const matchedSkills = [];
  const missingSkills = [];

  for (const slot of slots) {
    totalWeight += slot.weight;
    if (slot.tier === 'required') {
      requiredTotal += 1;
    }

    const isVerified = verifiedSkillIds.has(slot.idStr);
    const isOnCv = cvSkillIds.has(slot.idStr);

    if (isVerified || isOnCv) {
      const credit = isVerified ? VERIFIED_SKILL_CREDIT : UNVERIFIED_SKILL_CREDIT;
      earnedWeight += slot.weight * credit;
      if (isVerified) {
        verifiedMatchCount += 1;
      } else {
        unverifiedMatchCount += 1;
      }
      if (slot.tier === 'required') {
        requiredMatched += 1;
      }
      matchedSkills.push({
        _id: slot._id,
        name: slot.name,
        slug: slot.slug,
        category: slot.category,
        verified: isVerified,
        tier: slot.tier,
      });
    } else {
      missingSkills.push({
        _id: slot._id,
        name: slot.name,
        slug: slot.slug,
        category: slot.category,
        tier: slot.tier,
      });
    }
  }

  const percentage =
    totalWeight > 0
      ? Math.max(0, Math.min(100, Math.round((earnedWeight / totalWeight) * 100)))
      : 0;

  return {
    percentage,
    hasSkillTags: true,
    matchedSkills,
    missingSkills,
    verifiedMatchCount,
    unverifiedMatchCount,
    requiredMatched,
    requiredTotal,
  };
}

module.exports = {
  REQUIRED_SKILL_WEIGHT,
  NICE_TO_HAVE_SKILL_WEIGHT,
  VERIFIED_SKILL_CREDIT,
  UNVERIFIED_SKILL_CREDIT,
  isRemoteJob,
  buildSkillCatalogLookup,
  resolveLearnerSkills,
  computeJobMatch,
};
