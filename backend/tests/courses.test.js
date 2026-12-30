const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PassThrough } = require('node:stream');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const cloudinary = require('../config/cloudinary');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const { getJwtSecret } = require('../middleware/auth');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const app = require('../app');

let server;
let baseUrl;
let instructor1Token;
let instructor2Token;
let adminToken;
let learner1Token;
let learner2Token;
let recruiterToken;
let seededSkillIds = [];
let submittedCourseId;
let rejectedCourseId;
let enrolledCourseId;

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = ['Bearer', token].join(' ');

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function buildCompleteSections() {
  return [
    {
      title: 'Module 1: Foundations',
      order: 0,
      lessons: [
        {
          title: 'Course Overview (Preview)',
          type: 'video',
          videoUrl: 'https://videos.skillbridge.local/overview.mp4',
          durationMinutes: 6,
          order: 0,
          isPreview: true,
        },
        {
          title: 'Protected Deep Dive Notes',
          type: 'text',
          textContent: 'CONFIDENTIAL_ENROLLED_CONTENT: Full step-by-step architecture guide.',
          durationMinutes: 15,
          order: 1,
          isPreview: false,
        },
        {
          title: 'Cheat Sheet Download',
          type: 'attachments',
          attachments: [
            {
              name: 'Syllabus PDF',
              url: 'https://cdn.skillbridge.local/syllabus.pdf',
            },
          ],
          durationMinutes: 5,
          order: 2,
          isPreview: false,
        },
      ],
    },
  ];
}

