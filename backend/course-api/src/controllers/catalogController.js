const mongoose = require('mongoose');
const Course = require('../../../models/Course');
const Skill = require('../../../models/Skill');
const CareerTrack = require('../../../models/CareerTrack');
const Enrollment = require('../../../models/Enrollment');
const Review = require('../../../models/Review');
const integrations = require('../services/integrations');
const { getReadinessLabel } = require('../services/outcomeMetrics');

function escapeRegex(value) {
  return String(value || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseIds(value) {
  if (!value) return [];
  const values = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(values.map((id) => String(id).trim()).filter((id) => mongoose.isValidObjectId(id)))];
}

async function ratingStats(courseIds) {
  if (!courseIds.length) return new Map();
  const rows = await Review.aggregate([
    { $match: { targetType: 'course', targetId: { $in: courseIds } } },
    {
      $group: {
        _id: '$targetId',
        sampleCount: { $sum: { $cond: ['$isDemo', 1, 0] } },
        sampleTotal: { $sum: { $cond: ['$isDemo', '$rating', 0] } },
        sampleFiveStarCount: {
          $sum: { $cond: [{ $and: ['$isDemo', { $eq: ['$rating', 5] }] }, 1, 0] },
        },
        realCount: { $sum: { $cond: ['$isDemo', 0, 1] } },
        realTotal: { $sum: { $cond: ['$isDemo', 0, '$rating'] } },
        realFiveStarCount: {
          $sum: { $cond: [{ $and: [{ $ne: ['$isDemo', true] }, { $eq: ['$rating', 5] }] }, 1, 0] },
        },
      },
    },
  ]);
  return new Map(rows.map((row) => {
    const useDemo = row.realCount === 0;
    const count = useDemo ? row.sampleCount : row.realCount;
    const total = useDemo ? row.sampleTotal : row.realTotal;
    return [String(row._id), {
      averageRating: Math.round((total / count) * 10) / 10,
      count,
      fiveStarCount: useDemo ? row.sampleFiveStarCount : row.realFiveStarCount,
      demoReviewCount: row.sampleCount,
      ratingIsDemo: useDemo && row.sampleCount > 0,
    }];
  }));
}

async function enrollmentStats(courseIds) {
  if (!courseIds.length) return new Map();
  const rows = await Enrollment.aggregate([
    { $match: { course: { $in: courseIds }, status: { $in: ['active', 'completed'] } } },
    { $group: { _id: '$course', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
}

async function listCatalogCourses(req, res, next) {
  try {
    const { q = '', level, minPrice, maxPrice, free, sort = 'relevance', page = 1, limit = 12 } = req.query;
    const filter = { status: { $in: ['approved', 'published'] } };
    const skillIds = parseIds(req.query.skills);
    if (skillIds.length) filter.skills = { $in: skillIds.map((id) => new mongoose.Types.ObjectId(id)) };
    if (level && ['beginner', 'intermediate', 'advanced', 'all-levels'].includes(level)) filter.level = level;
    if (String(free).toLowerCase() === 'true') filter.isFree = true;
    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== undefined) filter.price.$gte = Math.max(0, Number(minPrice) || 0);
      if (maxPrice !== undefined) filter.price.$lte = Math.max(0, Number(maxPrice) || 0);
    }

    const escaped = escapeRegex(q);
    if (escaped) {
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { title: regex },
        { description: regex },
        { instructorName: regex },
      ];
      const matchingSkills = await Skill.find({
        $or: [{ name: regex }, { slug: regex }, { aliases: regex }],
      }).select('_id').lean();
      if (matchingSkills.length) filter.$or.push({ skills: { $in: matchingSkills.map((skill) => skill._id) } });
    }

    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));
    const docs = await Course.find(filter)
      .populate('skills', 'name slug category')
      .populate('instructor', 'name')
      .lean();
    const ids = docs.map((course) => course._id);
    const [ratings, enrollments] = await Promise.all([ratingStats(ids), enrollmentStats(ids)]);
    let courses = docs.map((course) => {
      const rating = ratings.get(String(course._id));
      return {
        ...course,
        averageRating: rating?.averageRating ?? null,
        reviewCount: rating?.count || 0,
        demoReviewCount: rating?.demoReviewCount || 0,
        ratingIsDemo: Boolean(rating?.ratingIsDemo),
        enrollmentCount: enrollments.get(String(course._id)) || 0,
        enrolled: false,
      };
    });

    const minRating = Number(req.query.minRating || 0);
    if (minRating > 0) courses = courses.filter((course) => (course.averageRating || 0) >= minRating);

    if (req.user?.role === 'learner') {
      const learnerEnrollments = await Enrollment.find({
        learner: req.user.id,
        course: { $in: ids },
        status: { $in: ['active', 'completed'] },
      }).select('course').lean();
      const enrolledIds = new Set(learnerEnrollments.map((item) => String(item.course)));
      courses = courses.map((course) => ({ ...course, enrolled: enrolledIds.has(String(course._id)) }));
    }

    if (sort === 'newest') courses.sort((a, b) => new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt));
    if (sort === 'price-low') courses.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === 'price-high') courses.sort((a, b) => Number(b.price) - Number(a.price));
    if (sort === 'rating') courses.sort((a, b) => (b.averageRating || 0) - (a.averageRating || 0));
    if (sort === 'most-enrolled') courses.sort((a, b) => b.enrollmentCount - a.enrollmentCount);

    const total = courses.length;
    const paged = courses.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    res.json({ courses: paged, pagination: { page: currentPage, limit: pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) } });
  } catch (error) {
    next(error);
  }
}

