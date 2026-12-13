const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const mongoose = require("mongoose");
const Counter = require("../models/Counter");
const { nextReceiptNumber } = require("../services/finalizePayment");

async function migrateMissingReceiptNumbers(db) {
  const payments = db.collection("payments");
  const missing = await payments.find({
    status: "paid",
    $or: [{ receiptNumber: { $exists: false } }, { receiptNumber: null }, { receiptNumber: "" }],
  }).sort({ paidAt: 1, createdAt: 1, _id: 1 }).toArray();
  if (!missing.length) return 0;

  const existing = await payments.find({ receiptNumber: /^SB-\d{4}-\d+$/ }, { projection: { receiptNumber: 1 } }).toArray();
  const maxByYear = new Map();
  for (const payment of existing) {
    const match = payment.receiptNumber.match(/^SB-(\d{4})-(\d+)$/);
    if (match) maxByYear.set(match[1], Math.max(maxByYear.get(match[1]) || 0, Number(match[2])));
  }

  const initializedYears = new Set();
  for (const payment of missing) {
    const candidate = payment.paidAt || payment.createdAt;
    const paidAt = candidate && Number.isFinite(new Date(candidate).getTime()) ? new Date(candidate) : new Date();
    const year = String(paidAt.getUTCFullYear());
    const key = `receipt-${year}`;
    if (!initializedYears.has(year)) {
      await Counter.updateOne({ key }, { $max: { sequence: maxByYear.get(year) || 0 } }, { upsert: true });
      initializedYears.add(year);
    }
    const receiptNumber = await nextReceiptNumber(null, paidAt);
    await payments.updateOne(
      { _id: payment._id, status: "paid", $or: [{ receiptNumber: { $exists: false } }, { receiptNumber: null }, { receiptNumber: "" }] },
      { $set: { receiptNumber } }
    );
  }
  return missing.length;
}

async function migrate() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;

  await db.collection("courses").updateMany(
    { status: "approved" },
    { $set: { status: "published" } }
  );
  await db.collection("courses").updateMany(
    { status: "pending" },
    { $set: { status: "pending_approval" } }
  );
  await db.collection("courses").updateMany(
    { approvedAt: { $exists: true } },
    { $rename: { approvedAt: "publishedAt" } }
  );

  await db.collection("careertracks").updateMany(
    { status: "approved" },
    { $set: { status: "published" } }
  );
  await db.collection("careertracks").updateMany(
    { status: "pending" },
    { $set: { status: "pending_approval" } }
  );
  await db.collection("careertracks").updateMany(
    { approvedAt: { $exists: true } },
    { $rename: { approvedAt: "publishedAt" } }
  );

  try { await db.collection("payments").dropIndex("receiptNumber_1"); } catch (error) { if (error.codeName !== "IndexNotFound") throw error; }
  await db.collection("payments").updateMany({ receiptNumber: null }, { $unset: { receiptNumber: "" } });
  await db.collection("payments").createIndex({ receiptNumber: 1 }, { unique: true, sparse: true, name: "receiptNumber_1" });
  await db.collection("payments").updateMany(
    { status: "success" },
    { $set: { status: "paid" } }
  );
  const migratedReceipts = await migrateMissingReceiptNumbers(db);
  await db.collection("payments").updateMany(
    { itemType: "careerTrack" },
    { $set: { itemType: "track" } }
  );
  await db.collection("payments").updateMany(
    { transactionId: { $exists: true } },
    [{ $set: { tranId: { $ifNull: ["$tranId", "$transactionId"] } } }]
  );
  await db.collection("payments").updateMany(
    { itemId: { $exists: true } },
    [{ $set: { item: { $ifNull: ["$item", "$itemId"] } } }]
  );
  await db.collection("enrollments").updateMany(
    { careerTrack: { $exists: true } },
    { $rename: { careerTrack: "track" } }
  );

  await db.collection("enrollments").updateMany(
    { source: { $exists: false }, payment: { $ne: null } },
    { $set: { source: "purchase" } }
  );
  await db.collection("enrollments").updateMany(
    { source: { $exists: false }, track: { $exists: true } },
    { $set: { source: "track" } }
  );
  await db.collection("enrollments").updateMany(
    { source: { $exists: false } },
    { $set: { source: "free" } }
  );

  const oldCourseThumbnails = await db.collection("courses").find({ thumbnailUrl: { $exists: true }, thumbnail: { $exists: false } }).toArray();
  for (const course of oldCourseThumbnails) {
    await db.collection("courses").updateOne(
      { _id: course._id },
      { $set: { thumbnail: { url: course.thumbnailUrl || "", publicId: null } } }
    );
  }
  const oldTrackThumbnails = await db.collection("careertracks").find({ thumbnailUrl: { $exists: true }, thumbnail: { $exists: false } }).toArray();
  for (const track of oldTrackThumbnails) {
    await db.collection("careertracks").updateOne(
      { _id: track._id },
      { $set: { thumbnail: { url: track.thumbnailUrl || "", publicId: null } } }
    );
  }
  await db.collection("payments").updateMany(
    { originalAmount: { $exists: false }, amount: { $exists: true } },
    [{ $set: { originalAmount: { $ifNull: ["$originalAmount", "$amount"] } } }]
  );
  await db.collection("payments").updateMany(
    { couponCode: { $exists: false } },
    { $set: { couponCode: "" } }
  );
  await db.collection("payments").updateMany(
    { provider: { $exists: false } },
    { $set: { provider: "mock" } }
  );
  await db.collection("enrollments").updateMany(
    { source: { $exists: false }, payment: { $ne: null } },
    { $set: { source: "purchase" } }
  );
  await db.collection("enrollments").updateMany(
    { source: { $exists: false }, track: { $exists: true } },
    { $set: { source: "track" } }
  );
  await db.collection("enrollments").updateMany(
    { source: { $exists: false } },
    { $set: { source: "free" } }
  );
  await db.collection("courses").updateMany({}, { $unset: { approvedAt: "" } });
  await db.collection("careertracks").updateMany({}, { $unset: { approvedAt: "" } });

  console.log(`SkillBridge rename migration completed. Assigned ${migratedReceipts} missing receipt number(s).`);
  await mongoose.disconnect();
}

migrate().catch(async (error) => {
  console.error("Migration failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
