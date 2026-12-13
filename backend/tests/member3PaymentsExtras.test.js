const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const Coupon = require('../models/Coupon');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const RefundLog = require('../models/RefundLog');
const User = require('../models/User');
const app = require('../app');

let server;
let baseUrl;
let instructorToken;
let learner1Token;
let learner2Token;
let adminToken;
let courseId;
let couponId;
let prevPaymentProvider;

const INSTRUCTOR_ID = '640000000000000000000005';
const LEARNER_1_ID = '640000000000000000000003';
const LEARNER_2_ID = '640000000000000000000004';
const ADMIN_ID = '640000000000000000000006';

async function api(urlPath, { method = 'GET', token, body, redirect = 'manual' } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect,
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/pdf')) {
    const buffer = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer };
  }
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, location: res.headers.get('location') || '' };
}

describe('Member 3 Module 2 Extras: Mock Gateway, Yearly Premium, Sales & Admin Refunds', () => {
  before(async () => {
    prevPaymentProvider = process.env.PAYMENT_PROVIDER;
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'mock';
    process.env.SSL_COMMERZ_IS_LIVE = 'false';
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.PREMIUM_MONTHLY_PRICE_BDT = '499';
    process.env.PREMIUM_YEARLY_PRICE_BDT = '4999';

    await connectDB();
    await seedSkills();
    const skill = await Skill.findOne().lean();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const [instRes, l1Res, l2Res, admRes] = await Promise.all([
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: INSTRUCTOR_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: LEARNER_1_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: LEARNER_2_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: ADMIN_ID } }),
    ]);

    instructorToken = instRes.data.token;
    learner1Token = l1Res.data.token;
    learner2Token = l2Res.data.token;
    adminToken = admRes.data.token;

    const course = await Course.create({
      title: 'Full-Stack BDT Course',
      description: 'Paid course for mock gateway, sales, and refund testing.',
      level: 'intermediate',
      skills: [skill._id],
      instructor: INSTRUCTOR_ID,
      instructorName: 'Farhan Chowdhury (Instructor)',
      price: 1000,
      isFree: false,
      status: 'approved',
      sections: [
        {
          title: 'Module 1',
          order: 0,
          lessons: [
            {
              title: 'Lesson 1',
              type: 'text',
              textContent: 'Content',
              order: 0,
              isPreview: true,
            },
          ],
        },
      ],
    });
    courseId = String(course._id);

    const coupon = await Coupon.create({
      instructor: INSTRUCTOR_ID,
      code: 'MOCK200',
      discountType: 'fixed',
      discountValue: 200,
      expiresAt: new Date(Date.now() + 7 * 86400000),
      usageLimit: 5,
      perUserLimit: 2,
      applicableCourses: [course._id],
      isActive: true,
    });
    couponId = String(coupon._id);
  });

  after(async () => {
    if (prevPaymentProvider === undefined) delete process.env.PAYMENT_PROVIDER;
    else process.env.PAYMENT_PROVIDER = prevPaymentProvider;

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  let coursePaymentId;

  it('supports mock pricing, tampered failure, cancellation, mock success, duplicate callback, and PDF receipt', async () => {
    const pricingRes = await api('/api/payments/pricing');
    assert.equal(pricingRes.status, 200);
    assert.equal(pricingRes.data.mode, 'mock');
    assert.equal(pricingRes.data.premiumMonthlyPrice, 499);
    assert.equal(pricingRes.data.premiumYearlyPrice, 4999);

    // 1. Checkout #1 -> Tampered amount callback fails and releases coupon
    const ck1 = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: {
        itemType: 'course',
        itemId: courseId,
        couponCode: 'MOCK200',
        phone: '+8801711000001',
      },
    });
    assert.equal(ck1.status, 201);
    assert.equal(ck1.data.provider, 'mock');
    assert.equal(ck1.data.amount, 800);
    assert.ok(ck1.data.gatewayUrl.includes(`/mock-gateway?tranId=${ck1.data.transactionId}`));

    // Payment status endpoint owner vs foreign learner
    const stOwner = await api(`/api/payments/status/${ck1.data.transactionId}`, {
      token: learner1Token,
    });
    assert.equal(stOwner.status, 200);
    assert.equal(stOwner.data.payment.amount, 800);

    const stForeign = await api(`/api/payments/status/${ck1.data.transactionId}`, {
      token: learner2Token,
    });
    assert.equal(stForeign.status, 403);

    const tamperRes = await api(
      `/api/payments/callback/success?tran_id=${ck1.data.transactionId}&amount=0.01&currency=BDT&tamper=true`
    );
    assert.equal(tamperRes.status, 302);
    assert.ok(tamperRes.location.includes('/payment/failed'));

    // Coupon reservation was released on failure
    const couponAfterTamper = await Coupon.findById(couponId).lean();
    assert.equal(couponAfterTamper.reservedCount, 0);
    assert.equal(couponAfterTamper.usageCount, 0);

    // 2. Checkout #2 -> Cancel callback
    const ck2 = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: {
        itemType: 'course',
        itemId: courseId,
        phone: '+8801711000001',
      },
    });
    assert.equal(ck2.status, 201);
    const cancelRes = await api(
      `/api/payments/callback/cancel?tran_id=${ck2.data.transactionId}&method=Nagad`
    );
    assert.equal(cancelRes.status, 302);
    assert.ok(cancelRes.location.includes('/payment/cancelled'));

    // 3. Checkout #3 -> Valid mock success + duplicate callback + PDF receipt
    const ck3 = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: {
        itemType: 'course',
        itemId: courseId,
        couponCode: 'MOCK200',
        phone: '+8801711000001',
      },
    });
    assert.equal(ck3.status, 201);
    coursePaymentId = ck3.data.paymentId;

    const ok1 = await api(
      `/api/payments/callback/success?tran_id=${ck3.data.transactionId}&amount=800&currency=BDT&method=bKash`
    );
    assert.equal(ok1.status, 302);
    assert.ok(ok1.location.includes('/payment/success'));

    // Duplicate callback stays idempotent
    const ok2 = await api(
      `/api/payments/callback/success?tran_id=${ck3.data.transactionId}&amount=800&currency=BDT&method=bKash`
    );
    assert.equal(ok2.status, 302);
    assert.ok(ok2.location.includes('/payment/success'));

    const enrollment = await Enrollment.findOne({ learner: LEARNER_1_ID, course: courseId }).lean();
    assert.equal(enrollment.status, 'active');

    const receiptRes = await api(`/api/payments/${coursePaymentId}/receipt`, {
      token: learner1Token,
    });
    assert.equal(receiptRes.status, 200);
    assert.ok(receiptRes.buffer.subarray(0, 4).toString('utf8') === '%PDF');
  });

  it('activates yearly SkillBridge Premium and returns subscription status', async () => {
    const ck = await api('/api/payments/checkout', {
      method: 'POST',
      token: learner1Token,
      body: {
        itemType: 'premium',
        plan: 'yearly',
        phone: '+8801711000001',
      },
    });
    assert.equal(ck.status, 201);
    assert.equal(ck.data.amount, 4999);

    const ok = await api(
      `/api/payments/callback/success?tran_id=${ck.data.transactionId}&amount=4999&currency=BDT&method=Card`
    );
    assert.equal(ok.status, 302);
    assert.ok(ok.location.includes('/payment/success'));

    const subRes = await api('/api/payments/subscription/me', { token: learner1Token });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.data.isPremium, true);
    assert.equal(subRes.data.subscription.plan, 'yearly');
    assert.ok(subRes.data.subscription.daysLeft >= 364);
  });

  it('returns instructor sales summary and enforces role checks', async () => {
    const forbidden = await api('/api/payments/sales/mine', { token: learner1Token });
    assert.equal(forbidden.status, 403);

    const salesRes = await api('/api/payments/sales/mine', { token: instructorToken });
    assert.equal(salesRes.status, 200);
    assert.equal(salesRes.data.summary.totalSales, 800);
    assert.equal(salesRes.data.summary.thisMonth, 800);
    assert.equal(salesRes.data.summary.numberOfOrders, 1);
    assert.equal(salesRes.data.summary.couponDiscountedOrders, 1);
    assert.equal(salesRes.data.sales.length, 1);
    assert.equal(salesRes.data.sales[0].couponCode, 'MOCK200');
  });

  it('allows admin to audit redacted payments and process idempotent manual refunds', async () => {
    const forbidden = await api('/api/payments/admin', { token: learner1Token });
    assert.equal(forbidden.status, 403);

    // Inject a secret field on gatewayResponse to verify redaction
    await Payment.updateOne(
      { _id: coursePaymentId },
      { $set: { 'gatewayResponse.store_passwd': 'super-secret-value' } }
    );

    const adminList = await api('/api/payments/admin?status=success', { token: adminToken });
    assert.equal(adminList.status, 200);
    assert.ok(adminList.data.payments.length >= 2);
    const audited = adminList.data.payments.find((p) => String(p._id) === coursePaymentId);
    assert.equal(audited.gatewayResponse.store_passwd, '[REDACTED]');

    // Missing reason -> 400
    const badRefund = await api(`/api/payments/admin/${coursePaymentId}/refund`, {
      method: 'POST',
      token: adminToken,
      body: { reason: '   ' },
    });
    assert.equal(badRefund.status, 400);

    // Valid refund -> revokes enrollment, decrements coupon usage, writes RefundLog
    const refundRes = await api(`/api/payments/admin/${coursePaymentId}/refund`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Learner requested refund during demo' },
    });
    assert.equal(refundRes.status, 200);
    assert.equal(refundRes.data.payment.status, 'refunded');

    const enrollmentAfter = await Enrollment.findOne({
      learner: LEARNER_1_ID,
      course: courseId,
    }).lean();
    assert.equal(enrollmentAfter.status, 'refunded');

    const couponAfterRefund = await Coupon.findById(couponId).lean();
    assert.equal(couponAfterRefund.usageCount, 0);

    const logCount = await RefundLog.countDocuments({ payment: coursePaymentId });
    assert.equal(logCount, 1);

    // Repeat refund -> idempotent
    const repeatRefund = await api(`/api/payments/admin/${coursePaymentId}/refund`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Duplicate request' },
    });
    assert.equal(repeatRefund.status, 200);
    assert.equal(repeatRefund.data.alreadyRefunded, true);

    // Clean up user premium field check
    const learnerUser = await User.findById(LEARNER_1_ID).lean();
    assert.equal(learnerUser.subscriptionStatus, 'active');
  });
});
