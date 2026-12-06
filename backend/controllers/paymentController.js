const PDFDocument = require('pdfkit');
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
const User = require('../models/User');
const { DEV_PERSONAS } = require('../routes/authRoutes');
const { resolveInstructorSummary } = require('./courseController');
const {
  assertSandboxMode,
  getGatewayAdapter,
  getGatewayConfig,
} = require('../services/sslcommerzGateway');
const { roundBdt, isBdtAmount } = require('../utils/money');

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  if (status === 502 || status === 503) {
    error.expose = true;
  }
  return error;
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
    transactionId: plain.transactionId,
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

async function getProduct(itemType, itemId, session = null) {
  if (itemType === 'premium') {
    const price = Number(process.env.PREMIUM_MONTHLY_PRICE_BDT);
    if (!isBdtAmount(price) || price <= 0) {
      throw httpError(
        503,
        'Premium subscription price is not configured as a valid BDT amount.'
      );
    }
    return {
      itemType: 'premium',
      itemId: null,
      itemName: 'SkillBridge Premium (1 month)',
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
    const course = await Course.findOne({ _id: itemId, status: 'approved' }).session(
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
    const track = await CareerTrack.findOne({ _id: itemId, status: 'approved' }).session(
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
      },
    },
    { upsert: true, session }
  );

  return Enrollment.findOne({ learner: learnerId, course: courseId }).session(session || null);
}

async function couponDiscount({ code, itemType, product, userId, price, session = null }) {
  if (!code) return { coupon: null, discountAmount: 0 };
  if (itemType === 'premium') {
    throw httpError(400, 'Coupons cannot be used for premium subscriptions.');
  }

  const coupon = await Coupon.findOne({
    code: String(code).trim().toUpperCase(),
    isActive: true,
  }).session(session || null);

  if (!coupon) throw httpError(400, 'Coupon code is invalid or inactive.');
  if (coupon.expiresAt <= new Date()) throw httpError(400, 'This coupon has expired.');
  if (String(coupon.instructor) !== String(product.instructor)) {
    throw httpError(400, 'This coupon is not valid for this item.');
  }

  const applicableIds =
    itemType === 'course' ? coupon.applicableCourses : coupon.applicableTracks;
  if (applicableIds.length && !applicableIds.some((id) => id.equals(product._id))) {
    throw httpError(400, 'This coupon is not valid for this item.');
  }

  if (
    coupon.usageLimit != null &&
    coupon.usageCount + coupon.reservedCount >= coupon.usageLimit
  ) {
    throw httpError(400, 'This coupon has reached its usage limit.');
  }

  const useCount = await CouponUsage.countDocuments({
    coupon: coupon._id,
    user: userId,
    status: { $in: ['reserved', 'redeemed'] },
  }).session(session || null);

  if (useCount >= coupon.perUserLimit) {
    throw httpError(400, "You have reached this coupon's per-user limit.");
  }

  const discountAmount = roundBdt(
    Math.min(
      price,
      coupon.discountType === 'percent'
        ? roundBdt((price * coupon.discountValue) / 100)
        : coupon.discountValue
    )
  );
  return { coupon, discountAmount };
}

async function reserveCoupon(coupon, userId, payment) {
  if (!coupon) return;
  const session = payment.$session();
  const updated = await Coupon.findOneAndUpdate(
    {
      _id: coupon._id,
      isActive: true,
      expiresAt: { $gt: new Date() },
      $or: [
        { usageLimit: null },
        { $expr: { $lt: [{ $add: ['$usageCount', '$reservedCount'] }, '$usageLimit'] } },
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
      { $inc: { reservedCount: -1, ...(redeem ? { usageCount: 1 } : {}) } },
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

  await Coupon.updateOne({ _id: payment.coupon }, { $inc: { usageCount: 1 } }, { session });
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
      '_id user itemType itemId itemName bundleCourses coupon amount discountAmount transactionId status gatewaySessionInitialized gatewayInitState gatewayInitAttemptedAt checkoutExpiresAt'
    )
    .sort({ checkoutExpiresAt: 1 })
    .limit(100)
    .lean();

  const summary = { checked: expired.length, fulfilled: 0, released: 0, unresolved: 0 };

  for (const payment of expired) {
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
  assertSandboxMode();
  const premiumPrice = Number(process.env.PREMIUM_MONTHLY_PRICE_BDT);
  if (!isBdtAmount(premiumPrice) || premiumPrice <= 0) {
    return res.status(503).json({ message: 'Premium subscription price is not configured.' });
  }
  return res.json({
    premiumMonthlyPrice: premiumPrice,
    currency: 'BDT',
    mode: 'sandbox',
  });
}

async function validateCoupon(req, res) {
  await expirePendingPayments();
  const product = await getProduct(req.body.itemType, req.body.itemId);
  if (await existingEnrollment(req.user.id, req.body.itemType, product.product)) {
    throw httpError(409, 'You already have access to this item.');
  }

  const result = await couponDiscount({
    code: req.body.code,
    itemType: req.body.itemType,
    product: product.product,
    userId: req.user.id,
    price: product.price,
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
      session,
    });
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
        session,
      });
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
    const durationDays = Number(process.env.PREMIUM_DURATION_DAYS || 30);
    const expiresAt = new Date(start.getTime() + durationDays * 86400000);

    await Subscription.create(
      [
        {
          user: payment.user,
          payment: payment._id,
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

async function checkout(req, res) {
  assertSandboxMode();
  await expirePendingPayments();

  const { itemType, itemId, couponCode, phone } = req.body;
  if (!['course', 'careerTrack', 'premium'].includes(itemType)) {
    throw httpError(400, 'Invalid itemType.');
  }
  if (!req.user.email) {
    throw httpError(400, 'Your account must have an email address before checkout.');
  }

  const initialProduct = await getProduct(itemType, itemId);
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

  const pendingTimeoutMinutes = Number(process.env.PAYMENT_PENDING_TIMEOUT_MINUTES || 60);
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
      verifiedProduct = await getProduct(itemType, itemId, session);
      if (await existingEnrollment(req.user.id, itemType, verifiedProduct.product, session)) {
        throw httpError(409, 'You already have access to this item.');
      }

      if (itemType === 'premium') {
        await ensureUserRecord(
          req.user.id,
          { email: req.user.email, name: req.user.name, role: req.user.role },
          session
        );
      }

      const couponResult = await couponDiscount({
        code: couponCode,
        itemType,
        product: verifiedProduct.product,
        userId: req.user.id,
        price: verifiedProduct.price,
        session,
      });

      const discountAmount = couponResult.discountAmount;
      amount = roundBdt(verifiedProduct.price - discountAmount);

      if (amount > 0 && !/^[0-9+()\-\s]{8,20}$/.test(String(phone || ''))) {
        throw httpError(400, 'Enter a valid phone number for the payment gateway.');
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

function callbackRedirect(res, status, paymentId = '') {
  const clientBase = process.env.CLIENT_URL || 'http://localhost:5173';
  return res.redirect(
    `${clientBase}/payment/${status}${paymentId ? `?payment=${paymentId}` : ''}`
  );
}

async function successCallback(req, res) {
  const params = readCallbackParams(req);
  try {
    const payment = await finishSuccess(params);
    return callbackRedirect(res, 'success', payment._id);
  } catch (error) {
    const payment = params.tran_id
      ? await Payment.findOne({ transactionId: params.tran_id })
      : null;

    if (error.status === 400 && payment && payment.status === 'pending') {
      const rec = await reconcileWithGateway(payment);
      if (rec.state === 'valid') {
        const fulfilled = await finishSuccess(
          { ...params, val_id: rec.entry.val_id || params.val_id },
          rec.entry
        );
        return callbackRedirect(res, 'success', fulfilled._id);
      }
      if (rec.state === 'failed' || rec.state === 'cancelled') {
        await updateFailure(payment, { message: error.message, reconciled: rec.raw }, rec.state);
        return callbackRedirect(res, rec.state, payment._id);
      }
      return callbackRedirect(res, 'pending', payment._id);
    }

    if (payment?.status === 'success') {
      return callbackRedirect(res, 'success', payment._id);
    }
    return callbackRedirect(
      res,
      error.status === 400 || error.status === 404 ? 'failed' : 'pending',
      payment?._id
    );
  }
}

async function reconcileFailureOrCancel(req, res, targetStatus) {
  const params = readCallbackParams(req);
  const payment = params.tran_id
    ? await Payment.findOne({ transactionId: params.tran_id })
    : null;

  if (!payment) {
    return callbackRedirect(res, targetStatus, '');
  }
  if (payment.status === 'success') {
    return callbackRedirect(res, 'success', payment._id);
  }
  if (payment.status !== 'pending') {
    return callbackRedirect(res, payment.status, payment._id);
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
    return callbackRedirect(res, 'success', fulfilled._id);
  }

  if (reconciliation.state === 'unreachable' || reconciliation.state === 'unconfirmed') {
    return callbackRedirect(res, 'pending', payment._id);
  }

  const nextStatus = reconciliation.state === 'cancelled' ? 'cancelled' : targetStatus;
  await updateFailure(
    payment,
    { callback: params, reconciled: reconciliation.raw },
    nextStatus
  );
  return callbackRedirect(res, nextStatus, payment._id);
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

async function myPayments(req, res) {
  await expirePendingPayments({ user: req.user.id });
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
  pdf.text(`Paid At: ${(payment.paidAt || payment.updatedAt).toISOString()}`);
  pdf.text(`Item Type: ${payment.itemType}`);
  pdf.text(`Item Name: ${payment.itemName}`);
  pdf.text(`Payment Status: ${payment.status}`);
  pdf.text(`Base Price: BDT ${Number(payment.unitPrice ?? payment.amount).toFixed(2)}`);
  pdf.text(`Discount: BDT ${Number(payment.discountAmount || 0).toFixed(2)}`);
  pdf.text(`Total Paid: BDT ${Number(payment.amount).toFixed(2)}`);
  pdf.text('Currency: BDT');
  if (Array.isArray(payment.bundleCourseSnapshots) && payment.bundleCourseSnapshots.length > 0) {
    pdf.moveDown();
    pdf.fontSize(12).text('Bundled Courses (Locked at Checkout):');
    payment.bundleCourseSnapshots.forEach((entry, index) => {
      pdf.text(`  ${index + 1}. ${entry.title || entry.course}`);
    });
  }
  pdf.end();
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
  myPayments,
  receipt,
  expirePendingPayments,
  reconcileExpiredPendingPayments,
};
