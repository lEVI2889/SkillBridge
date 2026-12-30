async function loadPdfKit() {
  const mod = await import('pdfkit');
  return mod.default || mod;
}
const mongoose = require('mongoose');
const crypto = require('crypto');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const Payment = require('../models/Payment');
const Coupon = require('../models/Coupon');
const CouponUsage = require('../models/CouponUsage');
const CouponUserLimit = require('../models/CouponUserLimit');
const Subscription = require('../models/Subscription');
const RefundLog = require('../models/RefundLog');
const Earning = require('../course-api/src/models/Earning');
const { splitTrackRevenue } = require('../course-api/src/services/outcomeMetrics');
const User = require('../models/User');
const { DEV_PERSONAS } = require('../routes/authRoutes');
const { resolveInstructorSummary } = require('./courseController');
const {
  assertSandboxMode,
  getGatewayAdapter,
  getGatewayConfig,
} = require('../services/sslcommerzGateway');
const { roundBdt } = require('../utils/money');
const {
  getStripeClient,
  convertBdtAmount,
  assertStripeOrDevelopmentFallback,
  getPaymentProvider,
} = require('../services/stripeGateway');
const {
  getPremiumPrices,
  getPremiumDurationDays,
  calculateCouponDiscount,
} = require('../services/pricing');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  if (status === 502 || status === 503) {
    error.expose = true;
  }
  return error;
}

function isMockPaymentMode() {
  return (
    process.env.NODE_ENV !== 'production' &&
    String(process.env.PAYMENT_PROVIDER || '').trim().toLowerCase() === 'mock'
  );
}

function getCheckoutProvider() {
  const configured = getPaymentProvider();
  if (configured === 'mock' && isMockPaymentMode()) return 'mock';
  return configured;
}

function serializePayment(payment) {
  const plain = typeof payment.toObject === 'function' ? payment.toObject() : { ...payment };
  return {
    _id: plain._id,
    itemType: plain.itemType,
    itemId: plain.itemId || null,
    itemName: plain.itemName,
    bundleCourses: Array.isArray(plain.bundleCourses) ? plain.bundleCourses : [],
    bundleCourseSnapshots: Array.isArray(plain.bundleCourseSnapshots)
      ? plain.bundleCourseSnapshots
      : [],
    unitPrice: plain.unitPrice ?? plain.amount,
    amount: plain.amount,
    currency: plain.currency || 'BDT',
    discountAmount: plain.discountAmount || 0,
    status: plain.status,
    provider: plain.provider || 'stripe',
    subscriptionPlan: plain.subscriptionPlan || null,
    transactionId: plain.transactionId,
    chargedAmount: plain.chargedAmount ?? null,
    chargeCurrency: plain.chargeCurrency || '',
    exchangeRate: plain.exchangeRate ?? null,
    stripePaymentIntentId: plain.stripePaymentIntentId || '',
    stripeSessionId: plain.stripeSessionId || '',
    paidAt: plain.paidAt || null,
    checkoutExpiresAt: plain.checkoutExpiresAt || null,
    createdAt: plain.createdAt,
  };
}

async function ensureUserRecord(userId, fallbackMeta = {}, session = null) {
  const existing = await User.findById(userId).session(session || null);
  if (existing) return existing;

  const persona = (DEV_PERSONAS || []).find((p) => p.id === String(userId));
  const email = (
    fallbackMeta.email ||
    persona?.email ||
    `user-${String(userId)}@skillbridge.local`
  ).toLowerCase();
  const name = fallbackMeta.name || persona?.name || 'SkillBridge User';
  const role = fallbackMeta.role || persona?.role || 'learner';

  const [created] = await User.create([{ _id: userId, name, email, role }], { session });
  return created;
}

async function getProduct(itemType, itemId, session = null, options = {}) {
  if (itemType === 'premium') {
    const prices = getPremiumPrices();
    if (!prices.configured) {
      throw httpError(
        503,
        'Premium pricing is unavailable: configure valid PREMIUM_MONTHLY_PRICE_BDT and PREMIUM_YEARLY_PRICE_BDT values.'
      );
    }
    const plan = options.plan === 'yearly' ? 'yearly' : 'monthly';
    const price = plan === 'yearly' ? prices.yearly : prices.monthly;
    return {
      itemType: 'premium',
      itemId: null,
      itemName:
        plan === 'yearly'
          ? 'SkillBridge Premium (1 year)'
          : 'SkillBridge Premium (1 month)',
      plan,
      price,
      isFree: false,
      instructor: null,
      bundleCourses: [],
      bundleCourseSnapshots: [],
    };
  }

  if (!mongoose.isValidObjectId(itemId)) {
    throw httpError(400, 'A valid itemId is required.');
  }

  if (itemType === 'course') {
    const course = await Course.findOne({ _id: itemId, status: { $in: ['approved', 'published'] } }).session(
      session || null
    );
    if (!course) {
      throw httpError(404, 'Published course not found.');
    }
    return {
      itemType: 'course',
      itemId: course._id,
      itemName: course.title,
      price: course.price,
      isFree: Boolean(course.isFree),
      instructor: course.instructor,
      product: course,
      bundleCourses: [course._id],
      bundleCourseSnapshots: [
        {
          course: course._id,
          title: course.title,
          price: course.price,
          isFree: Boolean(course.isFree),
        },
      ],
    };
  }

  if (itemType === 'careerTrack') {
    const track = await CareerTrack.findOne({ _id: itemId, status: { $in: ['approved', 'published'] } }).session(
      session || null
    );
    if (!track) {
      throw httpError(404, 'Published career track not found.');
    }

    const orderedIds = (track.courses || []).map(String);
    if (!orderedIds.length) {
      throw httpError(409, 'This career track is not currently purchasable.');
    }

    const approvedCourses = await Course.find({
      _id: { $in: orderedIds },
      status: 'approved',
    })
      .select('_id title price isFree')
      .session(session || null);

    if (approvedCourses.length !== orderedIds.length) {
      throw httpError(409, 'This career track is not currently purchasable.');
    }

    const byId = new Map(approvedCourses.map((c) => [String(c._id), c]));
    const orderedDocs = orderedIds.map((id) => byId.get(id)).filter(Boolean);
    if (orderedDocs.length !== orderedIds.length) {
      throw httpError(409, 'This career track is not currently purchasable.');
    }

    return {
      itemType: 'careerTrack',
      itemId: track._id,
      itemName: track.title,
      price: track.price,
      isFree: Boolean(track.isFree),
      instructor: track.instructor,
      product: track,
      bundleCourses: orderedDocs.map((c) => c._id),
      bundleCourseSnapshots: orderedDocs.map((c) => ({
        course: c._id,
        title: c.title,
        price: c.price,
        isFree: Boolean(c.isFree),
      })),
    };
  }

  throw httpError(400, 'itemType must be course, careerTrack, or premium.');
}

async function existingEnrollment(userId, itemType, product, session = null) {
  if (itemType === 'course') {
    return Boolean(
      await Enrollment.exists({
        learner: userId,
        course: product._id,
        status: { $in: ['active', 'completed'] },
      }).session(session || null)
    );
  }
  if (itemType === 'careerTrack') {
    const ids = product.courses || [];
    if (!ids.length) return false;
    const count = await Enrollment.countDocuments({
      learner: userId,
      course: { $in: ids },
      status: { $in: ['active', 'completed'] },
    }).session(session || null);
    return count === ids.length;
  }
  return false;
}

/**
 * Inserts a new active enrollment or reactivates a previously cancelled/refunded
 * enrollment without resetting active/completed course progress.
 */
async function upsertReactivableEnrollment({
  learnerId,
  courseId,
  paymentId = null,
  careerTrackId = null,
  demo = false,
  session = null,
}) {
  const now = new Date();
  const reactivated = await Enrollment.findOneAndUpdate(
    {
      learner: learnerId,
      course: courseId,
      status: { $in: ['cancelled', 'refunded'] },
    },
    {
      $set: {
        status: 'active',
        enrolledAt: now,
        completedAt: null,
        progressPercent: 0,
        payment: paymentId || null,
        careerTrack: careerTrackId || null,
        demo,
      },
    },
    { new: true, session }
  );
  if (reactivated) {
    return reactivated;
  }

  await Enrollment.updateOne(
    { learner: learnerId, course: courseId },
    {
      $setOnInsert: {
        learner: learnerId,
        course: courseId,
        payment: paymentId || null,
        careerTrack: careerTrackId || null,
        status: 'active',
        enrolledAt: now,
        progressPercent: 0,
        demo,
      },
    },
    { upsert: true, session }
  );

  return Enrollment.findOne({ learner: learnerId, course: courseId }).session(session || null);
}