async function calculateTrackReadiness(learnerId, track) {
  if (!learnerId) return { score: 0, courses: [] };
  const courseIds = (track.courses || []).map((course) => course._id || course);
  const enrollments = await Enrollment.find({
    learner: learnerId,
    course: { $in: courseIds },
    status: { $in: ['active', 'completed'] },
  }).select('course progressPercent status').lean();
  const enrollmentMap = new Map(enrollments.map((item) => [String(item.course), item]));
  const progressCourses = courseIds.map((courseId) => {
    const enrollment = enrollmentMap.get(String(courseId));
    const progressPercent = enrollment?.status === 'completed'
      ? 100
      : Math.max(0, Math.min(100, Number(enrollment?.progressPercent || 0)));
    return { course: courseId, progressPercent };
  });
  const total = progressCourses.reduce((sum, item) => sum + item.progressPercent, 0);
  const score = courseIds.length ? Math.round(total / courseIds.length) : 0;
  const beginnerThreshold = Math.max(0, Number(process.env.READINESS_BEGINNER_READY_THRESHOLD || 40));
  const almostThreshold = Math.max(beginnerThreshold, Number(process.env.READINESS_ALMOST_THERE_THRESHOLD || 80));
  const label = getReadinessLabel(score, beginnerThreshold, almostThreshold);
  return {
    score,
    label,
    courses: progressCourses,
    completedCourses: progressCourses.filter((item) => item.progressPercent >= 100).length,
    totalCourses: courseIds.length,
    nextCourse: progressCourses.find((item) => item.progressPercent < 100)?.course || null,
  };
}

async function listCatalogTracks(req, res, next) {
  try {
    const { q = '', targetRole = '', minPrice, maxPrice, free, sort = 'relevance', page = 1, limit = 12 } = req.query;
    const filter = { status: { $in: ['approved', 'published'] } };
    if (String(free).toLowerCase() === 'true') filter.isFree = true;
    if (targetRole) filter.targetRole = new RegExp(escapeRegex(targetRole), 'i');
    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== undefined) filter.price.$gte = Math.max(0, Number(minPrice) || 0);
      if (maxPrice !== undefined) filter.price.$lte = Math.max(0, Number(maxPrice) || 0);
    }
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: regex }, { description: regex }, { targetRole: regex }];
    }

    const currentPage = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));
    const docs = await CareerTrack.find(filter)
      .populate({
        path: 'courses',
        select: 'title level skills thumbnailUrl price isFree',
        populate: { path: 'skills', select: 'name slug category' },
      })
      .populate('instructor', 'name')
      .lean();
    let tracks = docs;

    if (req.user?.role === 'learner') {
      tracks = await Promise.all(docs.map(async (track) => ({
        ...track,
        readiness: await calculateTrackReadiness(req.user.id, track),
      })));
    }
    if (sort === 'newest') tracks.sort((a, b) => new Date(b.approvedAt || b.createdAt) - new Date(a.approvedAt || a.createdAt));
    if (sort === 'price-low') tracks.sort((a, b) => Number(a.price) - Number(b.price));
    if (sort === 'price-high') tracks.sort((a, b) => Number(b.price) - Number(a.price));

    const total = tracks.length;
    const paged = tracks.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    res.json({ tracks: paged, pagination: { page: currentPage, limit: pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) } });
  } catch (error) {
    next(error);
  }
}

