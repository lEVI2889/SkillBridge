const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../../../config/db');
const Course = require('../../../models/Course');
const Payment = require('../../../models/Payment');
const User = require('../../../models/User');
const Coupon = require('../../../models/Coupon');
const CouponUsage = require('../../../models/CouponUsage');
const CouponUserLimit = require('../../../models/CouponUserLimit');
const Enrollment = require('../../../models/Enrollment');
const Earning = require('../models/Earning');
const PayoutRequest = require('../models/PayoutRequest');
const DemoHiringOutcome = require('../models/DemoHiringOutcome');
const { fulfillPayment } = require('../../../controllers/paymentController');
const { roundBdt } = require('../../../utils/money');

async function clearPriorSeedRecords() {
  const oldPayments = await Payment.find({ demo: true }).select('_id').lean();
  const paymentIds = oldPayments.map((payment) => payment._id);
  if (paymentIds.length) {
    const usages = await CouponUsage.find({ payment: { $in: paymentIds } }).lean();
    const affectedPairs = new Map();
    for (const usage of usages) {
      affectedPairs.set(`${usage.coupon}:${usage.user}`, {
        coupon: usage.coupon,
        user: usage.user,
      });
    }
    await CouponUsage.deleteMany({ payment: { $in: paymentIds } });
    for (const { coupon, user } of affectedPairs.values()) {
      const [redeemed, reserved] = await Promise.all([
        CouponUsage.countDocuments({ coupon, status: 'redeemed' }),
        CouponUsage.countDocuments({ coupon, status: 'reserved' }),
      ]);
      const userCounts = await CouponUsage.aggregate([
        { $match: { coupon, user } },
        { $group: {
          _id: null,
          redeemed: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } },
          reserved: { $sum: { $cond: [{ $eq: ['$status', 'reserved'] }, 1, 0] } },
        } },
      ]);
      await Promise.all([
        Coupon.updateOne({ _id: coupon }, {
          $set: { usageCount: redeemed, reservedCount: reserved },
        }),
        CouponUserLimit.updateOne(
          { coupon, user },
          {
            $set: {
              usageCount: userCounts[0]?.redeemed || 0,
              reservedCount: userCounts[0]?.reserved || 0,
            },
          }
        ),
      ]);
      if (!userCounts[0]?.redeemed && !userCounts[0]?.reserved) {
        await CouponUserLimit.deleteOne({ coupon, user });
      }
    }
  }
  const enrollments = paymentIds.length
    ? await Enrollment.deleteMany({ payment: { $in: paymentIds } })
    : { deletedCount: 0 };
  const [hiring, payments, earnings, payouts] = await Promise.all([
    DemoHiringOutcome.deleteMany({ demo: true }),
    Payment.deleteMany({ demo: true }),
    Earning.deleteMany({ demo: true }),
    PayoutRequest.deleteMany({ demo: true }),
  ]);
  return {
    hiring: hiring.deletedCount,
    payments: payments.deletedCount,
    enrollments: enrollments.deletedCount,
    earnings: earnings.deletedCount,
    payouts: payouts.deletedCount,
  };
}

