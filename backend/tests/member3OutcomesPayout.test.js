const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('../node_modules/mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const CV = require('../models/CV');
const CVAnalysis = require('../models/CVAnalysis');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const Review = require('../models/Review');
const Payment = require('../models/Payment');
const User = require('../models/User');
const Earning = require('../course-api/src/models/Earning');
const PayoutRequest = require('../course-api/src/models/PayoutRequest');
const {
  splitTrackRevenue,
  calculateCompletionRate,
  calculateConversionAttribution,
  getReadinessLabel,
} = require('../course-api/src/services/outcomeMetrics');
const { fulfillPayment, reversePaymentEarnings } = require('../controllers/paymentController');
const app = require('../app');

const INSTRUCTOR_ID = '640000000000000000000005';
const OTHER_INSTRUCTOR_ID = '640000000000000000000007';
const LEARNER_ID = '640000000000000000000003';
const LEARNER_TWO_ID = '640000000000000000000004';
const RECRUITER_ID = '640000000000000000000001';
const ADMIN_ID = '640000000000000000000006';

it('track revenue split allocates the complete paid amount without rounding loss', () => {
  const shares = splitTrackRevenue(100.01, [
    { course: 'course-a', price: 10 },
    { course: 'course-b', price: 10 },
    { course: 'course-c', price: 10 },
  ]);
  assert.deepEqual(shares.map((item) => item.amount), [33.34, 33.34, 33.33]);
  assert.equal(shares.reduce((sum, item) => sum + item.amount, 0), 100.01);
});

it('completion rate counts completed enrollments once', () => {
  assert.equal(
    calculateCompletionRate([
      { status: 'active' },
      { status: 'completed' },
      { status: 'completed' },
      { status: 'refunded' },
    ]),
    66.7
  );
  assert.equal(calculateCompletionRate([{ status: 'cancelled' }]), null);
});

it('conversion attribution includes purchases within 30 days, excludes later purchases, and divides only exposed learners', () => {
  const scans = ['inside', 'outside', 'unexposed'].map((userId) => ({
    _id: userId,
    userId,
    createdAt: new Date('2025-01-01T00:00:00.000Z'),
    suggestedSkills: [{ skillId: 'skill-a' }],
  })).filter((scan) => scan.userId !== 'unexposed');
  scans.push({
    userId: 'not-exposed',
    createdAt: new Date('2025-01-01T00:00:00.000Z'),
    suggestedSkills: [{ skillId: 'different-skill' }],
  });
  const result = calculateConversionAttribution({
    scans,
    enrollments: [
      { learner: 'inside', enrolledAt: new Date('2025-01-31T00:00:00.000Z') },
      { learner: 'outside', enrolledAt: new Date('2025-02-01T00:00:00.000Z') },
      { learner: 'not-exposed', enrolledAt: new Date('2025-01-10T00:00:00.000Z') },
    ],
    courseSkills: [{ _id: 'skill-a', name: 'Skill A' }],
    windowDays: 30,
  });
  assert.equal(result.exposedLearners, 2);
  assert.equal(result.convertedLearners, 1);
  assert.equal(result.exposedScans, 2);
  assert.equal(result.convertedScans, 1);
  assert.equal(result.conversion, 50);
});

it('readiness labels use the 40 and 80 thresholds', () => {
  assert.equal(getReadinessLabel(39), 'Beginner-ready');
  assert.equal(getReadinessLabel(40), 'Almost there');
  assert.equal(getReadinessLabel(79), 'Almost there');
  assert.equal(getReadinessLabel(80), 'Job-ready');
});

describe('Module 3 outcome and payout behavior', () => {
  let server;
  let baseUrl;
  let instructorToken;
  let learnerToken;
  let recruiterToken;
  let adminToken;
  let skillId;
  let ownedCourse;
  let testPayment;
  const previousProvider = process.env.PAYMENT_PROVIDER;

  async function api(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json().catch(() => ({})) };
  }

  async function payout(amount) {
    return api('/api/payouts', {
      method: 'POST',
      token: instructorToken,
      body: { amount, method: 'bKash', accountDetails: '01711000000' },
    });
  }

  async function resetPayouts() {
    await PayoutRequest.deleteMany({ instructor: INSTRUCTOR_ID });
  }

  async function createEarning({ instructor = INSTRUCTOR_ID, net = 2000, course = ownedCourse?._id } = {}) {
    return Earning.create({
      instructor,
      payment: new mongoose.Types.ObjectId(),
      course: course || new mongoose.Types.ObjectId(),
      gross: net,
      platformFee: 0,
      net,
      status: 'available',
    });
  }

  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'mock';
    await connectDB();
    await seedSkills();
    skillId = (await Skill.findOne().select('_id').lean())._id;
    await Earning.init();
    await PayoutRequest.init();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
    const [instructor, learner, recruiter, admin] = await Promise.all([
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: INSTRUCTOR_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: LEARNER_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: RECRUITER_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: ADMIN_ID } }),
    ]);
    instructorToken = instructor.data.token;
    learnerToken = learner.data.token;
    recruiterToken = recruiter.data.token;
    adminToken = admin.data.token;

    ownedCourse = await Course.create({
      title: 'Outcomes ownership course',
      description: 'Course used by Module 3 tests.',
      level: 'beginner',
      skills: [skillId],
      instructor: INSTRUCTOR_ID,
      price: 1000,
      isFree: false,
      status: 'approved',
      sections: [],
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    process.env.PAYMENT_PROVIDER = previousProvider;
    await disconnectDB();
  });

  it('finalizing payment twice creates one instructor earning', async () => {
    testPayment = await Payment.create({
      user: LEARNER_ID,
      itemType: 'course',
      itemId: ownedCourse._id,
      itemName: ownedCourse.title,
      amount: 1000,
      transactionId: `M3-IDEMPOTENCE-${Date.now()}`,
      status: 'success',
      provider: 'mock',
    });
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await fulfillPayment(testPayment, session);
        await fulfillPayment(testPayment, session);
      });
    } finally {
      await session.endSession();
    }
    assert.equal(await Earning.countDocuments({ payment: testPayment._id }), 1);
  });

  it('refund reverses the available earning', async () => {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await reversePaymentEarnings(testPayment._id, session);
      });
    } finally {
      await session.endSession();
    }
    const earning = await Earning.findOne({ payment: testPayment._id }).lean();
    assert.equal(earning.status, 'reversed');
  });

  it('instructors see only their own courses, earnings, and payouts', async () => {
    await Course.create({
      title: 'Other instructor course',
      description: 'Private course fixture.',
      level: 'beginner',
      skills: [skillId],
      instructor: OTHER_INSTRUCTOR_ID,
      price: 1000,
      isFree: false,
      status: 'approved',
    });
    await createEarning({ instructor: OTHER_INSTRUCTOR_ID, net: 9999 });
    await PayoutRequest.create({
      instructor: OTHER_INSTRUCTOR_ID,
      amount: 500,
      method: 'Bank',
      accountDetails: 'OTHER-ACCOUNT-1234',
      status: 'pending',
    });
    const [outcomes, earnings] = await Promise.all([
      api('/api/dashboard/outcomes', { token: instructorToken }),
      api('/api/earnings/mine', { token: instructorToken }),
    ]);
    const payouts = await api('/api/payouts/mine', { token: instructorToken });
    assert.equal(outcomes.status, 200);
    assert.ok(outcomes.data.perCourse.every((row) => String(row.courseId) === String(ownedCourse._id)));
    assert.equal(earnings.status, 200);
    assert.ok(earnings.data.earnings.every((row) => String(row.instructor) === INSTRUCTOR_ID));
    assert.equal(payouts.status, 200);
    assert.ok(payouts.data.payouts.every((row) => String(row.instructor) === INSTRUCTOR_ID));
  });

  it('learner and recruiter receive 403 for instructor outcomes, earnings, and payouts', async () => {
    for (const token of [learnerToken, recruiterToken]) {
      for (const path of ['/api/dashboard/outcomes', '/api/earnings/mine', '/api/earnings/summary', '/api/payouts/mine']) {
        const response = await api(path, { token });
        assert.equal(response.status, 403, `${path} should reject non-instructors`);
      }
    }
    const forbiddenOutcome = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: learnerToken,
      body: { courseId: ownedCourse._id, learnerId: LEARNER_ID, status: 'interviewed' },
    });
    assert.equal(forbiddenOutcome.status, 403);
  });

  it('hiring outcome response identifies demo data for the UI', async () => {
    const response = await api('/api/dashboard/outcomes', { token: instructorToken });
    assert.equal(response.status, 200);
    assert.ok(['demo', 'real'].includes(response.data.hiringSource));
    const row = response.data.perCourse.find((item) => String(item.courseId) === String(ownedCourse._id));
    assert.ok(row);
    assert.ok(['demo', 'real'].includes(row.source));
    assert.equal(typeof row.demo, 'boolean');
  });

  it('admins receive platform totals and can filter course analytics by instructor and search', async () => {
    await User.updateOne(
      { _id: INSTRUCTOR_ID },
      { $setOnInsert: { _id: INSTRUCTOR_ID, name: 'Farhan Instructor', email: 'farhan-outcomes@skillbridge.local', role: 'instructor' } },
      { upsert: true }
    );
    const response = await api(
      `/api/dashboard/outcomes?scope=real&search=${encodeURIComponent('Outcomes ownership')}`,
      { token: adminToken }
    );
    assert.equal(response.status, 200);
    assert.equal(response.data.totals.totalCourses, 1);
    assert.ok(response.data.totals.totalInstructors >= 1);
    assert.equal(response.data.perCourse[0].title, 'Outcomes ownership course');
    assert.equal(response.data.perCourse[0].instructor.name, 'Farhan Instructor');
    const filtered = await api(`/api/dashboard/outcomes?scope=real&instructorId=${INSTRUCTOR_ID}`, { token: adminToken });
    assert.equal(filtered.status, 200);
    assert.ok(filtered.data.perCourse.every((row) => row.instructor.id === INSTRUCTOR_ID));
  });

  it('tracks CV scan conversions and employment outcomes from scoped database records', async () => {
    const firstLearner = await User.findById(LEARNER_ID) || await User.create({
      _id: LEARNER_ID,
      name: 'Arif Hasan',
      email: 'arif.learner@skillbridge.local',
      role: 'learner',
    });
    const secondLearner = await User.findById(LEARNER_TWO_ID) ||
      await User.create({
        _id: LEARNER_TWO_ID,
        name: 'Second demo learner',
        email: 'second-learner@skillbridge.local',
        role: 'learner',
      });
    const cv = await CV.create({
      userId: LEARNER_ID,
      fileName: 'outcomes-test.pdf',
      originalName: 'outcomes-test.pdf',
      filePath: '/tmp/outcomes-test.pdf',
      storedFileName: 'outcomes-test.pdf',
      fileType: 'pdf',
      isActive: true,
    });
    await CVAnalysis.create({
      userId: LEARNER_ID,
      cvId: cv._id,
      cvName: cv.fileName,
      overallScore: 75,
      breakdown: { formatting: 75, clarity: 75, impact: 75, skills: 75, atsFriendliness: 75 },
      suggestedSkills: [{ name: 'JavaScript', slug: 'javascript', skillId, reason: 'Recommended for this course.' }],
      demo: false,
      createdAt: new Date(Date.now() - 2 * 86400000),
    });
    await Enrollment.findOneAndUpdate(
      { learner: firstLearner._id, course: ownedCourse._id },
      { $set: { status: 'completed', progressPercent: 100, completedAt: new Date(), demo: false, enrolledAt: new Date() } },
      { upsert: true, new: true }
    );
    await Enrollment.findOneAndUpdate(
      { learner: secondLearner._id, course: ownedCourse._id },
      { $set: { status: 'completed', progressPercent: 100, completedAt: new Date(), demo: true, enrolledAt: new Date() } },
      { upsert: true, new: true }
    );
    const demoCv = await CV.create({
      userId: String(secondLearner._id),
      fileName: 'demo-outcomes-test.pdf',
      originalName: 'demo-outcomes-test.pdf',
      filePath: '/tmp/demo-outcomes-test.pdf',
      storedFileName: 'demo-outcomes-test.pdf',
      fileType: 'pdf',
      isActive: true,
    });
    await CVAnalysis.create({
      userId: String(secondLearner._id),
      cvId: demoCv._id,
      cvName: demoCv.fileName,
      overallScore: 72,
      breakdown: { formatting: 72, clarity: 72, impact: 72, skills: 72, atsFriendliness: 72 },
      suggestedSkills: [{ name: 'JavaScript', slug: 'javascript', skillId, reason: 'Demo recommendation.' }],
      demo: true,
      createdAt: new Date(Date.now() - 2 * 86400000),
    });

    const interview = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: ownedCourse._id, learnerId: firstLearner._id, status: 'interviewed', scope: 'real' },
    });
    assert.equal(interview.status, 201);
    const hire = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: ownedCourse._id, learnerId: firstLearner._id, status: 'hired', scope: 'real' },
    });
    assert.equal(hire.status, 200);

    const demoInterview = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: ownedCourse._id, learnerId: secondLearner._id, status: 'interviewed', scope: 'demo' },
    });
    assert.equal(demoInterview.status, 201);
    const realAnalytics = await api('/api/dashboard/outcomes?scope=real', { token: instructorToken });
    const demoAnalytics = await api('/api/dashboard/outcomes?scope=demo', { token: instructorToken });
    const realCourse = realAnalytics.data.perCourse.find((row) => String(row.courseId) === String(ownedCourse._id));
    const demoCourse = demoAnalytics.data.perCourse.find((row) => String(row.courseId) === String(ownedCourse._id));
    assert.equal(realCourse.totalCvScans, 1);
    assert.equal(realCourse.courseConversions, 1);
    assert.equal(realCourse.interviewed, 1);
    assert.equal(realCourse.hired, 1);
    assert.equal(realCourse.interviewToHireRate, 100);
    assert.equal(demoCourse.totalCvScans, 1);
    assert.equal(demoCourse.courseConversions, 1);
    assert.equal(demoCourse.interviewed, 1);
    assert.equal(demoCourse.hired, 0);
    assert.equal(demoCourse.source, 'demo');

    const originalEnvironment = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const productionDemoRequest = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: ownedCourse._id, learnerId: secondLearner._id, status: 'hired', scope: 'demo' },
    });
    process.env.NODE_ENV = originalEnvironment;
    assert.equal(productionDemoRequest.status, 403);

    const downgrade = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: ownedCourse._id, learnerId: firstLearner._id, status: 'interviewed', scope: 'real' },
    });
    assert.equal(downgrade.status, 409);
    const otherCourse = await Course.findOne({ title: 'Other instructor course' }).select('_id').lean();
    const nonOwner = await api('/api/dashboard/outcomes/employment', {
      method: 'POST',
      token: instructorToken,
      body: { courseId: otherCourse._id, learnerId: LEARNER_ID, status: 'hired' },
    });
    assert.equal(nonOwner.status, 403);
  });

  it('an admin-approved course appears in the learner catalog', async () => {
    const pending = await Course.create({
      title: 'Admin approved catalog test',
      description: 'Course should become visible in the learner catalog after approval.',
      level: 'beginner',
      skills: [skillId],
      instructor: INSTRUCTOR_ID,
      price: 1000,
      isFree: false,
      status: 'pending',
    });
    const approval = await api(`/api/admin/courses/${pending._id}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(approval.status, 200);
    assert.equal(approval.data.course.status, 'approved');
    const catalog = await api('/api/catalog/courses');
    assert.equal(catalog.status, 200);
    assert.ok(catalog.data.courses.some((course) => String(course._id) === String(pending._id)));
    const searchedCatalog = await api('/api/catalog/courses?q=a&limit=50');
    assert.equal(searchedCatalog.status, 200);
    assert.ok(searchedCatalog.data.courses.some((course) => String(course._id) === String(pending._id)));
    await Course.updateOne({ _id: pending._id }, { $set: { status: 'published' } });
    const publishedCatalog = await api('/api/catalog/courses');
    assert.ok(publishedCatalog.data.courses.some((course) => String(course._id) === String(pending._id)));
  });

  it('combines catalog filters and replaces demo ratings when real ratings exist', async () => {
    const course = await Course.create({
      title: 'Free React catalog filter',
      description: 'A free beginner course for combined catalog filter coverage.',
      level: 'beginner',
      skills: [skillId],
      instructor: INSTRUCTOR_ID,
      price: 0,
      isFree: true,
      status: 'published',
    });
    await Review.create({
      targetType: 'course',
      targetId: course._id,
      reviewer: LEARNER_ID,
      reviewerName: 'Learner',
      reviewerRole: 'learner',
      rating: 5,
      comment: 'A useful practical course with clear examples.',
    });
    await Review.create({
      targetType: 'course',
      targetId: course._id,
      reviewer: OTHER_INSTRUCTOR_ID,
      reviewerName: 'Sample reviewer',
      reviewerRole: 'learner',
      isDemo: true,
      rating: 3,
      comment: 'Sample rating data for demonstration purposes.',
    });

    const response = await api(
      `/api/catalog/courses?q=React&skills=${skillId}&level=beginner&minPrice=0&maxPrice=0&free=true&minRating=4.5&limit=50`
    );
    assert.equal(response.status, 200);
    const result = response.data.courses.find((item) => String(item._id) === String(course._id));
    assert.ok(result);
    assert.equal(result.averageRating, 5);
    assert.equal(result.reviewCount, 1);
    assert.equal(result.ratingIsDemo, false);
    assert.equal(result.demoReviewCount, 1);
  });

  it('updates job readiness from real course completion records', async () => {
    const courses = await Promise.all(Array.from({ length: 5 }, (_, index) => Course.create({
      title: `Readiness course ${index + 1}`,
      description: 'A course in a track used to verify actual completion-based readiness.',
      level: 'beginner',
      skills: [skillId],
      instructor: INSTRUCTOR_ID,
      price: 100,
      isFree: false,
      status: 'published',
    })));
    const track = await CareerTrack.create({
      title: 'Readiness integration track',
      description: 'A five-course track used to test learner completion progress.',
      instructor: INSTRUCTOR_ID,
      courses: courses.map((course) => course._id),
      price: 500,
      isFree: false,
      status: 'published',
    });
    await Enrollment.insertMany(courses.map((course, index) => ({
      learner: LEARNER_ID,
      course: course._id,
      careerTrack: track._id,
      status: index < 2 ? 'completed' : 'active',
      progressPercent: index < 2 ? 100 : 0,
      completedAt: index < 2 ? new Date() : null,
    })));

    const readinessPath = `/api/catalog/tracks/${track._id}/readiness`;
    const before = await api(readinessPath, { token: learnerToken });
    assert.equal(before.status, 200);
    assert.equal(before.data.readiness.score, 40);
    assert.equal(before.data.readiness.completedCourses, 2);

    const completed = await api(`/api/payments/enrollments/${courses[2]._id}/complete`, {
      method: 'POST',
      token: learnerToken,
    });
    assert.equal(completed.status, 200);
    assert.equal(completed.data.enrollment.status, 'completed');
    const after = await api(readinessPath, { token: learnerToken });
    assert.equal(after.data.readiness.score, 60);
    assert.equal(after.data.readiness.completedCourses, 3);
  });

  it('payout below the minimum and above the available balance is rejected', async () => {
    await resetPayouts();
    await Earning.deleteMany({ instructor: INSTRUCTOR_ID });
    await createEarning();
    assert.equal((await payout(499)).status, 400);
    assert.equal((await payout(2001)).status, 400);
  });

  it('keeps demo earnings and payout requests separate from real balances', async () => {
    await resetPayouts();
    await Earning.deleteMany({ instructor: INSTRUCTOR_ID });
    await createEarning({ net: 2400 });
    await Earning.create({
      instructor: INSTRUCTOR_ID,
      payment: new mongoose.Types.ObjectId(),
      course: ownedCourse._id,
      gross: 3000,
      platformFee: 0,
      net: 3000,
      status: 'available',
      demo: true,
    });
    const realSummary = await api('/api/earnings/summary?scope=real', { token: instructorToken });
    const demoSummary = await api('/api/earnings/summary?scope=demo', { token: instructorToken });
    assert.equal(realSummary.data.totalEarned, 2400);
    assert.equal(demoSummary.data.totalEarned, 3000);
    const request = await api('/api/payouts', {
      method: 'POST',
      token: instructorToken,
      body: { amount: 500, method: 'bKash', accountDetails: '01711000000', scope: 'demo' },
    });
    assert.equal(request.status, 201);
    assert.equal(request.data.payout.demo, true);
    const realAfter = await api('/api/earnings/summary?scope=real', { token: instructorToken });
    assert.equal(realAfter.data.availableBalance, 2400);

    const originalEnvironment = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const productionApproval = await api(`/api/admin/payouts/${request.data.payout._id}/approve`, {
        method: 'POST',
        token: adminToken,
      });
      assert.equal(productionApproval.status, 403);
    } finally {
      process.env.NODE_ENV = originalEnvironment;
    }
  });

  it('a second pending payout request is blocked', async () => {
    await resetPayouts();
    const first = await payout(500);
    const second = await payout(500);
    assert.equal(first.status, 201);
    assert.equal(second.status, 409);
  });

  it('two simultaneous payout requests allow only one request', async () => {
    await resetPayouts();
    const responses = await Promise.all([payout(500), payout(500)]);
    assert.equal(responses.filter((response) => response.status === 201).length, 1);
    assert.equal(responses.filter((response) => response.status === 409).length, 1);
    assert.equal(await PayoutRequest.countDocuments({ instructor: INSTRUCTOR_ID, status: 'pending' }), 1);
  });

  it('cancelled and rejected payout requests return the amount to available balance', async () => {
    await resetPayouts();
    const initial = await api('/api/earnings/summary', { token: instructorToken });
    const created = await payout(500);
    const cancelled = await api(`/api/payouts/${created.data.payout._id}/cancel`, {
      method: 'POST',
      token: instructorToken,
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.payout.status, 'cancelled');

    const another = await payout(500);
    const rejected = await api(`/api/admin/payouts/${another.data.payout._id}/reject`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Test rejection' },
    });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.data.payout.status, 'rejected');
    const after = await api('/api/earnings/summary', { token: instructorToken });
    assert.equal(after.data.availableBalance, initial.data.availableBalance);
  });

  it('mark-paid requires approval first and a manual transfer reference', async () => {
    await resetPayouts();
    const created = await payout(500);
    const pendingPaid = await api(`/api/admin/payouts/${created.data.payout._id}/mark-paid`, {
      method: 'POST',
      token: adminToken,
      body: { payoutReference: 'TEST-REFERENCE' },
    });
    assert.equal(pendingPaid.status, 409);

    const approved = await api(`/api/admin/payouts/${created.data.payout._id}/approve`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(approved.status, 200);
    const missingReference = await api(`/api/admin/payouts/${created.data.payout._id}/mark-paid`, {
      method: 'POST',
      token: adminToken,
      body: {},
    });
    assert.equal(missingReference.status, 400);
    const paid = await api(`/api/admin/payouts/${created.data.payout._id}/mark-paid`, {
      method: 'POST',
      token: adminToken,
      body: { payoutReference: 'TEST-MANUAL-TRANSFER' },
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.data.payout.status, 'paid');
  });
});