async function reserveCoupon(coupon, userId, payment) {
  if (!coupon) return;
  const session = payment.$session();
  const updated = await Coupon.findOneAndUpdate(
    {
      _id: coupon._id,
      isActive: true,
      expiresAt: { $gt: new Date() },
      $and: [
        {
          $or: [
            { startsAt: { $exists: false } },
            { startsAt: null },
            { startsAt: { $lte: new Date() } },
          ],
        },
        {
          $or: [
            { maxUses: null, usageLimit: null },
            {
              $expr: {
                $lt: [
                  { $add: ['$usageCount', '$reservedCount'] },
                  { $ifNull: ['$maxUses', '$usageLimit'] },
                ],
              },
            },
          ],
        },
      ],
    },
    { $inc: { reservedCount: 1 } },
    { new: true, session }
  );
  if (!updated) {
    throw httpError(409, 'Coupon became unavailable. Please try another coupon.');
  }

  try {
    await CouponUserLimit.updateOne(
      { coupon: coupon._id, user: userId },
      { $setOnInsert: { usageCount: 0, reservedCount: 0 } },
      { upsert: true, session }
    );
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, 'You have another checkout using this coupon. Please retry shortly.');
    }
    throw error;
  }

  const userLimit = await CouponUserLimit.findOneAndUpdate(
    {
      coupon: coupon._id,
      user: userId,
      $expr: { $lt: [{ $add: ['$usageCount', '$reservedCount'] }, coupon.perUserLimit] },
    },
    { $inc: { reservedCount: 1 } },
    { new: true, session }
  );
  if (!userLimit) {
    throw httpError(409, "You have reached this coupon's per-user limit.");
  }

  await CouponUsage.create(
    [
      {
        coupon: coupon._id,
        user: userId,
        payment: payment._id,
        status: 'reserved',
      },
    ],
    { session }
  );
}

async function releaseCoupon(payment, session, redeem = false) {
  if (!payment.coupon) return;

  const usage = await CouponUsage.findOneAndUpdate(
    { payment: payment._id, status: 'reserved' },
    { $set: { status: redeem ? 'redeemed' : 'released' } },
    { new: true, session }
  );
  if (usage) {
    await Coupon.updateOne(
      { _id: payment.coupon, reservedCount: { $gt: 0 } },
      {
        $inc: { reservedCount: -1, ...(redeem ? { usageCount: 1 } : {}) },
        ...(redeem ? { $set: { everUsed: true } } : {}),
      },
      { session }
    );
    await CouponUserLimit.updateOne(
      { coupon: payment.coupon, user: usage.user, reservedCount: { $gt: 0 } },
      { $inc: { reservedCount: -1, ...(redeem ? { usageCount: 1 } : {}) } },
      { session }
    );
    return;
  }

  if (!redeem) return;
  const releasedUsage = await CouponUsage.findOneAndUpdate(
    { payment: payment._id, status: 'released' },
    { $set: { status: 'redeemed' } },
    { new: true, session }
  );
  if (!releasedUsage) return;

  await Coupon.updateOne(
    { _id: payment.coupon },
    { $inc: { usageCount: 1 }, $set: { everUsed: true } },
    { session }
  );
  await CouponUserLimit.updateOne(
    { coupon: payment.coupon, user: releasedUsage.user },
    { $inc: { usageCount: 1 } },
    { session }
  );
}

const LOCAL_ONLY_PAYMENT_FILTER = {
  gatewayInitState: 'local_only',
  gatewayInitAttemptedAt: null,
  gatewaySessionInitialized: { $ne: true },
};

async function updateFailure(payment, gatewayResponse, status = 'failed', extraFilter = {}) {
  if (!payment) return null;
  const session = await mongoose.startSession();
  try {
    let result = null;
    await session.withTransaction(async () => {
      const updated = await Payment.findOneAndUpdate(
        { _id: payment._id, status: 'pending', ...extraFilter },
        {
          $set: {
            status,
            gatewayResponse:
              typeof gatewayResponse === 'string' ? { message: gatewayResponse } : gatewayResponse,
          },
        },
        { new: true, session }
      );
      if (updated) {
        await releaseCoupon(updated, session, false);
        result = updated;
      }
    });
    return result;
  } finally {
    await session.endSession();
  }
}

function isKnownLocalOnlyPayment(payment) {
  if (!payment) return false;
  if (payment.gatewaySessionInitialized === true) return false;
  if (payment.gatewayInitAttemptedAt) return false;
  return payment.gatewayInitState === 'local_only';
}

async function reconcileExpiredPendingPayments(filter = {}) {
  const expired = await Payment.find({
    status: 'pending',
    checkoutExpiresAt: { $lte: new Date() },
    ...filter,
  })
    .select(
      '_id user itemType itemId itemName bundleCourses coupon amount discountAmount transactionId status provider gatewaySessionInitialized gatewayInitState gatewayInitAttemptedAt checkoutExpiresAt stripeSessionId'
    )
    .sort({ checkoutExpiresAt: 1 })
    .limit(100)
    .lean();

  const summary = { checked: expired.length, fulfilled: 0, released: 0, unresolved: 0 };

  for (const payment of expired) {
    if (payment.provider === 'stripe' && payment.stripeSessionId) {
      try {
        await getStripeClient().checkout.sessions.expire(payment.stripeSessionId);
      } catch (error) {
        // Expiry remains database-authoritative; Stripe may already be expired.
      }
    }
    if (payment.provider === 'mock' && process.env.NODE_ENV !== 'production') {
      const updated = await updateFailure(
        payment,
        { message: 'Mock checkout expired before completion.' },
        'failed'
      );
      if (updated) summary.released += 1;
      continue;
    }

    // Release without querying the gateway only when stored fields prove it never attempted gateway init
    if (isKnownLocalOnlyPayment(payment)) {
      const updated = await updateFailure(
        payment,
        { message: 'Checkout expired before contacting the payment gateway.' },
        'failed',
        LOCAL_ONLY_PAYMENT_FILTER
      );
      if (updated) {
        summary.released += 1;
      } else if (await Payment.exists({ _id: payment._id, status: 'pending' })) {
        summary.unresolved += 1;
      }
      continue;
    }

    const reconciliation = await reconcileWithGateway(payment);
    if (reconciliation.state === 'valid') {
      await finishSuccess(
        {
          tran_id: payment.transactionId,
          val_id: reconciliation.entry?.val_id || 'reconciled_expired_checkout',
        },
        reconciliation.entry
      );
      summary.fulfilled += 1;
      continue;
    }

    if (reconciliation.state === 'failed' || reconciliation.state === 'cancelled') {
      const updated = await updateFailure(
        payment,
        {
          message: 'Checkout expired after gateway confirmed non-completion.',
          reconciled: reconciliation.raw,
        },
        reconciliation.state
      );
      if (updated) summary.released += 1;
      continue;
    }

    // Preserve unresolved payment & coupon reservation for retry when gateway is unavailable/unconfirmed
    summary.unresolved += 1;
  }

  return summary;
}

async function expirePendingPayments(filter = {}) {
  const summary = await reconcileExpiredPendingPayments(filter);
  return summary.fulfilled + summary.released;
}

function pricing(req, res) {
  assertStripeOrDevelopmentFallback();
  const premium = getPremiumPrices();
  const provider = getCheckoutProvider();
  if (provider === 'sslcommerz') assertSandboxMode();
  return res.json({
    premium,
    premiumMonthlyPrice: premium.monthly,
    premiumYearlyPrice: premium.yearly,
    currency: 'BDT',
    stripeCurrency: provider === 'stripe'
      ? String(process.env.STRIPE_CURRENCY || 'usd').trim().toLowerCase()
      : null,
    bdtPerUsd: provider === 'stripe'
      ? Number(process.env.BDT_PER_USD || 120)
      : null,
    provider,
    mode: provider,
  });
}

async function validateCoupon(req, res) {
  await expirePendingPayments();
  const plan = req.body.plan === 'yearly' ? 'yearly' : 'monthly';
  const product = await getProduct(req.body.itemType, req.body.itemId, null, { plan });
  if (await existingEnrollment(req.user.id, req.body.itemType, product.product)) {
    throw httpError(409, 'You already have access to this item.');
  }

  const result = await calculateCouponDiscount({
    code: req.body.code,
    itemType: req.body.itemType,
    product,
    userId: req.user.id,
    price: product.price,
    plan,
  });

  return res.json({
    valid: true,
    itemName: product.itemName,
    originalAmount: product.price,
    discountAmount: result.discountAmount,
    amount: roundBdt(Math.max(0, product.price - result.discountAmount)),
    currency: 'BDT',
  });
}

