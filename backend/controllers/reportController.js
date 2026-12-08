const mongoose = require('mongoose');
const Report = require('../models/Report');
const {
  REPORT_TARGET_TYPES,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
} = require('../models/Report');
const Course = require('../models/Course');
const JobPost = require('../models/JobPost');
const Review = require('../models/Review');

const CATEGORY_SEVERITY_WEIGHTS = {
  fraud_or_scam: 35,
  harassment: 30,
  inappropriate_content: 20,
  copyright: 15,
  misinformation: 15,
  spam: 10,
  other: 5,
};

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

function isAllowedEvidenceUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function resolveReportTargetSnapshot(targetType, targetId) {
  const cleanId = String(targetId || '').trim();
  if (!REPORT_TARGET_TYPES.includes(targetType) || !cleanId) {
    return null;
  }

  if (targetType === 'course') {
    if (!isValidObjectId(cleanId)) return null;
    const course = await Course.findById(cleanId)
      .select('_id title instructorName status')
      .lean();
    if (!course) return null;
    return {
      title: course.title,
      subtitle: `Course (${course.status})`,
      authorName: course.instructorName || 'Instructor',
      source: 'course',
    };
  }

  if (targetType === 'job') {
    if (!isValidObjectId(cleanId)) return null;
    const job = await JobPost.findById(cleanId)
      .select('_id title source recruiterName companyName marketLabel')
      .lean();
    if (!job) return null;
    const isAdzuna = job.source === 'adzuna';
    return {
      title: job.title,
      subtitle: isAdzuna
        ? `Adzuna Listing${job.marketLabel ? ` • ${job.marketLabel}` : ''}`
        : 'SkillBridge Recruiter Job',
      authorName: isAdzuna ? job.companyName || 'Adzuna' : job.recruiterName || 'Recruiter',
      source: job.source || 'recruiter',
    };
  }

  if (targetType === 'review') {
    if (!isValidObjectId(cleanId)) return null;
    const review = await Review.findById(cleanId)
      .select('_id targetType rating title comment reviewerName')
      .lean();
    if (!review) return null;
    return {
      title: review.title || `${review.rating}★ Review on ${review.targetType}`,
      subtitle: review.comment.slice(0, 120),
      authorName: review.reviewerName || 'Reviewer',
      source: `review:${review.targetType}`,
    };
  }

  if (targetType === 'forum_post') {
    // Supports both MongoDB ObjectId threads and Module 1 discussion store IDs
    try {
      const discussionStore = require('../modules/discussions/data/discussionStore');
      if (discussionStore && typeof discussionStore.getThreadById === 'function') {
        const thread = await discussionStore.getThreadById(cleanId);
        if (thread) {
          return {
            title: thread.title || 'Forum Discussion Thread',
            subtitle: `Forum (${thread.category || 'general'})`,
            authorName: thread.authorName || 'Forum Member',
            source: 'forum',
          };
        }
      }
    } catch {
      // Fallback if discussionStore signature differs
    }

    return {
      title: `Forum Post #${cleanId}`,
      subtitle: 'Community Forum',
      authorName: 'Forum Member',
      source: 'forum',
    };
  }

  return null;
}

function computeGroupPriority({ reports }) {
  const openReports = reports.filter((r) => r.status === 'open' || r.status === 'under_review');
  const activeSet = openReports.length > 0 ? openReports : reports;

  const volumeScore = activeSet.length * 15;
  const maxCategoryScore = activeSet.reduce(
    (max, r) => Math.max(max, CATEGORY_SEVERITY_WEIGHTS[r.category] || 5),
    0
  );
  const evidenceCount = activeSet.reduce((sum, r) => sum + (r.evidence?.length || 0), 0);
  const evidenceScore = evidenceCount > 0 ? 10 : 0;

  const oldestCreated = activeSet.reduce((min, r) => {
    const t = new Date(r.createdAt).getTime();
    return Number.isFinite(t) && t < min ? t : min;
  }, Date.now());
  const ageHours = Math.max(0, (Date.now() - oldestCreated) / (1000 * 60 * 60));
  const ageScore = Math.min(15, Math.floor(ageHours / 6));

  const priorityScore = volumeScore + maxCategoryScore + evidenceScore + ageScore;

  let priorityTier = 'low';
  if (priorityScore >= 65) priorityTier = 'critical';
  else if (priorityScore >= 45) priorityTier = 'high';
  else if (priorityScore >= 25) priorityTier = 'medium';

  return {
    priorityScore,
    priorityTier,
    openCount: openReports.length,
    totalCount: reports.length,
    evidenceCount,
  };
}

