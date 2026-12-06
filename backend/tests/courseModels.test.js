const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const { validateSubmissionContent, validateLessonUrls } = require('../controllers/courseController');

const objectId = () => new mongoose.Types.ObjectId();

test('course accepts embedded ordered lessons and free pricing', async () => {
  const course = new Course({
    title: 'React Foundations',
    description: 'Learn reusable interfaces, state, and hooks with React.',
    level: 'beginner',
    skills: [objectId()],
    instructor: objectId(),
    price: 0,
    isFree: true,
    sections: [
      {
        title: 'Start here',
        order: 0,
        lessons: [{ title: 'Welcome', type: 'text', textContent: 'Course introduction.', order: 0 }],
      },
    ],
  });
  await assert.doesNotReject(course.validate());
});

test('course drafts can preserve unfinished lessons while still enforcing price consistency', async () => {
  const course = new Course({
    title: 'React Foundations',
    description: 'Learn reusable interfaces, state, and hooks with React.',
    level: 'beginner',
    skills: [objectId()],
    instructor: objectId(),
    price: 100,
    isFree: true,
    sections: [
      {
        title: 'Start here',
        order: 0,
        lessons: [{ title: 'Video without a URL', type: 'video', order: 0 }],
      },
    ],
  });
  await assert.rejects(course.validate(), (error) => Boolean(error.errors.price));

  course.price = 0;
  await assert.doesNotReject(course.validate());
});

test('course submission requires complete sections, lessons, and http/https URLs', () => {
  assert.throws(
    () =>
      validateSubmissionContent({
        sections: [{ title: 'Start here', lessons: [{ title: 'Welcome', type: 'video' }] }],
      }),
    /valid video URL/
  );
  assert.throws(
    () =>
      validateSubmissionContent({
        sections: [
          {
            title: 'Start here',
            lessons: [{ title: 'Bad Link', type: 'video', videoUrl: 'javascript:alert(1)' }],
          },
        ],
      }),
    /http:\/\/ or https:\/\//
  );
  assert.throws(
    () =>
      validateLessonUrls([
        {
          title: 'Draft section',
          lessons: [
            {
              title: 'Draft attachment',
              type: 'attachments',
              attachments: [{ name: 'Payload', url: 'data:text/html,<script>' }],
            },
          ],
        },
      ]),
    /http:\/\/ or https:\/\//
  );
  assert.doesNotThrow(() =>
    validateSubmissionContent({
      sections: [
        {
          title: 'Start here',
          lessons: [{ title: 'Welcome', type: 'text', textContent: 'Welcome to the course.' }],
        },
      ],
    })
  );
});

test('career tracks reject duplicate course references and invalid pricing', async () => {
  const courseId = objectId();
  const track = new CareerTrack({
    title: 'Frontend developer',
    description: 'A practical track to become a junior frontend developer.',
    instructor: objectId(),
    courses: [courseId, courseId],
    price: 1000,
    isFree: false,
  });
  await assert.rejects(track.validate(), (error) => Boolean(error.errors.courses));

  const badPriceTrack = new CareerTrack({
    title: 'Free track with price',
    description: 'Free bundles must always have zero BDT price.',
    instructor: objectId(),
    courses: [objectId()],
    price: 500,
    isFree: true,
  });
  await assert.rejects(badPriceTrack.validate(), (error) => Boolean(error.errors.price));
});

test('enrollment defaults progressPercent cleanly and rejects out-of-range progress', async () => {
  const enrollment = new Enrollment({
    learner: objectId(),
    course: objectId(),
  });
  await assert.doesNotReject(enrollment.validate());
  assert.equal(enrollment.status, 'active');
  assert.equal(enrollment.progressPercent, 0);

  enrollment.progressPercent = 120;
  await assert.rejects(enrollment.validate(), (error) => Boolean(error.errors.progressPercent));
});
