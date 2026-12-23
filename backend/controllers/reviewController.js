const mongoose = require('mongoose');
const Review = require('../models/Review');
const { REVIEW_TARGET_TYPES } = require('../models/Review');
const Course = require('../models/Course');
const User = require('../models/User');
const JobPost = require('../models/JobPost');

function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ''));
}

/**
 * Resolve the target entity and determine its SkillBridge owner User ID (if any).
 * Adzuna job listings (source === 'adzuna') have recruiter === null and therefore NO owner.
 */
async function resolveReviewTarget(targetType, targetId) {
  if (!REVIEW_TARGET_TYPES.includes(targetType) || !isValidObjectId(targetId)) {
    return null;
  }

  if (targetType === 'course') {
    const course = await Course.findById(targetId)
      .select('_id title status instructor instructorName')
      .lean();
    if (!course) return null;
    return {
      id: String(course._id),
      title: course.title,
      ownerId: course.instructor ? String(course.instructor) : null,
      ownerName: course.instructorName || 'Course Instructor',
      isExternal: false,
    };
  }

  if (targetType === 'instructor') {
    const instructor = await User.findOne({ _id: targetId, role: 'instructor' })
      .select('_id name email role')
      .lean();
    if (!instructor) return null;
    return {
      id: String(instructor._id),
      title: instructor.name || 'Instructor',
      ownerId: String(instructor._id),
      ownerName: instructor.name || 'Instructor',
      isExternal: false,
    };
  }

  if (targetType === 'job') {
    const job = await JobPost.findById(targetId).lean();
    if (!job) return null;
    const isExternal = job.source === 'adzuna';
    return {
      id: String(job._id),
      title: job.title,
      ownerId: isExternal ? null : job.recruiter ? String(job.recruiter) : null,
      ownerName: job.recruiterName || job.companyName || '',
      isExternal,
      source: job.source || 'recruiter',
    };
  }

  return null;
}

async function computeSummary(targetType, targetId, { demoOnly = false, realOnly = false } = {}) {
  const objectId = new mongoose.Types.ObjectId(String(targetId));
  const [agg] = await Review.aggregate([
    {
      $match: {
        targetType,
        targetId: objectId,
        ...(demoOnly ? { isDemo: true } : {}),
        ...(realOnly ? { isDemo: { $ne: true } } : {}),
      },
    },
    {
      $group: {
        _id: null,
        totalReviews: { $sum: 1 },
        averageRating: { $avg: '$rating' },
        r1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
        r2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
        r3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
        r4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
        r5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
      },
    },
  ]);

  if (!agg) {
    return {
      totalReviews: 0,
      averageRating: 0,
      breakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      isDemo: demoOnly,
    };
  }

  return {
    totalReviews: agg.totalReviews,
    averageRating: Math.round(agg.averageRating * 10) / 10,
    isDemo: demoOnly,
    breakdown: {
      1: agg.r1,
      2: agg.r2,
      3: agg.r3,
      4: agg.r4,
      5: agg.r5,
    },
  };
}

async function listReviews(req, res, next) {
  try {
    const { targetType, targetId } = req.params;
    const target = await resolveReviewTarget(targetType, targetId);
    if (!target) {
      return res.status(404).json({ message: 'Review target not found.' });
    }

    const allReviews = await Review.find({ targetType, targetId })
      .sort({ createdAt: -1 })
      .lean();
    const hasRealReviews = targetType === 'course' && allReviews.some((review) => !review.isDemo);
    const isDemo = targetType === 'course' && !hasRealReviews && allReviews.some((review) => review.isDemo);
    const reviews = targetType !== 'course'
      ? allReviews
      : allReviews.filter((review) => (hasRealReviews ? !review.isDemo : Boolean(review.isDemo)));
    const summary = await computeSummary(targetType, targetId, {
      demoOnly: isDemo,
      realOnly: targetType === 'course' && hasRealReviews,
    });

    const viewerId = req.user?.id ? String(req.user.id) : null;
    const isTargetOwner = Boolean(viewerId && target.ownerId && viewerId === target.ownerId);

    const enriched = reviews.map((rev) => ({
      ...rev,
      canEdit: Boolean(viewerId && String(rev.reviewer) === viewerId),
      canReply: Boolean(isTargetOwner && !rev.ownerReply),
    }));

    return res.json({
      target: {
        targetType,
        targetId: target.id,
        title: target.title,
        ownerId: target.ownerId,
        isExternal: target.isExternal,
      },
      summary,
      isTargetOwner,
      reviews: enriched,
    });
  } catch (err) {
    return next(err);
  }
}

