const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Course = require("../src/models/Course");
const CareerTrack = require("../src/models/CareerTrack");
const Coupon = require("../src/models/Coupon");
const Payment = require("../src/models/Payment");

const objectId = () => new mongoose.Types.ObjectId();

test("course accepts embedded ordered lessons and free pricing", async () => {
  const course = new Course({
    title: "React Foundations",
    description: "Learn reusable interfaces, state, and hooks with React.",
    level: "beginner",
    skills: [objectId()],
    instructor: objectId(),
    price: 0,
    isFree: true,
    sections: [{
      title: "Start here",
      order: 0,
      lessons: [{ title: "Welcome", type: "text", textContent: "Course introduction.", order: 0 }],
    }],
  });
  await assert.doesNotReject(course.validate());
});

test("course drafts can preserve unfinished lessons while still enforcing price consistency", async () => {
  const course = new Course({
    title: "React Foundations",
    description: "Learn reusable interfaces, state, and hooks with React.",
    level: "beginner",
    skills: [objectId()],
    instructor: objectId(),
    price: 100,
    isFree: true,
    sections: [{
      title: "Start here",
      order: 0,
      lessons: [{ title: "Video without a URL", type: "video", order: 0 }],
    }],
  });
  await assert.rejects(course.validate(), (error) => Boolean(error.errors.price));

  course.price = 0;
  await assert.doesNotReject(course.validate());
});

test("course submission requires complete sections and lessons", () => {
  const { validateSubmissionContent } = require("../src/controllers/courseController");
  assert.throws(
    () => validateSubmissionContent({ sections: [{ title: "Start here", lessons: [{ title: "Welcome", type: "video" }] }] }),
    /needs a video URL/
  );
  assert.doesNotThrow(() => validateSubmissionContent({
    title: "React Foundations",
    description: "Learn reusable interfaces, state, and hooks with React.",
    level: "beginner",
    skills: [objectId()],
    thumbnail: { url: "https://example.com/course.jpg", publicId: null },
    isFree: true,
    price: 0,
    sections: [{ title: "Start here", lessons: [{ title: "Welcome", type: "text", textContent: "Welcome to the course." }] }],
  }));
});

test("career tracks reject duplicate course references", async () => {
  const courseId = objectId();
  const track = new CareerTrack({
    title: "Frontend developer",
    description: "A practical track to become a junior frontend developer.",
    instructor: objectId(),
    courses: [courseId, courseId],
    price: 1000,
  });
  await assert.rejects(track.validate(), (error) => Boolean(error.errors.courses));
});

test("coupon and payment models enforce bounded discounts and BDT amounts", async () => {
  const coupon = new Coupon({
    instructor: objectId(),
    code: "TOOMUCH",
    discountType: "percent",
    discountValue: 101,
    expiresAt: new Date(Date.now() + 86400000),
  });
  await assert.rejects(coupon.validate(), (error) => Boolean(error.errors.discountValue));

  const payment = new Payment({
    user: objectId(),
    itemType: "course",
    itemName: "React Foundations",
    amount: -1,
    transactionId: "test-transaction",
  });
  await assert.rejects(payment.validate(), (error) => Boolean(error.errors.amount));

  const fractionalPayment = new Payment({
    user: objectId(),
    itemType: "premium",
    itemName: "Premium",
    amount: 1.005,
    transactionId: "fractional-transaction",
  });
  await assert.rejects(fractionalPayment.validate(), (error) => Boolean(error.errors.amount));
});