async function fulfillFreeCourse(userId, courseId) {
  const session = await mongoose.startSession();
  try {
    let enrollment;
    await session.withTransaction(async () => {
      enrollment = await upsertReactivableEnrollment({
        learnerId: userId,
        courseId,
        paymentId: null,
        careerTrackId: null,
        session,
      });
    });
    return enrollment;
  } finally {
    await session.endSession();
  }
}

async function fulfillFreeTrack(userId, track, orderedCourseIds) {
  const session = await mongoose.startSession();
  try {
    const enrollments = [];
    await session.withTransaction(async () => {
      for (const courseId of orderedCourseIds) {
        const doc = await upsertReactivableEnrollment({
          learnerId: userId,
          courseId,
          paymentId: null,
          careerTrackId: track._id,
          session,
        });
        enrollments.push(doc);
      }
    });
    return enrollments;
  } finally {
    await session.endSession();
  }
}

async function fulfillPayment(payment, session) {
  if (payment.itemType === 'course') {
    await upsertReactivableEnrollment({
      learnerId: payment.user,
      courseId: payment.itemId,
      paymentId: payment._id,
      careerTrackId: null,
      demo: Boolean(payment.demo),
      session,
    });
    const course = await Course.findById(payment.itemId).select('instructor').session(session);
    if (course) {
      const feePercent = Number(process.env.PLATFORM_FEE_PERCENT || 20);
      const gross = roundBdt(Number(payment.amount || 0));
      const platformFee = roundBdt((gross * feePercent) / 100);
      await Earning.findOneAndUpdate(
        { payment: payment._id, course: course._id },
        {
          $setOnInsert: {
            instructor: course.instructor,
            payment: payment._id,
            course: course._id,
            track: null,
            gross,
            platformFee,
            net: roundBdt(gross - platformFee),
            status: 'available',
            demo: Boolean(payment.demo),
          },
        },
        { upsert: true, new: true, session }
      );
    }
  } else if (payment.itemType === 'careerTrack') {
    let courseIds = Array.isArray(payment.bundleCourses) ? payment.bundleCourses : [];
    if (!courseIds.length) {
      const track = await CareerTrack.findById(payment.itemId).session(session);
      if (!track) {
        throw httpError(409, 'Purchased career track snapshot is missing.');
      }
      courseIds = track.courses || [];
    }

    // Strictly use checkout-time ordered bundle course snapshot so later edits cannot alter fulfillment.
    for (const courseId of courseIds) {
      await upsertReactivableEnrollment({
        learnerId: payment.user,
        courseId,
        paymentId: payment._id,
        careerTrackId: payment.itemId,
        demo: Boolean(payment.demo),
        session,
      });
    }
    const allocations = splitTrackRevenue(payment.amount, payment.bundleCourseSnapshots || []);
    const feePercent = Number(process.env.PLATFORM_FEE_PERCENT || 20);
    for (const allocation of allocations) {
      const course = await Course.findById(allocation.course).select('instructor').session(session);
      if (!course) continue;
      const gross = allocation.amount;
      const platformFee = roundBdt((gross * feePercent) / 100);
      await Earning.findOneAndUpdate(
        { payment: payment._id, course: course._id },
        {
          $setOnInsert: {
            instructor: course.instructor,
            payment: payment._id,
            course: course._id,
            track: payment.itemId,
            gross,
            platformFee,
            net: roundBdt(gross - platformFee),
            status: 'available',
            demo: Boolean(payment.demo),
          },
        },
        { upsert: true, new: true, session }
      );
    }
  } else if (payment.itemType === 'premium') {
    const currentUser = await ensureUserRecord(payment.user, {}, session);
    const now = new Date();
    const start =
      currentUser.subscriptionStatus === 'active' &&
      currentUser.subscriptionExpiresAt &&
      currentUser.subscriptionExpiresAt > now
        ? currentUser.subscriptionExpiresAt
        : now;
    const plan = payment.subscriptionPlan === 'yearly' ? 'yearly' : 'monthly';
    const durationDays = getPremiumDurationDays(plan);
    const expiresAt = new Date(start.getTime() + durationDays * 86400000);

    await Subscription.create(
      [
        {
          user: payment.user,
          payment: payment._id,
          plan,
          status: 'active',
          startsAt: now,
          expiresAt,
        },
      ],
      { session }
    );
    currentUser.subscriptionStatus = 'active';
    currentUser.subscriptionExpiresAt = expiresAt;
    await currentUser.save({ session });
  }

  await releaseCoupon(payment, session, true);
}

async function reversePaymentEarnings(paymentId, session) {
  return Earning.updateMany(
    { payment: paymentId, status: 'available' },
    { $set: { status: 'reversed' } },
    { session }
  );
}