async function getRecommendations(req, res, next) {
  try {
    const missing = await integrations.getLearnerMissingSkills(req.user.id);
    const suggested = await integrations.getLearnerSuggestedSkills(req.user.id);
    const missingValues = missing.skills.flatMap((item) => {
      const skill = item.skill || item;
      return [skill._id, skill.slug, skill.name].filter(Boolean).map(String);
    });
    const suggestedValues = suggested.skills.flatMap((skill) =>
      [skill.skillId, skill._id, skill.slug, skill.name].filter(Boolean).map(String)
    );
    const values = [...new Set([...missingValues, ...suggestedValues])];
    const ids = values.filter((value) => mongoose.isValidObjectId(value));
    const names = values.filter((value) => !mongoose.isValidObjectId(value));
    const matchingSkills = values.length
      ? await Skill.find({
          $or: [
            ...(ids.length ? [{ _id: { $in: ids } }] : []),
            ...(names.length
              ? [{ name: { $in: names.map((name) => new RegExp(`^${escapeRegex(name)}$`, 'i')) } },
                { slug: { $in: names.map((name) => new RegExp(`^${escapeRegex(name)}$`, 'i')) } },
                { aliases: { $in: names.map((name) => new RegExp(`^${escapeRegex(name)}$`, 'i')) } }]
              : []),
          ],
        }).select('_id name slug').lean()
      : [];
    const matchingSkillIds = matchingSkills.map((skill) => skill._id);
    const missingKeys = new Set(missingValues.map((value) => value.toLowerCase()));
    const suggestedKeys = new Set(suggestedValues.map((value) => value.toLowerCase()));
    const [enrollments, selectedTracks] = await Promise.all([
      Enrollment.find({ learner: req.user.id, status: { $in: ['active', 'completed'] } })
        .select('course careerTrack status progressPercent')
        .lean(),
      CareerTrack.find({
        _id: {
          $in: await Enrollment.distinct('careerTrack', {
            learner: req.user.id,
            careerTrack: { $ne: null },
            status: { $in: ['active', 'completed'] },
          }),
        },
        status: { $in: ['approved', 'published'] },
      })
        .populate({
          path: 'courses',
          select: 'title level skills thumbnailUrl price isFree',
          populate: { path: 'skills', select: 'name slug category' },
        })
        .lean(),
    ]);
    const completedIds = new Set(
      enrollments
        .filter((item) => item.status === 'completed' || Number(item.progressPercent || 0) >= 100)
        .map((item) => String(item.course))
    );
    const selectedTrackIds = new Set(selectedTracks.map((track) => String(track._id)));
    const selectedTrackCourseIds = [...new Set(
      selectedTracks.flatMap((track) => (track.courses || []).map((course) => String(course._id)))
    )].filter((id) => !completedIds.has(id));
    const candidateIds = [...new Set(selectedTrackCourseIds)];
    const courseFilter = {
      status: { $in: ['approved', 'published'] },
      ...(completedIds.size ? { _id: { $nin: [...completedIds] } } : {}),
      $or: [
        ...(matchingSkillIds.length ? [{ skills: { $in: matchingSkillIds } }] : []),
        ...(candidateIds.length ? [{ _id: { $in: candidateIds } }] : []),
      ],
    };
    const [courses, tracks] = await Promise.all([
      Course.find(courseFilter)
        .populate('skills', 'name slug category')
        .populate('instructor', 'name')
        .sort({ publishedAt: -1 })
        .limit(12)
        .lean(),
      CareerTrack.find({ status: { $in: ['approved', 'published'] } })
        .populate({
          path: 'courses',
          select: 'title level skills thumbnailUrl price isFree',
          populate: { path: 'skills', select: 'name slug category' },
        })
        .sort({ approvedAt: -1 })
        .limit(20)
        .lean(),
    ]);
    const recommendableTracks = tracks.filter((track) =>
      selectedTrackIds.has(String(track._id)) ||
      (track.courses || []).some((course) =>
        (course.skills || []).some((skill) =>
          matchingSkillIds.some((id) => String(id) === String(skill._id))
        )
      )
    );
    const recommendedCourses = courses.map((course) => {
      const matchedSkills = (course.skills || []).filter((skill) =>
        matchingSkillIds.some((id) => String(id) === String(skill._id))
      );
      const matchedKeys = matchedSkills.flatMap((skill) =>
        [skill._id, skill.slug, skill.name].filter(Boolean).map((value) => String(value).toLowerCase())
      );
      const trackNames = selectedTracks
        .filter((track) => (track.courses || []).some((item) => String(item._id) === String(course._id)))
        .map((track) => track.title);
      const reasons = [];
      if (matchedKeys.some((key) => missingKeys.has(key))) reasons.push('Builds a missing skill');
      if (matchedKeys.some((key) => suggestedKeys.has(key))) reasons.push('Matches an AI-suggested skill');
      if (trackNames.length) reasons.push(`Part of ${trackNames.join(', ')}`);
      return { ...course, recommendationReasons: reasons };
    });
    res.json({
      missingSkills: missing.skills,
      suggestedSkills: suggested.skills,
      recommendedCourses,
      fillSkillGaps: recommendedCourses
        .filter((course) => course.recommendationReasons.some((reason) => reason.includes('missing')))
        .map((course) => {
          return {
            ...course,
            recommendationReason: course.recommendationReasons[0],
          };
        }),
      suggestedByCV: recommendedCourses
        .filter((course) => course.recommendationReasons.some((reason) => reason.includes('AI-suggested')))
        .map((course) => ({ ...course, recommendationReason: 'Matches an AI-suggested skill' })),
      popularRightNow: await Course.find({ status: { $in: ['approved', 'published'] } })
        .select('_id title price isFree thumbnailUrl')
        .sort({ publishedAt: -1 })
        .limit(3)
        .lean(),
      recommendedTracks: recommendableTracks,
      cacheHintSeconds: 300,
    });
  } catch (error) {
    next(error);
  }
}

