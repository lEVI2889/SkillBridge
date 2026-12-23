const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const fs = require('fs');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { getUploadDir } = require('../middleware/upload');
const { clean: cleanM3 } = require('../course-api/src/scripts/cleanM3Demo');

const OWNED_COLLECTIONS = new Set([
  'users',
  'courses',
  'careertracks',
  'coupons',
  'couponusages',
  'couponuserlimits',
  'jobposts',
  'cvs',
  'cvanalyses',
  'reviews',
  'enrollments',
  'payments',
  'earnings',
  'payoutrequests',
  'demo_hiring_outcomes',
]);

async function cleanDemoCatalog({ manageConnection = true } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Sample catalog clean is disabled in production.');
  }
  if (manageConnection) await connectDB();
  try {
    const legacyResult = await cleanM3({ manageConnection: false });
    const manifest = mongoose.connection.collection('demo_seed_manifest');
    const entries = await manifest.find({}).toArray();
    const byCollection = new Map();
    for (const entry of entries) {
      if (entry.collection === 'files') {
        const uploadRoot = path.resolve(getUploadDir());
        const filePath = path.resolve(String(entry.recordId));
        if (!filePath.startsWith(`${uploadRoot}${path.sep}`)) {
          throw new Error(`Refusing to remove a file outside the CV upload directory: ${filePath}`);
        }
        try {
          fs.unlinkSync(filePath);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
        continue;
      }
      if (!OWNED_COLLECTIONS.has(entry.collection)) {
        throw new Error(`Refusing to clean unrecognized manifest collection: ${entry.collection}`);
      }
      if (entry.action === 'restoreFields') {
        const restoreFields = entry.restoreFields || {};
        await mongoose.connection.collection(entry.collection).updateOne(
          { _id: entry.recordId },
          { $set: restoreFields }
        );
        continue;
      }
      if (!byCollection.has(entry.collection)) byCollection.set(entry.collection, []);
      byCollection.get(entry.collection).push(entry.recordId);
    }

    const deleted = {};
    for (const [collection, ids] of byCollection) {
      const result = await mongoose.connection.collection(collection).deleteMany({
        _id: { $in: ids },
      });
      deleted[collection] = result.deletedCount;
    }
    await manifest.deleteMany({});
    console.log('Sample catalog clean completed.');
    console.table([
      { collection: 'legacy Module 3 records', count: Object.values(legacyResult).reduce((sum, value) => sum + value, 0) },
      ...Object.entries(deleted).map(([collection, count]) => ({ collection, count })),
      { collection: 'manifest entries', count: entries.length },
    ]);
    return { legacyResult, deleted, manifestEntries: entries.length };
  } finally {
    if (manageConnection) await disconnectDB();
  }
}

if (require.main === module) {
  cleanDemoCatalog().catch(async (error) => {
    console.error('Sample catalog clean failed:', error.message);
    try { await disconnectDB(); } catch {}
    process.exit(1);
  });
}

module.exports = { cleanDemoCatalog };
