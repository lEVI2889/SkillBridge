const mongoose = require('../../../node_modules/mongoose');
const Course = require('../../../models/Course');
const Enrollment = require('../../../models/Enrollment');
const Payment = require('../../../models/Payment');
const User = require('../../../models/User');
const PayoutRequest = require('../models/PayoutRequest');
const EmploymentOutcome = require('../models/EmploymentOutcome');
const DemoHiringOutcome = require('../models/DemoHiringOutcome');
const integrations = require('../services/integrations');
const { roundBdt } = require('../../../utils/money');
const {
  splitTrackRevenue,
  calculateCompletionRate,
  calculateConversionAttribution,
} = require('../services/outcomeMetrics');

function dateRange(req) {
  const from = req.query.from ? new Date(req.query.from) : null;
  const to = req.query.to ? new Date(req.query.to) : null;
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to))) {
    to.setUTCHours(23, 59, 59, 999);
  }
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    return { error: 'Invalid date range.' };
  }
  if (from && to && from > to) return { error: 'The start date must be before the end date.' };
  return { validFrom: from, validTo: to };
}

function demoFilter(scope) {
  if (scope === 'demo') return { demo: true };
  if (scope === 'real') return { demo: { $ne: true } };
  return {};
}

function asPercentage(value, total) {
  return total ? Math.round((value / total) * 1000) / 10 : null;
}

