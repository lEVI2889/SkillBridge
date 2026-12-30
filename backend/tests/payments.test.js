const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const pdfParse = require('pdf-parse');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const { getJwtSecret } = require('../middleware/auth');
const {
  setGatewayAdapter,
  resetGatewayAdapter,
} = require('../services/sslcommerzGateway');
const {
  setStripeClientFactory,
  resetStripeClientFactory,
} = require('../services/stripeGateway');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const CouponUserLimit = require('../models/CouponUserLimit');
const Subscription = require('../models/Subscription');
const User = require('../models/User');
const Earning = require('../course-api/src/models/Earning');
const {
  expirePendingPayments,
  reconcileExpiredPendingPayments,
} = require('../controllers/paymentController');
const app = require('../app');

let server;
let baseUrl;
let instructor1Token;
let instructor2Token;
let learner1Token;
let learner2Token;
let recruiterToken;
let adminToken;

let seededSkillIds = [];
let freeCourseId;
let paidCourseId;
let paidCourse2Id;
let trackCourse3Id;
let foreignCourseId;
let freeTrackId;
let paidTrackId;

const LEARNER_1_ID = '640000000000000000000003';
const LEARNER_2_ID = '640000000000000000000004';

async function api(path, { method = 'GET', token, body, rawForm = false, redirect = 'manual' } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let requestBody;

  if (body !== undefined) {
    if (rawForm) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      requestBody = new URLSearchParams(body).toString();
    } else {
      headers['Content-Type'] = 'application/json';
      requestBody = JSON.stringify(body);
    }
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: requestBody,
    redirect,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf')) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer: buf, headers: res.headers };
  }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, location: res.headers.get('location') || '' };
}

function makeCourseSections(tag) {
  return [
    {
      title: 'Module 1',
      order: 0,
      lessons: [
        {
          title: 'Preview Lesson',
          type: 'text',
          textContent: `Preview for ${tag}`,
          order: 0,
          isPreview: true,
        },
        {
          title: 'Private Lesson',
          type: 'text',
          textContent: `PRIVATE_PAID_${tag}`,
          order: 1,
          isPreview: false,
        },
      ],
    },
  ];
}

