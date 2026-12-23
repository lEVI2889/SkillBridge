const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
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
    assert.equal(firstCounts.courses, 19);
    assert.equal(firstCounts.tracks, 2);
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
    assert.deepEqual(publishedPerInstructor.map(({ count }) => count).sort(), [7, 8]);
    assert.equal(await Course.countDocuments({ status: 'pending', rejectionReason: '' }), 1);
    assert.equal(await Course.countDocuments({ status: 'rejected', rejectionReason: { $ne: '' } }), 1);
    assert.equal(await Course.countDocuments({ status: 'archived' }), 1);

    const learnerOneEnrollments = await Enrollment.countDocuments({
      learner: '640000000000000000000003',
    });
    assert.equal(learnerOneEnrollments, 3);
    assert.equal(await Enrollment.countDocuments({ learner: '640000000000000000000004' }), 0);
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
    assert.equal(await DemoHiringOutcome.countDocuments({ learner: scan.userId, course: receiptCourse._id, status: 'hired', demo: true }), 1);
    assert.deepEqual(
      (await PayoutRequest.distinct('status', { demo: true })).sort(),
      ['approved', 'paid', 'pending', 'rejected']
    );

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
