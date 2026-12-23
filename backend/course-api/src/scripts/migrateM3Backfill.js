const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });
const { connectDB, disconnectDB } = require('../../../config/db');
const Payment = require('../../../models/Payment');
const Course = require('../../../models/Course');
const Enrollment = require('../../../models/Enrollment');
const Earning = require('../models/Earning');
const { roundBdt } = require('../../../utils/money');

async function migrate() {
  await connectDB();
  const payments = await Payment.find({ status: 'success' })
    .select('_id itemType itemId amount bundleCourseSnapshots demo')
    .lean();
  const feePercent = Number(process.env.PLATFORM_FEE_PERCENT || 20);
  let created = 0;
  for (const payment of payments) {
    await Enrollment.updateMany(
      { payment: payment._id },
      { $set: { demo: Boolean(payment.demo) } }
    );
    if (payment.itemType === 'course') {
      const course = await Course.findById(payment.itemId).select('instructor').lean();
      if (!course) continue;
      const gross = roundBdt(Number(payment.amount || 0));
      const platformFee = roundBdt((gross * feePercent) / 100);
      const result = await Earning.updateOne(
        { payment: payment._id, course: course._id },
        {
          $set: { demo: Boolean(payment.demo) },
          $setOnInsert: {
            instructor: course.instructor,
            payment: payment._id,
            course: course._id,
            track: null,
            gross,
            platformFee,
            net: roundBdt(gross - platformFee),
            status: 'available',
          },
        },
        { upsert: true }
      );
      if (result.upsertedCount) created += 1;
    } else if (payment.itemType === 'careerTrack') {
      const snapshots = payment.bundleCourseSnapshots || [];
      const originalTotal = snapshots.reduce((sum, entry) => sum + Number(entry.price || 0), 0);
      if (!originalTotal) continue;
      for (const entry of snapshots) {
        const course = await Course.findById(entry.course).select('instructor').lean();
        if (!course) continue;
        const gross = roundBdt(
          Number(payment.amount || 0) * (Number(entry.price || 0) / originalTotal)
        );
        const platformFee = roundBdt((gross * feePercent) / 100);
        const result = await Earning.updateOne(
          { payment: payment._id, course: course._id },
          {
            $set: { demo: Boolean(payment.demo) },
            $setOnInsert: {
              instructor: course.instructor,
              payment: payment._id,
              course: course._id,
              track: payment.itemId,
              gross,
              platformFee,
              net: roundBdt(gross - platformFee),
              status: 'available',
            },
          },
          { upsert: true }
        );
        if (result.upsertedCount) created += 1;
      }
    }
  }
  console.log(`M3 earnings migration complete: ${created} earnings created.`);
  await disconnectDB();
}

migrate().catch(async (error) => {
  console.error('M3 earnings migration failed:', error.message);
  try { await disconnectDB(); } catch {}
  process.exit(1);
});