async function checkout(req, res) {
  assertStripeOrDevelopmentFallback();
  await expirePendingPayments();

  const { itemType, itemId, couponCode, phone } = req.body;
  const plan = req.body.plan === 'yearly' ? 'yearly' : 'monthly';
  const checkoutProvider = getCheckoutProvider();
  if (!['course', 'careerTrack', 'premium'].includes(itemType)) {
    throw httpError(400, 'Invalid itemType.');
  }
  if (!req.user.email) {
    throw httpError(400, 'Your account must have an email address before checkout.');
  }

  const initialProduct = await getProduct(itemType, itemId, null, { plan });
  if (await existingEnrollment(req.user.id, itemType, initialProduct.product)) {
    throw httpError(409, 'You already have access to this item.');
  }

  if (initialProduct.isFree && itemType !== 'premium') {
    const enrollment =
      itemType === 'course'
        ? await fulfillFreeCourse(req.user.id, initialProduct.itemId)
        : await fulfillFreeTrack(
            req.user.id,
            initialProduct.product,
            initialProduct.bundleCourses
          );
    return res.status(200).json({
      enrolled: true,
      enrollment,
      message: 'Enrollment complete.',
    });
  }

  const pendingTimeoutMinutes =
    checkoutProvider === 'stripe'
      ? 30
      : Number(process.env.PAYMENT_PENDING_TIMEOUT_MINUTES || 60);
  if (!Number.isInteger(pendingTimeoutMinutes) || pendingTimeoutMinutes < 1) {
    throw httpError(500, 'Payment pending timeout must be a positive whole number of minutes.');
  }

  const tx = `SB${Date.now()}${crypto.randomBytes(5).toString('hex')}`.slice(0, 30);
  const checkoutExpiresAt = new Date(Date.now() + pendingTimeoutMinutes * 60000);

  const session = await mongoose.startSession();
  let payment;
  let amount;
  let verifiedProduct;

  try {
    await session.withTransaction(async () => {
      // Re-validate eligibility and ordered bundle snapshot atomically inside transaction.
      verifiedProduct = await getProduct(itemType, itemId, session, { plan });
      if (await existingEnrollment(req.user.id, itemType, verifiedProduct.product, session)) {
        throw httpError(409, 'You already have access to this item.');
      }

      await ensureUserRecord(
        req.user.id,
        { email: req.user.email, name: req.user.name, role: req.user.role },
        session
      );

      const couponResult = await calculateCouponDiscount({
        code: couponCode,
        itemType,
        product: verifiedProduct,
        userId: req.user.id,
        price: verifiedProduct.price,
        plan,
        session,
      });

      const discountAmount = couponResult.discountAmount;
      amount = roundBdt(verifiedProduct.price - discountAmount);

      if (amount > 0 && checkoutProvider === 'stripe') {
        convertBdtAmount(amount);
      }
      if (
        amount > 0 &&
        checkoutProvider === 'sslcommerz' &&
        !/^[0-9+()\-\s]{8,20}$/.test(String(phone || ''))
      ) {
        throw httpError(400, 'Enter a valid phone number for this payment provider.');
      }

      if (amount <= 0) {
        const [createdPayment] = await Payment.create(
          [
            {
              user: req.user.id,
              itemType,
              itemId: verifiedProduct.itemId,
              itemName: verifiedProduct.itemName,
              bundleCourses: verifiedProduct.bundleCourses,
              bundleCourseSnapshots: verifiedProduct.bundleCourseSnapshots,
              unitPrice: verifiedProduct.price,
              amount: 0,
              coupon: couponResult.coupon?._id || null,
              discountAmount,
              status: 'pending',
              provider: 'free',
              subscriptionPlan: itemType === 'premium' ? plan : null,
              gatewayInitState: 'local_only',
              gatewaySessionInitialized: false,
              transactionId: tx,
              checkoutExpiresAt,
            },
          ],
          { session }
        );
        payment = createdPayment;
        await reserveCoupon(couponResult.coupon, req.user.id, payment);
        payment.status = 'success';
        payment.paidAt = new Date();
        await payment.save({ session });
        await fulfillPayment(payment, session);
        return;
      }

      const [createdPayment] = await Payment.create(
        [
          {
            user: req.user.id,
            itemType,
            itemId: verifiedProduct.itemId,
            itemName: verifiedProduct.itemName,
            bundleCourses: verifiedProduct.bundleCourses,
            bundleCourseSnapshots: verifiedProduct.bundleCourseSnapshots,
            unitPrice: verifiedProduct.price,
            amount,
            coupon: couponResult.coupon?._id || null,
            discountAmount,
            provider:
              checkoutProvider === 'stripe'
                ? 'stripe'
                : checkoutProvider === 'sslcommerz'
                  ? 'sslcommerz'
                  : 'mock',
            subscriptionPlan: itemType === 'premium' ? plan : null,
            gatewayInitState: 'local_only',
            gatewaySessionInitialized: false,
            transactionId: tx,
            checkoutExpiresAt,
          },
        ],
        { session }
      );
      payment = createdPayment;
      await reserveCoupon(couponResult.coupon, req.user.id, payment);
    });
  } finally {
    await session.endSession();
  }

  if (payment.status === 'success') {
    return res.json({
      enrolled: true,
      paymentId: payment._id,
      transactionId: payment.transactionId,
      message: 'Coupon covered the full price; access is active.',
    });
  }

  if (checkoutProvider === 'stripe') {
    try {
      const conversion = convertBdtAmount(payment.amount);
      const stripe = getStripeClient();
      const frontendUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173';
      const backendUrl = process.env.BACKEND_URL || process.env.API_BASE_URL || 'http://localhost:5000';
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        managed_payments: { enabled: false },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: conversion.currency,
              unit_amount: conversion.chargedAmount,
              product_data: { name: verifiedProduct.itemName },
            },
          },
        ],
        customer_email: req.user.email,
        client_reference_id: payment.transactionId,
        metadata: {
          transactionId: payment.transactionId,
          paymentId: String(payment._id),
        },
        success_url: `${frontendUrl}/payment/success?tranId=${encodeURIComponent(payment.transactionId)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${frontendUrl}/payment/cancelled?tranId=${encodeURIComponent(payment.transactionId)}`,
        expires_at: Math.floor((Date.now() + 30 * 60 * 1000) / 1000),
      });

      await Payment.updateOne(
        { _id: payment._id, status: 'pending' },
        {
          $set: {
            provider: 'stripe',
            gatewayInitState: 'initialized',
            gatewaySessionInitialized: true,
            stripeSessionId: session.id,
            chargedAmount: conversion.chargedAmount,
            chargeCurrency: conversion.currency,
            exchangeRate: conversion.exchangeRate,
            gatewayResponse: {
              checkoutSessionId: session.id,
              chargeCurrency: conversion.currency,
              chargedAmount: conversion.chargedAmount,
            },
          },
        }
      );
      return res.status(201).json({
        paymentId: payment._id,
        transactionId: payment.transactionId,
        amount: payment.amount,
        currency: payment.currency,
        chargedAmount: conversion.chargedAmount,
        chargeCurrency: conversion.currency,
        exchangeRate: conversion.exchangeRate,
        provider: 'stripe',
        gatewayUrl: session.url,
      });
    } catch (error) {
      await updateFailure(
        payment,
        { stage: 'stripe_init', message: error.message },
        'failed',
        LOCAL_ONLY_PAYMENT_FILTER
      ).catch(() => {});
      if (error.status) throw error;
      console.error('Stripe Checkout initialization failed:', error.message);
      throw httpError(502, 'Could not initialize Stripe Checkout.');
    }
  }

  if (isMockPaymentMode()) {
    await Payment.updateOne(
      { _id: payment._id, status: 'pending' },
      {
        $set: {
          provider: 'mock',
          gatewayInitState: 'initialized',
          gatewaySessionInitialized: true,
        },
      }
    );
    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    return res.status(201).json({
      paymentId: payment._id,
      transactionId: payment.transactionId,
      amount: payment.amount,
      currency: payment.currency,
      provider: 'mock',
      gatewayUrl: `${clientUrl}/mock-gateway?tranId=${encodeURIComponent(payment.transactionId)}`,
    });
  }

  let gatewayConfig;
  try {
    gatewayConfig = getGatewayConfig();
  } catch (error) {
    await updateFailure(
      payment,
      { stage: 'pre_gateway', message: 'Gateway configuration check failed before contacting gateway.' },
      'failed',
      LOCAL_ONLY_PAYMENT_FILTER
    ).catch(() => {});
    throw error;
  }

  if (!gatewayConfig) {
    await updateFailure(
      payment,
      { stage: 'pre_gateway', message: 'Gateway is not configured.' },
      'failed',
      LOCAL_ONLY_PAYMENT_FILTER
    );
    throw httpError(503, 'SSLCommerz sandbox gateway is not fully configured.');
  }

  const payload = {
    store_id: gatewayConfig.storeId,
    store_passwd: gatewayConfig.storePassword,
    total_amount: amount.toFixed(2),
    currency: 'BDT',
    tran_id: payment.transactionId,
    success_url: `${gatewayConfig.apiBase}/api/payments/callback/success`,
    fail_url: `${gatewayConfig.apiBase}/api/payments/callback/fail`,
    cancel_url: `${gatewayConfig.apiBase}/api/payments/callback/cancel`,
    ipn_url: `${gatewayConfig.apiBase}/api/payments/callback/ipn`,
    cus_name: req.user.name || req.user.email,
    cus_email: req.user.email,
    cus_add1: 'Bangladesh',
    cus_city: 'Dhaka',
    cus_postcode: '1200',
    cus_country: 'Bangladesh',
    cus_phone: String(phone),
    product_name: verifiedProduct.itemName,
    product_category: itemType,
    product_profile: 'non-physical-goods',
    shipping_method: 'NO',
    num_of_item: Math.max(1, verifiedProduct.bundleCourses?.length || 1),
  };

  const gatewayAdapter = getGatewayAdapter();
  if (!gatewayAdapter || typeof gatewayAdapter.initSession !== 'function') {
    await updateFailure(
      payment,
      { stage: 'pre_gateway', message: 'Gateway adapter unavailable before contacting gateway.' },
      'failed',
      LOCAL_ONLY_PAYMENT_FILTER
    );
    throw httpError(503, 'SSLCommerz sandbox gateway adapter is unavailable.');
  }

  // Durably record that gateway initialization is being attempted BEFORE contacting the gateway.
  try {
    const attemptResult = await Payment.updateOne(
      { _id: payment._id, status: 'pending', ...LOCAL_ONLY_PAYMENT_FILTER },
      {
        $set: {
          gatewayInitState: 'init_attempted',
          gatewayInitAttemptedAt: new Date(),
        },
      }
    );
    if (!attemptResult?.matchedCount) {
      const current = await Payment.findById(payment._id).select('status gatewayInitState').lean();
      if (current?.status === 'pending' && current?.gatewayInitState === 'local_only') {
        await updateFailure(
          payment,
          { stage: 'pre_gateway', message: 'Could not mark gateway initialization attempt.' },
          'failed',
          LOCAL_ONLY_PAYMENT_FILTER
        );
      }
      if (current && current.status !== 'pending') {
        throw httpError(409, 'Checkout expired before payment initialization started.');
      }
      throw httpError(503, 'Could not start SSLCommerz sandbox initialization.');
    }
  } catch (error) {
    if (error.status) throw error;
    await updateFailure(
      payment,
      { stage: 'pre_gateway', message: 'Failed to record gateway initialization attempt before contacting gateway.' },
      'failed',
      LOCAL_ONLY_PAYMENT_FILTER
    ).catch(() => {});
    throw httpError(503, 'Could not record payment initialization attempt before contacting gateway.');
  }

  try {
    const data = await gatewayAdapter.initSession(payload);
    if (data?.status !== 'SUCCESS' || !data?.GatewayPageURL) {
      throw new Error(data?.failedreason || 'Gateway did not return a checkout URL.');
    }
    await Payment.updateOne(
      { _id: payment._id, status: 'pending' },
      {
        $set: {
          gatewayInitState: 'initialized',
          gatewaySessionInitialized: true,
        },
      }
    );
    return res.status(201).json({
      paymentId: payment._id,
      transactionId: payment.transactionId,
      amount: payment.amount,
      currency: payment.currency,
      gatewayUrl: data.GatewayPageURL,
    });
  } catch (error) {
    if (error.status === 503) throw error;
    // Outcome is ambiguous after init_attempted (e.g. timeout or failure to record gateway response):
    // keep payment pending and keep the coupon reservation intact until gateway reconciliation resolves it.
    throw httpError(
      502,
      'Could not confirm payment initialization with SSLCommerz sandbox; checkout remains pending reconciliation.'
    );
  }
}

