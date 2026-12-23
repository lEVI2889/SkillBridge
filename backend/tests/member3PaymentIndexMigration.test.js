const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { migratePaymentTransactionIds } = require('../scripts/migratePaymentTransactionIds');

function makeCollection() {
  const records = [
    { tranId: 'old-payment-1' },
    { transactionId: 'current-payment-2' },
  ];
  const indexList = [
    { name: '_id_', key: { _id: 1 } },
    { name: 'tranId_1', key: { tranId: 1 }, unique: true },
  ];
  return {
    records,
    indexList,
    async updateMany() {
      let modifiedCount = 0;
      for (const record of records) {
        if (!record.transactionId && typeof record.tranId === 'string') {
          record.transactionId = record.tranId;
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
    async countDocuments() {
      return records.filter((record) => typeof record.transactionId !== 'string' || !record.transactionId).length;
    },
    async indexes() {
      return [...indexList];
    },
    aggregate() {
      const counts = new Map();
      for (const record of records) {
        counts.set(record.transactionId, (counts.get(record.transactionId) || 0) + 1);
      }
      return {
        toArray: async () =>
          [...counts].filter(([, count]) => count > 1).map(([_id, count]) => ({ _id, count })),
      };
    },
    async dropIndex(name) {
      const indexPosition = indexList.findIndex((index) => index.name === name);
      if (indexPosition >= 0) indexList.splice(indexPosition, 1);
    },
    async createIndex(key, options) {
      indexList.push({ name: options.name, key, unique: options.unique });
      return options.name;
    },
  };
}

describe('Member 3 payment transaction ID migration', () => {
  it('backfills old IDs, replaces the stale unique index, and is idempotent', async () => {
    const collection = makeCollection();
    const first = await migratePaymentTransactionIds(collection);
    assert.equal(first.backfilledCount, 1);
    assert.equal(first.createdTransactionIdIndex, true);
    assert.equal(first.droppedLegacyIndex, true);
    assert.equal(collection.records[0].transactionId, 'old-payment-1');
    assert.equal(collection.indexList.some((index) => index.name === 'tranId_1'), false);
    assert.equal(collection.indexList.some((index) => index.name === 'transactionId_1' && index.unique), true);

    const second = await migratePaymentTransactionIds(collection);
    assert.equal(second.backfilledCount, 0);
    assert.equal(second.createdTransactionIdIndex, false);
    assert.equal(second.droppedLegacyIndex, false);
  });
});
