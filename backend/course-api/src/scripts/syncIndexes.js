const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const mongoose = require("mongoose");
const Payment = require("../models/Payment");
const Enrollment = require("../models/Enrollment");
const Coupon = require("../models/Coupon");
const Subscription = require("../models/Subscription");
const RefundLog = require("../models/RefundLog");

async function sync() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);
  const models = [Payment, Enrollment, Coupon, Subscription, RefundLog];

  for (const model of models) {
    const collection = mongoose.connection.db.collection(model.collection.collectionName);
    const before = await collection.listIndexes().toArray();
    await model.syncIndexes();
    await collection.updateMany(
      { $or: [{ receiptNumber: null }, { receiptNumber: "" }] },
      { $unset: { receiptNumber: "" } }
    ).catch(() => {});
    await collection.updateMany({}, { $unset: { transactionId: "" } }).catch(() => {});
    const after = await collection.listIndexes().toArray();
    console.log(`${model.collection.collectionName}:`);
    console.log("  before=", before.map((index) => index.name).join(", "));
    console.log("  after=", after.map((index) => index.name).join(", "));
  }
  await mongoose.disconnect();
}

sync().catch(async (error) => {
  console.error("Index sync failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