async function outcomes(req, res, next) {
  try {
    const { validFrom, validTo, error: dateError } = dateRange(req);
    if (dateError) return res.status(400).json({ message: dateError });

    const scope = req.query.scope || 'real';
    if (!['real', 'demo', 'all'].includes(scope)) {
      return res.status(400).json({ message: 'scope must be real, demo, or all.' });
    }

    const courseFilter = {};
    let searchedInstructorIds = [];
    if (req.query.courseId) {
      if (!mongoose.isValidObjectId(req.query.courseId)) {
        return res.status(400).json({ message: 'Invalid courseId.' });
      }
      courseFilter._id = req.query.courseId;
    }

    if (req.user.role === 'instructor') {
      courseFilter.instructor = req.user.id;
    } else if (req.user.role === 'admin') {
      if (req.query.instructorId) {
        if (!mongoose.isValidObjectId(req.query.instructorId)) {
          return res.status(400).json({ message: 'Invalid instructorId.' });
        }
        courseFilter.instructor = req.query.instructorId;
      }
    } else {
      return res.status(403).json({ message: 'Forbidden: outcomes are for instructors and admins.' });
    }

    const search = String(req.query.search || '').trim().slice(0, 100);
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const matchingUsers = await User.find({
        role: 'instructor',
        $or: [{ name: regex }, { email: regex }],
      }).select('_id').lean();
      searchedInstructorIds = matchingUsers.map((user) => user._id);
      if (req.user.role === 'instructor') {
        const currentUser = await User.exists({
          _id: req.user.id,
          $or: [{ name: regex }, { email: regex }],
        });
        if (currentUser) searchedInstructorIds.push(req.user.id);
      }
      courseFilter.$or = [
        { title: regex },
        ...(searchedInstructorIds.length ? [{ instructor: { $in: searchedInstructorIds } }] : []),
      ];
    }

    const courses = await Course.find(courseFilter)
      .select('_id title instructor skills')
      .populate('skills', 'name slug')
      .populate('instructor', 'name email')
      .lean();
    const courseIds = courses.map((course) => course._id);
    const enrollmentFilter = {
      course: { $in: courseIds },
      ...demoFilter(scope),
    };
    if (validFrom || validTo) {
      enrollmentFilter.enrolledAt = {};
      if (validFrom) enrollmentFilter.enrolledAt.$gte = validFrom;
      if (validTo) enrollmentFilter.enrolledAt.$lte = validTo;
    }

    const enrollments = await Enrollment.find(enrollmentFilter)
      .select('learner course status progressPercent enrolledAt demo')
      .lean();
    const enrollmentLearnerIds = [...new Set(enrollments.map((item) => String(item.learner)))];
    const learnerNames = enrollmentLearnerIds.length
      ? await User.find({ _id: { $in: enrollmentLearnerIds } }).select('_id name').lean()
      : [];
    const learnerNameById = new Map(learnerNames.map((learner) => [String(learner._id), learner.name]));

    const paymentFilter = {
      status: 'success',
      ...demoFilter(scope),
      $or: [
        { itemType: 'course', itemId: { $in: courseIds } },
        { itemType: 'careerTrack', bundleCourses: { $in: courseIds } },
      ],
    };
    if (validFrom || validTo) {
      paymentFilter.paidAt = {};
      if (validFrom) paymentFilter.paidAt.$gte = validFrom;
      if (validTo) paymentFilter.paidAt.$lte = validTo;
    }
    const payments = await Payment.find(paymentFilter)
      .select('itemType itemId amount bundleCourses bundleCourseSnapshots paidAt demo')
      .lean();

    const enrollmentsByCourse = new Map();
    for (const enrollment of enrollments) {
      const key = String(enrollment.course);
      if (!enrollmentsByCourse.has(key)) enrollmentsByCourse.set(key, []);
      enrollmentsByCourse.get(key).push(enrollment);
    }

    const revenueByCourse = new Map();
    for (const payment of payments) {
      if (payment.itemType === 'course') {
        const key = String(payment.itemId);
        revenueByCourse.set(key, roundBdt((revenueByCourse.get(key) || 0) + Number(payment.amount || 0)));
      } else if (payment.itemType === 'careerTrack') {
        for (const allocation of splitTrackRevenue(payment.amount, payment.bundleCourseSnapshots || [])) {
          const key = allocation.course;
          if (!courseIds.some((id) => String(id) === key)) continue;
          revenueByCourse.set(key, roundBdt((revenueByCourse.get(key) || 0) + allocation.amount));
        }
      }
    }

    const cvResult = await integrations.getCvScans(null, {
      from: validFrom?.toISOString(),
      to: validTo?.toISOString(),
      scope,
    });
    const uniqueExposedScans = new Set();
    const uniqueConvertedScans = new Set();
    const uniqueInterviewedLearners = new Set();
    const uniqueHiredLearners = new Set();
    const hiringResult = await integrations.getHiringOutcomes(null, courseIds, {
      scope,
      from: validFrom?.toISOString(),
      to: validTo?.toISOString(),
    });
    const hiringByCourse = new Map();
    for (const outcome of hiringResult.outcomes) {
      const key = String(outcome.course);
      if (!hiringByCourse.has(key)) hiringByCourse.set(key, []);
      hiringByCourse.get(key).push(outcome);
    }
    const perCourse = [];
    const instructorTotals = new Map();
    let totalRevenue = 0;
    let totalEnrollments = 0;
    let completedEnrollments = 0;
    let eligibleEnrollments = 0;

    for (const course of courses) {
      const key = String(course._id);
      const courseEnrollments = enrollmentsByCourse.get(key) || [];
      const countedEnrollments = courseEnrollments.filter((item) =>
        !['refunded', 'cancelled'].includes(item.status)
      );
      const uniqueLearners = new Set(countedEnrollments.map((item) => String(item.learner)));
      const activeOrCompleted = courseEnrollments.filter((item) =>
        ['active', 'completed'].includes(item.status)
      );
      const completionRate = calculateCompletionRate(courseEnrollments);
      const averageProgress = activeOrCompleted.length
        ? Math.round(
            (activeOrCompleted.reduce((sum, item) => sum + Number(item.progressPercent || 0), 0) /
              activeOrCompleted.length) * 10
          ) / 10
        : 0;
      const conversion = calculateConversionAttribution({
        scans: cvResult.scans,
        enrollments: courseEnrollments,
        courseSkills: course.skills || [],
        windowDays: Math.max(1, Number(process.env.CONVERSION_WINDOW_DAYS || 30)),
      });
      conversion.exposedScanIds.forEach((id) => uniqueExposedScans.add(id));
      conversion.convertedScanIds.forEach((id) => uniqueConvertedScans.add(id));

      const hiringOutcomes = hiringByCourse.get(key) || [];
      const interviewed = new Set(
        hiringOutcomes
          .filter((item) => item.status === 'interviewed' || item.status === 'hired')
          .map((item) => String(item.learner))
      );
      const hired = new Set(
        hiringOutcomes.filter((item) => item.status === 'hired').map((item) => String(item.learner))
      );
      const dataSources = new Set();
      courseEnrollments.forEach((item) => dataSources.add(item.demo ? 'demo' : 'real'));
      payments.forEach((payment) => {
        const paymentCourses = payment.itemType === 'course'
          ? [String(payment.itemId)]
          : (payment.bundleCourseSnapshots || []).map((item) => String(item.course));
        if (paymentCourses.includes(key)) dataSources.add(payment.demo ? 'demo' : 'real');
      });
      conversion.exposedScanIds.forEach((scanId) => {
        const scan = cvResult.scans.find((item) => String(item._id) === scanId);
        if (scan) dataSources.add(scan.demo ? 'demo' : 'real');
      });
      hiringOutcomes.forEach((item) => dataSources.add(item.source));
      const outcomeStatusByLearner = new Map(
        hiringOutcomes.map((item) => [String(item.learner), item.status])
      );
      interviewed.forEach((id) => uniqueInterviewedLearners.add(id));
      hired.forEach((id) => uniqueHiredLearners.add(id));

      const revenue = revenueByCourse.get(key) || 0;
      totalRevenue = roundBdt(totalRevenue + revenue);
      totalEnrollments += uniqueLearners.size;
      eligibleEnrollments += activeOrCompleted.length;
      completedEnrollments += activeOrCompleted.filter((item) => item.status === 'completed').length;
      const instructorId = String(course.instructor?._id || course.instructor);
      if (!instructorTotals.has(instructorId)) {
        instructorTotals.set(instructorId, {
          instructorId,
          name: course.instructor?.name || 'Instructor',
          email: course.instructor?.email || '',
          revenue: 0,
        });
      }
      const instructor = instructorTotals.get(instructorId);
      instructor.revenue = roundBdt(instructor.revenue + revenue);

      perCourse.push({
        courseId: course._id,
        title: course.title,
        instructor: {
          id: instructorId,
          name: course.instructor?.name || 'Instructor',
          email: course.instructor?.email || '',
        },
        enrollments: uniqueLearners.size,
        revenue,
        completionRate,
        averageProgress,
        totalCvScans: conversion.exposedScans,
        courseConversions: conversion.convertedScans,
        conversion: conversion.conversion,
        interviewed: interviewed.size,
        hired: hired.size,
        interviewToHireRate: asPercentage(hired.size, interviewed.size),
        source: dataSources.size > 1 ? 'mixed' : [...dataSources][0] || 'real',
        demo: dataSources.size === 1 && dataSources.has('demo'),
        learners: [...uniqueLearners].map((learnerId) => ({
          id: learnerId,
          name: learnerNameById.get(learnerId) || `Learner ${learnerId.slice(-5)}`,
          outcomeStatus: outcomeStatusByLearner.get(learnerId) || '',
        })),
      });
    }

    let pendingPayoutRequests = 0;
    let totalInstructors = instructorTotals.size;
    if (req.user.role === 'admin') {
      const instructorFilter = { role: 'instructor' };
      if (req.query.instructorId) instructorFilter._id = req.query.instructorId;
      else if (search && searchedInstructorIds.length) {
        instructorFilter._id = { $in: searchedInstructorIds };
      }
      totalInstructors = await User.countDocuments(instructorFilter);
      const payoutFilter = { status: 'pending', ...demoFilter(scope) };
      if (validFrom || validTo) {
        payoutFilter.requestedAt = {};
        if (validFrom) payoutFilter.requestedAt.$gte = validFrom;
        if (validTo) payoutFilter.requestedAt.$lte = validTo;
      }
      pendingPayoutRequests = await PayoutRequest.countDocuments(payoutFilter);
    }

    const enrollmentSeries = await Enrollment.aggregate([
      { $match: enrollmentFilter },
      {
        $group: {
          _id: { year: { $year: '$enrolledAt' }, month: { $month: '$enrolledAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } },
    ]);
    const monthlyRevenue = new Map();
    for (const payment of payments) {
      if (!payment.paidAt) continue;
      const month = `${payment.paidAt.getUTCFullYear()}-${String(payment.paidAt.getUTCMonth() + 1).padStart(2, '0')}`;
      const shares = payment.itemType === 'course'
        ? [{ course: String(payment.itemId), amount: Number(payment.amount || 0) }]
        : splitTrackRevenue(payment.amount, payment.bundleCourseSnapshots || []);
      for (const share of shares) {
        if (!courseIds.some((id) => String(id) === share.course)) continue;
        monthlyRevenue.set(month, roundBdt((monthlyRevenue.get(month) || 0) + share.amount));
      }
    }

    res.json({
      scope,
      hiringSource: perCourse.some((row) => row.source === 'demo')
        ? (perCourse.some((row) => row.source === 'real') ? 'mixed' : 'demo')
        : 'real',
      totals: {
        revenue: totalRevenue,
        enrollments: totalEnrollments,
        averageCompletionRate: asPercentage(completedEnrollments, eligibleEnrollments),
        totalCvScans: req.user.role === 'admin' ? cvResult.scans.length : uniqueExposedScans.size,
        courseSkillCvScans: uniqueExposedScans.size,
        courseConversions: uniqueConvertedScans.size,
        conversion: asPercentage(uniqueConvertedScans.size, uniqueExposedScans.size),
        interviewed: uniqueInterviewedLearners.size,
        hired: uniqueHiredLearners.size,
        interviewToHireRate: asPercentage(uniqueHiredLearners.size, uniqueInterviewedLearners.size),
        totalInstructors,
        totalCourses: courses.length,
        pendingPayoutRequests,
      },
      perCourse,
      timeSeries: {
        enrollments: enrollmentSeries.map((row) => ({
          month: `${row._id.year}-${String(row._id.month).padStart(2, '0')}`,
          count: row.count,
        })),
        revenue: [...monthlyRevenue.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([month, revenue]) => ({ month, revenue })),
      },
      instructors: [...instructorTotals.values()],
    });
  } catch (error) {
    next(error);
  }
}

async function recordEmploymentOutcome(req, res, next) {
  try {
    const { courseId, learnerId, status } = req.body || {};
    const scope = req.body?.scope || 'real';
    if (!['real', 'demo'].includes(scope)) {
      return res.status(400).json({ message: 'scope must be real or demo.' });
    }
    if (scope === 'demo' && process.env.NODE_ENV === 'production') {
      return res.status(403).json({ message: 'Demo outcomes are disabled in production.' });
    }
    if (!mongoose.isValidObjectId(courseId) || !mongoose.isValidObjectId(learnerId)) {
      return res.status(400).json({ message: 'Valid courseId and learnerId are required.' });
    }
    if (!['interviewed', 'hired'].includes(status)) {
      return res.status(400).json({ message: 'status must be interviewed or hired.' });
    }
    const course = await Course.findById(courseId).select('instructor').lean();
    if (!course) return res.status(404).json({ message: 'Course not found.' });
    if (req.user.role === 'instructor' && String(course.instructor) !== String(req.user.id)) {
      return res.status(403).json({ message: 'You can only record outcomes for your own courses.' });
    }
    const learner = await User.findOne({ _id: learnerId, role: 'learner' }).select('_id').lean();
    if (!learner) return res.status(404).json({ message: 'Learner not found.' });
    const enrollment = await Enrollment.exists({
      course: courseId,
      learner: learnerId,
      status: { $in: ['active', 'completed'] },
      ...(scope === 'demo' ? { demo: true } : { demo: { $ne: true } }),
    });
    if (!enrollment) {
      return res.status(409).json({ message: 'Learner must have an active or completed enrollment in this data scope.' });
    }

    const OutcomeModel = scope === 'demo' ? DemoHiringOutcome : EmploymentOutcome;
    const current = await OutcomeModel.findOne({ course: courseId, learner: learnerId });
    if (current?.status === 'hired' && status !== 'hired') {
      return res.status(409).json({ message: 'A hired outcome cannot be changed back to interviewed.' });
    }
    const now = new Date();
    const update = {
      status,
      outcomeDate: status === 'hired' ? now : (current?.outcomeDate || now),
      ...(scope === 'real'
        ? {
            interviewedAt: current?.interviewedAt || now,
            hiredAt: status === 'hired' ? (current?.hiredAt || now) : null,
            recordedBy: req.user.id,
          }
        : { recordedBy: req.user.id }),
    };
    const outcome = await OutcomeModel.findOneAndUpdate(
      { course: courseId, learner: learnerId },
      { $set: update, $setOnInsert: { course: courseId, learner: learnerId } },
      { upsert: true, new: true, runValidators: true }
    );
    return res.status(current ? 200 : 201).json({ outcome, scope });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'An outcome was updated concurrently. Reload and try again.' });
    }
    return next(error);
  }
}

module.exports = { outcomes, recordEmploymentOutcome };