async function createReview(req, res, next) {
  try {
    const { targetType, targetId } = req.params;
    const target = await resolveReviewTarget(targetType, targetId);
    if (!target) {
      return res.status(404).json({ message: 'Review target not found.' });
    }

    if (target.ownerId && String(target.ownerId) === String(req.user.id)) {
      return res.status(403).json({
        message: 'Owners cannot review their own course, profile, or job listing.',
      });
    }

    const rating = Number(req.body?.rating);
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be an integer between 1 and 5.' });
    }
    if (comment.length < 10 || comment.length > 2000) {
      return res.status(400).json({ message: 'Review comment must be between 10 and 2000 characters.' });
    }

    const existing = await Review.findOne({
      targetType,
      targetId,
      reviewer: req.user.id,
    }).lean();
    if (existing) {
      return res.status(409).json({
        message: 'You have already reviewed this item. You can edit your existing review instead.',
      });
    }

    const created = await Review.create({
      targetType,
      targetId,
      reviewer: req.user.id,
      reviewerName: req.user.name || 'SkillBridge Member',
      reviewerRole: req.user.role || 'learner',
      rating,
      title,
      comment,
    });

    const summary = await computeSummary(targetType, targetId);
    return res.status(201).json({ review: created.toObject(), summary });
  } catch (err) {
    return next(err);
  }
}

async function updateReview(req, res, next) {
  try {
    const { reviewId } = req.params;
    if (!isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }

    const review = await Review.findById(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found.' });
    }

    if (String(review.reviewer) !== String(req.user.id)) {
      return res.status(403).json({ message: 'Forbidden: you can only edit your own review.' });
    }

    if (req.body?.rating !== undefined) {
      const rating = Number(req.body.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({ message: 'Rating must be an integer between 1 and 5.' });
      }
      review.rating = rating;
    }

    if (req.body?.title !== undefined) {
      review.title = String(req.body.title || '').trim();
    }

    if (req.body?.comment !== undefined) {
      const comment = String(req.body.comment || '').trim();
      if (comment.length < 10 || comment.length > 2000) {
        return res.status(400).json({ message: 'Review comment must be between 10 and 2000 characters.' });
      }
      review.comment = comment;
    }

    await review.save();
    const summary = await computeSummary(review.targetType, review.targetId);
    return res.json({ review: review.toObject(), summary });
  } catch (err) {
    return next(err);
  }
}

async function deleteReview(req, res, next) {
  try {
    const { reviewId } = req.params;
    if (!isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }

    const review = await Review.findById(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found.' });
    }

    const isAuthor = String(review.reviewer) === String(req.user.id);
    const isAdmin = req.user.role === 'admin';
    if (!isAuthor && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden: you can only delete your own review.' });
    }

    const { targetType, targetId } = review;
    await review.deleteOne();
    const summary = await computeSummary(targetType, targetId);
    return res.json({ message: 'Review deleted.', id: String(reviewId), summary });
  } catch (err) {
    return next(err);
  }
}

/**
 * Owner single-reply endpoint:
 * - Only the verified owner of the target (course instructor, instructor themselves, or local recruiter) can reply.
 * - Adzuna jobs (ownerId === null) cannot receive owner replies.
 * - Each review allows at most ONE owner reply (subsequent attempts return 409 Conflict).
 */
async function replyToReview(req, res, next) {
  try {
    const { reviewId } = req.params;
    if (!isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }

    const review = await Review.findById(reviewId);
    if (!review) {
      return res.status(404).json({ message: 'Review not found.' });
    }

    const target = await resolveReviewTarget(review.targetType, review.targetId);
    if (!target) {
      return res.status(404).json({ message: 'Associated review target no longer exists.' });
    }

    if (!target.ownerId || String(target.ownerId) !== String(req.user.id)) {
      return res.status(403).json({
        message: 'Forbidden: only the verified owner of this listing or course can reply to reviews.',
      });
    }

    if (review.ownerReply) {
      return res.status(409).json({
        message: 'Owner reply already exists. Owners can only reply once per review.',
      });
    }

    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (body.length < 2 || body.length > 1500) {
      return res.status(400).json({ message: 'Reply must be between 2 and 1500 characters.' });
    }

    review.ownerReply = {
      body,
      repliedBy: req.user.id,
      repliedByName: req.user.name || target.ownerName || 'Owner',
      repliedAt: new Date(),
    };

    await review.save();
    return res.status(201).json({ review: review.toObject() });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listReviews,
  createReview,
  updateReview,
  deleteReview,
  replyToReview,
};