describe('Course Management, Admin Approval & Upload Security API', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedSkills();

    const skills = await Skill.find().limit(3).lean();
    seededSkillIds = skills.map((s) => String(s._id));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const [instRes, adminRes, l1Res, l2Res, recRes] = await Promise.all([
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000005' }, // Instructor
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000006' }, // Admin
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000003' }, // Learner 1
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000004' }, // Learner 2
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000001' }, // Recruiter
      }),
    ]);

    assert.equal(instRes.status, 200);
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.data.user.role, 'admin');
    instructor1Token = instRes.data.token;
    adminToken = adminRes.data.token;
    learner1Token = l1Res.data.token;
    learner2Token = l2Res.data.token;
    recruiterToken = recRes.data.token;

    instructor2Token = jwt.sign(
      {
        id: '640000000000000000000099',
        role: 'instructor',
        name: 'Second Instructor',
        email: 'second.instructor@skillbridge.local',
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('1. rejects unauthenticated and non-instructor course creation', async () => {
    const payload = {
      title: 'Unauthorized Course Attempt',
      description: 'At least twenty characters of course description.',
      level: 'beginner',
      skills: [seededSkillIds[0]],
      price: 0,
      isFree: true,
      sections: [],
    };

    const anon = await api('/api/courses', { method: 'POST', body: payload });
    assert.equal(anon.status, 401);

    const asLearner = await api('/api/courses', {
      method: 'POST',
      token: learner1Token,
      body: payload,
    });
    assert.equal(asLearner.status, 403);
  });

  it('2-5. creates draft with shared Skill IDs, edits draft, rejects invalid submissions, and submits valid draft', async () => {
    const createDraft = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Node.js API Architecture',
        description: 'Build production Express and MongoDB REST services cleanly.',
        level: 'intermediate',
        skills: [seededSkillIds[0]],
        thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/course.jpg',
        price: 0,
        isFree: true,
        sections: [{ title: 'Draft Section 1', order: 0, lessons: [{ title: 'TBD', type: 'video', order: 0 }] }],
        submitForApproval: false,
      },
    });
    assert.equal(createDraft.status, 201);
    assert.equal(createDraft.data.course.status, 'draft');
    assert.equal(createDraft.data.course.instructor._id, '640000000000000000000005');
    submittedCourseId = createDraft.data.course._id;

    // Invalid direct submission (empty lesson URL on video) should fail 400
    const invalidSubmit = await api(`/api/courses/${submittedCourseId}/submit`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(invalidSubmit.status, 400);
    assert.match(invalidSubmit.data.message, /valid video URL/);

    // Invalid unknown skill ID should fail 400
    const unknownSkillEdit = await api(`/api/courses/${submittedCourseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Node.js API Architecture',
        description: 'Build production Express and MongoDB REST services cleanly.',
        level: 'intermediate',
        skills: [String(new mongoose.Types.ObjectId())],
        price: 0,
        isFree: true,
        sections: buildCompleteSections(),
      },
    });
    assert.equal(unknownSkillEdit.status, 400);

    // Edit draft cleanly
    const editDraft = await api(`/api/courses/${submittedCourseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Node.js & Express API Mastery',
        description: 'Build production Express and MongoDB REST services with full tests.',
        level: 'intermediate',
        skills: seededSkillIds.slice(0, 2),
        thumbnailUrl: 'https://res.cloudinary.com/demo/image/upload/course-v2.png',
        price: 1500,
        isFree: false,
        sections: buildCompleteSections(),
        submitForApproval: false,
      },
    });
    assert.equal(editDraft.status, 200);
    assert.equal(editDraft.data.course.status, 'draft');
    assert.equal(editDraft.data.course.price, 1500);

    // Submit completed draft to admin
    const submitRes = await api(`/api/courses/${submittedCourseId}/submit`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.data.course.status, 'pending');
  });

  it('6. enforces instructor ownership across edit, submit, and delete', async () => {
    const editOther = await api(`/api/courses/${submittedCourseId}`, {
      method: 'PUT',
      token: instructor2Token,
      body: {
        title: 'Hijacked Course',
        description: 'Attempting to modify another instructor course.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [],
      },
    });
    assert.equal(editOther.status, 403);

    const submitOther = await api(`/api/courses/${submittedCourseId}/submit`, {
      method: 'POST',
      token: instructor2Token,
    });
    assert.equal(submitOther.status, 403);

    const deleteOther = await api(`/api/courses/${submittedCourseId}`, {
      method: 'DELETE',
      token: instructor2Token,
    });
    assert.equal(deleteOther.status, 403);
  });

  it('7-10. enforces admin authorization, lists pending queue excluding drafts, and supports approve/reject', async () => {
    // Create a second draft (must stay excluded from pending queue)
    const draftOnlyRes = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'MongoDB Indexing & Aggregation',
        description: 'Master compound indexes and aggregation pipelines in MongoDB.',
        level: 'advanced',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: buildCompleteSections(),
        submitForApproval: false,
      },
    });
    assert.equal(draftOnlyRes.status, 201);
    rejectedCourseId = draftOnlyRes.data.course._id;

    // Unauthorized admin calls
    const anonPending = await api('/api/admin/courses/pending');
    assert.equal(anonPending.status, 401);

    const instructorApproveAttempt = await api(`/api/admin/courses/${submittedCourseId}/review`, {
      method: 'POST',
      token: instructor1Token,
      body: { decision: 'approve' },
    });
    assert.equal(instructorApproveAttempt.status, 403);

    const learnerQueueAttempt = await api('/api/admin/courses/pending', {
      token: learner1Token,
    });
    assert.equal(learnerQueueAttempt.status, 403);

    // Admin pending queue lists only pending course, not draft
    const queue = await api('/api/admin/courses/pending', { token: adminToken });
    assert.equal(queue.status, 200);
    assert.ok(queue.data.courses.some((c) => c._id === submittedCourseId));
    assert.ok(!queue.data.courses.some((c) => c._id === rejectedCourseId));

    // Approve submitted course
    const approveRes = await api(`/api/admin/courses/${submittedCourseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.course.status, 'approved');

    // Submit the second course and reject it (first empty reason -> 400, then valid reason -> 200)
    await api(`/api/courses/${rejectedCourseId}/submit`, {
      method: 'POST',
      token: instructor1Token,
    });

    const missingReason = await api(`/api/admin/courses/${rejectedCourseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'reject', reason: '   ' },
    });
    assert.equal(missingReason.status, 400);

    const rejectRes = await api(`/api/admin/courses/${rejectedCourseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'reject', reason: 'Add more hands-on exercises before publishing.' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.data.course.status, 'rejected');
    assert.equal(
      rejectRes.data.course.rejectionReason,
      'Add more hands-on exercises before publishing.'
    );
  });

  it('11-14. serves approved public listings and restricts full lesson content strictly to enrolled learners', async () => {
    const publicList = await api('/api/courses');
    assert.equal(publicList.status, 200);
    assert.ok(publicList.data.courses.some((c) => c._id === submittedCourseId));
    assert.ok(!publicList.data.courses.some((c) => c._id === rejectedCourseId));

    // Unenrolled learner gets preview lessons ONLY on approved course
    const previewRes = await api(`/api/courses/${submittedCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.data.previewOnly, true);
    const previewLessons = previewRes.data.course.sections.flatMap((s) => s.lessons);
    assert.equal(previewLessons.length, 1);
    assert.equal(previewLessons[0].title, 'Course Overview (Preview)');
    assert.ok(
      !JSON.stringify(previewRes.data).includes('CONFIDENTIAL_ENROLLED_CONTENT'),
      'Protected lesson text must not leak to unenrolled learners'
    );

    // Unenrolled learner rejected on non-approved (rejected) course
    const rejectedContent = await api(`/api/courses/${rejectedCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(rejectedContent.status, 404);

    // Non-learner role rejected on /content
    const recruiterContent = await api(`/api/courses/${submittedCourseId}/content`, {
      token: recruiterToken,
    });
    assert.equal(recruiterContent.status, 403);

    // Enroll Learner 1 and verify full content access while Learner 2 stays preview-only
    await Enrollment.create({
      learner: '640000000000000000000003',
      course: submittedCourseId,
      status: 'active',
    });
    enrolledCourseId = submittedCourseId;

    const enrolledRes = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledRes.status, 200);
    assert.equal(enrolledRes.data.previewOnly, false);
    const fullLessons = enrolledRes.data.course.sections.flatMap((s) => s.lessons);
    assert.equal(fullLessons.length, 3);
    assert.ok(JSON.stringify(enrolledRes.data).includes('CONFIDENTIAL_ENROLLED_CONTENT'));

    const learner2Preview = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner2Token,
    });
    assert.equal(learner2Preview.status, 200);
    assert.equal(learner2Preview.data.previewOnly, true);
  });

  it('15. preserves enrolled learner access cleanly when an approved course is edited (pending re-review)', async () => {
    const editApproved = await api(`/api/courses/${enrolledCourseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Node.js & Express API Mastery (Updated Draft)',
        description: 'Updated description waiting for admin re-approval.',
        level: 'intermediate',
        skills: seededSkillIds.slice(0, 2),
        price: 1800,
        isFree: false,
        sections: [
          {
            title: 'Unapproved Revision',
            order: 0,
            lessons: [
              {
                title: 'UNAPPROVED_LESSON_SHOULD_NOT_LEAK',
                type: 'text',
                textContent: 'Pending revision text.',
                order: 0,
                isPreview: false,
              },
            ],
          },
        ],
      },
    });
    assert.equal(editApproved.status, 200);
    assert.equal(editApproved.data.course.status, 'pending');

    // Enrolled Learner 1 STILL retains access to the previously approved snapshot
    const enrolledDuringPending = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledDuringPending.status, 200);
    assert.equal(enrolledDuringPending.data.previewOnly, false);
    assert.ok(
      JSON.stringify(enrolledDuringPending.data).includes('CONFIDENTIAL_ENROLLED_CONTENT')
    );
    assert.ok(
      !JSON.stringify(enrolledDuringPending.data).includes('UNAPPROVED_LESSON_SHOULD_NOT_LEAK'),
      'Unapproved revision must not replace live content until admin approval'
    );

    // Unenrolled Learner 2 cannot access pending revision
    const unenrolledDuringPending = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner2Token,
    });
    assert.equal(unenrolledDuringPending.status, 404);

    // Admin approves updated version -> new content goes live
    const reApprove = await api(`/api/admin/courses/${enrolledCourseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(reApprove.status, 200);
    const updatedEnrolledRes = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(updatedEnrolledRes.status, 200);
    assert.ok(JSON.stringify(updatedEnrolledRes.data).includes('UNAPPROVED_LESSON_SHOULD_NOT_LEAK'));
  });

  it('16. rejects javascript:, data:, and unsupported URLs in draft or submitted lessons and thumbnails', async () => {
    const badVideoUrl = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'XSS Video URL Test',
        description: 'Testing strict protocol validation on video URLs.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [
          {
            title: 'Sec 1',
            order: 0,
            lessons: [
              { title: 'JS Link', type: 'video', videoUrl: 'javascript:alert(1)', order: 0 },
            ],
          },
        ],
        submitForApproval: false,
      },
    });
    assert.equal(badVideoUrl.status, 400);

    const badAttachmentUrl = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'XSS Attachment URL Test',
        description: 'Testing strict protocol validation on attachment URLs.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [
          {
            title: 'Sec 1',
            order: 0,
            lessons: [
              {
                title: 'Data URI',
                type: 'attachments',
                attachments: [{ name: 'Bad', url: 'data:text/html,<script>alert(1)</script>' }],
                order: 0,
              },
            ],
          },
        ],
        submitForApproval: true,
      },
    });
    assert.equal(badAttachmentUrl.status, 400);
  });

  it('17. archives approved/enrolled/track-referenced courses and hard-deletes unused drafts', async () => {
    // Hard-delete rejected/unreferenced course
    const delDraft = await api(`/api/courses/${rejectedCourseId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(delDraft.status, 200);
    assert.equal(delDraft.data.deleted, true);
    assert.equal(await Course.findById(rejectedCourseId), null);

    // Block deleting pending course
    const pendingRes = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Pending Course Delete Block Test',
        description: 'Must not be deleted while pending admin review.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: buildCompleteSections(),
        submitForApproval: true,
      },
    });
    assert.equal(pendingRes.status, 201);
    const pendingDelete = await api(`/api/courses/${pendingRes.data.course._id}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(pendingDelete.status, 409);

    // Reference an unused draft in an active CareerTrack -> archiving instead of deleting
    const trackedDraft = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Track Referenced Course',
        description: 'Referenced by a career track so deletion archives instead.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [],
        submitForApproval: false,
      },
    });
    await CareerTrack.create({
      title: 'Backend Track',
      description: 'Career track holding a course reference.',
      instructor: '640000000000000000000005',
      courses: [trackedDraft.data.course._id],
      price: 0,
      isFree: true,
    });
    const archiveTrackRef = await api(`/api/courses/${trackedDraft.data.course._id}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(archiveTrackRef.status, 200);
    assert.equal(archiveTrackRef.data.archived, true);

    // Archive enrolled/approved course -> enrolled learner retains content access
    const archiveEnrolled = await api(`/api/courses/${enrolledCourseId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(archiveEnrolled.status, 200);
    assert.equal(archiveEnrolled.data.archived, true);

    const enrolledAfterArchive = await api(`/api/courses/${enrolledCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledAfterArchive.status, 200);
    assert.equal(enrolledAfterArchive.data.previewOnly, false);
  });

  it('18. enforces authentication, file-type/size validation, and secret protection on Cloudinary signatures + admin dev-auth guard', async () => {
    const anonSig = await api('/api/uploads/cloudinary-signature');
    assert.equal(anonSig.status, 401);

    const learnerSig = await api('/api/uploads/cloudinary-signature', {
      token: learner1Token,
    });
    assert.equal(learnerSig.status, 403);

    const badMime = await api('/api/uploads/cloudinary-signature?mimeType=image/svg+xml', {
      token: instructor1Token,
    });
    assert.equal(badMime.status, 400);

    const badSize = await api('/api/uploads/cloudinary-signature?fileSize=99999999', {
      token: instructor1Token,
    });
    assert.equal(badSize.status, 400);

    // Missing credentials -> 503
    const origCloud = process.env.CLOUDINARY_CLOUD_NAME;
    const origKey = process.env.CLOUDINARY_API_KEY;
    const origSecret = process.env.CLOUDINARY_API_SECRET;
    delete process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_API_KEY;
    delete process.env.CLOUDINARY_API_SECRET;

    const unconfigured = await api('/api/uploads/cloudinary-signature', {
      token: instructor1Token,
    });
    assert.equal(unconfigured.status, 503);

    // Configured -> 200 with signature and no exposed API secret
    process.env.CLOUDINARY_CLOUD_NAME = 'skillbridge-test-cloud';
    process.env.CLOUDINARY_API_KEY = 'public-test-api-key';
    process.env.CLOUDINARY_API_SECRET = 'super-secret-do-not-expose';

    const signed = await api(
      '/api/uploads/cloudinary-signature?mimeType=image/webp&fileSize=250000',
      { token: instructor1Token }
    );
    assert.equal(signed.status, 200);
    assert.equal(signed.data.cloudName, 'skillbridge-test-cloud');
    assert.equal(signed.data.apiKey, 'public-test-api-key');
    assert.ok(signed.data.signature);
    assert.equal(signed.data.folder, 'skillbridge/course-thumbnails/640000000000000000000005');
    assert.ok(!JSON.stringify(signed.data).includes('super-secret-do-not-expose'));

    if (origCloud !== undefined) process.env.CLOUDINARY_CLOUD_NAME = origCloud;
    else delete process.env.CLOUDINARY_CLOUD_NAME;
    if (origKey !== undefined) process.env.CLOUDINARY_API_KEY = origKey;
    else delete process.env.CLOUDINARY_API_KEY;
    if (origSecret !== undefined) process.env.CLOUDINARY_API_SECRET = origSecret;
    else delete process.env.CLOUDINARY_API_SECRET;

    // Dev login disabled in production even for admin persona
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const prodLogin = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000006' },
    });
    assert.equal(prodLogin.status, 404);
    process.env.NODE_ENV = origEnv;
  });

  it('19. returns controlled 400/413 errors (never 500) for null sections/lessons, malformed attachments, nested arrays, invalid ObjectIds, and oversized payloads', async () => {
    const baseValid = {
      title: 'Edge Case Course Validation',
      description: 'Testing malformed nested course payloads for safe 400 responses.',
      level: 'beginner',
      skills: [seededSkillIds[0]],
      price: 0,
      isFree: true,
    };

    const nullSections = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: { ...baseValid, sections: null },
    });
    assert.equal(nullSections.status, 400);

    const nullSectionElement = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: { ...baseValid, sections: [null] },
    });
    assert.equal(nullSectionElement.status, 400);

    const nullLessonsArray = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: { ...baseValid, sections: [{ title: 'Sec 1', order: 0, lessons: null }] },
    });
    assert.equal(nullLessonsArray.status, 400);

    const nullLessonElement = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: { ...baseValid, sections: [{ title: 'Sec 1', order: 0, lessons: [null] }] },
    });
    assert.equal(nullLessonElement.status, 400);

    const malformedAttachments = [
      await api('/api/courses', {
        method: 'POST',
        token: instructor1Token,
        body: {
          ...baseValid,
          sections: [
            {
              title: 'Sec 1',
              order: 0,
              lessons: [{ title: 'L1', type: 'attachments', order: 0, attachments: null }],
            },
          ],
        },
      }),
      await api('/api/courses', {
        method: 'POST',
        token: instructor1Token,
        body: {
          ...baseValid,
          sections: [
            {
              title: 'Sec 1',
              order: 0,
              lessons: [{ title: 'L1', type: 'attachments', order: 0, attachments: [null] }],
            },
          ],
        },
      }),
      await api('/api/courses', {
        method: 'POST',
        token: instructor1Token,
        body: {
          ...baseValid,
          sections: [
            {
              title: 'Sec 1',
              order: 0,
              lessons: [
                {
                  title: 'L1',
                  type: 'attachments',
                  order: 0,
                  attachments: [{ name: { nested: true }, url: 'https://example.com/a.pdf' }],
                },
              ],
            },
          ],
        },
      }),
    ];
    for (const res of malformedAttachments) {
      assert.equal(res.status, 400);
    }

    const nestedArrays = [
      await api('/api/courses', {
        method: 'POST',
        token: instructor1Token,
        body: { ...baseValid, sections: [[{ title: 'Nested Array' }]] },
      }),
      await api('/api/courses', {
        method: 'POST',
        token: instructor1Token,
        body: { ...baseValid, skills: [[seededSkillIds[0]]], sections: [] },
      }),
    ];
    for (const res of nestedArrays) {
      assert.equal(res.status, 400);
    }

    // Invalid ObjectIds across all parameterized endpoints
    const badIdResponses = await Promise.all([
      api('/api/courses/not-a-valid-id'),
      api('/api/courses/not-a-valid-id', {
        method: 'PUT',
        token: instructor1Token,
        body: { ...baseValid, sections: [] },
      }),
      api('/api/courses/not-a-valid-id', { method: 'DELETE', token: instructor1Token }),
      api('/api/courses/not-a-valid-id/submit', { method: 'POST', token: instructor1Token }),
      api('/api/courses/not-a-valid-id/content', { token: learner1Token }),
      api('/api/admin/courses/not-a-valid-id/review', {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approve' },
      }),
    ]);
    for (const res of badIdResponses) {
      assert.equal(res.status, 400);
    }

    // Malformed JSON syntax -> 400
    const badJsonRaw = await fetch(`${baseUrl}/api/courses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${instructor1Token}`,
      },
      body: '{"title": "Broken JSON"',
    });
    assert.equal(badJsonRaw.status, 400);

    // Oversized description -> 400
    const longDesc = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: { ...baseValid, description: 'A'.repeat(10050), sections: [] },
    });
    assert.equal(longDesc.status, 400);

    // Oversized JSON request body (> 2MB limit) -> controlled 413, never 500
    const hugeBody = JSON.stringify({
      ...baseValid,
      sections: [
        {
          title: 'Oversized Section',
          order: 0,
          lessons: [{ title: 'Big', type: 'text', textContent: 'X'.repeat(2300000), order: 0 }],
        },
      ],
    });
    const oversizedRaw = await fetch(`${baseUrl}/api/courses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${instructor1Token}`,
      },
      body: hugeBody,
    });
    assert.equal(oversizedRaw.status, 413);
    const oversizedJson = await oversizedRaw.json();
    assert.ok(oversizedJson.message);
  });

  it('20. prevents duplicate enrollments, handles concurrent/repeated admin reviews atomically, and preserves approved snapshots across multiple revisions', async () => {
    await Enrollment.init();

    // Create & submit course v1
    const v1Create = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Multi-Revision Snapshot Course v1',
        description: 'Testing duplicate enrollment, review races, and multi-revision snapshots.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [
          {
            title: 'Version 1 Section',
            order: 0,
            lessons: [
              {
                title: 'V1 Lesson',
                type: 'text',
                textContent: 'SNAPSHOT_V1_CANONICAL_CONTENT',
                order: 0,
                isPreview: false,
              },
            ],
          },
        ],
        submitForApproval: true,
      },
    });
    assert.equal(v1Create.status, 201);
    const courseId = v1Create.data.course._id;

    // Concurrent admin review race: one approve + one reject fired simultaneously
    const [raceA, raceB] = await Promise.all([
      api(`/api/admin/courses/${courseId}/review`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approve' },
      }),
      api(`/api/admin/courses/${courseId}/review`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'reject', reason: 'Concurrent race reject' },
      }),
    ]);
    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(raceStatuses, [200, 409]);

    // Ensure v1 ends approved for remaining test steps (if reject won race, re-submit & approve)
    const afterRace = await Course.findById(courseId);
    if (afterRace.status !== 'approved') {
      await api(`/api/courses/${courseId}/submit`, { method: 'POST', token: instructor1Token });
      const approveAfter = await api(`/api/admin/courses/${courseId}/review`, {
        method: 'POST',
        token: adminToken,
        body: { decision: 'approve' },
      });
      assert.equal(approveAfter.status, 200);
    }

    // Repeated approval & repeated rejection on non-pending course must return 409
    const repeatApprove = await api(`/api/admin/courses/${courseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(repeatApprove.status, 409);

    // Enroll Learner 1 once and verify duplicate enrollment fails with E11000
    await Enrollment.create({ learner: '640000000000000000000003', course: courseId, status: 'active' });
    await assert.rejects(
      () => Enrollment.create({ learner: '640000000000000000000003', course: courseId, status: 'active' }),
      (err) => err.code === 11000
    );

    // Revision v2 (pending) -> enrolled still gets v1, unenrolled gets 404
    const v2Edit = await api(`/api/courses/${courseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Multi-Revision Snapshot Course v2',
        description: 'Revision 2 waiting for approval.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [
          {
            title: 'Version 2 Pending',
            order: 0,
            lessons: [
              {
                title: 'V2 Unapproved',
                type: 'text',
                textContent: 'UNAPPROVED_V2_LEAK_CHECK',
                order: 0,
                isPreview: false,
              },
            ],
          },
        ],
      },
    });
    assert.equal(v2Edit.status, 200);
    assert.equal(v2Edit.data.course.status, 'pending');

    // Admin rejects v2, then repeated rejection returns 409
    const rejectV2 = await api(`/api/admin/courses/${courseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'reject', reason: 'V2 needs clarification.' },
    });
    assert.equal(rejectV2.status, 200);

    const repeatReject = await api(`/api/admin/courses/${courseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'reject', reason: 'Duplicate reject' },
    });
    assert.equal(repeatReject.status, 409);

    // Enrolled Learner 1 STILL receives v1 snapshot while course is rejected after v2
    const enrolledDuringV2Reject = await api(`/api/courses/${courseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledDuringV2Reject.status, 200);
    assert.ok(JSON.stringify(enrolledDuringV2Reject.data).includes('SNAPSHOT_V1_CANONICAL_CONTENT'));
    assert.ok(!JSON.stringify(enrolledDuringV2Reject.data).includes('UNAPPROVED_V2_LEAK_CHECK'));

    // Revision v3 edited & submitted (pending) -> enrolled STILL receives v1; unenrolled gets 404
    const v3Edit = await api(`/api/courses/${courseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Multi-Revision Snapshot Course v3',
        description: 'Revision 3 waiting for approval.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: [
          {
            title: 'Version 3 Section',
            order: 0,
            lessons: [
              {
                title: 'V3 Lesson',
                type: 'text',
                textContent: 'SNAPSHOT_V3_APPROVED_CONTENT',
                order: 0,
                isPreview: false,
              },
            ],
          },
        ],
        submitForApproval: true,
      },
    });
    assert.equal(v3Edit.status, 200);
    assert.equal(v3Edit.data.course.status, 'pending');

    const enrolledDuringV3Pending = await api(`/api/courses/${courseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledDuringV3Pending.status, 200);
    assert.ok(JSON.stringify(enrolledDuringV3Pending.data).includes('SNAPSHOT_V1_CANONICAL_CONTENT'));
    assert.ok(!JSON.stringify(enrolledDuringV3Pending.data).includes('SNAPSHOT_V3_APPROVED_CONTENT'));

    const unenrolledDuringV3 = await api(`/api/courses/${courseId}/content`, {
      token: learner2Token,
    });
    assert.equal(unenrolledDuringV3.status, 404);

    // Approve v3 -> snapshot advances to v3; archive -> enrolled learner still sees v3
    const approveV3 = await api(`/api/admin/courses/${courseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(approveV3.status, 200);

    const archiveV3 = await api(`/api/courses/${courseId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(archiveV3.status, 200);
    assert.equal(archiveV3.data.archived, true);

    const enrolledAfterArchive = await api(`/api/courses/${courseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledAfterArchive.status, 200);
    assert.equal(enrolledAfterArchive.data.previewOnly, false);
    assert.ok(JSON.stringify(enrolledAfterArchive.data).includes('SNAPSHOT_V3_APPROVED_CONTENT'));
  });

  it('21. enforces real byte size, magic bytes, folder isolation, and secret safety on POST /api/uploads/thumbnail and honest signature metadata', async () => {
    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const spoofedHtmlBytes = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    const oversizedPngBytes = Buffer.alloc(5 * 1024 * 1024 + 64, 0);
    validPngBytes.copy(oversizedPngBytes, 0);

    async function postThumbnail(token, fileBuffer, filename, contentType) {
      const form = new FormData();
      if (fileBuffer !== null) {
        form.append('thumbnail', new Blob([fileBuffer], { type: contentType }), filename);
      }
      const headers = {};
      if (token) headers.Authorization = ['Bearer', token].join(' ');
      const res = await fetch(`${baseUrl}/api/uploads/thumbnail`, {
        method: 'POST',
        headers,
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    }

    assert.equal((await postThumbnail('', validPngBytes, 'thumb.png', 'image/png')).status, 401);
    assert.equal(
      (await postThumbnail(learner1Token, validPngBytes, 'thumb.png', 'image/png')).status,
      403
    );
    assert.equal((await postThumbnail(instructor1Token, null, '', '')).status, 400);

    // Unsupported MIME type rejected
    const svgUpload = await postThumbnail(
      instructor1Token,
      Buffer.from('<svg></svg>'),
      'bad.svg',
      'image/svg+xml'
    );
    assert.equal(svgUpload.status, 400);

    // Spoofed PNG MIME with non-image magic bytes rejected
    const spoofedUpload = await postThumbnail(
      instructor1Token,
      spoofedHtmlBytes,
      'evil.png',
      'image/png'
    );
    assert.equal(spoofedUpload.status, 400);
    assert.match(spoofedUpload.data.message, /Invalid image content/);

    // Oversized actual upload (> 5MB) rejected at HTTP Multer boundary
    const oversizedUpload = await postThumbnail(
      instructor1Token,
      oversizedPngBytes,
      'huge.png',
      'image/png'
    );
    assert.equal(oversizedUpload.status, 400);

    // Valid server-proxied Cloudinary upload with stubbed upload_stream verifying folder + zero secret leakage
    const origCloud = process.env.CLOUDINARY_CLOUD_NAME;
    const origKey = process.env.CLOUDINARY_API_KEY;
    const origSecret = process.env.CLOUDINARY_API_SECRET;
    const origPreset = process.env.CLOUDINARY_UPLOAD_PRESET;
    const origUploadStream = cloudinary.uploader.upload_stream;

    process.env.CLOUDINARY_CLOUD_NAME = 'skillbridge-test-cloud';
    process.env.CLOUDINARY_API_KEY = 'public-test-api-key';
    process.env.CLOUDINARY_API_SECRET = 'super-secret-do-not-expose';

    let capturedOptions = null;
    cloudinary.uploader.upload_stream = (options, cb) => {
      capturedOptions = options;
      const stream = new PassThrough();
      stream.on('finish', () => {
        cb(null, {
          secure_url: `https://res.cloudinary.com/skillbridge-test-cloud/image/upload/${options.folder}/thumb.png`,
          public_id: `${options.folder}/thumb`,
          format: 'png',
          bytes: validPngBytes.length,
        });
      });
      return stream;
    };

    try {
      const okUpload = await postThumbnail(instructor1Token, validPngBytes, 'thumb.png', 'image/png');
      assert.equal(okUpload.status, 201);
      assert.equal(
        capturedOptions.folder,
        'skillbridge/course-thumbnails/640000000000000000000005'
      );
      assert.deepEqual(capturedOptions.allowed_formats, ['jpg', 'png', 'jpeg', 'webp']);
      assert.ok(!JSON.stringify(okUpload.data).includes('super-secret-do-not-expose'));
      assert.ok(!JSON.stringify(okUpload.data).includes('public-test-api-key'));

      // Direct-upload signature endpoint reports honest size enforcement status
      delete process.env.CLOUDINARY_UPLOAD_PRESET;
      const sigNoPreset = await api('/api/uploads/cloudinary-signature', { token: instructor1Token });
      assert.equal(sigNoPreset.status, 200);
      assert.equal(sigNoPreset.data.sizeEnforcedServerSide, false);
      assert.equal(sigNoPreset.data.sizeEnforcedByPreset, false);
      assert.equal(sigNoPreset.data.recommendedUploadEndpoint, '/api/uploads/thumbnail');

      process.env.CLOUDINARY_UPLOAD_PRESET = 'sb_course_thumb_5mb';
      const sigWithPreset = await api('/api/uploads/cloudinary-signature', { token: instructor1Token });
      assert.equal(sigWithPreset.status, 200);
      assert.equal(sigWithPreset.data.sizeEnforcedByPreset, true);
      assert.equal(sigWithPreset.data.upload_preset, 'sb_course_thumb_5mb');
    } finally {
      cloudinary.uploader.upload_stream = origUploadStream;
      if (origCloud !== undefined) process.env.CLOUDINARY_CLOUD_NAME = origCloud;
      else delete process.env.CLOUDINARY_CLOUD_NAME;
      if (origKey !== undefined) process.env.CLOUDINARY_API_KEY = origKey;
      else delete process.env.CLOUDINARY_API_KEY;
      if (origSecret !== undefined) process.env.CLOUDINARY_API_SECRET = origSecret;
      else delete process.env.CLOUDINARY_API_SECRET;
      if (origPreset !== undefined) process.env.CLOUDINARY_UPLOAD_PRESET = origPreset;
      else delete process.env.CLOUDINARY_UPLOAD_PRESET;
    }
  });

  it('21A. uploads instructor lesson attachments to an instructor-scoped Cloudinary folder and rejects invalid access and file types', async () => {
    const attachmentBytes = Buffer.from('%PDF-1.7\nsample lesson handout', 'utf8');
    async function postAttachment(
      token,
      filename = 'lesson-notes.pdf',
      contentType = 'application/pdf',
      fileBytes = attachmentBytes
    ) {
      const form = new FormData();
      if (filename) {
        form.append('attachment', new Blob([fileBytes], { type: contentType }), filename);
      }
      const headers = {};
      if (token) headers.Authorization = ['Bear', 'er ', token].join('');
      const response = await fetch(`${baseUrl}/api/uploads/lesson-attachment`, {
        method: 'POST',
        headers,
        body: form,
      });
      return { status: response.status, data: await response.json().catch(() => ({})) };
    }

    assert.equal((await postAttachment('')).status, 401);
    assert.equal((await postAttachment(learner1Token)).status, 403);
    assert.equal((await postAttachment(instructor1Token, '')).status, 400);
    assert.equal(
      (await postAttachment(instructor1Token, 'empty.pdf', 'application/pdf', Buffer.alloc(0))).status,
      400
    );
    const unsupported = await postAttachment(instructor1Token, 'unsafe.html', 'text/html');
    assert.equal(unsupported.status, 400);
    assert.match(unsupported.data.message, /Unsupported lesson attachment/);
    const mismatched = await postAttachment(instructor1Token, 'handout.pdf', 'image/png');
    assert.equal(mismatched.status, 400);
    const oversized = await postAttachment(
      instructor1Token,
      'oversized.pdf',
      'application/pdf',
      Buffer.alloc(5 * 1024 * 1024 + 1)
    );
    assert.equal(oversized.status, 400);
    assert.match(oversized.data.message, /too large/i);

    const originalCredentials = {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME,
      apiKey: process.env.CLOUDINARY_API_KEY,
      apiSecret: process.env.CLOUDINARY_API_SECRET,
    };
    const originalUploadStream = cloudinary.uploader.upload_stream;
    process.env.CLOUDINARY_CLOUD_NAME = 'skillbridge-test-cloud';
    process.env.CLOUDINARY_API_KEY = 'public-test-api-key';
    process.env.CLOUDINARY_API_SECRET = 'super-secret-do-not-expose';

    let capturedOptions = null;
    cloudinary.uploader.upload_stream = (options, callback) => {
      capturedOptions = options;
      const stream = new PassThrough();
      stream.on('finish', () => callback(null, {
        secure_url: `https://res.cloudinary.com/skillbridge-test-cloud/raw/upload/${options.folder}/${options.public_id}`,
        public_id: `${options.folder}/${options.public_id}`,
        bytes: attachmentBytes.length,
      }));
      return stream;
    };

    try {
      const uploaded = await postAttachment(instructor1Token);
      assert.equal(uploaded.status, 201);
      assert.equal(uploaded.data.name, 'lesson-notes.pdf');
      assert.match(uploaded.data.url, /^https:\/\/res\.cloudinary\.com\//);
      assert.equal(uploaded.data.folder, 'skillbridge/course-attachments/640000000000000000000005');
      assert.equal(capturedOptions.resource_type, 'raw');
      assert.match(capturedOptions.public_id, /\.pdf$/);
      assert.ok(!JSON.stringify(uploaded.data).includes('super-secret-do-not-expose'));
      assert.ok(!JSON.stringify(uploaded.data).includes('public-test-api-key'));
    } finally {
      cloudinary.uploader.upload_stream = originalUploadStream;
      for (const [key, value] of Object.entries(originalCredentials)) {
        const envKey = {
          cloudName: 'CLOUDINARY_CLOUD_NAME',
          apiKey: 'CLOUDINARY_API_KEY',
          apiSecret: 'CLOUDINARY_API_SECRET',
        }[key];
        if (value === undefined) delete process.env[envKey];
        else process.env[envKey] = value;
      }
    }
  });

  it('22. omits top-level instructorEmail and nested instructor.email from public and learner responses while keeping admin pending contact email', async () => {
    const createPending = await api('/api/courses', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Privacy Serialization Audit Course',
        description: 'Ensures instructor email is stripped outside admin review responses.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: buildCompleteSections(),
        submitForApproval: true,
      },
    });
    assert.equal(createPending.status, 201);
    const privacyCourseId = createPending.data.course._id;
    assert.equal('instructorEmail' in createPending.data.course, false);
    assert.equal(createPending.data.course.instructor.email, undefined);

    // Admin pending queue MUST retain nested instructor.email and omit top-level instructorEmail
    const adminPendingRes = await api('/api/admin/courses/pending', { token: adminToken });
    assert.equal(adminPendingRes.status, 200);
    const pendingMatch = adminPendingRes.data.courses.find((c) => c._id === privacyCourseId);
    assert.ok(pendingMatch);
    assert.equal('instructorEmail' in pendingMatch, false);
    assert.equal(pendingMatch.instructor.email, 'farhan.instructor@skillbridge.local');

    // Approve course
    const approveRes = await api(`/api/admin/courses/${privacyCourseId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'approve' },
    });
    assert.equal(approveRes.status, 200);

    // Public catalog & public detail must omit both instructorEmail and instructor.email
    const publicListRes = await api('/api/courses');
    assert.equal(publicListRes.status, 200);
    const listMatch = publicListRes.data.courses.find((c) => c._id === privacyCourseId);
    assert.ok(listMatch);
    assert.equal('instructorEmail' in listMatch, false);
    assert.equal(listMatch.instructor.email, undefined);

    const publicDetailRes = await api(`/api/courses/${privacyCourseId}`);
    assert.equal(publicDetailRes.status, 200);
    assert.equal('instructorEmail' in publicDetailRes.data.course, false);
    assert.equal(publicDetailRes.data.course.instructor.email, undefined);
    assert.ok(publicDetailRes.data.course.instructor.name);

    // Unenrolled learner preview must omit both instructorEmail and instructor.email
    const previewRes = await api(`/api/courses/${privacyCourseId}/content`, {
      token: learner2Token,
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.data.previewOnly, true);
    assert.equal('instructorEmail' in previewRes.data.course, false);
    assert.equal(previewRes.data.course.instructor.email, undefined);

    // Enrolled learner content (live approved) must omit both instructorEmail and instructor.email
    await Enrollment.create({
      learner: '640000000000000000000003',
      course: privacyCourseId,
      status: 'active',
    });
    const enrolledRes = await api(`/api/courses/${privacyCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(enrolledRes.status, 200);
    assert.equal(enrolledRes.data.previewOnly, false);
    assert.equal('instructorEmail' in enrolledRes.data.course, false);
    assert.equal(enrolledRes.data.course.instructor.email, undefined);

    // Edit approved course to pending re-review -> served publishedSnapshot must ALSO omit emails
    const pendingEdit = await api(`/api/courses/${privacyCourseId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'Privacy Serialization Audit Course v2',
        description: 'Re-submitted revision verifying snapshot privacy serialization.',
        level: 'beginner',
        skills: [seededSkillIds[0]],
        price: 0,
        isFree: true,
        sections: buildCompleteSections(),
        submitForApproval: true,
      },
    });
    assert.equal(pendingEdit.status, 200);
    assert.equal(pendingEdit.data.course.status, 'pending');

    const snapshotRes = await api(`/api/courses/${privacyCourseId}/content`, {
      token: learner1Token,
    });
    assert.equal(snapshotRes.status, 200);
    assert.equal(snapshotRes.data.previewOnly, false);
    assert.equal('instructorEmail' in snapshotRes.data.course, false);
    assert.equal(snapshotRes.data.course.instructor.email, undefined);
    assert.ok(snapshotRes.data.course.instructor.name);
  });
});
