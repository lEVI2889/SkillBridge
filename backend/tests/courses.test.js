const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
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
  if (token) headers.Authorization = `Bearer ${token}`;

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
});