function isGatewayValidationMatch(data, payment) {
  if (!data || typeof data !== 'object') return false;
  const status = String(data.status || '').toUpperCase();
  const currency = String(data.currency || data.currency_type || '').toUpperCase();
  const amountNum = Number(data.amount);
  const validStatus = status === 'VALID' || status === 'VALIDATED';
  const validTx = String(data.tran_id || '') === String(payment.transactionId);
  const validAmount =
    Number.isFinite(amountNum) && amountNum.toFixed(2) === Number(payment.amount).toFixed(2);
  const validCurrency = currency === 'BDT';
  return validStatus && validTx && validAmount && validCurrency;
}

async function verifyGatewayPayment(payment, callbackData) {
  assertSandboxMode();
  if (!callbackData?.val_id) {
    throw httpError(400, 'SSLCommerz validation id is required.');
  }
  const config = getGatewayConfig();
  let data;
  try {
    data = await getGatewayAdapter().validatePayment({
      valId: callbackData.val_id,
      storeId: config?.storeId,
      storePassword: config?.storePassword,
    });
  } catch (err) {
    if (err.status === 503) throw err;
    throw httpError(502, `Could not reach SSLCommerz validator: ${err.message}`);
  }

  if (!isGatewayValidationMatch(data, payment)) {
    throw httpError(400, 'SSLCommerz payment could not be validated.');
  }
  return data;
}

function pickTransactionEntry(data, transactionId) {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data.element) && data.element.length > 0) {
    return (
      data.element.find((item) => item?.tran_id === transactionId) || data.element[0]
    );
  }
  return data;
}

/**
 * Queries the gateway transaction API before failing/cancelling an authoritative
 * pending Payment so paid transactions are fulfilled and unreachable gateways stay pending.
 */
async function reconcileWithGateway(payment) {
  assertSandboxMode();
  const config = getGatewayConfig();
  try {
    const raw = await getGatewayAdapter().queryTransaction({
      transactionId: payment.transactionId,
      storeId: config?.storeId,
      storePassword: config?.storePassword,
    });

    const entry = pickTransactionEntry(raw, payment.transactionId);
    if (isGatewayValidationMatch(entry, payment)) {
      return { state: 'valid', entry, raw };
    }

    if (raw?.APIConnect && String(raw.APIConnect).toUpperCase() !== 'DONE') {
      return { state: 'unreachable', raw };
    }

    const rawStatus = String(entry?.status || raw?.status || '').toUpperCase();
    if (['PENDING', 'PROCESSING'].includes(rawStatus)) {
      return { state: 'unconfirmed', raw };
    }
    if (['CANCELLED', 'CANCELED'].includes(rawStatus)) {
      return { state: 'cancelled', raw };
    }
    if (
      ['FAILED', 'EXPIRED', 'UNATTEMPTED', 'INVALID_TRANSACTION'].includes(rawStatus) ||
      Number(raw?.no_of_trans_found) === 0
    ) {
      return { state: 'failed', raw };
    }

    return { state: 'unconfirmed', raw };
  } catch (err) {
    if (err.status === 503) throw err;
    return { state: 'unreachable', error: err.message };
  }
}

async function reconcilePendingSslCommerzPayment(payment) {
  if (payment.provider !== 'sslcommerz' || payment.status !== 'pending') return payment;

  const reconciliation = await reconcileWithGateway(payment);
  if (reconciliation.state === 'valid') {
    return finishSuccess(
      {
        tran_id: payment.transactionId,
        val_id: reconciliation.entry.val_id || '',
      },
      reconciliation.entry
    );
  }
  if (reconciliation.state === 'failed' || reconciliation.state === 'cancelled') {
    await updateFailure(payment, { reconciled: reconciliation.raw }, reconciliation.state);
  }
  return payment;
}

async function finishSuccess(callbackData, preValidatedGatewayData = null) {
  const txId = callbackData?.tran_id;
  if (!txId) {
    throw httpError(400, 'Transaction ID is required.');
  }

  const payment = await Payment.findOne({ transactionId: txId });
  if (!payment) {
    throw httpError(404, 'Payment transaction not found.');
  }
  if (payment.status === 'success') {
    return payment;
  }

  const validation =
    preValidatedGatewayData || (await verifyGatewayPayment(payment, callbackData));
  const validationId = callbackData?.val_id || validation?.val_id || '';

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $in: ['pending', 'failed', 'cancelled'] } },
        {
          $set: {
            status: 'success',
            paidAt: new Date(),
            gatewayValidationId: String(validationId),
            gatewayResponse: validation,
          },
        },
        { new: true, session }
      );
      if (claimed) {
        await fulfillPayment(claimed, session);
      }
    });
  } finally {
    await session.endSession();
  }

  const finalized = await Payment.findById(payment._id);
  if (finalized.status !== 'success') {
    throw httpError(409, 'Payment was already processed in another state.');
  }
  return finalized;
}

function readCallbackParams(req) {
  return { ...(req.query || {}), ...(req.body || {}) };
}

function callbackRedirect(res, status, paymentId = '', transactionId = '') {
  const clientBase = process.env.CLIENT_URL || 'http://localhost:5173';
  const params = new URLSearchParams();
  if (paymentId) params.set('payment', String(paymentId));
  if (transactionId) params.set('tranId', String(transactionId));
  return res.redirect(
    `${clientBase}/payment/${status}${params.size ? `?${params.toString()}` : ''}`
  );
}

async function successCallback(req, res) {
  const params = readCallbackParams(req);
  const txId = params.tran_id || params.tranId || '';
  const maybePayment = txId ? await Payment.findOne({ transactionId: txId }) : null;

  if (maybePayment && maybePayment.provider === 'mock') {
    if (process.env.NODE_ENV === 'production') {
      return callbackRedirect(res, 'failed', maybePayment._id, maybePayment.transactionId);
    }
    if (maybePayment.status === 'success') {
      return callbackRedirect(res, 'success', maybePayment._id, maybePayment.transactionId);
    }
    const amtNum = Number(params.amount);
    const currencyUpper = String(params.currency || 'BDT').trim().toUpperCase();
    const isTampered =
      Boolean(params.tamper) ||
      !Number.isFinite(amtNum) ||
      amtNum.toFixed(2) !== Number(maybePayment.amount).toFixed(2) ||
      currencyUpper !== 'BDT';

    if (isTampered) {
      await updateFailure(
        maybePayment,
        {
          provider: 'mock',
          tamper: true,
          message: 'Mock gateway amount or currency mismatch.',
          receivedAmount: params.amount,
        },
        'failed'
      );
      return callbackRedirect(res, 'failed', maybePayment._id, maybePayment.transactionId);
    }

    const fulfilled = await finishSuccess(
      {
        tran_id: maybePayment.transactionId,
        val_id: `MOCK-${maybePayment.transactionId}`,
      },
      {
        provider: 'mock',
        status: 'VALID',
        tran_id: maybePayment.transactionId,
        amount: maybePayment.amount,
        currency: 'BDT',
        method: params.method || 'bKash',
      }
    );
    return callbackRedirect(res, 'success', fulfilled._id, fulfilled.transactionId);
  }

  try {
    const payment = await finishSuccess(params);
    return callbackRedirect(res, 'success', payment._id, payment.transactionId);
  } catch (error) {
    const payment = txId ? await Payment.findOne({ transactionId: txId }) : null;

    if (error.status === 400 && payment && payment.status === 'pending') {
      const rec = await reconcileWithGateway(payment);
      if (rec.state === 'valid') {
        const fulfilled = await finishSuccess(
          { ...params, val_id: rec.entry.val_id || params.val_id },
          rec.entry
        );
        return callbackRedirect(res, 'success', fulfilled._id, fulfilled.transactionId);
      }
      if (rec.state === 'failed' || rec.state === 'cancelled') {
        await updateFailure(payment, { message: error.message, reconciled: rec.raw }, rec.state);
        return callbackRedirect(res, rec.state, payment._id, payment.transactionId);
      }
      return callbackRedirect(res, 'pending', payment._id, payment.transactionId);
    }

    if (payment?.status === 'success') {
      return callbackRedirect(res, 'success', payment._id, payment.transactionId);
    }
    return callbackRedirect(
      res,
      error.status === 400 || error.status === 404 ? 'failed' : 'pending',
      payment?._id,
      payment?.transactionId
    );
  }
}

