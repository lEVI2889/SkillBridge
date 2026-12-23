const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { connectDB, disconnectDB } = require('../config/db');
const Coupon = require('../models/Coupon');

async function migrateCouponScopes() {
  await connectDB();
  const result = await Coupon.collection.updateMany(
    { scope: { $exists: false } },
    [
      {
        $set: {
          scope: 'instructor',
          createdBy: { $ifNull: ['$createdBy', '$instructor'] },
          startsAt: { $ifNull: ['$startsAt', new Date(0)] },
          minPurchase: { $ifNull: ['$minPurchase', 0] },
          maxUses: { $ifNull: ['$maxUses', '$usageLimit'] },
          everUsed: { $ifNull: ['$everUsed', { $gt: ['$usageCount', 0] }] },
          applicablePlans: { $ifNull: ['$applicablePlans', []] },
        },
      },
    ]
  );
  console.log(`Coupon scope migration complete: updated ${result.modifiedCount} existing instructor coupons.`);
  await disconnectDB();
}

migrateCouponScopes().catch(async (error) => {
  console.error('Coupon scope migration failed:', error.message);
  try { await disconnectDB(); } catch {}
  process.exit(1);
});
