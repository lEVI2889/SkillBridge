const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const Payment = require('../models/Payment');

function isSingleFieldIndex(index, field) {
  return (
    Object.keys(index.key || {}).length === 1 &&
    index.key[field] === 1
  );
}

async function migratePaymentTransactionIds(collection = Payment.collection) {
  const backfill = await collection.updateMany(
    {
      tranId: { $type: 'string' },
      $or: [{ transactionId: { $exists: false } }, { transactionId: null }],
    },
    [{ $set: { transactionId: '$tranId' } }]
  );

  const missingIds = await collection.countDocuments({
    $or: [
      { transactionId: { $exists: false } },
      { transactionId: { $not: { $type: 'string' } } },
      { transactionId: '' },
    ],
  });
  if (missingIds) {
    throw new Error(
      `Payment transaction migration stopped: ${missingIds} records have no usable transaction ID.`
    );
  }

  const duplicates = await collection.aggregate([
    { $group: { _id: '$transactionId', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]).toArray();
  if (duplicates.length) {
    throw new Error('Payment transaction migration stopped: duplicate transaction IDs exist.');
  }

  let indexes = await collection.indexes();
  const currentIndex = indexes.find((index) => isSingleFieldIndex(index, 'transactionId'));
  if (currentIndex && !currentIndex.unique) {
    await collection.dropIndex(currentIndex.name);
    indexes = indexes.filter((index) => index.name !== currentIndex.name);
  }
  if (!indexes.some((index) => isSingleFieldIndex(index, 'transactionId') && index.unique)) {
    await collection.createIndex(
      { transactionId: 1 },
      { unique: true, name: 'transactionId_1' }
    );
  }

  const legacyIndex = indexes.find(
    (index) => isSingleFieldIndex(index, 'tranId') && index.unique
  );
  if (legacyIndex) await collection.dropIndex(legacyIndex.name);

  return {
    backfilledCount: backfill.modifiedCount,
    createdTransactionIdIndex: !currentIndex || !currentIndex.unique,
    droppedLegacyIndex: Boolean(legacyIndex),
  };
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Run this payment index migration through the production migration process.');
  }
  await connectDB();
  try {
    const result = await migratePaymentTransactionIds();
    console.log('Payment transaction IDs and indexes migrated:', result);
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Payment transaction migration failed:', error);
    process.exitCode = 1;
  });
}

module.exports = { migratePaymentTransactionIds };
