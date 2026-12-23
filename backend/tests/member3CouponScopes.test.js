const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Coupon = require('../models/Coupon');
const Payment = require('../models/Payment');
const CouponUsage = require('../models/CouponUsage');
const CouponUserLimit = require('../models/CouponUserLimit');
const app = require('../app');

const INSTRUCTOR_ID = '640000000000000000000005';
const OTHER_INSTRUCTOR_ID = '640000000000000000000007';
const LEARNER_ID = '640000000000000000000003';
const OTHER_LEARNER_ID = '640000000000000000000004';
const RECRUITER_ID = '640000000000000000000001';
const ADMIN_ID = '640000000000000000000006';

describe('Member 3 Stripe provider and coupon scopes', () => {
  let server;
  let baseUrl;
  let instructorToken;
  let otherLearnerToken;
  let learnerToken;
  let recruiterToken;
  let adminToken;
  let course;
  let foreignCourse;
  let track;
  let skillId;
  const originalEnvironment = {};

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

  function couponPayload(code, values = {}) {
    return {
      code,
      discountType: 'percent',
      discountValue: 20,
      startsAt: new Date(Date.now() - 60_000).toISOString(),
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      maxUses: null,
      perUserLimit: 1,
      minPurchase: 0,
      applicableCourses: [],
      applicableTracks: [],
      applicablePlans: ['monthly', 'yearly'],
      isActive: true,
      ...values,
    };
  }

  async function createPlatformCoupon(code, values = {}) {
    const response = await api('/api/coupons/admin', {
      method: 'POST',
      token: adminToken,
      body: couponPayload(code, values),
    });
    assert.equal(response.status, 201, response.data.message);
    return response.data.coupon;
  }

  async function validate(code, itemType, itemId, plan = 'monthly', token = learnerToken) {
    return api('/api/payments/coupon/validate', {
      method: 'POST',
      token,
      body: { code, itemType, ...(itemId ? { itemId } : {}), plan },
    });
  }

  before(async () => {
    for (const key of [
      'PAYMENT_PROVIDER', 'STRIPE_SECRET_KEY', 'STRIPE_CURRENCY', 'BDT_PER_USD',
      'PREMIUM_MONTHLY_PRICE_BDT', 'PREMIUM_YEARLY_PRICE_BDT', 'PREMIUM_DURATION_DAYS',
      'SSL_COMMERZ_IS_LIVE', 'USE_IN_MEMORY_DB', 'NODE_ENV',
    ]) originalEnvironment[key] = process.env[key];
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'stripe';
    process.env.STRIPE_SECRET_KEY = 'sk_test_module3_stub';
    process.env.STRIPE_CURRENCY = 'usd';
    process.env.BDT_PER_USD = '120';
    process.env.PREMIUM_MONTHLY_PRICE_BDT = '499';
    process.env.PREMIUM_YEARLY_PRICE_BDT = '4999';
    process.env.SSL_COMMERZ_IS_LIVE = 'true';

    await connectDB();
    await seedSkills();
    skillId = (await Skill.findOne().select('_id').lean())._id;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const logins = await Promise.all([
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: INSTRUCTOR_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: LEARNER_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: OTHER_LEARNER_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: RECRUITER_ID } }),
      api('/api/auth/dev-login', { method: 'POST', body: { personaId: ADMIN_ID } }),
    ]);
    [instructorToken, learnerToken, otherLearnerToken, recruiterToken, adminToken] =
      logins.map((response) => response.data.token);

    course = await Course.create({
      title: 'Coupon scope course',
      description: 'A paid course used to test instructor coupon scope.',
      level: 'beginner',
      skills: [skillId],
      instructor: INSTRUCTOR_ID,
      price: 1000,
      isFree: false,
      status: 'approved',
    });
    foreignCourse = await Course.create({
      title: 'Foreign instructor course',
      description: 'A course not owned by the coupon creator.',
      level: 'beginner',
      skills: [skillId],
      instructor: OTHER_INSTRUCTOR_ID,
      price: 1000,
      isFree: false,
      status: 'approved',
    });
    track = await CareerTrack.create({
      title: 'Coupon scope track',
      description: 'A career track used to test Premium-only coupons.',
      instructor: INSTRUCTOR_ID,
      courses: [course._id],
      price: 1800,
      isFree: false,
      status: 'approved',
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('Stripe pricing works while the legacy live-mode flag is set and returns BDT/USD prices', async () => {
    const response = await api('/api/payments/pricing');
    assert.equal(response.status, 200);
    assert.deepEqual(
      {
        mode: response.data.mode,
        monthly: response.data.premiumMonthlyPrice,
        yearly: response.data.premiumYearlyPrice,
        currency: response.data.currency,
        stripeCurrency: response.data.stripeCurrency,
        bdtPerUsd: response.data.bdtPerUsd,
      },
      { mode: 'stripe', monthly: 499, yearly: 4999, currency: 'BDT', stripeCurrency: 'usd', bdtPerUsd: 120 }
    );
  });

  it('pricing stays available without configured Premium prices and Premium checkout explains missing production prices', async () => {
    const monthly = process.env.PREMIUM_MONTHLY_PRICE_BDT;
    const yearly = process.env.PREMIUM_YEARLY_PRICE_BDT;
    const legacyMonthly = process.env.PREMIUM_MONTHLY_BDT;
    const legacyYearly = process.env.PREMIUM_YEARLY_BDT;
    delete process.env.PREMIUM_MONTHLY_PRICE_BDT;
    delete process.env.PREMIUM_YEARLY_PRICE_BDT;
    delete process.env.PREMIUM_MONTHLY_BDT;
    delete process.env.PREMIUM_YEARLY_BDT;

    const pricing = await api('/api/payments/pricing');
    assert.equal(pricing.status, 200);
    assert.deepEqual(pricing.data.premium, {
      configured: true,
      monthly: 499,
      yearly: 4999,
    });

    const previousNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const unavailablePricing = await api('/api/payments/pricing');
      assert.equal(unavailablePricing.status, 200);
      assert.deepEqual(unavailablePricing.data.premium, {
        configured: false,
        monthly: null,
        yearly: null,
      });
      const checkout = await api('/api/payments/checkout', {
        method: 'POST',
        token: learnerToken,
        body: { itemType: 'premium', plan: 'monthly' },
      });
      assert.equal(checkout.status, 503);
      assert.match(checkout.data.message, /Premium pricing is unavailable/);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
      if (monthly === undefined) delete process.env.PREMIUM_MONTHLY_PRICE_BDT;
      else process.env.PREMIUM_MONTHLY_PRICE_BDT = monthly;
      if (yearly === undefined) delete process.env.PREMIUM_YEARLY_PRICE_BDT;
      else process.env.PREMIUM_YEARLY_PRICE_BDT = yearly;
      if (legacyMonthly === undefined) delete process.env.PREMIUM_MONTHLY_BDT;
      else process.env.PREMIUM_MONTHLY_BDT = legacyMonthly;
      if (legacyYearly === undefined) delete process.env.PREMIUM_YEARLY_BDT;
      else process.env.PREMIUM_YEARLY_BDT = legacyYearly;
    }
  });

  it('Stripe configuration errors are explicit and never fall back to mock', async () => {
    delete process.env.STRIPE_SECRET_KEY;
    const response = await api('/api/payments/pricing');
    assert.equal(response.status, 503);
    assert.equal(response.data.message, 'Stripe is not configured: set STRIPE_SECRET_KEY');
    const checkout = await api('/api/payments/checkout', {
      method: 'POST',
      token: learnerToken,
      body: { itemType: 'premium', plan: 'monthly' },
    });
    assert.equal(checkout.status, 503);
    assert.equal(checkout.data.message, 'Stripe is not configured: set STRIPE_SECRET_KEY');
    process.env.STRIPE_SECRET_KEY = 'sk_test_module3_stub';
  });

  it('admins can create platform coupons and instructor coupons remain instructor-owned', async () => {
    const platform = await createPlatformCoupon('ADMINPREM');
    assert.equal(platform.scope, 'platform');
    assert.equal(platform.instructor, null);
    assert.equal(String(platform.createdBy), ADMIN_ID);
    const instructor = await api('/api/coupons', {
      method: 'POST',
      token: instructorToken,
      body: couponPayload('OWNCOURSE', {
        scope: 'instructor',
        applicableCourses: [String(course._id)],
        applicableTracks: [],
        applicablePlans: [],
      }),
    });
    assert.equal(instructor.status, 201);
    assert.equal(instructor.data.coupon.scope, 'instructor');
  });

  it('platform coupons apply to Premium plans and are rejected for courses and tracks', async () => {
    await createPlatformCoupon('PREMIUMONLY');
    const valid = await validate('PREMIUMONLY', 'premium', '');
    assert.equal(valid.status, 200);
    assert.equal(valid.data.amount, 399.2);
    const courseResult = await validate('PREMIUMONLY', 'course', String(course._id));
    const trackResult = await validate('PREMIUMONLY', 'careerTrack', String(track._id));
    assert.equal(courseResult.data.message, 'This coupon is only valid for Premium');
    assert.equal(trackResult.data.message, 'This coupon is only valid for Premium');
  });

  it('instructor coupons are rejected for another instructor course and for Premium', async () => {
    await api('/api/coupons', {
      method: 'POST',
      token: instructorToken,
      body: couponPayload('INSTRUCTORONLY', {
        scope: 'instructor',
        applicableCourses: [String(course._id)],
        applicableTracks: [],
        applicablePlans: [],
      }),
    });
    const otherItem = await validate('INSTRUCTORONLY', 'course', String(foreignCourse._id));
    const premium = await validate('INSTRUCTORONLY', 'premium', '');
    assert.equal(otherItem.data.message, 'This coupon is not valid for this item.');
    assert.equal(premium.data.message, 'This instructor coupon is not valid for Premium.');
  });

  it('instructors cannot create platform coupons; learner and recruiter cannot manage coupons', async () => {
    const forbiddenCreate = await api('/api/coupons', {
      method: 'POST',
      token: instructorToken,
      body: couponPayload('FORBIDDENPLATFORM', { scope: 'platform' }),
    });
    assert.equal(forbiddenCreate.status, 403);
    for (const token of [learnerToken, recruiterToken]) {
      assert.equal((await api('/api/coupons/admin', { token })).status, 403);
      assert.equal((await api('/api/coupons/mine', { token })).status, 403);
      assert.equal((await api('/api/coupons', {
        method: 'POST',
        token,
        body: couponPayload(`NOPE${String(token).slice(-2)}`),
      })).status, 403);
    }
  });

  it('platform coupons enforce max-use and per-user limits', async () => {
    const perUserCoupon = await createPlatformCoupon('ONCEPERUSER', {
      discountType: 'percent',
      discountValue: 100,
      perUserLimit: 1,
    });
    const first = await validate(perUserCoupon.code, 'premium', '');
    assert.equal(first.status, 200);
    const checkout = await api('/api/payments/checkout', {
      method: 'POST',
      token: learnerToken,
      body: { itemType: 'premium', plan: 'monthly', couponCode: perUserCoupon.code },
    });
    assert.equal(checkout.status, 200);
    assert.equal(checkout.data.enrolled, true);
    assert.equal((await Payment.findById(checkout.data.paymentId)).amount, 0);
    const alreadyUsed = await validate(perUserCoupon.code, 'premium', '');
    assert.equal(alreadyUsed.data.message, 'You have already used this coupon the maximum number of times.');
    const otherUserCanApply = await validate(perUserCoupon.code, 'premium', '', 'monthly', otherLearnerToken);
    assert.equal(otherUserCanApply.status, 200);

    const exhausted = await createPlatformCoupon('PLATFORMMAX', { maxUses: 1 });
    await Coupon.updateOne({ _id: exhausted._id }, { $set: { usageCount: 1 } });
    const maxed = await validate('PLATFORMMAX', 'premium', '');
    assert.match(maxed.data.message, /used up/i);
  });

  it('coupon validation returns distinct inactive, scheduled, expired, and minimum-purchase errors', async () => {
    await createPlatformCoupon('INACTIVEPLATFORM', { isActive: false });
    const inactive = await validate('INACTIVEPLATFORM', 'premium', '');
    assert.equal(inactive.data.message, 'This coupon is inactive.');

    await createPlatformCoupon('SCHEDULEDPLATFORM', {
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      expiresAt: new Date(Date.now() + 2 * 86400000).toISOString(),
    });
    const scheduled = await validate('SCHEDULEDPLATFORM', 'premium', '');
    assert.equal(scheduled.data.message, 'This coupon has not started yet.');

    const expired = await Coupon.create({
      scope: 'platform',
      createdBy: ADMIN_ID,
      code: 'EXPIREDPLATFORM',
      discountType: 'percent',
      discountValue: 20,
      startsAt: new Date(Date.now() - 2 * 86400000),
      expiresAt: new Date(Date.now() - 86400000),
      applicablePlans: ['monthly'],
      isActive: true,
    });
    const expiredResponse = await validate(expired.code, 'premium', '');
    assert.equal(expiredResponse.data.message, 'This coupon has expired.');

    await createPlatformCoupon('MINIMUMPLATFORM', { minPurchase: 5000 });
    const minimum = await validate('MINIMUMPLATFORM', 'premium', '');
    assert.equal(minimum.data.message, 'This purchase does not meet the coupon minimum.');
  });

  it('100% platform coupon grants Premium without Stripe and refund restores usage count', async () => {
    const coupon = await createPlatformCoupon('FREEPREMIUM', {
      discountValue: 100,
      applicablePlans: ['yearly'],
      maxUses: 2,
    });
    const wrongPlan = await validate(coupon.code, 'premium', '', 'monthly');
    assert.equal(wrongPlan.data.message, 'This coupon is not valid for this Premium plan.');

    const result = await api('/api/payments/checkout', {
      method: 'POST',
      token: learnerToken,
      body: { itemType: 'premium', plan: 'yearly', couponCode: coupon.code },
    });
    assert.equal(result.status, 200);
    const payment = await Payment.findById(result.data.paymentId).lean();
    assert.equal(payment.status, 'success');
    assert.equal(payment.provider, 'free');
    assert.equal(payment.amount, 0);
    assert.equal((await Coupon.findById(coupon._id)).usageCount, 1);

    const refunded = await api(`/api/payments/admin/${payment._id}/refund`, {
      method: 'POST',
      token: adminToken,
      body: { reason: 'Coupon refund restoration test' },
    });
    assert.equal(refunded.status, 200);
    assert.equal((await Coupon.findById(coupon._id)).usageCount, 0);
    assert.equal(await CouponUsage.countDocuments({ coupon: coupon._id, status: 'redeemed' }), 0);
    assert.equal(await CouponUserLimit.findOne({ coupon: coupon._id }).then((row) => row.usageCount), 0);
    const deletion = await api(`/api/coupons/admin/${coupon._id}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deletion.status, 200);
    assert.equal(deletion.data.message, 'Coupon has been used; it was deactivated instead of deleted.');
    assert.equal((await Coupon.findById(coupon._id)).isActive, false);
  });
});
