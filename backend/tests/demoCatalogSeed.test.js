const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { mongoose, connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const { seedDemoCatalog } = require('../scripts/seedDemoCatalog');
const { cleanDemoCatalog } = require('../scripts/cleanDemoCatalog');
const Skill = require('../models/Skill');
const User = require('../models/User');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Coupon = require('../models/Coupon');
const JobPost = require('../models/JobPost');
const CVAnalysis = require('../models/CVAnalysis');
const Review = require('../models/Review');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const Earning = require('../course-api/src/models/Earning');
const PayoutRequest = require('../course-api/src/models/PayoutRequest');
const DemoHiringOutcome = require('../course-api/src/models/DemoHiringOutcome');
const { calculateConversionAttribution } = require('../course-api/src/services/outcomeMetrics');
const { calculateTrackReadiness } = require('../course-api/src/controllers/catalogController');

describe('Member 3 catalog sample seed', () => {
  const originalEnvironment = {};

  before(async () => {
    for (const key of [
      'USE_IN_MEMORY_DB', 'NODE_ENV', 'PAYMENT_PROVIDER', 'STRIPE_CURRENCY',
      'BDT_PER_USD', 'PLATFORM_FEE_PERCENT', 'MIN_PAYOUT_BDT',
    ]) originalEnvironment[key] = process.env[key];
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'stripe';
    process.env.STRIPE_CURRENCY = 'usd';
    process.env.BDT_PER_USD = '120';
    process.env.PLATFORM_FEE_PERCENT = '20';
    process.env.MIN_PAYOUT_BDT = '500';
    await connectDB();
    await seedSkills();
  });

  after(async () => {
    if (process.env.NODE_ENV === 'production') process.env.NODE_ENV = 'test';
    await cleanDemoCatalog({ manageConnection: false });
    await disconnectDB();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('is idempotent, references existing skills, and creates the full catalog and learner state', async () => {
    const skillCount = await Skill.countDocuments();
    await seedDemoCatalog({ manageConnection: false });
    const firstCounts = {
      courses: await Course.countDocuments(),
      tracks: await CareerTrack.countDocuments(),
      coupons: await Coupon.countDocuments(),
      jobs: await JobPost.countDocuments(),
      users: await User.countDocuments(),
      cvAnalyses: await CVAnalysis.countDocuments(),
      reviews: await Review.countDocuments(),
      enrollments: await Enrollment.countDocuments(),
      payments: await Payment.countDocuments(),
      earnings: await Earning.countDocuments(),
      payouts: await PayoutRequest.countDocuments(),
    };
    await seedDemoCatalog({ manageConnection: false });
    const secondCounts = {
      courses: await Course.countDocuments(),
      tracks: await CareerTrack.countDocuments(),
      coupons: await Coupon.countDocuments(),
      jobs: await JobPost.countDocuments(),
      users: await User.countDocuments(),
      cvAnalyses: await CVAnalysis.countDocuments(),
      reviews: await Review.countDocuments(),
      enrollments: await Enrollment.countDocuments(),
      payments: await Payment.countDocuments(),
      earnings: await Earning.countDocuments(),
      payouts: await PayoutRequest.countDocuments(),
    };

    assert.deepEqual(secondCounts, firstCounts);
    assert.equal(await Skill.countDocuments(), skillCount);
    assert.equal(firstCounts.courses, 40);
    assert.equal(firstCounts.tracks, 10);
    assert.equal(firstCounts.coupons, 8);
    assert.equal(firstCounts.jobs, 9);
    assert.equal(firstCounts.cvAnalyses, 1);
    assert.equal(firstCounts.reviews, 16);
    assert.ok(firstCounts.enrollments >= 9);
    assert.ok(firstCounts.payments >= 6);
    assert.ok(firstCounts.earnings >= 6);
    assert.ok(firstCounts.payouts >= 4);

    const publishedPerInstructor = await Course.aggregate([
      { $match: { status: 'published' } },
      { $group: { _id: '$instructor', count: { $sum: 1 } } },
    ]);
    assert.deepEqual(publishedPerInstructor.map(({ count }) => count).sort(), [11, 11]);
    for (const instructorId of ['640000000000000000000005', '640000000000000000000007']) {
      assert.equal(await Course.countDocuments({ instructor: instructorId }), 20);
      for (const status of ['draft', 'pending', 'approved', 'published', 'rejected', 'archived']) {
        assert.ok(await Course.exists({ instructor: instructorId, status }), `${instructorId} should have ${status} courses`);
      }
      assert.equal(await CareerTrack.countDocuments({ instructor: instructorId, status: 'published' }), 3);
      assert.equal(await CareerTrack.countDocuments({ instructor: instructorId, status: 'draft' }), 2);
    }

    const learnerOneEnrollments = await Enrollment.countDocuments({
      learner: '640000000000000000000003',
    });
    assert.equal(learnerOneEnrollments, 7);
    assert.equal(await Enrollment.countDocuments({ learner: '640000000000000000000004' }), 6);
    assert.equal(await CVAnalysis.countDocuments({ userId: '640000000000000000000004' }), 0);
    assert.equal(await CVAnalysis.countDocuments({ userId: '640000000000000000000003', demo: true }), 1);
    const m3Payments = await Payment.find({
      transactionId: { $in: ['SB26RCPT000001', 'SB26RCPT000002'] },
    }).distinct('_id');
    assert.equal(await Enrollment.countDocuments({ payment: { $in: m3Payments }, demo: true, status: 'completed' }), 2);
    const scan = await CVAnalysis.findOne({ userId: '640000000000000000000003', demo: true }).lean();
    const receiptPayment = await Payment.findOne({ transactionId: 'SB26RCPT000001' }).lean();
    const receiptCourse = await Course.findById(receiptPayment.itemId).populate('skills').lean();
    const receiptEnrollment = await Enrollment.findOne({ payment: receiptPayment._id }).lean();
    const attributedConversion = calculateConversionAttribution({
      scans: [scan],
      enrollments: [receiptEnrollment],
      courseSkills: receiptCourse.skills,
    });
    assert.equal(attributedConversion.exposedScans, 1);
    assert.equal(attributedConversion.convertedScans, 1);
    assert.equal(receiptEnrollment.status, 'completed');
    assert.ok(await DemoHiringOutcome.countDocuments({ learner: scan.userId, course: receiptCourse._id, status: 'hired', demo: true }) >= 1);
    assert.deepEqual(
      (await PayoutRequest.distinct('status', { demo: true })).sort(),
      ['approved', 'paid', 'pending', 'rejected']
    );

    const readinessTrackOne = await CareerTrack.findOne({ title: 'Frontend Developer Career Path' }).lean();
    const readinessTrackTwo = await CareerTrack.findOne({ title: 'Data Analyst Career Path' }).lean();
    const readinessScores = [];
    for (const learnerId of ['640000000000000000000003', '640000000000000000000004']) {
      const [frontendReadiness, dataReadiness] = await Promise.all([
        calculateTrackReadiness(learnerId, readinessTrackOne),
        calculateTrackReadiness(learnerId, readinessTrackTwo),
      ]);
      assert.ok(frontendReadiness.score > 0 && frontendReadiness.score < 100);
      assert.ok(dataReadiness.score > 0 && dataReadiness.score < 100);
      assert.equal(frontendReadiness.totalCourses, 3);
      assert.equal(dataReadiness.totalCourses, 3);
      readinessScores.push(frontendReadiness.score, dataReadiness.score);
    }
    assert.deepEqual(readinessScores, [80, 47, 20, 50]);

    const successfulDemoRevenue = await Payment.aggregate([
      { $match: { demo: true, status: 'success' } },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]);
    assert.ok(successfulDemoRevenue[0].amount > 5000);
    for (const instructorId of ['640000000000000000000005', '640000000000000000000007']) {
      const instructorObjectId = new mongoose.Types.ObjectId(instructorId);
      const availableEarnings = await Earning.aggregate([
        { $match: { instructor: instructorObjectId, demo: true, status: 'available' } },
        { $group: { _id: null, amount: { $sum: '$net' } } },
      ]);
      const [pendingAndApproved, paid] = await Promise.all([
        PayoutRequest.aggregate([
          { $match: { instructor: instructorObjectId, demo: true, status: { $in: ['pending', 'approved'] } } },
          { $group: { _id: null, amount: { $sum: '$amount' } } },
        ]),
        PayoutRequest.aggregate([
          { $match: { instructor: instructorObjectId, demo: true, status: 'paid' } },
          { $group: { _id: null, amount: { $sum: '$amount' } } },
        ]),
      ]);
      const withdrawable = (availableEarnings[0]?.amount || 0)
        - (pendingAndApproved[0]?.amount || 0)
        - (paid[0]?.amount || 0);
      assert.ok(withdrawable > 500, `${instructorId} should have more than 500 BDT withdrawable`);
    }

    const learnerOneCoupons = await Coupon.aggregate([
      { $match: { code: 'ONCE5' } },
      { $lookup: { from: 'couponusages', localField: '_id', foreignField: 'coupon', as: 'uses' } },
    ]);
    assert.equal(learnerOneCoupons[0].uses.length, 1);
  });

  it('refuses seed and clean in production before performing database work', async () => {
    process.env.NODE_ENV = 'production';
    await assert.rejects(seedDemoCatalog({ manageConnection: false }), /disabled in production/i);
    await assert.rejects(cleanDemoCatalog({ manageConnection: false }), /disabled in production/i);
    process.env.NODE_ENV = 'test';
  });
});
