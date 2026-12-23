const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const Course = require('../models/Course');
const Review = require('../models/Review');
const User = require('../models/User');

const REVIEWERS = [
  ['650000000000000000000001', 'Maliha Sultana'],
  ['650000000000000000000002', 'Imran Hossain'],
  ['650000000000000000000003', 'Sadia Akter'],
  ['650000000000000000000004', 'Rafiul Islam'],
  ['650000000000000000000005', 'Nabila Rahman'],
  ['650000000000000000000006', 'Hasan Mahmud'],
  ['650000000000000000000007', 'Tanjila Noor'],
  ['650000000000000000000008', 'Sakib Ahmed'],
  ['650000000000000000000009', 'Farzana Karim'],
  ['650000000000000000000010', 'Omar Faruk'],
].map(([id, name]) => ({
  _id: new mongoose.Types.ObjectId(id),
  name,
  email: `${name.toLowerCase().replaceAll(' ', '.')}@skillbridge.local`,
}));

const RATING_PROFILES = [
  [3, 3, 4, 4, 4, 4, 4, 4, 4, 4],
  [4, 4, 4, 4, 4, 4, 4, 4, 5, 5],
  [4, 4, 4, 4, 4, 5, 5, 5, 5, 5],
  [4, 4, 4, 5, 5, 5, 5, 5, 5, 5],
  [4, 5, 5, 5, 5, 5, 5, 5, 5, 5],
];

const REVIEW_TEXT = [
  ['Clear and well-paced', 'The lessons explain the concepts clearly and give me useful practice.'],
  ['Practical examples', 'I could follow the examples and apply the ideas to a small project.'],
  ['Helpful course structure', 'The modules build on each other and make the topic easier to learn.'],
  ['Good learning experience', 'The course gives a useful introduction with clear explanations.'],
  ['Useful hands-on lessons', 'The examples and exercises helped me understand the main ideas.'],
];

async function seedDemoRatings({ manageConnection = true } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Sample course ratings are disabled in production.');
  }
  if (manageConnection) await connectDB();
  try {
    const reviewerIds = REVIEWERS.map((reviewer) => reviewer._id);
    for (const reviewer of REVIEWERS) {
      await User.updateOne(
        { _id: reviewer._id },
        {
          $setOnInsert: {
            name: reviewer.name,
            email: reviewer.email,
            role: 'learner',
          },
        },
        { upsert: true }
      );
    }

    await Review.updateMany(
      {
        targetType: 'course',
        reviewer: { $in: reviewerIds },
        isDemo: { $ne: true },
      },
      { $set: { isDemo: true, reviewerRole: 'learner' } }
    );

    const courses = await Course.find({ status: { $in: ['approved', 'published'] } })
      .select('_id title')
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    let seededCourses = 0;
    let skippedRealRatedCourses = 0;

    for (const [courseIndex, course] of courses.entries()) {
      const realReviewExists = await Review.exists({
        targetType: 'course',
        targetId: course._id,
        isDemo: { $ne: true },
      });
      if (realReviewExists) {
        skippedRealRatedCourses += 1;
        continue;
      }

      const profile = RATING_PROFILES[courseIndex % RATING_PROFILES.length];
      for (const [reviewerIndex, reviewer] of REVIEWERS.entries()) {
        const [title, comment] = REVIEW_TEXT[(courseIndex + reviewerIndex) % REVIEW_TEXT.length];
        await Review.updateOne(
          {
            targetType: 'course',
            targetId: course._id,
            reviewer: reviewer._id,
          },
          {
            $set: {
              reviewerName: reviewer.name,
              reviewerRole: 'learner',
              isDemo: true,
              rating: profile[reviewerIndex],
              title,
              comment: `${comment} (Sample review for ${course.title}.)`,
            },
          },
          { upsert: true, runValidators: true }
        );
      }
      seededCourses += 1;
    }

    const summary = { coursesFound: courses.length, seededCourses, skippedRealRatedCourses };
    console.log('Demo course ratings ready:', summary);
    return summary;
  } finally {
    if (manageConnection) await disconnectDB();
  }
}

if (require.main === module) {
  seedDemoRatings().catch(async (error) => {
    console.error('Demo course rating seed failed:', error.message);
    try {
      await disconnectDB();
    } catch {}
    process.exitCode = 1;
  });
}

module.exports = { seedDemoRatings, RATING_PROFILES, REVIEWERS };