describe('Phase 5 Checkout, Coupons, Subscriptions & Replica-Set Transactions', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'sslcommerz';
    process.env.SSL_COMMERZ_IS_LIVE = 'false';
    process.env.SSL_COMMERZ_STORE_ID = 'testbox';
    process.env.SSL_COMMERZ_STORE_PASSWORD = 'testpass';
    process.env.API_BASE_URL = 'http://127.0.0.1:5000';
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.PREMIUM_MONTHLY_PRICE_BDT = '499';
    process.env.PAYMENT_PENDING_TIMEOUT_MINUTES = '30';

    await connectDB();
    await seedSkills();

    const skills = await Skill.find().limit(2).lean();
    seededSkillIds = skills.map((s) => String(s._id));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const [instRes, l1Res, l2Res, recRes, adminRes] = await Promise.all([
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000005' },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: LEARNER_1_ID },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: LEARNER_2_ID },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000001' },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000006' },
      }),
    ]);

    instructor1Token = instRes.data.token;
    learner1Token = l1Res.data.token;
    learner2Token = l2Res.data.token;
    recruiterToken = recRes.data.token;
    adminToken = adminRes.data.token;

    instructor2Token = jwt.sign(
      {
        id: '640000000000000000000097',
        name: 'Other Coupon Instructor',
        email: 'other.coupon@skillbridge.local',
        role: 'instructor',
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );

    const now = new Date();
    const mkApprovedCourse = async ({ title, price, isFree, instructor = '640000000000000000000005', tag }) => {
      const c = await Course.create({
        title,
        description: `${title} — phase 5 approved test course for checkout & enrollment verification.`,
        level: 'intermediate',
        skills: seededSkillIds,
        instructor,
        instructorName: 'Farhan Chowdhury (Instructor)',
        instructorEmail: 'farhan.instructor@skillbridge.local',
        price,
        isFree,
        status: 'approved',
        approvedAt: now,
        publishedAt: now,
        sections: makeCourseSections(tag),
      });
      c.publishedSnapshot = c.toObject();
      await c.save();
      return String(c._id);
    };

    freeCourseId = await mkApprovedCourse({
      title: 'Free Git Mastery',
      price: 0,
      isFree: true,
      tag: 'GIT',
    });
    paidCourseId = await mkApprovedCourse({
      title: 'Paid React Deep Dive',
      price: 1200,
      isFree: false,
      tag: 'REACT',
    });
    paidCourse2Id = await mkApprovedCourse({
      title: 'Paid TypeScript Architecture',
      price: 1500,
      isFree: false,
      tag: 'TS',
    });
    trackCourse3Id = await mkApprovedCourse({
      title: 'Replacement Track Course Three',
      price: 900,
      isFree: false,
      tag: 'C3',
    });
    foreignCourseId = await mkApprovedCourse({
      title: 'Foreign Coupon Course',
      price: 800,
      isFree: false,
      instructor: '640000000000000000000097',
      tag: 'FOREIGN',
    });

    const ft = await CareerTrack.create({
      title: 'Free Starter Bundle',
      description: 'Free single-course career track for zero-cost bundle checkout testing.',
      courses: [freeCourseId],
      price: 0,
      isFree: true,
      instructor: '640000000000000000000005',
      status: 'approved',
      approvedAt: now,
    });
    freeTrackId = String(ft._id);

    const pt = await CareerTrack.create({
      title: 'Fullstack Paid Track',
      description: 'Paid two-course career track covering React and TypeScript architecture.',
      courses: [paidCourseId, paidCourse2Id],
      price: 2200,
      isFree: false,
      instructor: '640000000000000000000005',
      status: 'approved',
      approvedAt: now,
    });
    paidTrackId = String(pt._id);
  });

  afterEach(() => {
    process.env.SSL_COMMERZ_IS_LIVE = 'false';
    resetGatewayAdapter();
    resetStripeClientFactory();
  });

  after(async () => {
    await Promise.all([
      CouponUsage.deleteMany({}),
      CouponUserLimit.deleteMany({}),
      Coupon.deleteMany({}),
      Subscription.deleteMany({}),
      Payment.deleteMany({}),
      Enrollment.deleteMany({}),
      CareerTrack.deleteMany({}),
      Course.deleteMany({}),
      User.deleteMany({}),
    ]);
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('1. enforces sandbox-only mode when SSL_COMMERZ_IS_LIVE=true', async () => {
    process.env.SSL_COMMERZ_IS_LIVE = 'true';
    const pricingRes = await api('/api/payments/pricing');
    assert.equal(pricingRes.status, 503);

    const checkoutRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'course', itemId: paidCourseId, phone: '+8801711000001' },
    });
    assert.equal(checkoutRes.status, 503);
  });

  it('2. supports free course & free track enrollment, blocks duplicates, and explicitly reactivates cancelled/refunded enrollments', async () => {
    const enrollRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'course', itemId: freeCourseId },
    });
    assert.equal(enrollRes.status, 200);
    assert.equal(enrollRes.data.enrolled, true);
    assert.equal(enrollRes.data.enrollment.status, 'active');

    const myEnrollmentsRes = await api('/api/payments/enrollments', { token: learner1Token });
    assert.equal(myEnrollmentsRes.status, 200);
    assert.ok(
      myEnrollmentsRes.data.enrollments.some(
        (entry) => String(entry.course?._id) === freeCourseId && entry.status === 'active'
      )
    );

    // Duplicate enrollment while active -> 409
    const dupRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'course', itemId: freeCourseId },
    });
    assert.equal(dupRes.status, 409);

    // Simulate cancelled enrollment -> learner re-enrolling reactivates cleanly to active
    await Enrollment.findOneAndUpdate(
      { learner: LEARNER_1_ID, course: freeCourseId },
      { $set: { status: 'cancelled', progressPercent: 45 } }
    );
    const reEnrollCancelled = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'course', itemId: freeCourseId },
    });
    assert.equal(reEnrollCancelled.status, 200);
    assert.equal(reEnrollCancelled.data.enrollment.status, 'active');
    assert.equal(reEnrollCancelled.data.enrollment.progressPercent, 0);

    // Simulate refunded enrollment -> re-enrolling via free CareerTrack reactivates cleanly
    await Enrollment.findOneAndUpdate(
      { learner: LEARNER_1_ID, course: freeCourseId },
      { $set: { status: 'refunded', progressPercent: 80 } }
    );
    const reEnrollTrack = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'careerTrack', itemId: freeTrackId },
    });
    assert.equal(reEnrollTrack.status, 200);
    assert.equal(reEnrollTrack.data.enrolled, true);
    const reactivatedDoc = await Enrollment.findOne({
      learner: LEARNER_1_ID,
      course: freeCourseId,
    }).lean();
    assert.equal(reactivatedDoc.status, 'active');
    assert.equal(reactivatedDoc.progressPercent, 0);
  });

  it('3. enforces coupon scoping, limits, 100%-off atomic redemption, and server-side BDT checkout for courses', async () => {
    // Non-instructor cannot create coupons
    assert.equal(
      (
        await api('/api/coupons/mine', { token: recruiterToken })
      ).status,
      403
    );

    // Foreign course scope rejected (403)
    const foreignCoupon = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'BADSCOPE',
        discountType: 'fixed',
        discountValue: 100,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 5,
        perUserLimit: 1,
        applicableCourses: [foreignCourseId],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(foreignCoupon.status, 403);

    // Create 100%-off coupon scoped strictly to paidCourseId with total usageLimit=1
    const c100Res = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'FREE100',
        discountType: 'percent',
        discountValue: 100,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 1,
        perUserLimit: 1,
        applicableCourses: [paidCourseId],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(c100Res.status, 201);

    // Cannot apply FREE100 to paidCourse2Id (out of scope) or premium
    assert.equal(
      (
        await api('/api/payments/coupon/validate', {
          method: 'POST',
          token: learner1Token,
          body: { code: 'FREE100', itemType: 'course', itemId: paidCourse2Id },
        })
      ).status,
      400
    );

    // Validated 100% coupon shows BDT 0 due
    const valRes = await api('/api/payments/coupon/validate', {
      method: 'POST',
      token: learner1Token,
      body: { code: 'FREE100', itemType: 'course', itemId: paidCourseId },
    });
    assert.equal(valRes.status, 200);
    assert.equal(valRes.data.discountAmount, 1200);
    assert.equal(valRes.data.amount, 0);

    // Checkout with 100% coupon grants access immediately inside transaction and redeems coupon cleanly
    const zeroPayRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'course', itemId: paidCourseId, couponCode: 'FREE100' },
    });
    assert.equal(zeroPayRes.status, 200);
    assert.equal(zeroPayRes.data.enrolled, true);

    const couponAfter = await Coupon.findById(c100Res.data.coupon._id).lean();
    assert.equal(couponAfter.usageCount, 1);
    assert.equal(couponAfter.reservedCount, 0);

    // Second learner hits total usageLimit=1 -> 400
    const exhaustedRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner2Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'FREE100',
        phone: '+8801711000002',
      },
    });
    assert.equal(exhaustedRes.status, 400);
    assert.match(exhaustedRes.data.message, /usage limit/i);

    // Ownership checks on coupon mutations & receipt ownership on zeroPayRes.data.paymentId
    assert.equal(
      (
        await api(`/api/coupons/${c100Res.data.coupon._id}`, {
          method: 'DELETE',
          token: instructor2Token,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api(`/api/payments/${zeroPayRes.data.paymentId}/receipt`, {
          token: learner2Token,
        })
      ).status,
      403
    );
    const pdfRes = await api(`/api/payments/${zeroPayRes.data.paymentId}/receipt`, {
      token: learner1Token,
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.buffer.subarray(0, 5).toString('utf8'), '%PDF-');
  });

  it('4. preserves checkout-time ordered bundle contents across post-checkout edits and handles duplicate IPN/success idempotently', async () => {
    // Learner 1 starts paid Career Track checkout for [paidCourseId, paidCourse2Id] at BDT 2200
    // Also seed partial progress on paidCourseId to prove bundle fulfillment preserves existing active progress!
    await Enrollment.findOneAndUpdate(
      { learner: LEARNER_1_ID, course: paidCourseId },
      { $set: { progressPercent: 60 } }
    );

    // Instructor creates BDT 200 fixed track coupon
    const trackCoupon = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'TRACK200',
        discountType: 'fixed',
        discountValue: 200,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 5,
        perUserLimit: 1,
        applicableCourses: [],
        applicableTracks: [paidTrackId],
        isActive: true,
      },
    });
    assert.equal(trackCoupon.status, 201);

    let initializedPayload = null;
    setGatewayAdapter({
      async initSession(payload) {
        initializedPayload = payload;
        return {
          status: 'SUCCESS',
          GatewayPageURL: `https://sandbox.sslcommerz.com/gw/${payload.tran_id}`,
        };
      },
      async validatePayment({ valId }) {
        return {
          status: 'VALID',
          val_id: valId,
          tran_id: initializedPayload.tran_id,
          amount: '2000.00',
          currency: 'BDT',
        };
      },
      async queryTransaction() {
        return { status: 'FAILED' };
      },
    });

    const checkoutRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: {
        itemType: 'careerTrack',
        itemId: paidTrackId,
        couponCode: 'TRACK200',
        phone: '+8801711000009',
      },
    });
    assert.equal(checkoutRes.status, 201);
    assert.equal(checkoutRes.data.amount, 2000);
    assert.equal(initializedPayload.total_amount, '2000.00');
    assert.equal(initializedPayload.currency, 'BDT');

    // Coupon is reserved while checkout is pending; instructor cannot edit/delete coupon yet
    assert.equal(
      (
        await api(`/api/coupons/${trackCoupon.data.coupon._id}`, {
          method: 'DELETE',
          token: instructor1Token,
        })
      ).status,
      409
    );

    // MUTATE the CareerTrack AFTER checkout started: swap to [trackCourse3Id] cleanly!
    const editTrackRes = await api(`/api/tracks/${paidTrackId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Mutated Track Post-Checkout',
        description: 'Changed courses after learner 1 already initiated checkout.',
        courses: [trackCourse3Id],
        price: 3500,
        isFree: false,
      },
    });
    assert.equal(editTrackRes.status, 200);

    // Duplicate concurrent gateway notifications (/callback/ipn + /callback/success) arrive simultaneously!
    const [ipnRes, successRes] = await Promise.all([
      api('/api/payments/callback/ipn', {
        method: 'POST',
        rawForm: true,
        body: {
          status: 'VALID',
          tran_id: checkoutRes.data.transactionId,
          val_id: 'VAL_TRACK_1',
        },
      }),
      api('/api/payments/callback/success', {
        method: 'POST',
        rawForm: true,
        body: {
          status: 'VALID',
          tran_id: checkoutRes.data.transactionId,
          val_id: 'VAL_TRACK_1',
        },
      }),
    ]);

    assert.equal(ipnRes.status, 200);
    assert.equal(successRes.status, 302);
    assert.match(successRes.location, /\/payment\/success\?payment=/);
    assert.match(successRes.location, new RegExp(`tranId=${checkoutRes.data.transactionId}`));

    const completedPayment = await Payment.findById(checkoutRes.data.paymentId).lean();
    assert.equal(completedPayment.status, 'success');
    assert.ok(completedPayment.paidAt);
    const completedHistory = await api('/api/payments/mine', { token: learner1Token });
    assert.equal(
      completedHistory.data.payments.find(
        (entry) => entry.transactionId === checkoutRes.data.transactionId
      ).status,
      'success'
    );
    const receiptRes = await api(`/api/payments/${checkoutRes.data.paymentId}/receipt`, {
      token: learner1Token,
    });
    assert.equal(receiptRes.status, 200);
    const receiptText = (await pdfParse(receiptRes.buffer)).text;
    const learner = await User.findById(LEARNER_1_ID).lean();
    assert.ok(receiptText.includes(checkoutRes.data.transactionId));
    assert.ok(receiptText.includes('Fullstack Paid Track'));
    assert.ok(receiptText.includes('BDT 2000.00'));
    assert.ok(receiptText.includes(learner.name));
    assert.ok(receiptText.includes(learner.email));
    assert.ok(receiptText.includes('Payment Status: success'));

    // Learner 1 received paidCourse2Id (from checkout-time snapshot), did NOT receive trackCourse3Id,
    // and existing progress on paidCourseId remained 60%!
    const e1 = await Enrollment.findOne({ learner: LEARNER_1_ID, course: paidCourseId }).lean();
    const e2 = await Enrollment.findOne({ learner: LEARNER_1_ID, course: paidCourse2Id }).lean();
    const e3 = await Enrollment.findOne({ learner: LEARNER_1_ID, course: trackCourse3Id }).lean();
    assert.equal(e1.progressPercent, 60);
    assert.equal(e2.status, 'active');
    assert.equal(String(e2.careerTrack), paidTrackId);
    assert.equal(e3, null);

    // Coupon redeemed EXACTLY ONCE across concurrent callbacks
    const finalCoupon = await Coupon.findById(trackCoupon.data.coupon._id).lean();
    assert.equal(finalCoupon.usageCount, 1);
    assert.equal(finalCoupon.reservedCount, 0);

    // Repeated IPN notification afterwards still returns 200 idempotently without incrementing usageCount
    const replayIpn = await api('/api/payments/callback/ipn', {
      method: 'POST',
      rawForm: true,
      body: {
        status: 'VALID',
        tran_id: checkoutRes.data.transactionId,
        val_id: 'VAL_TRACK_1',
      },
    });
    assert.equal(replayIpn.status, 200);
    assert.equal((await Coupon.findById(trackCoupon.data.coupon._id).lean()).usageCount, 1);

    // Out-of-order /fail callback after success CANNOT downgrade success payment
    const lateFail = await api('/api/payments/callback/fail', {
      method: 'POST',
      rawForm: true,
      body: { tran_id: checkoutRes.data.transactionId },
    });
    assert.equal(lateFail.status, 302);
    assert.match(lateFail.location, /\/payment\/success/);
    assert.equal((await Payment.findById(checkoutRes.data.paymentId).lean()).status, 'success');
  });

  it('5. blocks spoofed/mismatched verification, reconciles failure/cancellation & expiry releasing coupons, and enforces safe payment fields', async () => {
    const couponRes = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'RECOVER50',
        discountType: 'percent',
        discountValue: 50,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 3,
        perUserLimit: 1,
        applicableCourses: [paidCourseId],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(couponRes.status, 201);

    // A) Amount / currency mismatch at gateway validator -> no enrollment granted, reconciled failure releases coupon
    let currentTx = '';
    setGatewayAdapter({
      async initSession(payload) {
        currentTx = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/a' };
      },
      async validatePayment({ valId }) {
        return {
          status: 'VALID',
          val_id: valId,
          tran_id: currentTx,
          amount: '100.00', // mismatched! expected 600.00
          currency: 'USD', // mismatched currency!
        };
      },
      async queryTransaction() {
        return { status: 'FAILED', tran_id: currentTx };
      },
    });

    const badCheckout = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner2Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'RECOVER50',
        phone: '+8801711000010',
      },
    });
    assert.equal(badCheckout.status, 201);

    const badSuccess = await api('/api/payments/callback/success', {
      method: 'POST',
      rawForm: true,
      body: { tran_id: currentTx, val_id: 'BAD_VAL' },
    });
    assert.equal(badSuccess.status, 302);
    assert.match(badSuccess.location, /\/payment\/failed/);
    assert.equal(
      await Enrollment.exists({ learner: LEARNER_2_ID, course: paidCourseId }),
      null
    );
    assert.equal((await Coupon.findById(couponRes.data.coupon._id).lean()).reservedCount, 0);

    // B) Reconcile cancel callback: first if gateway reports unreachable (remains pending!), then gateway confirms CANCELLED
    setGatewayAdapter({
      async initSession(payload) {
        currentTx = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/b' };
      },
      async queryTransaction() {
        throw new Error('ECONNRESET sandbox unreachable');
      },
    });

    const c2Res = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner2Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'RECOVER50',
        phone: '+8801711000011',
      },
    });
    assert.equal(c2Res.status, 201);

    // Unreachable gateway during /cancel keeps authoritative payment status pending (safe reconciliation)
    const cancelUnreachable = await api('/api/payments/callback/cancel', {
      method: 'POST',
      rawForm: true,
      body: { tran_id: currentTx },
    });
    assert.equal(cancelUnreachable.status, 302);
    assert.match(cancelUnreachable.location, /\/payment\/pending/);
    assert.equal((await Payment.findById(c2Res.data.paymentId).lean()).status, 'pending');

    // Now gateway confirms CANCELLED -> status becomes cancelled and coupon reservation releases
    setGatewayAdapter({
      async queryTransaction() {
        return { status: 'CANCELLED', tran_id: currentTx };
      },
    });
    const cancelConfirmed = await api('/api/payments/callback/cancel', {
      method: 'POST',
      rawForm: true,
      body: { tran_id: currentTx },
    });
    assert.equal(cancelConfirmed.status, 302);
    assert.match(cancelConfirmed.location, /\/payment\/cancelled/);
    assert.equal((await Payment.findById(c2Res.data.paymentId).lean()).status, 'cancelled');
    assert.equal((await Coupon.findById(couponRes.data.coupon._id).lean()).reservedCount, 0);

    // Receipt on cancelled payment must be rejected (409)
    assert.equal(
      (
        await api(`/api/payments/${c2Res.data.paymentId}/receipt`, {
          token: learner2Token,
        })
      ).status,
      409
    );

    // C) Expiry reconciliation releases reserved coupon after checkoutExpiresAt elapses when gateway confirms EXPIRED
    setGatewayAdapter({
      async initSession(payload) {
        currentTx = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/c' };
      },
      async queryTransaction() {
        return { status: 'EXPIRED', tran_id: currentTx };
      },
    });
    const expRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner2Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'RECOVER50',
        phone: '+8801711000012',
      },
    });
    assert.equal(expRes.status, 201);
    assert.equal((await Coupon.findById(couponRes.data.coupon._id).lean()).reservedCount, 1);

    await Payment.findByIdAndUpdate(expRes.data.paymentId, {
      $set: { checkoutExpiresAt: new Date(Date.now() - 5000) },
    });
    const expiredCount = await expirePendingPayments();
    assert.equal(expiredCount, 1);
    assert.equal((await Payment.findById(expRes.data.paymentId).lean()).status, 'failed');
    assert.equal((await Coupon.findById(couponRes.data.coupon._id).lean()).reservedCount, 0);

    // Payment history omits internal gatewayResponse & gatewayValidationId
    const myPay = await api('/api/payments/mine', { token: learner2Token });
    assert.equal(myPay.status, 200);
    assert.ok(myPay.data.payments.length >= 3);
    for (const p of myPay.data.payments) {
      assert.equal(p.gatewayResponse, undefined);
      assert.equal(p.gatewayValidationId, undefined);
    }

    // Payment History reconciliation verifies a missed callback server-side and fulfills atomically.
    let statusCheckoutTx = '';
    setGatewayAdapter({
      async initSession(payload) {
        statusCheckoutTx = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/status-check' };
      },
      async queryTransaction({ transactionId }) {
        return {
          APIConnect: 'DONE',
          status: 'VALID',
          tran_id: transactionId,
          val_id: 'STATUS_VALID_1',
          amount: '1500.00',
          currency: 'BDT',
        };
      },
    });
    const missedCallbackCheckout = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner2Token,
      body: {
        itemType: 'course',
        itemId: paidCourse2Id,
        phone: '+8801711000013',
      },
    });
    assert.equal(missedCallbackCheckout.status, 201);
    assert.equal(statusCheckoutTx, missedCallbackCheckout.data.transactionId);
    assert.equal(
      (await Payment.findById(missedCallbackCheckout.data.paymentId).lean()).status,
      'pending'
    );

    const reconciledHistory = await api('/api/payments/mine', { token: learner2Token });
    const reconciledPayment = reconciledHistory.data.payments.find(
      (entry) => entry.transactionId === statusCheckoutTx
    );
    assert.equal(reconciledPayment.status, 'success');
    assert.ok(
      await Enrollment.exists({ learner: LEARNER_2_ID, course: paidCourse2Id, status: 'active' })
    );
    const reconciledReceipt = await api(
      `/api/payments/${missedCallbackCheckout.data.paymentId}/receipt`,
      { token: learner2Token }
    );
    assert.equal(reconciledReceipt.status, 200);
    assert.equal(reconciledReceipt.buffer.subarray(0, 5).toString('utf8'), '%PDF-');
  });

  it('5A. reconciles paid Stripe sessions, credits instructor earnings, and exposes the sale to admins', async () => {
    const oldStripeSecret = process.env.STRIPE_SECRET_KEY;
    const oldStripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const oldPlatformFee = process.env.PLATFORM_FEE_PERCENT;
    process.env.STRIPE_SECRET_KEY = 'sk_test_payment_reconciliation';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_payment_reconciliation';
    process.env.PLATFORM_FEE_PERCENT = '20';

    const transactionId = `SB_STRIPE_${Date.now()}`;
    const stripeSessions = new Map();
    let webhookEvent = null;
    const payment = await Payment.create({
      user: LEARNER_2_ID,
      itemType: 'course',
      itemId: trackCourse3Id,
      itemName: 'Replacement Track Course Three',
      unitPrice: 900,
      amount: 900,
      status: 'pending',
      provider: 'stripe',
      transactionId,
      stripeSessionId: 'cs_test_payment_reconciliation',
      chargedAmount: 750,
      chargeCurrency: 'usd',
      gatewaySessionInitialized: true,
    });
    stripeSessions.set(payment.stripeSessionId, {
      id: payment.stripeSessionId,
      payment_status: 'paid',
      currency: 'usd',
      amount_total: 750,
      payment_intent: 'pi_test_payment_reconciliation',
    });

    setStripeClientFactory(() => ({
      checkout: {
        sessions: {
          async retrieve(sessionId) {
            const session = stripeSessions.get(sessionId);
            assert.ok(session);
            return session;
          },
        },
      },
      webhooks: {
        constructEvent() {
          return webhookEvent;
        },
      },
    }));

    try {
      const statusRes = await api(`/api/payments/status/${transactionId}`, {
        token: learner2Token,
      });
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.data.payment.status, 'success');

      const savedPayment = await Payment.findById(payment._id).lean();
      assert.equal(savedPayment.status, 'success');
      assert.ok(savedPayment.paidAt);
      assert.equal(savedPayment.stripePaymentIntentId, 'pi_test_payment_reconciliation');
      assert.ok(
        await Enrollment.exists({
          learner: LEARNER_2_ID,
          course: trackCourse3Id,
          payment: payment._id,
          status: 'active',
        })
      );

      const earning = await Earning.findOne({ payment: payment._id }).lean();
      assert.equal(String(earning.instructor), '640000000000000000000005');
      assert.equal(earning.gross, 900);
      assert.equal(earning.platformFee, 180);
      assert.equal(earning.net, 720);
      assert.equal(earning.status, 'available');

      const walletRes = await api('/api/earnings/summary', { token: instructor1Token });
      assert.equal(walletRes.status, 200);
      assert.ok(walletRes.data.availableBalance >= earning.net);

      const adminPayments = await api(
        `/api/payments/admin?status=success&search=${encodeURIComponent(transactionId)}`,
        { token: adminToken }
      );
      assert.equal(adminPayments.status, 200);
      assert.ok(
        adminPayments.data.payments.some(
          (entry) =>
            entry.transactionId === transactionId &&
            entry.provider === 'stripe' &&
            entry.status === 'success'
        )
      );

      const webhookTransactionId = `SB_STRIPE_WEBHOOK_${Date.now()}`;
      const webhookPayment = await Payment.create({
        user: LEARNER_1_ID,
        itemType: 'course',
        itemId: trackCourse3Id,
        itemName: 'Replacement Track Course Three',
        unitPrice: 900,
        amount: 900,
        status: 'pending',
        provider: 'stripe',
        transactionId: webhookTransactionId,
        stripeSessionId: 'cs_test_webhook_retry',
        chargedAmount: 750,
        chargeCurrency: 'usd',
        gatewaySessionInitialized: true,
      });
      stripeSessions.set(webhookPayment.stripeSessionId, {
        id: webhookPayment.stripeSessionId,
        payment_status: 'paid',
        currency: 'usd',
        amount_total: 750,
        payment_intent: 'pi_test_webhook_retry',
      });
      webhookEvent = {
        type: 'checkout.session.completed',
        data: {
          object: {
            id: webhookPayment.stripeSessionId,
            client_reference_id: webhookTransactionId,
          },
        },
      };

      const originalEarningUpsert = Earning.findOneAndUpdate.bind(Earning);
      let failWalletWrite = true;
      Earning.findOneAndUpdate = async function (filter, ...args) {
        if (failWalletWrite && String(filter.payment) === String(webhookPayment._id)) {
          failWalletWrite = false;
          throw new Error('Simulated wallet write failure.');
        }
        return originalEarningUpsert(filter, ...args);
      };

      const sendWebhook = () =>
        fetch(`${baseUrl}/api/payments/stripe/webhook`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'stripe-signature': 'test-signature',
          },
          body: JSON.stringify({ type: webhookEvent.type }),
        });

      try {
        const failedWebhook = await sendWebhook();
        assert.equal(failedWebhook.status, 500);
        assert.equal(
          (await Payment.findById(webhookPayment._id).lean()).status,
          'pending'
        );
        assert.equal(
          await Enrollment.exists({ learner: LEARNER_1_ID, course: trackCourse3Id }),
          null
        );

        const retriedWebhook = await sendWebhook();
        assert.equal(retriedWebhook.status, 200);
        assert.equal(
          (await Payment.findById(webhookPayment._id).lean()).status,
          'success'
        );
        assert.ok(
          await Earning.exists({ payment: webhookPayment._id, status: 'available' })
        );
      } finally {
        Earning.findOneAndUpdate = originalEarningUpsert;
      }
    } finally {
      if (oldStripeSecret === undefined) delete process.env.STRIPE_SECRET_KEY;
      else process.env.STRIPE_SECRET_KEY = oldStripeSecret;
      if (oldStripeWebhookSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
      else process.env.STRIPE_WEBHOOK_SECRET = oldStripeWebhookSecret;
      if (oldPlatformFee === undefined) delete process.env.PLATFORM_FEE_PERCENT;
      else process.env.PLATFORM_FEE_PERCENT = oldPlatformFee;
    }
  });

  it('6. fulfills cumulative premium subscriptions cleanly and keeps archived/re-review enrolled courses accessible in /my-learning', async () => {
    let txPrem = '';
    setGatewayAdapter({
      async initSession(payload) {
        txPrem = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: `https://sandbox.sslcommerz.com/gw/${txPrem}` };
      },
      async validatePayment({ valId }) {
        return {
          status: 'VALID',
          val_id: valId,
          tran_id: txPrem,
          amount: '499.00',
          currency: 'BDT',
        };
      },
    });

    const p1 = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'premium', phone: '+8801711000020' },
    });
    assert.equal(p1.status, 201);
    await api('/api/payments/callback/ipn', {
      method: 'POST',
      rawForm: true,
      body: { status: 'VALID', tran_id: txPrem, val_id: 'PREM_1' },
    });

    const userAfter1 = await User.findById(LEARNER_1_ID).lean();
    assert.equal(userAfter1.subscriptionStatus, 'active');
    const firstExpiry = new Date(userAfter1.subscriptionExpiresAt).getTime();

    // Second premium purchase extends cumulatively by another duration window
    const p2 = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: { itemType: 'premium', phone: '+8801711000020' },
    });
    assert.equal(p2.status, 201);
    await api('/api/payments/callback/ipn', {
      method: 'POST',
      rawForm: true,
      body: { status: 'VALID', tran_id: txPrem, val_id: 'PREM_2' },
    });

    const userAfter2 = await User.findById(LEARNER_1_ID).lean();
    const secondExpiry = new Date(userAfter2.subscriptionExpiresAt).getTime();
    assert.ok(secondExpiry - firstExpiry >= 29 * 86400000);
    assert.equal(await Subscription.countDocuments({ user: LEARNER_1_ID }), 2);

    // Archive paidCourse2Id and put freeCourseId in pending re-review:
    // Both must remain present in /api/payments/enrollments AND accessible via /api/courses/:id/content!
    await Course.findByIdAndUpdate(paidCourse2Id, { $set: { status: 'archived' } });
    await Course.findByIdAndUpdate(freeCourseId, { $set: { status: 'pending' } });

    const enrollmentsRes = await api('/api/payments/enrollments', { token: learner1Token });
    assert.equal(enrollmentsRes.status, 200);
    assert.equal(enrollmentsRes.data.subscription.status, 'active');
    const enrolledIds = enrollmentsRes.data.enrollments.map((e) => String(e.course._id));
    assert.ok(enrolledIds.includes(paidCourse2Id));
    assert.ok(enrolledIds.includes(freeCourseId));

    const archivedContent = await api(`/api/courses/${paidCourse2Id}/content`, {
      token: learner1Token,
    });
    assert.equal(archivedContent.status, 200);
    assert.equal(archivedContent.data.previewOnly, false);
    assert.ok(
      JSON.stringify(archivedContent.data.course).includes('PRIVATE_PAID_TS')
    );
  });

  it('7. reconciles expired checkouts against gateway (fulfill success, release terminal fail/cancel, preserve unresolved retry, handle uninitialized session)', async () => {
    // Restore paidCourseId/paidCourse2Id test availability and set up a dedicated coupon + fresh learner
    const learner3Token = jwt.sign(
      {
        id: '640000000000000000000095',
        name: 'Expiry Test Learner',
        email: 'expiry.learner@skillbridge.local',
        role: 'learner',
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );
    const learner4Token = jwt.sign(
      {
        id: '640000000000000000000094',
        name: 'Expiry Retry Learner',
        email: 'expiry.retry@skillbridge.local',
        role: 'learner',
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );

    const expCouponRes = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'EXPIRY25',
        discountType: 'percent',
        discountValue: 25,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 5,
        perUserLimit: 2,
        applicableCourses: [paidCourseId],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(expCouponRes.status, 201);
    const couponId = expCouponRes.data.coupon._id;

    // 7A: Gateway confirms VALID on expired pending checkout -> fulfills enrollment & redeems coupon idempotently
    let txValid = '';
    setGatewayAdapter({
      async initSession(payload) {
        txValid = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/valid' };
      },
      async queryTransaction({ transactionId }) {
        return {
          APIConnect: 'DONE',
          element: [
            {
              status: 'VALID',
              tran_id: transactionId,
              val_id: 'EXP_VALID_1',
              amount: '900.00',
              currency_type: 'BDT',
            },
          ],
        };
      },
    });

    const cValid = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner3Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'EXPIRY25',
        phone: '+8801711000031',
      },
    });
    assert.equal(cValid.status, 201);
    assert.equal((await Payment.findById(cValid.data.paymentId).lean()).gatewaySessionInitialized, true);

    await Payment.findByIdAndUpdate(cValid.data.paymentId, {
      $set: { checkoutExpiresAt: new Date(Date.now() - 10000) },
    });

    const runValid1 = await reconcileExpiredPendingPayments({ _id: cValid.data.paymentId });
    assert.deepEqual(runValid1, { checked: 1, fulfilled: 1, released: 0, unresolved: 0 });
    assert.equal((await Payment.findById(cValid.data.paymentId).lean()).status, 'success');
    assert.ok(await Enrollment.exists({ learner: '640000000000000000000095', course: paidCourseId, status: 'active' }));
    const cAfterValid = await Coupon.findById(couponId).lean();
    assert.equal(cAfterValid.usageCount, 1);
    assert.equal(cAfterValid.reservedCount, 0);

    // Repeated run on already-fulfilled payment does nothing (0 double transitions)
    const runValid2 = await reconcileExpiredPendingPayments({ _id: cValid.data.paymentId });
    assert.deepEqual(runValid2, { checked: 0, fulfilled: 0, released: 0, unresolved: 0 });
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 1);

    // 7B: Unavailable gateway preserves pending payment & coupon reservation for retry,
    // then terminal CANCELLED releases cleanly on retry!
    let txRetry = '';
    setGatewayAdapter({
      async initSession(payload) {
        txRetry = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/retry' };
      },
      async queryTransaction() {
        throw new Error('Gateway timeout');
      },
    });

    const cRetry = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner4Token,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'EXPIRY25',
        phone: '+8801711000032',
      },
    });
    assert.equal(cRetry.status, 201);
    await Payment.findByIdAndUpdate(cRetry.data.paymentId, {
      $set: { checkoutExpiresAt: new Date(Date.now() - 10000) },
    });

    // Unreachable -> unresolved: 1, status stays pending, reservedCount preserved (1)
    const runUnreachable = await reconcileExpiredPendingPayments({ _id: cRetry.data.paymentId });
    assert.deepEqual(runUnreachable, { checked: 1, fulfilled: 0, released: 0, unresolved: 1 });
    assert.equal((await Payment.findById(cRetry.data.paymentId).lean()).status, 'pending');
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 1);

    // Gateway recovers returning terminal CANCELLED -> released: 1, coupon released cleanly
    setGatewayAdapter({
      async queryTransaction({ transactionId }) {
        return { APIConnect: 'DONE', status: 'CANCELLED', tran_id: transactionId };
      },
    });
    const runCancelled = await reconcileExpiredPendingPayments({ _id: cRetry.data.paymentId });
    assert.deepEqual(runCancelled, { checked: 1, fulfilled: 0, released: 1, unresolved: 0 });
    assert.equal((await Payment.findById(cRetry.data.paymentId).lean()).status, 'cancelled');
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 0);
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 1);

    // 7C: Locally recorded checkout explicitly marked local_only (never attempted gateway init)
    // releases reservation immediately without querying gateway!
    let queryCalledForUninitialized = false;
    setGatewayAdapter({
      async initSession() {
        throw new Error('Should not initialize');
      },
      async queryTransaction() {
        queryCalledForUninitialized = true;
        return { status: 'FAILED' };
      },
    });

    const localOnlySession = await mongoose.startSession();
    let localOnlyPaymentId;
    try {
      await localOnlySession.withTransaction(async () => {
        const [p] = await Payment.create(
          [
            {
              user: '640000000000000000000094',
              itemType: 'course',
              itemId: paidCourseId,
              itemName: 'Paid React Deep Dive',
              unitPrice: 1200,
              amount: 900,
              discountAmount: 300,
              coupon: couponId,
              status: 'pending',
              gatewayInitState: 'local_only',
              gatewaySessionInitialized: false,
              transactionId: `SB_LOCAL_${Date.now()}`,
              checkoutExpiresAt: new Date(Date.now() - 10000),
            },
          ],
          { session: localOnlySession }
        );
        localOnlyPaymentId = p._id;
        await Coupon.updateOne({ _id: couponId }, { $inc: { reservedCount: 1 } }, { session: localOnlySession });
        await CouponUserLimit.updateOne(
          { coupon: couponId, user: '640000000000000000000094' },
          { $inc: { reservedCount: 1 } },
          { upsert: true, session: localOnlySession }
        );
        await CouponUsage.create(
          [
            {
              coupon: couponId,
              user: '640000000000000000000094',
              payment: p._id,
              status: 'reserved',
            },
          ],
          { session: localOnlySession }
        );
      });
    } finally {
      await localOnlySession.endSession();
    }

    const runLocalOnly = await reconcileExpiredPendingPayments({ _id: localOnlyPaymentId });
    assert.deepEqual(runLocalOnly, { checked: 1, fulfilled: 0, released: 1, unresolved: 0 });
    assert.equal(queryCalledForUninitialized, false);
    assert.equal((await Payment.findById(localOnlyPaymentId).lean()).status, 'failed');
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 0);

    // Unused variable silence
    assert.ok(txValid && txRetry);
  });

  it('8. preserves coupons on ambiguous gateway init outcomes (timeout / record failure), reconciles conservatively (including older records), and releases known local-only failures immediately', async () => {
    const LEARNER_TIMEOUT_ID = '640000000000000000000093';
    const LEARNER_RECFAIL_ID = '640000000000000000000092';
    const LEARNER_LEGACY_ID = '640000000000000000000091';

    const mkToken = (id, name, email) =>
      jwt.sign({ id, name, email, role: 'learner' }, getJwtSecret(), { expiresIn: '2h' });

    const timeoutLearnerToken = mkToken(
      LEARNER_TIMEOUT_ID,
      'Init Timeout Learner',
      'init.timeout@skillbridge.local'
    );
    const recFailLearnerToken = mkToken(
      LEARNER_RECFAIL_ID,
      'Record Fail Learner',
      'record.fail@skillbridge.local'
    );

    const guardCouponRes = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'INITGUARD25',
        discountType: 'percent',
        discountValue: 25,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 4,
        perUserLimit: 2,
        applicableCourses: [paidCourseId, trackCourse3Id],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(guardCouponRes.status, 201);
    const couponId = guardCouponRes.data.coupon._id;

    // 8A: Known pre-gateway failure (missing gateway credentials) releases coupon immediately without calling initSession
    let preGatewayInitCalled = false;
    setGatewayAdapter({
      async initSession() {
        preGatewayInitCalled = true;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/unused' };
      },
    });

    const savedStorePass = process.env.SSL_COMMERZ_STORE_PASSWORD;
    delete process.env.SSL_COMMERZ_STORE_PASSWORD;
    let localFailRes;
    try {
      localFailRes = await api('/api/payments/checkout', {
        method: 'POST',
        token: timeoutLearnerToken,
        body: {
          itemType: 'course',
          itemId: paidCourseId,
          couponCode: 'INITGUARD25',
          phone: '+8801711000040',
        },
      });
    } finally {
      process.env.SSL_COMMERZ_STORE_PASSWORD = savedStorePass;
    }

    assert.equal(localFailRes.status, 503);
    assert.equal(preGatewayInitCalled, false);
    const localFailPay = await Payment.findOne({ user: LEARNER_TIMEOUT_ID }).sort({ createdAt: -1 }).lean();
    assert.equal(localFailPay.status, 'failed');
    assert.equal(localFailPay.gatewayInitState, 'local_only');
    assert.equal(localFailPay.gatewaySessionInitialized, false);
    assert.equal(localFailPay.gatewayInitAttemptedAt, null);
    assert.equal(await Enrollment.exists({ learner: LEARNER_TIMEOUT_ID, course: paidCourseId }), null);

    const cAfterLocalFail = await Coupon.findById(couponId).lean();
    assert.equal(cAfterLocalFail.reservedCount, 0);
    assert.equal(cAfterLocalFail.usageCount, 0);
    const uLimitAfterLocalFail = await CouponUserLimit.findOne({
      coupon: couponId,
      user: LEARNER_TIMEOUT_ID,
    }).lean();
    assert.equal(uLimitAfterLocalFail.reservedCount, 0);
    assert.equal(uLimitAfterLocalFail.usageCount, 0);
    assert.equal(
      (await CouponUsage.findOne({ payment: localFailPay._id }).lean()).status,
      'released'
    );

    // 8B: Initialization timeout after persisting init_attempted keeps reservation,
    // inconclusive lookup stays pending, and later verified VALID fulfills idempotently
    let timedOutTx = '';
    let stateObservedBeforeInitCall = null;
    let attemptedAtObservedBeforeInitCall = null;
    setGatewayAdapter({
      async initSession(payload) {
        timedOutTx = payload.tran_id;
        const row = await Payment.findOne({ transactionId: payload.tran_id }).lean();
        stateObservedBeforeInitCall = row?.gatewayInitState;
        attemptedAtObservedBeforeInitCall = row?.gatewayInitAttemptedAt;
        const err = new Error('timeout of 15000ms exceeded');
        err.code = 'ECONNABORTED';
        throw err;
      },
      async queryTransaction({ transactionId }) {
        return { APIConnect: 'DONE', status: 'PENDING', tran_id: transactionId };
      },
    });

    const timeoutRes = await api('/api/payments/checkout', {
      method: 'POST',
      token: timeoutLearnerToken,
      body: {
        itemType: 'course',
        itemId: paidCourseId,
        couponCode: 'INITGUARD25',
        phone: '+8801711000041',
      },
    });
    assert.equal(timeoutRes.status, 502);
    assert.equal(stateObservedBeforeInitCall, 'init_attempted');
    assert.ok(attemptedAtObservedBeforeInitCall instanceof Date);

    const timeoutPay = await Payment.findOne({ transactionId: timedOutTx }).lean();
    assert.equal(timeoutPay.status, 'pending');
    assert.equal(timeoutPay.gatewayInitState, 'init_attempted');
    assert.equal(timeoutPay.gatewaySessionInitialized, false);
    assert.equal(await Enrollment.exists({ learner: LEARNER_TIMEOUT_ID, course: paidCourseId }), null);

    // Coupon remains reserved immediately after ambiguous init timeout
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 1);
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 0);
    assert.equal(
      (await CouponUserLimit.findOne({ coupon: couponId, user: LEARNER_TIMEOUT_ID }).lean()).reservedCount,
      1
    );
    assert.equal((await CouponUsage.findOne({ payment: timeoutPay._id }).lean()).status, 'reserved');

    // Expire checkout and trigger inconclusive lookup -> stays pending & preserves reservation
    await Payment.findByIdAndUpdate(timeoutPay._id, {
      $set: { checkoutExpiresAt: new Date(Date.now() - 10000) },
    });
    const inconclusiveRun = await reconcileExpiredPendingPayments({ _id: timeoutPay._id });
    assert.deepEqual(inconclusiveRun, { checked: 1, fulfilled: 0, released: 0, unresolved: 1 });
    assert.equal((await Payment.findById(timeoutPay._id).lean()).status, 'pending');
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 1);
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 0);

    // Later verified VALID response fulfills payment, creates enrollment, and redeems coupon cleanly
    setGatewayAdapter({
      async queryTransaction({ transactionId }) {
        return {
          APIConnect: 'DONE',
          element: [
            {
              status: 'VALID',
              tran_id: transactionId,
              val_id: 'REC_AFTER_TIMEOUT_1',
              amount: '900.00',
              currency_type: 'BDT',
            },
          ],
        };
      },
    });

    const verifiedRun = await reconcileExpiredPendingPayments({ _id: timeoutPay._id });
    assert.deepEqual(verifiedRun, { checked: 1, fulfilled: 1, released: 0, unresolved: 0 });
    assert.equal((await Payment.findById(timeoutPay._id).lean()).status, 'success');
    assert.ok(
      await Enrollment.exists({
        learner: LEARNER_TIMEOUT_ID,
        course: paidCourseId,
        status: 'active',
      })
    );
    const cAfterRecovered = await Coupon.findById(couponId).lean();
    assert.equal(cAfterRecovered.usageCount, 1);
    assert.equal(cAfterRecovered.reservedCount, 0);
    const uLimitAfterRecovered = await CouponUserLimit.findOne({
      coupon: couponId,
      user: LEARNER_TIMEOUT_ID,
    }).lean();
    assert.equal(uLimitAfterRecovered.usageCount, 1);
    assert.equal(uLimitAfterRecovered.reservedCount, 0);
    assert.equal((await CouponUsage.findOne({ payment: timeoutPay._id }).lean()).status, 'redeemed');

    // Repeat reconciliation stays idempotent
    const replayRun = await reconcileExpiredPendingPayments({ _id: timeoutPay._id });
    assert.deepEqual(replayRun, { checked: 0, fulfilled: 0, released: 0, unresolved: 0 });
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 1);

    // 8C: Gateway init succeeds remotely, but recording gateway response fails locally -> keeps reservation until reconciled
    let recFailTx = '';
    setGatewayAdapter({
      async initSession(payload) {
        recFailTx = payload.tran_id;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/rec-fail' };
      },
      async queryTransaction({ transactionId }) {
        return { APIConnect: 'DONE', status: 'FAILED', tran_id: transactionId };
      },
    });

    const origPaymentUpdateOne = Payment.updateOne.bind(Payment);
    Payment.updateOne = async function patchedUpdateOne(filter, update, options) {
      if (update?.$set?.gatewayInitState === 'initialized') {
        throw new Error('Simulated DB error recording initialized response');
      }
      return origPaymentUpdateOne(filter, update, options);
    };

    let recFailRes;
    try {
      recFailRes = await api('/api/payments/checkout', {
        method: 'POST',
        token: recFailLearnerToken,
        body: {
          itemType: 'course',
          itemId: trackCourse3Id,
          couponCode: 'INITGUARD25',
          phone: '+8801711000042',
        },
      });
    } finally {
      Payment.updateOne = origPaymentUpdateOne;
    }

    assert.equal(recFailRes.status, 502);
    const recFailPay = await Payment.findOne({ transactionId: recFailTx }).lean();
    assert.equal(recFailPay.status, 'pending');
    assert.equal(recFailPay.gatewayInitState, 'init_attempted');
    assert.equal(recFailPay.gatewaySessionInitialized, false);
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 1);
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 1);

    await Payment.findByIdAndUpdate(recFailPay._id, {
      $set: { checkoutExpiresAt: new Date(Date.now() - 10000) },
    });
    const recFailReconcile = await reconcileExpiredPendingPayments({ _id: recFailPay._id });
    assert.deepEqual(recFailReconcile, { checked: 1, fulfilled: 0, released: 1, unresolved: 0 });
    assert.equal((await Payment.findById(recFailPay._id).lean()).status, 'failed');
    assert.equal(await Enrollment.exists({ learner: LEARNER_RECFAIL_ID, course: trackCourse3Id }), null);
    assert.equal((await Coupon.findById(couponId).lean()).reservedCount, 0);
    assert.equal((await Coupon.findById(couponId).lean()).usageCount, 1);
    assert.equal((await CouponUsage.findOne({ payment: recFailPay._id }).lean()).status, 'released');

    // 8D: Older pending record without gatewayInitState / gatewayInitAttemptedAt (legacy schema)
    // must be reconciled conservatively via gateway before releasing its coupon
    const legacyTx = `SB_LEGACY_${Date.now()}`;
    const legacyPayId = new mongoose.Types.ObjectId();
    await Payment.collection.insertOne({
      _id: legacyPayId,
      user: new mongoose.Types.ObjectId(LEARNER_LEGACY_ID),
      itemType: 'course',
      itemId: new mongoose.Types.ObjectId(paidCourseId),
      itemName: 'Paid React Deep Dive',
      unitPrice: 1200,
      amount: 900,
      currency: 'BDT',
      coupon: new mongoose.Types.ObjectId(couponId),
      discountAmount: 300,
      status: 'pending',
      gatewaySessionInitialized: false,
      transactionId: legacyTx,
      checkoutExpiresAt: new Date(Date.now() - 10000),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await Coupon.updateOne({ _id: couponId }, { $inc: { reservedCount: 1 } });
    await CouponUserLimit.updateOne(
      { coupon: couponId, user: LEARNER_LEGACY_ID },
      { $inc: { reservedCount: 1 } },
      { upsert: true }
    );
    await CouponUsage.create({
      coupon: couponId,
      user: LEARNER_LEGACY_ID,
      payment: legacyPayId,
      status: 'reserved',
    });

    let legacyQueried = false;
    setGatewayAdapter({
      async queryTransaction({ transactionId }) {
        legacyQueried = true;
        return {
          APIConnect: 'DONE',
          element: [
            {
              status: 'VALID',
              tran_id: transactionId,
              val_id: 'LEGACY_RECOVERED_1',
              amount: '900.00',
              currency_type: 'BDT',
            },
          ],
        };
      },
    });

    const legacyReconcile = await reconcileExpiredPendingPayments({ _id: legacyPayId });
    assert.equal(legacyQueried, true);
    assert.deepEqual(legacyReconcile, { checked: 1, fulfilled: 1, released: 0, unresolved: 0 });
    assert.equal((await Payment.findById(legacyPayId).lean()).status, 'success');
    assert.ok(
      await Enrollment.exists({
        learner: LEARNER_LEGACY_ID,
        course: paidCourseId,
        status: 'active',
      })
    );
    const cFinal = await Coupon.findById(couponId).lean();
    assert.equal(cFinal.reservedCount, 0);
    assert.equal(cFinal.usageCount, 2);
  });

  it('9. prevents stale local-only expiry from releasing coupons during init_attempted race and blocks gateway calls after expiry wins', async () => {
    const deferred = () => {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };

    const RACE_A_ID = '640000000000000000000090';
    const RACE_B_ID = '640000000000000000000089';
    const STILL_LOCAL_ID = '640000000000000000000088';

    const mkToken = (id, name, email) =>
      jwt.sign({ id, name, email, role: 'learner' }, getJwtSecret(), { expiresIn: '2h' });

    const raceAToken = mkToken(RACE_A_ID, 'Race A Learner', 'race.a@skillbridge.local');
    const raceBToken = mkToken(RACE_B_ID, 'Race B Learner', 'race.b@skillbridge.local');

    const raceCouponRes = await api('/api/coupons', {
      method: 'POST',
      token: instructor1Token,
      body: {
        code: 'RACE25',
        discountType: 'percent',
        discountValue: 25,
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        usageLimit: 5,
        perUserLimit: 2,
        applicableCourses: [paidCourseId],
        applicableTracks: [],
        isActive: true,
      },
    });
    assert.equal(raceCouponRes.status, 201);
    const raceCouponId = raceCouponRes.data.coupon._id;

    // 9A: Expiry reads local_only and pauses -> checkout persists init_attempted -> expiry resumes -> coupon stays reserved
    const origUpdateOne = Payment.updateOne.bind(Payment);
    const origFindOneAndUpdate = Payment.findOneAndUpdate.bind(Payment);

    const checkoutPausedBeforeAttempt = deferred();
    const allowCheckoutAttempt = deferred();
    const checkoutPersistedAttempt = deferred();
    const expiryPausedAfterRead = deferred();
    const allowExpiryResume = deferred();
    const allowGatewayReturn = deferred();

    let raceAPaymentId = null;
    let interceptAttemptCount = 0;
    let interceptExpiryCount = 0;

    setGatewayAdapter({
      async initSession(payload) {
        await allowGatewayReturn.promise;
        return {
          status: 'SUCCESS',
          GatewayPageURL: `https://sandbox.sslcommerz.com/gw/${payload.tran_id}`,
        };
      },
      async validatePayment({ valId, transactionId, ...rest }) {
        return {
          status: 'VALID',
          val_id: valId,
          tran_id: rest.tran_id || (await Payment.findById(raceAPaymentId).lean()).transactionId,
          amount: '900.00',
          currency: 'BDT',
        };
      },
    });

    Payment.updateOne = async function raceUpdateOne(filter, update, options) {
      if (update?.$set?.gatewayInitState === 'init_attempted' && interceptAttemptCount === 0) {
        interceptAttemptCount += 1;
        raceAPaymentId = filter._id;
        checkoutPausedBeforeAttempt.resolve();
        await allowCheckoutAttempt.promise;
        const res = await origUpdateOne(filter, update, options);
        checkoutPersistedAttempt.resolve();
        return res;
      }
      return origUpdateOne(filter, update, options);
    };

    Payment.findOneAndUpdate = async function raceFindOneAndUpdate(filter, update, options) {
      if (
        raceAPaymentId &&
        String(filter?._id) === String(raceAPaymentId) &&
        filter?.gatewayInitState === 'local_only' &&
        interceptExpiryCount === 0
      ) {
        interceptExpiryCount += 1;
        expiryPausedAfterRead.resolve();
        await allowExpiryResume.promise;
      }
      return origFindOneAndUpdate(filter, update, options);
    };

    let checkoutAPromise;
    let expiryAResult;
    try {
      checkoutAPromise = api('/api/payments/checkout', {
        method: 'POST',
        token: raceAToken,
        body: {
          itemType: 'course',
          itemId: paidCourseId,
          couponCode: 'RACE25',
          phone: '+8801711000050',
        },
      });

      await checkoutPausedBeforeAttempt.promise;
      await origUpdateOne(
        { _id: raceAPaymentId },
        { $set: { checkoutExpiresAt: new Date(Date.now() - 10000) } }
      );

      const expiryAPromise = reconcileExpiredPendingPayments({ _id: raceAPaymentId });
      await expiryPausedAfterRead.promise;

      allowCheckoutAttempt.resolve();
      await checkoutPersistedAttempt.promise;

      allowExpiryResume.resolve();
      expiryAResult = await expiryAPromise;

      assert.deepEqual(expiryAResult, { checked: 1, fulfilled: 0, released: 0, unresolved: 1 });
      const midPay = await Payment.findById(raceAPaymentId).lean();
      assert.equal(midPay.status, 'pending');
      assert.equal(midPay.gatewayInitState, 'init_attempted');
      assert.ok(midPay.gatewayInitAttemptedAt instanceof Date);
      assert.equal((await Coupon.findById(raceCouponId).lean()).reservedCount, 1);
      assert.equal((await Coupon.findById(raceCouponId).lean()).usageCount, 0);
      assert.equal(
        (await CouponUserLimit.findOne({ coupon: raceCouponId, user: RACE_A_ID }).lean()).reservedCount,
        1
      );
      assert.equal((await CouponUsage.findOne({ payment: raceAPaymentId }).lean()).status, 'reserved');

      allowGatewayReturn.resolve();
      const checkoutARes = await checkoutAPromise;
      assert.equal(checkoutARes.status, 201);
      const afterInitPay = await Payment.findById(raceAPaymentId).lean();
      assert.equal(afterInitPay.gatewayInitState, 'initialized');
      assert.equal(afterInitPay.gatewaySessionInitialized, true);

      const ipnRes = await api('/api/payments/callback/ipn', {
        method: 'POST',
        rawForm: true,
        body: { status: 'VALID', tran_id: afterInitPay.transactionId, val_id: 'RACE_VAL_1' },
      });
      assert.equal(ipnRes.status, 200);
      assert.equal((await Coupon.findById(raceCouponId).lean()).usageCount, 1);
      assert.equal((await Coupon.findById(raceCouponId).lean()).reservedCount, 0);
      assert.ok(await Enrollment.exists({ learner: RACE_A_ID, course: paidCourseId, status: 'active' }));
    } finally {
      Payment.updateOne = origUpdateOne;
      Payment.findOneAndUpdate = origFindOneAndUpdate;
    }

    // 9B: An expired payment still in local_only fails and releases its coupon cleanly
    const stillLocalSession = await mongoose.startSession();
    let stillLocalPayId;
    try {
      await stillLocalSession.withTransaction(async () => {
        const [p] = await Payment.create(
          [
            {
              user: STILL_LOCAL_ID,
              itemType: 'course',
              itemId: paidCourseId,
              itemName: 'Paid React Deep Dive',
              unitPrice: 1200,
              amount: 900,
              discountAmount: 300,
              coupon: raceCouponId,
              status: 'pending',
              gatewayInitState: 'local_only',
              gatewayInitAttemptedAt: null,
              gatewaySessionInitialized: false,
              transactionId: `SB_STILL_LOCAL_${Date.now()}`,
              checkoutExpiresAt: new Date(Date.now() - 10000),
            },
          ],
          { session: stillLocalSession }
        );
        stillLocalPayId = p._id;
        await Coupon.updateOne({ _id: raceCouponId }, { $inc: { reservedCount: 1 } }, { session: stillLocalSession });
        await CouponUserLimit.updateOne(
          { coupon: raceCouponId, user: STILL_LOCAL_ID },
          { $inc: { reservedCount: 1 } },
          { upsert: true, session: stillLocalSession }
        );
        await CouponUsage.create(
          [{ coupon: raceCouponId, user: STILL_LOCAL_ID, payment: p._id, status: 'reserved' }],
          { session: stillLocalSession }
        );
      });
    } finally {
      await stillLocalSession.endSession();
    }

    const stillLocalRes = await reconcileExpiredPendingPayments({ _id: stillLocalPayId });
    assert.deepEqual(stillLocalRes, { checked: 1, fulfilled: 0, released: 1, unresolved: 0 });
    assert.equal((await Payment.findById(stillLocalPayId).lean()).status, 'failed');
    assert.equal((await Coupon.findById(raceCouponId).lean()).reservedCount, 0);
    assert.equal(
      (await CouponUserLimit.findOne({ coupon: raceCouponId, user: STILL_LOCAL_ID }).lean()).reservedCount,
      0
    );
    assert.equal((await CouponUsage.findOne({ payment: stillLocalPayId }).lean()).status, 'released');

    // 9C: Expiry wins first before checkout marks init_attempted -> checkout cannot call gateway
    const raceBPausedBeforeAttempt = deferred();
    const allowRaceBAttempt = deferred();
    let raceBPaymentId = null;
    let raceBIntercepted = false;
    let initCalledAfterExpiryWon = false;

    setGatewayAdapter({
      async initSession() {
        initCalledAfterExpiryWon = true;
        return { status: 'SUCCESS', GatewayPageURL: 'https://sandbox.sslcommerz.com/gw/forbidden' };
      },
    });

    Payment.updateOne = async function raceBUpdateOne(filter, update, options) {
      if (update?.$set?.gatewayInitState === 'init_attempted' && !raceBIntercepted) {
        raceBIntercepted = true;
        raceBPaymentId = filter._id;
        raceBPausedBeforeAttempt.resolve();
        await allowRaceBAttempt.promise;
      }
      return origUpdateOne(filter, update, options);
    };

    try {
      const raceBPromise = api('/api/payments/checkout', {
        method: 'POST',
        token: raceBToken,
        body: {
          itemType: 'course',
          itemId: paidCourseId,
          couponCode: 'RACE25',
          phone: '+8801711000051',
        },
      });

      await raceBPausedBeforeAttempt.promise;
      await origUpdateOne(
        { _id: raceBPaymentId },
        { $set: { checkoutExpiresAt: new Date(Date.now() - 10000) } }
      );

      const winnerRes = await reconcileExpiredPendingPayments({ _id: raceBPaymentId });
      assert.deepEqual(winnerRes, { checked: 1, fulfilled: 0, released: 1, unresolved: 0 });
      assert.equal((await Payment.findById(raceBPaymentId).lean()).status, 'failed');
      assert.equal((await Coupon.findById(raceCouponId).lean()).reservedCount, 0);
      assert.equal((await CouponUsage.findOne({ payment: raceBPaymentId }).lean()).status, 'released');

      allowRaceBAttempt.resolve();
      const raceBCheckoutRes = await raceBPromise;
      assert.equal(raceBCheckoutRes.status, 409);
      assert.equal(initCalledAfterExpiryWon, false);

      const raceBPayFinal = await Payment.findById(raceBPaymentId).lean();
      assert.equal(raceBPayFinal.status, 'failed');
      assert.equal(raceBPayFinal.gatewayInitState, 'local_only');
      assert.equal(raceBPayFinal.gatewayInitAttemptedAt, null);
      assert.equal(await Enrollment.exists({ learner: RACE_B_ID, course: paidCourseId }), null);
      assert.equal((await Coupon.findById(raceCouponId).lean()).reservedCount, 0);
      assert.equal((await Coupon.findById(raceCouponId).lean()).usageCount, 1);
    } finally {
      Payment.updateOne = origUpdateOne;
    }
  });
});
