const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const Course = require('../models/Course');
const Review = require('../models/Review');
const User = require('../models/User');
const { seedDemoRatings, RATING_PROFILES, REVIEWERS } = require('../scripts/seedDemoRatings');

describe('demo course ratings', () => {
  const originalEnvironment = {};
  const courseIds = [];

  before(async () => {
    for (const key of ['USE_IN_MEMORY_DB', 'NODE_ENV']) {
      originalEnvironment[key] = process.env[key];
    }
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
  });

  after(async () => {
    await Review.deleteMany({ targetId: { $in: courseIds } });
    await Course.deleteMany({ _id: { $in: courseIds } });
    await User.deleteMany({
      _id: { $in: [
        ...REVIEWERS.map((reviewer) => reviewer._id),
        '640000000000000000000003',
      ] },
    });
    await disconnectDB();
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('seeds varied, repeatable sample ratings and preserves real learner reviews', async () => {
    const instructor = '640000000000000000000005';
    const courses = [];
    for (let index = 0; index < 6; index += 1) {
      courses.push(await Course.create({
        title: `Rating sample course ${index + 1}`,
        description: 'A published course used to verify replaceable sample rating data.',
        level: 'beginner',
        skills: [],
        instructor,
        price: 100,
        isFree: false,
        status: 'published',
      }));
    }
    courseIds.push(...courses.map((course) => course._id));

    const realReviewerId = '640000000000000000000003';
    await User.create({
      _id: realReviewerId,
      name: 'Real learner',
      email: 'real.learner@ratings.test',
      role: 'learner',
    });
    await Review.create({
      targetType: 'course',
      targetId: courses[5]._id,
      reviewer: realReviewerId,
      reviewerName: 'Real learner',
      reviewerRole: 'learner',
      rating: 5,
      comment: 'An actual learner review should take precedence over demo ratings.',
    });

    const first = await seedDemoRatings({ manageConnection: false });
    const second = await seedDemoRatings({ manageConnection: false });
    assert.deepEqual(first, { coursesFound: 6, seededCourses: 5, skippedRealRatedCourses: 1 });
    assert.deepEqual(second, first);

    for (let index = 0; index < 5; index += 1) {
      const reviews = await Review.find({ targetId: courses[index]._id, isDemo: true }).lean();
      const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
      assert.equal(reviews.length, 10);
      assert.equal(Math.round(average * 10) / 10, RATING_PROFILES[index].reduce((sum, rating) => sum + rating, 0) / 10);
    }
    assert.equal(
      await Review.countDocuments({ targetId: courses[5]._id, isDemo: true }),
      0
    );
    assert.equal(
      await Review.countDocuments({ targetId: courses[5]._id, isDemo: { $ne: true } }),
      1
    );
  });
});