async function reconcileFailureOrCancel(req, res, targetStatus) {
  const params = readCallbackParams(req);
  const txId = params.tran_id || params.tranId || '';
  const payment = txId ? await Payment.findOne({ transactionId: txId }) : null;

  if (!payment) {
    return callbackRedirect(res, targetStatus, '');
  }
  if (payment.status === 'success') {
    return callbackRedirect(res, 'success', payment._id, payment.transactionId);
  }
  if (payment.status !== 'pending') {
    return callbackRedirect(res, payment.status, payment._id, payment.transactionId);
  }

  if (payment.provider === 'mock' && process.env.NODE_ENV !== 'production') {
    await updateFailure(
      payment,
      {
        provider: 'mock',
        status: targetStatus,
        method: params.method || '',
      },
      targetStatus
    );
    return callbackRedirect(res, targetStatus, payment._id, payment.transactionId);
  }

  const reconciliation = await reconcileWithGateway(payment);
  if (reconciliation.state === 'valid') {
    const fulfilled = await finishSuccess(
      {
        tran_id: payment.transactionId,
        val_id: reconciliation.entry.val_id || params.val_id || 'reconciled',
      },
      reconciliation.entry
    );
    return callbackRedirect(res, 'success', fulfilled._id, fulfilled.transactionId);
  }

  if (reconciliation.state === 'unreachable' || reconciliation.state === 'unconfirmed') {
    return callbackRedirect(res, 'pending', payment._id, payment.transactionId);
  }

  const nextStatus = reconciliation.state === 'cancelled' ? 'cancelled' : targetStatus;
  await updateFailure(
    payment,
    { callback: params, reconciled: reconciliation.raw },
    nextStatus
  );
  return callbackRedirect(res, nextStatus, payment._id, payment.transactionId);
}

async function failureCallback(req, res) {
  return reconcileFailureOrCancel(req, res, 'failed');
}

async function cancelCallback(req, res) {
  return reconcileFailureOrCancel(req, res, 'cancelled');
}

async function ipnCallback(req, res) {
  const params = readCallbackParams(req);
  const statusUpper = String(params.status || '').toUpperCase();

  if (['FAILED', 'CANCELLED', 'CANCELED'].includes(statusUpper) && !params.val_id) {
    const payment = params.tran_id
      ? await Payment.findOne({ transactionId: params.tran_id })
      : null;
    if (payment && payment.status === 'pending') {
      const rec = await reconcileWithGateway(payment);
      if (rec.state === 'valid') {
        await finishSuccess({ tran_id: payment.transactionId, val_id: rec.entry.val_id }, rec.entry);
      } else if (rec.state === 'failed' || rec.state === 'cancelled') {
        await updateFailure(payment, { ipn: params, reconciled: rec.raw }, rec.state);
      }
    }
    return res.status(200).json({ received: true });
  }

  if (statusUpper === 'VALID' || params.val_id) {
    await finishSuccess(params);
    return res.status(200).json({ received: true });
  }

  return res.status(400).json({ message: 'Unrecognized IPN payload.' });
}

async function myEnrollments(req, res) {
  const enrollments = await Enrollment.find({ learner: req.user.id })
    .populate({
      path: 'course',
      select: 'title description thumbnailUrl level price isFree status instructor instructorName',
    })
    .populate('careerTrack', 'title')
    .sort({ enrolledAt: -1 });

  const safeEnrollments = enrollments.map((entry) => {
    const plain = entry.toObject();
    if (plain.course && typeof plain.course === 'object') {
      plain.course = {
        _id: plain.course._id,
        title: plain.course.title,
        description: plain.course.description,
        thumbnailUrl: plain.course.thumbnailUrl || '',
        level: plain.course.level,
        price: plain.course.price,
        isFree: Boolean(plain.course.isFree),
        status: plain.course.status,
        instructor: resolveInstructorSummary(plain.course, { includeEmail: false }),
      };
    }
    return plain;
  });

  const userDoc = await User.findById(req.user.id)
    .select('subscriptionStatus subscriptionExpiresAt')
    .lean();

  const subscription =
    userDoc && userDoc.subscriptionExpiresAt && userDoc.subscriptionExpiresAt > new Date()
      ? {
          status: userDoc.subscriptionStatus,
          expiresAt: userDoc.subscriptionExpiresAt,
        }
      : {
          status:
            userDoc?.subscriptionStatus === 'active' ? 'expired' : userDoc?.subscriptionStatus || 'inactive',
          expiresAt: userDoc?.subscriptionExpiresAt || null,
        };

  return res.json({ enrollments: safeEnrollments, subscription });
}

async function completeCourseEnrollment(req, res) {
  const enrollment = await Enrollment.findOne({
    learner: req.user.id,
    course: req.params.courseId,
    status: { $in: ['active', 'completed'] },
  });
  if (!enrollment) {
    throw httpError(404, 'Active course enrollment not found.');
  }
  if (enrollment.status !== 'completed' || enrollment.progressPercent < 100) {
    enrollment.status = 'completed';
    enrollment.progressPercent = 100;
    enrollment.completedAt = enrollment.completedAt || new Date();
    await enrollment.save();
  }
  return res.json({ enrollment });
}

async function myPayments(req, res) {
  await expirePendingPayments({ user: req.user.id });
  const pendingPayments = await Payment.find({
    user: req.user.id,
    provider: { $in: ['stripe', 'sslcommerz'] },
    status: 'pending',
  })
    .sort({ createdAt: -1 })
    .limit(10);
  await Promise.all(
    pendingPayments.map(async (payment) => {
      try {
        if (payment.provider === 'stripe') {
          await reconcilePendingStripePayment(payment);
        } else {
          await reconcilePendingSslCommerzPayment(payment);
        }
      } catch (error) {
        console.error(`${payment.provider} payment history reconciliation failed:`, error.message);
      }
    })
  );
  const payments = await Payment.find({ user: req.user.id }).sort({ createdAt: -1 });
  return res.json({ payments: payments.map(serializePayment) });
}

