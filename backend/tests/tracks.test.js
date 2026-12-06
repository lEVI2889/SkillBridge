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
let learnerToken;
let recruiterToken;
let adminToken;

let courseApproved1;
let courseApproved2;
let courseDraft;
let foreignApprovedCourse;
let seededSkillIds = [];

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

function makeSections(secretMarker) {
  return [
    {
      title: 'Section 1',
      order: 0,
      lessons: [
        {
          title: 'Public Preview Lesson',
          type: 'text',
          textContent: 'Free preview material',
          order: 0,
          isPreview: true,
        },
        {
          title: 'Private Protected Lesson',
          type: 'text',
          textContent: `PRIVATE_LESSON_${secretMarker}`,
          order: 1,
          isPreview: false,
        },
      ],
    },
  ];
}

describe('Career Tracks API (/api/tracks)', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedSkills();

    const skills = await Skill.find().limit(2).lean();
    seededSkillIds = skills.map((s) => String(s._id));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const [inst1Res, learnerRes, recRes, adminRes] = await Promise.all([
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000005' },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000003' },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000001' },
      }),
      api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000006' },
      }),
    ]);

    instructor1Token = inst1Res.data.token;
    learnerToken = learnerRes.data.token;
    recruiterToken = recRes.data.token;
    adminToken = adminRes.data.token;

    instructor2Token = jwt.sign(
      {
        id: '640000000000000000000098',
        name: 'Second Track Instructor',
        email: 'second.instructor@skillbridge.local',
        role: 'instructor',
      },
      getJwtSecret(),
      { expiresIn: '2h' }
    );

    const now = new Date();
    const c1 = await Course.create({
      title: 'Track Component Alpha',
      description: 'First approved component course for career track integration testing.',
      level: 'beginner',
      skills: seededSkillIds,
      instructor: '640000000000000000000005',
      instructorName: 'Farhan Chowdhury (Instructor)',
      instructorEmail: 'farhan.instructor@skillbridge.local',
      price: 1200,
      isFree: false,
      status: 'approved',
      approvedAt: now,
      publishedAt: now,
      sections: makeSections('ALPHA'),
    });
    c1.publishedSnapshot = c1.toObject();
    await c1.save();
    courseApproved1 = String(c1._id);

    const c2 = await Course.create({
      title: 'Track Component Beta',
      description: 'Second approved component course used to verify custom bundle ordering.',
      level: 'intermediate',
      skills: seededSkillIds,
      instructor: '640000000000000000000005',
      instructorName: 'Farhan Chowdhury (Instructor)',
      instructorEmail: 'farhan.instructor@skillbridge.local',
      price: 1500,
      isFree: false,
      status: 'approved',
      approvedAt: now,
      publishedAt: now,
      sections: makeSections('BETA'),
    });
    c2.publishedSnapshot = c2.toObject();
    await c2.save();
    courseApproved2 = String(c2._id);

    const cDraft = await Course.create({
      title: 'Track Draft Gamma',
      description: 'Draft component course that prevents bundle publish until approved.',
      level: 'advanced',
      skills: seededSkillIds,
      instructor: '640000000000000000000005',
      instructorName: 'Farhan Chowdhury (Instructor)',
      instructorEmail: 'farhan.instructor@skillbridge.local',
      price: 0,
      isFree: true,
      status: 'draft',
      sections: makeSections('GAMMA'),
    });
    courseDraft = String(cDraft._id);

    const cForeign = await Course.create({
      title: 'Foreign Instructor Course',
      description: 'Approved course owned by second instructor; cannot be bundled by instructor 1.',
      level: 'beginner',
      skills: seededSkillIds,
      instructor: '640000000000000000000098',
      instructorName: 'Second Track Instructor',
      instructorEmail: 'second.instructor@skillbridge.local',
      price: 500,
      isFree: false,
      status: 'approved',
      approvedAt: now,
      publishedAt: now,
      sections: makeSections('FOREIGN'),
    });
    foreignApprovedCourse = String(cForeign._id);
  });

  after(async () => {
    await Promise.all([
      CareerTrack.deleteMany({}),
      Course.deleteMany({}),
      Enrollment.deleteMany({}),
    ]);
    await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  it('1. enforces authentication and instructor role on private track operations', async () => {
    assert.equal((await api('/api/tracks/mine')).status, 401);
    assert.equal((await api('/api/tracks', { method: 'POST', body: {} })).status, 401);
    assert.equal(
      (await api('/api/tracks/mine', { token: learnerToken })).status,
      403
    );
    assert.equal(
      (await api('/api/tracks/mine', { token: recruiterToken })).status,
      403
    );
    assert.equal(
      (await api('/api/tracks/mine', { token: adminToken })).status,
      403
    );
  });

  it('2. rejects empty, duplicate, malformed, missing, invalid-URL, invalid-BDT, and foreign course references', async () => {
    const basePayload = {
      title: 'Fullstack Web Engineer Path',
      description: 'Comprehensive sequential bundle taking learners from basics to deployment.',
      courses: [courseApproved1],
      price: 2000,
      isFree: false,
    };

    // Empty courses
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, courses: [] },
        })
      ).status,
      400
    );

    // Malformed ObjectId
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, courses: ['not-a-valid-id'] },
        })
      ).status,
      400
    );

    // Duplicate IDs
    const dupRes = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: { ...basePayload, courses: [courseApproved1, courseApproved1] },
    });
    assert.equal(dupRes.status, 400);
    assert.match(dupRes.data.message, /duplicate/i);

    // Missing non-existent course ObjectId
    const missingId = new mongoose.Types.ObjectId().toString();
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, courses: [missingId] },
        })
      ).status,
      400
    );

    // Foreign-owned course reference
    const foreignRes = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: { ...basePayload, courses: [courseApproved1, foreignApprovedCourse] },
    });
    assert.equal(foreignRes.status, 403);

    // Invalid thumbnail protocol
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, thumbnailUrl: 'javascript:alert(1)' },
        })
      ).status,
      400
    );

    // Free track with non-zero price
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, isFree: true, price: 250 },
        })
      ).status,
      400
    );

    // Paid track with invalid BDT decimal precision
    assert.equal(
      (
        await api('/api/tracks', {
          method: 'POST',
          token: instructor1Token,
          body: { ...basePayload, isFree: false, price: 99.999 },
        })
      ).status,
      400
    );
  });

  it('3. keeps incomplete bundles in draft, enforces publish eligibility, and preserves course order cleanly', async () => {
    // Draft with unapproved course + approved course in explicit order [courseApproved2, courseDraft]
    const createRes = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Backend Architecture Track',
        description: 'Step-by-step backend engineering bundle with two ordered courses.',
        courses: [courseApproved2, courseDraft],
        thumbnailUrl: 'https://cdn.skillbridge.local/tracks/backend.png',
        price: 2100.5,
        isFree: false,
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.track.status, 'draft');
    assert.deepEqual(
      createRes.data.track.courses.map((c) => String(c._id)),
      [courseApproved2, courseDraft]
    );

    const trackId = createRes.data.track._id;

    // Cannot publish while component courseDraft is still in draft status
    const blockedPub = await api(`/api/tracks/${trackId}/publish`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(blockedPub.status, 400);
    assert.match(blockedPub.data.message, /approved before publishing/i);

    // Draft track is absent from public GET /api/tracks
    const pubBefore = await api('/api/tracks');
    assert.equal(pubBefore.status, 200);
    assert.equal(
      pubBefore.data.tracks.some((t) => String(t._id) === trackId),
      false
    );

    // Approve courseDraft and retry publish -> succeeds!
    await Course.findByIdAndUpdate(courseDraft, {
      $set: { status: 'approved', approvedAt: new Date(), publishedAt: new Date() },
    });

    const pubRes = await api(`/api/tracks/${trackId}/publish`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.data.track.status, 'approved');
    assert.deepEqual(
      pubRes.data.track.courses.map((c) => String(c._id)),
      [courseApproved2, courseDraft]
    );

    // Public list includes published track in exact order with safe stripped payloads
    const pubAfter = await api('/api/tracks');
    assert.equal(pubAfter.status, 200);
    const liveTrack = pubAfter.data.tracks.find((t) => String(t._id) === trackId);
    assert.ok(liveTrack);
    assert.deepEqual(
      liveTrack.courses.map((c) => String(c._id)),
      [courseApproved2, courseDraft]
    );
    assert.equal(liveTrack.instructor.name, 'Farhan Chowdhury (Instructor)');
    assert.equal(liveTrack.instructor.email, undefined);
    assert.equal(liveTrack.instructorEmail, undefined);

    const serializedJson = JSON.stringify(liveTrack);
    assert.equal(serializedJson.includes('farhan.instructor@skillbridge.local'), false);
    assert.equal(serializedJson.includes('PRIVATE_LESSON_'), false);
    assert.equal(serializedJson.includes('publishedSnapshot'), false);
    assert.equal(liveTrack.courses[0].sections, undefined);
  });

  it('4. excludes published tracks from public view if any component course becomes unavailable, and requires republication on edit', async () => {
    const createRes = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'API Mastery Track',
        description: 'Two-course track covering REST foundations and production scaling.',
        courses: [courseApproved2, courseApproved1],
        price: 0,
        isFree: true,
      },
    });
    const trackId = createRes.data.track._id;

    const pubRes = await api(`/api/tracks/${trackId}/publish`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(pubRes.status, 200);

    // Move courseApproved1 temporarily back to pending re-review
    await Course.findByIdAndUpdate(courseApproved1, { $set: { status: 'pending' } });
    const filteredPub = await api('/api/tracks');
    assert.equal(
      filteredPub.data.tracks.some((t) => String(t._id) === trackId),
      false
    );

    // Restore courseApproved1 to approved -> track is visible again
    await Course.findByIdAndUpdate(courseApproved1, { $set: { status: 'approved' } });
    const restoredPub = await api('/api/tracks');
    assert.equal(
      restoredPub.data.tracks.some((t) => String(t._id) === trackId),
      true
    );

    // Editing a published track reorders courses [courseApproved1, courseApproved2] and returns track to draft
    const editRes = await api(`/api/tracks/${trackId}`, {
      method: 'PUT',
      token: instructor1Token,
      body: {
        title: 'API Mastery Track v2',
        description: 'Reordered two-course track starting with Track Component Alpha first.',
        courses: [courseApproved1, courseApproved2],
        price: 1850,
        isFree: false,
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.track.status, 'draft');
    assert.equal(editRes.data.track.approvedAt, null);
    assert.deepEqual(
      editRes.data.track.courses.map((c) => String(c._id)),
      [courseApproved1, courseApproved2]
    );

    // While returned to draft, public endpoint does not list it until republished
    const hiddenWhileDraft = await api('/api/tracks');
    assert.equal(
      hiddenWhileDraft.data.tracks.some((t) => String(t._id) === trackId),
      false
    );

    // Republish restores it with the updated course order
    const repubRes = await api(`/api/tracks/${trackId}/publish`, {
      method: 'POST',
      token: instructor1Token,
    });
    assert.equal(repubRes.status, 200);
    assert.equal(repubRes.data.track.status, 'approved');
    const pubFinal = await api('/api/tracks');
    const updatedPublicTrack = pubFinal.data.tracks.find((t) => String(t._id) === trackId);
    assert.deepEqual(
      updatedPublicTrack.courses.map((c) => String(c._id)),
      [courseApproved1, courseApproved2]
    );
  });

  it('5. enforces instructor track ownership, archival vs deletion with enrollment history, and concurrent status safety', async () => {
    // Track A: Unused draft -> hard deleted cleanly
    const unusedDraft = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Disposable Draft Track',
        description: 'Temporary bundle with zero enrollments or approvals for delete testing.',
        courses: [courseApproved1],
        price: 500,
        isFree: false,
      },
    });
    const unusedId = unusedDraft.data.track._id;

    // Ownership checks by second instructor (403 on PUT, POST publish, DELETE)
    assert.equal(
      (
        await api(`/api/tracks/${unusedId}`, {
          method: 'PUT',
          token: instructor2Token,
          body: {
            title: 'Hijacked Track',
            description: 'Attempted unauthorized overwrite by another instructor account.',
            courses: [foreignApprovedCourse],
            price: 100,
            isFree: false,
          },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api(`/api/tracks/${unusedId}/publish`, {
          method: 'POST',
          token: instructor2Token,
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api(`/api/tracks/${unusedId}`, {
          method: 'DELETE',
          token: instructor2Token,
        })
      ).status,
      403
    );

    // Instructor 2's mine list never sees Instructor 1 tracks
    const inst2Mine = await api('/api/tracks/mine', { token: instructor2Token });
    assert.equal(
      inst2Mine.data.tracks.some((t) => String(t._id) === unusedId),
      false
    );

    // Delete unused draft -> hard deleted from database
    const delDraftRes = await api(`/api/tracks/${unusedId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(delDraftRes.status, 200);
    assert.equal(delDraftRes.data.deleted, true);
    assert.equal(await CareerTrack.findById(unusedId), null);

    // Track B: Draft with Enrollment history -> archived instead of hard-deleted
    const enrolledDraft = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Enrolled Draft History Track',
        description: 'Draft referencing an existing learner enrollment through this careerTrack ID.',
        courses: [courseApproved1],
        price: 900,
        isFree: false,
      },
    });
    const enrolledTrackId = enrolledDraft.data.track._id;
    await Enrollment.create({
      learner: '640000000000000000000003',
      course: courseApproved1,
      careerTrack: enrolledTrackId,
      status: 'active',
    });

    const delEnrolledRes = await api(`/api/tracks/${enrolledTrackId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(delEnrolledRes.status, 200);
    assert.equal(delEnrolledRes.data.archived, true);
    const archivedDoc = await CareerTrack.findById(enrolledTrackId).lean();
    assert.equal(archivedDoc.status, 'archived');

    // Archived track cannot be edited or published
    assert.equal(
      (
        await api(`/api/tracks/${enrolledTrackId}/publish`, {
          method: 'POST',
          token: instructor1Token,
        })
      ).status,
      409
    );

    // Track C: Concurrent publish requests allow only one transition (200 + 409) and DELETE archives published track
    const raceTrack = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Concurrent Publish Track',
        description: 'Published atomically and archived instead of deleted when already published.',
        courses: [courseApproved1, courseApproved2],
        price: 1999,
        isFree: false,
      },
    });
    const raceId = raceTrack.data.track._id;

    const [p1, p2] = await Promise.all([
      api(`/api/tracks/${raceId}/publish`, { method: 'POST', token: instructor1Token }),
      api(`/api/tracks/${raceId}/publish`, { method: 'POST', token: instructor1Token }),
    ]);
    const statuses = [p1.status, p2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const archivePubRes = await api(`/api/tracks/${raceId}`, {
      method: 'DELETE',
      token: instructor1Token,
    });
    assert.equal(archivePubRes.status, 200);
    assert.equal(archivePubRes.data.archived, true);
    const pubList = await api('/api/tracks');
    assert.equal(
      pubList.data.tracks.some((t) => String(t._id) === raceId),
      false
    );
  });

  it('6. returns 409 Conflict if the track draft or ordered course list is edited between validation and publish', async () => {
    const draftOnlyCourse = await Course.create({
      title: 'Unapproved Race Course',
      description: 'Draft course injected mid-publish to verify optimistic concurrency control.',
      level: 'beginner',
      skills: seededSkillIds,
      instructor: '640000000000000000000005',
      instructorName: 'Farhan Chowdhury (Instructor)',
      price: 0,
      isFree: true,
      status: 'draft',
      sections: makeSections('RACE_DRAFT'),
    });

    const createRes = await api('/api/tracks', {
      method: 'POST',
      token: instructor1Token,
      body: {
        title: 'Optimistic Publish Race Track',
        description: 'Initially contains approved course only before concurrent PUT mutates draft.',
        courses: [courseApproved1],
        price: 1100,
        isFree: false,
      },
    });
    assert.equal(createRes.status, 201);
    const trackId = createRes.data.track._id;

    // Intercept Course.find inside publish validation so an overlapping PUT mutates
    // the track's ordered course list cleanly right before findOneAndUpdate commits.
    const originalCourseFind = Course.find;
    let intercepted = false;
    Course.find = function patchedCourseFind(...args) {
      const query = originalCourseFind.apply(this, args);
      if (!intercepted && args[0]?._id?.$in) {
        intercepted = true;
        const origLean = query.lean.bind(query);
        query.lean = async () => {
          const rows = await origLean();
          const editRes = await api(`/api/tracks/${trackId}`, {
            method: 'PUT',
            token: instructor1Token,
            body: {
              title: 'Optimistic Publish Race Track (Mutated)',
              description: 'Concurrent edit swapping in unapproved draft course before publish commit.',
              courses: [courseApproved1, String(draftOnlyCourse._id)],
              price: 1100,
              isFree: false,
            },
          });
          assert.equal(editRes.status, 200);
          return rows;
        };
      }
      return query;
    };

    try {
      const pubRes = await api(`/api/tracks/${trackId}/publish`, {
        method: 'POST',
        token: instructor1Token,
      });
      assert.equal(pubRes.status, 409);
      assert.match(pubRes.data.message, /changed while validating/i);
    } finally {
      Course.find = originalCourseFind;
    }

    const latest = await CareerTrack.findById(trackId).lean();
    assert.equal(latest.status, 'draft');
    assert.deepEqual(
      latest.courses.map(String),
      [courseApproved1, String(draftOnlyCourse._id)]
    );
  });
});