async function seed({
  manageConnection = true,
  courseId = null,
  learnerIds = null,
  couponCode = '',
} = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('M3 sample seed is disabled in production.');
  }
  if (manageConnection) await connectDB();
  try {
    await clearPriorSeedRecords();
    const course = courseId
      ? await Course.findById(courseId).lean()
      : await Course.findOne({
          status: { $in: ['approved', 'published'] },
          isFree: false,
        }).sort({ createdAt: 1 }).lean();
    if (!course) {
      console.log('M3 sample seed: no published paid course found; no records created.');
      return null;
    }
    const learners = learnerIds?.length
      ? await User.find({ _id: { $in: learnerIds }, role: 'learner' }).select('_id').lean()
      : await User.find({ role: 'learner' }).select('_id').limit(2).lean();
    if (!learners.length) {
      console.log('M3 sample seed: no learners found; no records created.');
      return null;
    }

    const coupon = couponCode
      ? await Coupon.findOne({ code: String(couponCode).toUpperCase() })
      : null;
    if (couponCode && !coupon) throw new Error(`Coupon ${couponCode} was not found.`);
    const payments = [];
    const scanDate = new Date(Date.now() - 25 * 86400000);
    for (const [index, learner] of learners.entries()) {
      const transactionId = `SB26RCPT${String(index + 1).padStart(6, '0')}`;
      const learnerCoupon = index === 0 ? coupon : null;
      const discountAmount = learnerCoupon
        ? roundBdt((Number(course.price) * Number(learnerCoupon.discountValue)) / 100)
        : 0;
      const paidAt = new Date(scanDate.getTime() + index * 86400000);
      const payment = await Payment.findOneAndUpdate(
        { transactionId },
        {
          $set: {
            user: learner._id,
            itemType: 'course',
            itemId: course._id,
            itemName: course.title,
            unitPrice: Number(course.price),
            amount: roundBdt(Number(course.price) - discountAmount),
            coupon: learnerCoupon?._id || null,
            discountAmount,
            currency: 'BDT',
            status: 'success',
            provider: 'mock',
            paidAt,
            checkoutExpiresAt: null,
            gatewayInitState: 'local_only',
            gatewaySessionInitialized: false,
            gatewayValidationId: '',
            chargedAmount: Math.round(
              ((Number(course.price) - discountAmount) / Number(process.env.BDT_PER_USD || 120)) * 100
            ),
            chargeCurrency: String(process.env.STRIPE_CURRENCY || 'usd').toLowerCase(),
            exchangeRate: Number(process.env.BDT_PER_USD || 120),
            demo: true,
          },
          $setOnInsert: { transactionId },
        },
        { upsert: true, new: true, runValidators: true }
      );

      if (learnerCoupon) {
        await CouponUsage.updateOne(
          { payment: payment._id, user: learner._id },
          { $setOnInsert: { coupon: learnerCoupon._id, user: learner._id, payment: payment._id, status: 'reserved' } },
          { upsert: true }
        );
        await CouponUserLimit.updateOne(
          { coupon: learnerCoupon._id, user: learner._id },
          { $inc: { reservedCount: 1 } },
          { upsert: true }
        );
        await Coupon.updateOne({ _id: learnerCoupon._id }, { $inc: { reservedCount: 1 } });
      }
      await fulfillPayment(payment, null);
      await Earning.updateMany({ payment: payment._id }, { $set: { demo: true } });
      await Enrollment.updateMany(
        { learner: learner._id, course: course._id },
        {
          $set: {
            status: 'completed',
            progressPercent: 100,
            completedAt: new Date(Date.now() - 15 * 86400000),
            demo: true,
            enrolledAt: paidAt,
            createdAt: paidAt,
            updatedAt: new Date(Date.now() - 15 * 86400000),
          },
        }
      );
      payments.push(payment);
    }

    for (const [index, learner] of learners.entries()) {
      const outcome = {
        demo: true,
        learner: learner._id,
        course: course._id,
        status: index === 0 ? 'hired' : 'interviewed',
        outcomeDate: new Date(Date.now() - (index === 0 ? 7 : 12) * 86400000),
      };
      await DemoHiringOutcome.findOneAndUpdate(
        { learner: learner._id, course: course._id },
        { $set: outcome },
        { upsert: true, new: true, runValidators: true }
      );
    }

    const instructor = await User.findById(course.instructor).select('_id').lean();
    const payoutBase = {
      instructor: instructor._id,
      amount: 650,
      method: 'bKash',
      accountDetails: '01712345678',
      note: 'Course earnings withdrawal',
      demo: true,
    };
    await PayoutRequest.findOneAndUpdate(
      { instructor: instructor._id, demo: true, status: 'pending' },
      {
        $set: payoutBase,
        $setOnInsert: {
          status: 'pending',
          history: [{ status: 'pending', changedBy: instructor._id, note: 'Request submitted' }],
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    await PayoutRequest.findOneAndUpdate(
      { instructor: instructor._id, demo: true, status: 'paid' },
      {
        $set: {
          ...payoutBase,
          amount: 200,
          status: 'paid',
          paidAt: new Date(Date.now() - 9 * 86400000),
          reviewedAt: new Date(Date.now() - 9 * 86400000),
          reviewedBy: instructor._id,
          payoutReference: 'TRF-2026-0816-7421',
          history: [
            { status: 'pending', changedBy: instructor._id, note: 'Request submitted' },
            { status: 'approved', changedBy: instructor._id, note: 'Approved for transfer' },
            { status: 'paid', changedBy: instructor._id, note: 'Transfer recorded' },
          ],
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    await PayoutRequest.findOneAndUpdate(
      { instructor: instructor._id, demo: true, status: 'approved' },
      {
        $set: {
          ...payoutBase,
          amount: 200,
          status: 'approved',
          reviewedAt: new Date(Date.now() - 3 * 86400000),
          reviewedBy: instructor._id,
          history: [
            { status: 'pending', changedBy: instructor._id, note: 'Request submitted' },
            { status: 'approved', changedBy: instructor._id, note: 'Approved for transfer' },
          ],
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    await PayoutRequest.findOneAndUpdate(
      { instructor: instructor._id, demo: true, status: 'rejected' },
      {
        $set: {
          ...payoutBase,
          amount: 300,
          status: 'rejected',
          adminNote: 'Please verify account details before requesting again.',
          reviewedAt: new Date(Date.now() - 5 * 86400000),
          reviewedBy: instructor._id,
          history: [
            { status: 'pending', changedBy: instructor._id, note: 'Request submitted' },
            { status: 'rejected', changedBy: instructor._id, note: 'Please verify account details before requesting again.' },
          ],
        },
      },
      { upsert: true, new: true, runValidators: true }
    );
    console.log(
      `M3 sample seed: learners=${learners.length}, completedEnrollments=${learners.length}, demo CV conversion available, payouts=pending+approved+rejected+paid.`
    );
    return {
      courseId: course._id,
      learnerId: learners[0]._id,
      paymentIds: payments.map((payment) => payment._id),
    };
  } finally {
    if (manageConnection) await disconnectDB();
  }
}

if (require.main === module) {
  seed().catch(async (error) => {
    console.error('M3 sample seed failed:', error.message);
    try { await disconnectDB(); } catch {}
    process.exit(1);
  });
}

module.exports = { seed, clearPriorSeedRecords };