async function getTrackReadiness(req, res, next) {
  try {
    const track = await CareerTrack.findOne({ _id: req.params.id, status: { $in: ['approved', 'published'] } })
      .populate('courses', 'title level thumbnailUrl price isFree skills')
      .lean();
    if (!track) return res.status(404).json({ message: 'Published career track not found.' });
    const readiness = await calculateTrackReadiness(req.user.id, track);
    res.json({ track, readiness });
  } catch (error) {
    next(error);
  }
}

async function getCatalogCourseDetail(req, res, next) {
    try {
      const course = await Course.findOne({
        _id: req.params.id,
        status: { $in: ['approved', 'published'] },
      })
        .populate('skills', 'name slug category')
        .populate('instructor', 'name email')
        .lean();
      if (!course) return res.status(404).json({ message: 'Published course not found.' });

      const enrolled =
        req.user?.role === 'learner'
          ? Boolean(await Enrollment.exists({
              learner: req.user.id,
              course: course._id,
              status: { $in: ['active', 'completed'] },
            }))
          : false;
      const [ratingMap, enrollmentCount] = await Promise.all([
        ratingStats([course._id]),
        Enrollment.countDocuments({
          course: course._id,
          status: { $in: ['active', 'completed'] },
        }),
      ]);
      const rating = ratingMap.get(String(course._id));
      const previewOnly = !enrolled;
      const curriculum = (course.sections || []).map((section) => ({
        _id: section._id,
        title: section.title,
        order: section.order,
        durationMinutes: (section.lessons || []).reduce(
          (total, lesson) => total + Number(lesson.durationMinutes || 0),
          0
        ),
        lessons: (section.lessons || []).map((lesson) => ({
          _id: lesson._id,
          title: lesson.title,
          type: lesson.type,
          durationMinutes: Number(lesson.durationMinutes || 0),
          isPreview: Boolean(lesson.isPreview),
          locked: previewOnly && !lesson.isPreview,
        })),
      }));

      res.json({
        course: {
          ...course,
          enrolled,
          enrollmentCount,
          rating: rating
            ? {
                averageRating: Math.round(rating.averageRating * 10) / 10,
                count: rating.count,
                fiveStarCount: rating.fiveStarCount,
                isDemo: rating.ratingIsDemo,
              }
            : { averageRating: null, count: 0, fiveStarCount: 0 },
        },
        curriculum,
        previewOnly,
      });
    } catch (error) {
      next(error);
    }
}

async function getCatalogTrackDetail(req, res, next) {
    try {
      const track = await CareerTrack.findOne({
        _id: req.params.id,
        status: { $in: ['approved', 'published'] },
      })
        .populate({
          path: 'courses',
          select: 'title description level skills thumbnailUrl price isFree status',
          populate: { path: 'skills', select: 'name slug category' },
        })
        .populate('instructor', 'name')
        .lean();
      if (!track) return res.status(404).json({ message: 'Published career track not found.' });
      const readiness =
        req.user?.role === 'learner'
          ? await calculateTrackReadiness(req.user.id, track)
          : { score: 0, courses: [] };
      res.json({ track, readiness });
    } catch (error) {
      next(error);
    }
}

module.exports = {
  listCatalogCourses,
  listCatalogTracks,
  getRecommendations,
  getTrackReadiness,
  calculateTrackReadiness,
  getCatalogCourseDetail,
  getCatalogTrackDetail,
};