async function receipt(req, res) {
  const payment = await Payment.findById(req.params.id);
  if (!payment) {
    return res.status(404).json({ message: 'Payment not found.' });
  }
  if (String(payment.user) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this payment receipt.' });
  }
  if (payment.status !== 'success') {
    return res
      .status(409)
      .json({ message: 'A receipt is available only for successful payments.' });
  }
  const learner = await User.findById(payment.user).select('name email').lean();

  const PDFDocument = await loadPdfKit();
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="skillbridge-receipt-${payment.transactionId}.pdf"`
  );

  const pdf = new PDFDocument({ size: 'A4', margin: 55 });
  pdf.pipe(res);
  pdf.fontSize(22).text('SkillBridge Payment Receipt');
  pdf.moveDown();
  pdf.fontSize(12).text(`Transaction ID: ${payment.transactionId}`);
  pdf.text(`Learner: ${learner?.name || 'Learner'}`);
  pdf.text(`Learner Email: ${learner?.email || 'Unavailable'}`);
  pdf.text(`Paid At: ${(payment.paidAt || payment.updatedAt).toISOString()}`);
  pdf.text(`Item Type: ${payment.itemType}`);
  pdf.text(`Item Name: ${payment.itemName}`);
  pdf.text(`Payment Status: ${payment.status}`);
  pdf.text(`Base Price: BDT ${Number(payment.unitPrice ?? payment.amount).toFixed(2)}`);
  pdf.text(`Discount: BDT ${Number(payment.discountAmount || 0).toFixed(2)}`);
  pdf.text(`Total Paid: BDT ${Number(payment.amount).toFixed(2)}`);
  pdf.text('Currency: BDT');
  pdf.text(`Provider: ${payment.provider || 'unknown'}`);
  if (payment.provider === 'stripe') {
    pdf.text(
      `Charged: ${payment.chargeCurrency?.toUpperCase() || ''} ${(
        Number(payment.chargedAmount || 0) / 100
      ).toFixed(2)}`
    );
    if (payment.exchangeRate) {
      pdf.text(`Exchange Rate: ${payment.exchangeRate} BDT per USD`);
    }
    if (payment.stripePaymentIntentId) {
      pdf.text(`Stripe Payment Intent: ${payment.stripePaymentIntentId}`);
    }
  }
  if (Array.isArray(payment.bundleCourseSnapshots) && payment.bundleCourseSnapshots.length > 0) {
    pdf.moveDown();
    pdf.fontSize(12).text('Bundled Courses (Locked at Checkout):');
    payment.bundleCourseSnapshots.forEach((entry, index) => {
      pdf.text(`  ${index + 1}. ${entry.title || entry.course}`);
    });
  }
  pdf.end();
}

function redactGatewayResponse(value) {
  if (!value || typeof value !== 'object') return value;
  const secretKeys = /secret|password|passwd|signature|key|token|store_pass/i;
  const copy = Array.isArray(value) ? [] : {};
  for (const [key, nested] of Object.entries(value)) {
    copy[key] = secretKeys.test(key)
      ? '[REDACTED]'
      : typeof nested === 'object'
        ? redactGatewayResponse(nested)
        : nested;
  }
  return copy;
}

async function finalizeStripeSession(payment, session) {
  if (!payment || payment.provider !== 'stripe') return null;
  if (payment.status === 'success') return payment;
  if (payment.status !== 'pending') return payment;

  const mismatch = [];
  if (String(session.id) !== String(payment.stripeSessionId)) mismatch.push('session_id');
  if (session.payment_status !== 'paid') mismatch.push('payment_status');

  const currency = String(session.currency || '').trim().toLowerCase();
  if (currency !== String(payment.chargeCurrency || '').trim().toLowerCase()) {
    mismatch.push('currency');
  }
  if (Number(session.amount_total) !== Number(payment.chargedAmount)) {
    mismatch.push('amount');
  }

  if (mismatch.length) {
    return updateFailure(
      payment,
      {
        provider: 'stripe',
        mismatch,
        received: {
          sessionId: session.id,
          paymentStatus: session.payment_status,
          amountTotal: session.amount_total,
          currency,
        },
      },
      'failed'
    );
  }

  const sessionForStorage = {
    provider: 'stripe',
    checkoutSessionId: session.id,
    paymentIntentId: String(session.payment_intent || ''),
    amountTotal: session.amount_total,
    currency,
  };
  const mongoSession = await mongoose.startSession();
  let claimed = null;
  try {
    await mongoSession.withTransaction(async () => {
      claimed = await Payment.findOneAndUpdate(
        { _id: payment._id, status: 'pending' },
        {
          $set: {
            status: 'success',
            paidAt: new Date(),
            stripePaymentIntentId: String(session.payment_intent || ''),
            gatewayValidationId: String(session.payment_intent || session.id),
            gatewayResponse: sessionForStorage,
          },
        },
        { new: true, session: mongoSession }
      );
      if (claimed) await fulfillPayment(claimed, mongoSession);
    });
  } finally {
    await mongoSession.endSession();
  }
  return claimed ? Payment.findById(payment._id) : Payment.findById(payment._id);
}

async function stripeWebhook(req, res) {
  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    return res.status(503).json({ success: false, message: 'Stripe webhook secret is not configured.' });
  }

  let event;
  try {
    event = getStripeClient().webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'] || '',
      secret
    );
  } catch (error) {
    return res.status(400).json({ success: false, message: 'Invalid Stripe signature.' });
  }

  try {
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      const eventSession = event.data?.object || {};
      const transactionId =
        eventSession.metadata?.transactionId ||
        eventSession.client_reference_id ||
        '';
      const payment = transactionId
        ? await Payment.findOne({ transactionId })
        : null;
      if (payment) {
        const stripe = getStripeClient();
        const retrieved = await stripe.checkout.sessions.retrieve(eventSession.id);
        await finalizeStripeSession(payment, retrieved);
      }
    } else if (event.type === 'checkout.session.expired') {
      const eventSession = event.data?.object || {};
      const payment = await Payment.findOne({
        $or: [
          { transactionId: eventSession.metadata?.transactionId || eventSession.client_reference_id || null },
          { stripeSessionId: eventSession.id },
        ],
      });
      if (payment?.status === 'pending') {
        await updateFailure(payment, { provider: 'stripe', event: event.type }, 'failed');
      }
    } else if (event.type === 'checkout.session.async_payment_failed') {
      const eventSession = event.data?.object || {};
      const payment = await Payment.findOne({
        $or: [
          { transactionId: eventSession.metadata?.transactionId || eventSession.client_reference_id || null },
          { stripeSessionId: eventSession.id },
        ],
      });
      if (payment?.status === 'pending') {
        await updateFailure(payment, { provider: 'stripe', event: event.type }, 'failed');
      }
    }
  } catch (error) {
    console.error('Stripe webhook processing failed:', error.message);
    return res.status(500).json({
      received: false,
      message: 'Stripe event processing failed; the event can be retried.',
    });
  }

  return res.status(200).json({ received: true });
}

async function reconcilePendingStripePayment(payment) {
  if (
    !payment ||
    payment.provider !== 'stripe' ||
    payment.status !== 'pending' ||
    !payment.stripeSessionId
  ) {
    return payment;
  }
  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
  return finalizeStripeSession(payment, session);
}

async function paymentStatus(req, res) {
  const txId = String(req.params.transactionId || '').trim();
  const payment = await Payment.findOne({ transactionId: txId });
  if (!payment) {
    return res.status(404).json({ message: 'Payment transaction not found.' });
  }
  if (String(payment.user) !== String(req.user.id) && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden: you cannot inspect this transaction.' });
  }
  if (payment.provider === 'stripe' && payment.status === 'pending' && payment.stripeSessionId) {
    try {
      await reconcilePendingStripePayment(payment);
    } catch (error) {
      // Leave the payment pending if Stripe is unreachable; the poll may retry.
      console.error('Stripe status reconciliation failed:', error.message);
    }
  }
  if (payment.provider === 'sslcommerz' && payment.status === 'pending') {
    await reconcilePendingSslCommerzPayment(payment);
  }
  const reconciled = await Payment.findById(payment._id);
  return res.json({ payment: serializePayment(reconciled || payment) });
}

async function cancelStripeCheckout(req, res) {
  const payment = await Payment.findOne({
    transactionId: String(req.params.transactionId || '').trim(),
  });
  if (!payment) return res.status(404).json({ message: 'Payment transaction not found.' });
  if (String(payment.user) !== String(req.user.id) && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden: you cannot cancel this transaction.' });
  }
  if (payment.status === 'success') {
    return res.json({ payment: serializePayment(payment) });
  }
  if (payment.status !== 'pending') {
    return res.json({ payment: serializePayment(payment) });
  }

  try {
    if (payment.stripeSessionId) {
      await getStripeClient().checkout.sessions.expire(payment.stripeSessionId);
    }
  } catch (error) {
    // The database cancellation is authoritative even if Stripe is unreachable.
  }
  const cancelled = await updateFailure(
    payment,
    { provider: 'stripe', message: 'Checkout cancelled by learner.' },
    'cancelled'
  );
  return res.json({ payment: serializePayment(cancelled || payment) });
}

async function mySubscription(req, res) {
  const now = new Date();
  const subscription = await Subscription.findOne({
    user: req.user.id,
    status: 'active',
    expiresAt: { $gt: now },
  })
    .sort({ expiresAt: -1 })
    .lean();

  if (!subscription) {
    return res.json({ isPremium: false, subscription: null });
  }

  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(subscription.expiresAt).getTime() - now.getTime()) / 86400000)
  );
  return res.json({
    isPremium: true,
    subscription: {
      ...subscription,
      plan: subscription.plan || 'monthly',
      daysLeft,
    },
  });
}

async function instructorSales(req, res) {
  const [ownedCourses, ownedTracks] = await Promise.all([
    Course.find({ instructor: req.user.id }).select('_id').lean(),
    CareerTrack.find({ instructor: req.user.id }).select('_id').lean(),
  ]);

  const courseIds = ownedCourses.map((c) => c._id);
  const trackIds = ownedTracks.map((t) => t._id);

  if (courseIds.length === 0 && trackIds.length === 0) {
    return res.json({
      summary: { totalSales: 0, thisMonth: 0, numberOfOrders: 0, couponDiscountedOrders: 0 },
      sales: [],
      pagination: { page: 1, limit: 10, total: 0, pages: 1 },
    });
  }

  const ownershipFilter = {
    $or: [
      ...(courseIds.length ? [{ itemType: 'course', itemId: { $in: courseIds } }] : []),
      ...(trackIds.length ? [{ itemType: 'careerTrack', itemId: { $in: trackIds } }] : []),
    ],
  };

  const successFilter = { ...ownershipFilter, status: 'success' };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [paidDocs, couponDiscountedOrders] = await Promise.all([
    Payment.find(successFilter).select('amount paidAt createdAt').lean(),
    Payment.countDocuments({ ...successFilter, coupon: { $ne: null } }),
  ]);

  const totalSales = roundBdt(
    paidDocs.reduce((sum, p) => sum + Number(p.amount || 0), 0)
  );
  const thisMonth = roundBdt(
    paidDocs
      .filter((p) => new Date(p.paidAt || p.createdAt) >= monthStart)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
  );

  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10) || 10));
  const allowedStatuses = ['success', 'refunded', 'failed', 'cancelled', 'pending'];
  const listFilter = {
    ...ownershipFilter,
    status: allowedStatuses.includes(req.query.status) ? req.query.status : 'success',
  };

  const [salesDocs, total] = await Promise.all([
    Payment.find(listFilter)
      .populate('user', 'name email')
      .populate('coupon', 'code')
      .sort({ paidAt: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(listFilter),
  ]);

  const sales = salesDocs.map((p) => ({
    ...serializePayment(p),
    buyer: p.user
      ? { _id: p.user._id, name: p.user.name || '', email: p.user.email || '' }
      : null,
    couponCode: p.coupon?.code || '',
  }));

  return res.json({
    summary: {
      totalSales,
      thisMonth,
      numberOfOrders: paidDocs.length,
      couponDiscountedOrders,
    },
    sales,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
}

async function adminListPayments(req, res) {
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 10) || 10));
  const filter = {};

  if (['pending', 'success', 'failed', 'cancelled', 'refunded'].includes(req.query.status)) {
    filter.status = req.query.status;
  }
  if (['stripe', 'sslcommerz', 'mock', 'free'].includes(req.query.provider)) {
    filter.provider = req.query.provider;
  }
  if (req.query.search && String(req.query.search).trim()) {
    const escaped = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const matchingUsers = await User.find({ $or: [{ email: regex }, { name: regex }] })
      .select('_id')
      .lean();
    filter.$or = [
      { transactionId: regex },
      { itemName: regex },
      ...(matchingUsers.length ? [{ user: { $in: matchingUsers.map((u) => u._id) } }] : []),
    ];
  }

  const [docs, total] = await Promise.all([
    Payment.find(filter)
      .populate('user', 'name email role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  const payments = docs.map((p) => ({
    ...serializePayment(p),
    user: p.user
      ? { _id: p.user._id, name: p.user.name || '', email: p.user.email || '', role: p.user.role }
      : null,
    gatewayResponse: redactGatewayResponse(p.gatewayResponse),
  }));

  return res.json({
    payments,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
}

async function adminRefundPayment(req, res) {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) {
    return res.status(400).json({ message: 'A refund reason is required.' });
  }

  const existing = await Payment.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ message: 'Payment not found.' });
  }
  if (existing.status === 'refunded') {
    const existingLog = await RefundLog.findOne({ payment: existing._id })
      .sort({ refundedAt: -1 })
      .lean();
    return res.json({
      alreadyRefunded: true,
      payment: serializePayment(existing),
      refund: existingLog,
    });
  }
  if (existing.status !== 'success') {
    return res
      .status(409)
      .json({ message: 'Only successful payments can be manually refunded.' });
  }

  if (existing.provider === 'stripe') {
    try {
      let paymentIntentId = existing.stripePaymentIntentId;
      const stripe = getStripeClient();
      if (!paymentIntentId && existing.stripeSessionId) {
        const session = await stripe.checkout.sessions.retrieve(existing.stripeSessionId);
        paymentIntentId = session.payment_intent
          ? String(session.payment_intent)
          : '';
      }
      if (!paymentIntentId) {
        return res.status(502).json({
          message: 'Stripe payment intent was not found; refund was not executed.',
        });
      }
      await stripe.refunds.create(
        {
          payment_intent: paymentIntentId,
          metadata: {
            transactionId: existing.transactionId,
            paymentId: String(existing._id),
            reason,
          },
        },
        { idempotencyKey: `refund-${existing.transactionId}-${existing._id}` }
      );
      existing.stripePaymentIntentId = paymentIntentId;
    } catch (error) {
      return res.status(502).json({
        message: `Stripe refund failed: ${error.message}`,
      });
    }
  }

  const now = new Date();
  let updatedPayment;
  let refundLog;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const payment = await Payment.findOneAndUpdate(
        { _id: existing._id, status: 'success' },
        {
          $set: {
            status: 'refunded',
            gatewayResponse: {
              ...(typeof existing.gatewayResponse === 'object' && existing.gatewayResponse
                ? existing.gatewayResponse
                : {}),
              manualRefund: {
                reason,
                refundedBy: req.user.id,
                refundedAt: now,
              },
              ...(existing.provider === 'stripe'
                ? {
                    stripeRefund: {
                      paymentIntentId: existing.stripePaymentIntentId,
                      confirmed: true,
                    },
                  }
                : {}),
            },
          },
        },
        { new: true, session }
      );
      if (!payment) {
        throw httpError(409, 'Payment state changed before refund could be recorded.');
      }
      updatedPayment = payment;

      await Enrollment.updateMany(
        { payment: payment._id, status: { $in: ['active', 'completed'] } },
        { $set: { status: 'refunded' } },
        { session }
      );
      await reversePaymentEarnings(payment._id, session);

      if (payment.itemType === 'premium') {
        await Subscription.updateMany(
          { payment: payment._id, status: 'active' },
          { $set: { status: 'cancelled', expiresAt: now } },
          { session }
        );

        const nextActiveSub = await Subscription.findOne({
          user: payment.user,
          status: 'active',
          expiresAt: { $gt: now },
        })
          .sort({ expiresAt: -1 })
          .session(session);

        await User.updateOne(
          { _id: payment.user },
          {
            $set: {
              subscriptionStatus: nextActiveSub ? 'active' : 'inactive',
              subscriptionExpiresAt: nextActiveSub ? nextActiveSub.expiresAt : null,
            },
          },
          { session }
        );
      }

      if (payment.coupon) {
        const redeemedUsage = await CouponUsage.findOneAndUpdate(
          { payment: payment._id, status: 'redeemed' },
          { $set: { status: 'released' } },
          { new: true, session }
        );
        if (redeemedUsage) {
          await Coupon.updateOne(
            { _id: payment.coupon, usageCount: { $gt: 0 } },
            { $inc: { usageCount: -1 } },
            { session }
          );
          await CouponUserLimit.updateOne(
            { coupon: payment.coupon, user: redeemedUsage.user, usageCount: { $gt: 0 } },
            { $inc: { usageCount: -1 } },
            { session }
          );
        }
      }

      const [createdLog] = await RefundLog.create(
        [
          {
            payment: payment._id,
            admin: req.user.id,
            reason,
            refundedAt: now,
          },
        ],
        { session }
      );
      refundLog = createdLog;
    });
  } finally {
    await session.endSession();
  }

  return res.json({
    payment: serializePayment(updatedPayment),
    refund: refundLog,
    warning:
      updatedPayment.provider === 'stripe'
        ? 'Stripe refund confirmed before the database refund was recorded.'
        : 'Manual refund recorded; no external gateway transfer was executed.',
  });
}

module.exports = {
  pricing,
  validateCoupon,
  checkout,
  successCallback,
  failureCallback,
  cancelCallback,
  ipnCallback,
  myEnrollments,
  completeCourseEnrollment,
  myPayments,
  receipt,
  paymentStatus,
  cancelStripeCheckout,
  stripeWebhook,
  mySubscription,
  instructorSales,
  adminListPayments,
  adminRefundPayment,
  fulfillPayment,
  finalizeStripeSession,
  reversePaymentEarnings,
  expirePendingPayments,
  reconcileExpiredPendingPayments,
};
