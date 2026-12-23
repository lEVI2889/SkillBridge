const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../../.env') });

const { connectDB, disconnectDB } = require('../../../config/db');
const { clearPriorSeedRecords } = require('./seedM3Demo');
const CVAnalysis = require('../../../models/CVAnalysis');

async function clean({ manageConnection = true } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('M3 sample clean is disabled in production.');
  }
  if (manageConnection) await connectDB();
  try {
    const result = await clearPriorSeedRecords();
    result.cvScans = (await CVAnalysis.deleteMany({ demo: true })).deletedCount;
    console.log(
      `M3 sample clean: removed hiring=${result.hiring}, payments=${result.payments}, enrollments=${result.enrollments}, earnings=${result.earnings}, payouts=${result.payouts}, cvScans=${result.cvScans}.`
    );
    return result;
  } finally {
    if (manageConnection) await disconnectDB();
  }
}

if (require.main === module) {
  clean().catch(async (error) => {
    console.error('M3 sample clean failed:', error.message);
    try { await disconnectDB(); } catch {}
    process.exit(1);
  });
}

module.exports = { clean };