async function createReport(req, res, next) {
  try {
    const targetType = String(req.body?.targetType || '').trim();
    const targetId = String(req.body?.targetId || '').trim();
    const category = String(req.body?.category || '').trim();
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const rawEvidence = Array.isArray(req.body?.evidence) ? req.body.evidence : [];

    if (!REPORT_TARGET_TYPES.includes(targetType)) {
      return res.status(400).json({
        message: `Invalid targetType. Must be one of: ${REPORT_TARGET_TYPES.join(', ')}.`,
      });
    }
    if (!targetId) {
      return res.status(400).json({ message: 'targetId is required.' });
    }
    if (!REPORT_CATEGORIES.includes(category)) {
      return res.status(400).json({
        message: `Invalid category. Must be one of: ${REPORT_CATEGORIES.join(', ')}.`,
      });
    }
    if (description.length < 10 || description.length > 2000) {
      return res.status(400).json({
        message: 'Description must be between 10 and 2000 characters.',
      });
    }
    if (rawEvidence.length > 4) {
      return res.status(400).json({ message: 'Maximum 4 evidence screenshots allowed per report.' });
    }

    const sanitizedEvidence = [];
    for (const item of rawEvidence) {
      const url = typeof item === 'string' ? item.trim() : String(item?.url || '').trim();
      if (!isAllowedEvidenceUrl(url)) {
        return res.status(400).json({ message: 'Each evidence screenshot must have a valid HTTP(S) URL.' });
      }
      sanitizedEvidence.push({
        url,
        publicId: typeof item?.publicId === 'string' ? item.publicId.trim() : '',
        format: typeof item?.format === 'string' ? item.format.trim() : '',
        bytes: Number.isFinite(Number(item?.bytes)) ? Number(item.bytes) : 0,
      });
    }

    const snapshot = await resolveReportTargetSnapshot(targetType, targetId);
    if (!snapshot) {
      return res.status(404).json({ message: 'Reported item could not be found.' });
    }

    const existingOpen = await Report.findOne({
      targetType,
      targetId,
      reporter: req.user.id,
      status: { $in: ['open', 'under_review'] },
    }).lean();

    if (existingOpen) {
      return res.status(409).json({
        message: 'You already have an active report open for this item.',
      });
    }

    const created = await Report.create({
      targetType,
      targetId,
      targetSnapshot: snapshot,
      reporter: req.user.id,
      reporterName: req.user.name || 'SkillBridge Member',
      reporterRole: req.user.role || 'learner',
      category,
      description,
      evidence: sanitizedEvidence,
      status: 'open',
    });

    return res.status(201).json({ report: created.toObject() });
  } catch (err) {
    return next(err);
  }
}

async function listMyReports(req, res, next) {
  try {
    const reports = await Report.find({ reporter: req.user.id })
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ reports });
  } catch (err) {
    return next(err);
  }
}

/**
 * Admin moderation queue:
 * Groups reports by (targetType, targetId) and orders groups by descending priorityScore.
 */
async function listGroupedAdminReports(req, res, next) {
  try {
    const statusFilter = String(req.query?.status || 'active').trim();
    const targetTypeFilter = String(req.query?.targetType || '').trim();

    const query = {};
    if (statusFilter === 'active') {
      query.status = { $in: ['open', 'under_review'] };
    } else if (REPORT_STATUSES.includes(statusFilter)) {
      query.status = statusFilter;
    }

    if (REPORT_TARGET_TYPES.includes(targetTypeFilter)) {
      query.targetType = targetTypeFilter;
    }

    const reports = await Report.find(query).sort({ createdAt: -1 }).lean();

    const groupMap = new Map();
    for (const report of reports) {
      const key = `${report.targetType}:${report.targetId}`;
      if (!groupMap.has(key)) {
        groupMap.set(key, {
          groupKey: key,
          targetType: report.targetType,
          targetId: report.targetId,
          targetSnapshot: report.targetSnapshot || {},
          categories: new Set(),
          latestReportAt: report.createdAt,
          reports: [],
        });
      }
      const group = groupMap.get(key);
      group.reports.push(report);
      group.categories.add(report.category);
      if (new Date(report.createdAt) > new Date(group.latestReportAt)) {
        group.latestReportAt = report.createdAt;
      }
    }

    const groups = Array.from(groupMap.values())
      .map((group) => {
        const priority = computeGroupPriority({ reports: group.reports });
        const hasOpen = group.reports.some((r) => r.status === 'open');
        const hasUnderReview = group.reports.some((r) => r.status === 'under_review');
        const groupStatus = hasOpen
          ? 'open'
          : hasUnderReview
            ? 'under_review'
            : group.reports[0]?.status || 'resolved';

        return {
          groupKey: group.groupKey,
          targetType: group.targetType,
          targetId: group.targetId,
          targetSnapshot: group.targetSnapshot,
          categories: Array.from(group.categories),
          groupStatus,
          latestReportAt: group.latestReportAt,
          ...priority,
          reports: group.reports,
        };
      })
      .sort((a, b) => {
        if (b.priorityScore !== a.priorityScore) {
          return b.priorityScore - a.priorityScore;
        }
        return new Date(b.latestReportAt) - new Date(a.latestReportAt);
      });

    return res.json({ groups });
  } catch (err) {
    return next(err);
  }
}

async function resolveGroupedReports(req, res, next) {
  try {
    const targetType = String(req.params?.targetType || '').trim();
    const targetId = String(req.params?.targetId || '').trim();
    const status = String(req.body?.status || '').trim();
    const adminNote = typeof req.body?.adminNote === 'string' ? req.body.adminNote.trim() : '';

    if (!REPORT_TARGET_TYPES.includes(targetType) || !targetId) {
      return res.status(400).json({ message: 'Invalid report target identifier.' });
    }
    if (!['under_review', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be one of: under_review, resolved, dismissed.',
      });
    }

    const isClosed = status === 'resolved' || status === 'dismissed';
    const update = {
      status,
      adminNote,
      resolvedBy: isClosed ? req.user.id : null,
      resolvedAt: isClosed ? new Date() : null,
    };

    const result = await Report.updateMany(
      { targetType, targetId, status: { $in: ['open', 'under_review'] } },
      { $set: update }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: 'No active reports found for this target.' });
    }

    return res.json({
      message: `Updated ${result.modifiedCount} report(s) to ${status}.`,
      modifiedCount: result.modifiedCount,
      status,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createReport,
  listMyReports,
  listGroupedAdminReports,
  resolveGroupedReports,
  REPORT_CATEGORIES,
  REPORT_TARGET_TYPES,
};