const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const app = require('../app');

let server;
let baseUrl;
let tempForumDir;
let learner1Token;
let learner2Token;
let instructorToken;
let seededSkillIds = [];
let createdThreadId;
let instructorReplyId;
let learner2ReplyId;

async function api(routePath, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('Discussion Forum API (/api/discussions)', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    tempForumDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-forum-test-'));
    process.env.FORUM_STORE_PATH = path.join(tempForumDir, 'forum-test-store.json');

    await connectDB();
    await seedSkills();

    const skills = await Skill.find().limit(4).lean();
    seededSkillIds = skills.map((s) => String(s._id));

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const l1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000003' },
    });
    learner1Token = l1.data.token;

    const l2 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000004' },
    });
    learner2Token = l2.data.token;

    const inst = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000005' },
    });
    instructorToken = inst.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    delete process.env.FORUM_STORE_PATH;
    if (tempForumDir && fs.existsSync(tempForumDir)) {
      fs.rmSync(tempForumDir, { recursive: true, force: true });
    }
  });

  it('serves live approved courses (or empty catalog) on /meta without leaking emails/sections and keeps legacy demo threads readable', async () => {
    // Empty published catalog initially returns courses: [], coursesAreDemo: false (200)
    const emptyMetaRes = await api('/api/discussions/meta');
    assert.equal(emptyMetaRes.status, 200);
    assert.equal(emptyMetaRes.data.coursesAreDemo, false);
    assert.deepEqual(emptyMetaRes.data.courses, []);
    assert.ok(emptyMetaRes.data.skills.length >= 20);

    // Legacy demo-linked thread remains readable with preserved _id and unavailable demo marker
    const listRes = await api('/api/discussions/threads');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.threads.length >= 3);
    assert.ok(listRes.data.threads.every((t) => t.hasUpvoted === false));
    const legacyDemoThread = listRes.data.threads.find(
      (t) => t._id === '660000000000000000001001'
    );
    assert.ok(legacyDemoThread);
    assert.equal(legacyDemoThread.course.isDemo, true);
    assert.equal(legacyDemoThread.course.isAvailable, false);
    assert.equal(legacyDemoThread.course.unavailableReason, 'legacy-demo');
  });

  it('wires /meta and thread mutations strictly to approved Course documents while keeping historical/unavailable threads editable', async () => {
    const now = new Date();
    const makeCourse = ({ title, status }) =>
      Course.create({
        title,
        description: `${title} — description long enough for forum course wiring tests.`,
        level: 'intermediate',
        skills: [seededSkillIds[0]],
        instructor: '640000000000000000000005',
        instructorName: 'Farhan Chowdhury (Instructor)',
        instructorEmail: 'farhan.secret@skillbridge.local',
        price: 500,
        isFree: false,
        status,
        approvedAt: status === 'approved' ? now : null,
        publishedAt: status === 'approved' ? now : null,
        sections: [
          {
            title: 'Sec 1',
            order: 0,
            lessons: [
              {
                title: 'Secret Lesson',
                type: 'text',
                textContent: 'SECRET_FORUM_SHOULD_NOT_SEE',
                order: 0,
                isPreview: false,
              },
            ],
          },
        ],
      });

    const [approved1, approved2, draftCourse, pendingCourse, archivedCourse] = await Promise.all([
      makeCourse({ title: 'Forum Live Approved One', status: 'approved' }),
      makeCourse({ title: 'Forum Live Approved Two', status: 'approved' }),
      makeCourse({ title: 'Forum Draft Excluded', status: 'draft' }),
      makeCourse({ title: 'Forum Pending Excluded', status: 'pending' }),
      makeCourse({ title: 'Forum Archived Excluded', status: 'archived' }),
    ]);

    const metaRes = await api('/api/discussions/meta');
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.data.coursesAreDemo, false);
    const metaIds = metaRes.data.courses.map((c) => c._id);
    assert.ok(metaIds.includes(String(approved1._id)));
    assert.ok(metaIds.includes(String(approved2._id)));
    assert.equal(metaIds.includes(String(draftCourse._id)), false);
    assert.equal(metaIds.includes(String(pendingCourse._id)), false);
    assert.equal(metaIds.includes(String(archivedCourse._id)), false);

    // Meta contains only needed summary fields (no emails, sections, pricing, or snapshots)
    const serializedMeta = JSON.stringify(metaRes.data.courses);
    assert.equal(serializedMeta.includes('farhan.secret@skillbridge.local'), false);
    assert.equal(serializedMeta.includes('SECRET_FORUM_SHOULD_NOT_SEE'), false);
    assert.equal(metaRes.data.courses[0].sections, undefined);
    assert.equal(metaRes.data.courses[0].price, undefined);

    // Reject unapproved/demo course IDs when creating course threads
    for (const badCourseId of [
      String(draftCourse._id),
      String(pendingCourse._id),
      String(archivedCourse._id),
      '660000000000000000000201',
      'not-an-id',
    ]) {
      const badCreate = await api('/api/discussions/threads', {
        method: 'POST',
        token: learner1Token,
        body: {
          title: 'Invalid course thread',
          body: 'Should reject non-approved course.',
          category: 'course',
          courseId: badCourseId,
        },
      });
      assert.equal(badCreate.status, 400);
    }

    // Create thread on live approved1
    const liveCreate = await api('/api/discussions/threads', {
      method: 'POST',
      token: learner1Token,
      body: {
        title: 'Question about Approved One module',
        body: 'How should I practice unit testing here?',
        category: 'course',
        courseId: String(approved1._id),
      },
    });
    assert.equal(liveCreate.status, 201);
    assert.equal(liveCreate.data.thread.course._id, String(approved1._id));
    assert.equal(liveCreate.data.thread.course.isAvailable, true);
    const liveThreadId = liveCreate.data.thread._id;

    // Historical legacy demo thread (authored by Arif Hasan / learner1Token) can still edit title/body cleanly!
    const editLegacyRes = await api('/api/discussions/threads/660000000000000000001001', {
      method: 'PATCH',
      token: learner1Token,
      body: { title: 'Updated historical demo thread title' },
    });
    assert.equal(editLegacyRes.status, 200);
    assert.equal(editLegacyRes.data.thread._id, '660000000000000000001001');
    assert.equal(editLegacyRes.data.thread.course.isDemo, true);
    assert.equal(editLegacyRes.data.thread.course.isAvailable, false);

    // Move approved1 to pending re-review -> historical thread stays readable & editable without changing courseId
    await Course.findByIdAndUpdate(approved1._id, { $set: { status: 'pending' } });
    const detailPending = await api(`/api/discussions/threads/${liveThreadId}`);
    assert.equal(detailPending.status, 200);
    assert.equal(detailPending.data.thread.course.isAvailable, false);
    assert.equal(detailPending.data.thread.course.unavailableReason, 'pending');

    const editWithoutCourseChange = await api(`/api/discussions/threads/${liveThreadId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { title: 'Edited title while course in review' },
    });
    assert.equal(editWithoutCourseChange.status, 200);

    // Changing course link to an unapproved course fails (400), changing to approved2 succeeds (200)
    const badReassign = await api(`/api/discussions/threads/${liveThreadId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { courseId: String(archivedCourse._id) },
    });
    assert.equal(badReassign.status, 400);

    const goodReassign = await api(`/api/discussions/threads/${liveThreadId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { courseId: String(approved2._id) },
    });
    assert.equal(goodReassign.status, 200);
    assert.equal(goodReassign.data.thread.course._id, String(approved2._id));
    assert.equal(goodReassign.data.thread.course.isAvailable, true);

    // Delete approved2 -> thread still renders with preserved courseTitleSnapshot & unavailableReason: 'removed'
    await Course.findByIdAndDelete(approved2._id);
    const detailRemoved = await api(`/api/discussions/threads/${liveThreadId}`);
    assert.equal(detailRemoved.status, 200);
    assert.equal(detailRemoved.data.thread.course.title, 'Forum Live Approved Two');
    assert.equal(detailRemoved.data.thread.course.isAvailable, false);
    assert.equal(detailRemoved.data.thread.course.unavailableReason, 'removed');

    // Clean up test courses
    await Course.deleteMany({ _id: { $in: [approved1._id, draftCourse._id, pendingCourse._id, archivedCourse._id] } });
  });

  it('rejects unauthenticated writes with 401', async () => {
    const createRes = await api('/api/discussions/threads', {
      method: 'POST',
      body: { title: 'Anon', body: 'Should fail' },
    });
    assert.equal(createRes.status, 401);

    const voteRes = await api('/api/discussions/votes/toggle', {
      method: 'POST',
      body: { targetType: 'thread', targetId: '660000000000000000001001' },
    });
    assert.equal(voteRes.status, 401);
  });

  it('creates skill-tagged threads using shared Skill IDs and rejects invalid skill references', async () => {
    const badSkillRes = await api('/api/discussions/threads', {
      method: 'POST',
      token: learner1Token,
      body: {
        title: 'Invalid Skill Thread',
        body: 'Testing skill validation',
        category: 'skill',
        skillId: 'not-a-real-skill-id',
      },
    });
    assert.equal(badSkillRes.status, 400);

    const createRes = await api('/api/discussions/threads', {
      method: 'POST',
      token: learner1Token,
      body: {
        title: 'How to structure Express integration tests?',
        body: 'Looking for clean patterns for CSE471 SkillBridge.',
        category: 'skill',
        skillId: seededSkillIds[0],
        skillTags: [seededSkillIds[0], seededSkillIds[1]],
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.thread.author.name, 'Arif Hasan (Learner)');
    assert.equal(createRes.data.thread.skill._id, seededSkillIds[0]);
    assert.equal(createRes.data.thread.skillTagDetails.length, 2);
    createdThreadId = createRes.data.thread._id;
  });

  it('supports replies, instructor highlighting, voting, and author-only accepted answers', async () => {
    const l2ReplyRes = await api(`/api/discussions/threads/${createdThreadId}/replies`, {
      method: 'POST',
      token: learner2Token,
      body: { body: 'I usually isolate each module with its own temp folder.' },
    });
    assert.equal(l2ReplyRes.status, 201);
    assert.equal(l2ReplyRes.data.reply.author.isInstructor, false);
    learner2ReplyId = l2ReplyRes.data.reply._id;

    const instReplyRes = await api(`/api/discussions/threads/${createdThreadId}/replies`, {
      method: 'POST',
      token: instructorToken,
      body: { body: 'Mount each Express router in app.js and pass temp store paths via env.' },
    });
    assert.equal(instReplyRes.status, 201);
    assert.equal(instReplyRes.data.reply.author.isInstructor, true);
    instructorReplyId = instReplyRes.data.reply._id;

    // Voting toggle on thread & reply
    const vote1 = await api('/api/discussions/votes/toggle', {
      method: 'POST',
      token: learner2Token,
      body: { targetType: 'thread', targetId: createdThreadId },
    });
    assert.equal(vote1.status, 200);
    assert.equal(vote1.data.upvoted, true);
    assert.equal(vote1.data.upvoteCount, 1);

    const vote2 = await api('/api/discussions/votes/toggle', {
      method: 'POST',
      token: learner2Token,
      body: { targetType: 'thread', targetId: createdThreadId },
    });
    assert.equal(vote2.status, 200);
    assert.equal(vote2.data.upvoted, false);
    assert.equal(vote2.data.upvoteCount, 0);

    // Non-author cannot mark accepted answer (403)
    const nonAuthorAccept = await api(`/api/discussions/threads/${createdThreadId}/accept`, {
      method: 'PATCH',
      token: instructorToken,
      body: { replyId: instructorReplyId },
    });
    assert.equal(nonAuthorAccept.status, 403);

    // Thread author marks instructor reply as accepted
    const authorAccept = await api(`/api/discussions/threads/${createdThreadId}/accept`, {
      method: 'PATCH',
      token: learner1Token,
      body: { replyId: instructorReplyId },
    });
    assert.equal(authorAccept.status, 200);
    assert.equal(authorAccept.data.acceptedReplyId, instructorReplyId);

    // Verify accepted reply is pinned first on detail
    const detailRes = await api(`/api/discussions/threads/${createdThreadId}`, {
      token: learner1Token,
    });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.replies[0]._id, instructorReplyId);
    assert.equal(detailRes.data.replies[0].isAccepted, true);
    assert.equal(detailRes.data.replies[0].author.isInstructor, true);
  });

  it('enforces author-only edit and delete for threads and replies', async () => {
    const nonAuthorEditThread = await api(`/api/discussions/threads/${createdThreadId}`, {
      method: 'PATCH',
      token: learner2Token,
      body: { title: 'Hijacked' },
    });
    assert.equal(nonAuthorEditThread.status, 403);

    const nonAuthorEditReply = await api(`/api/discussions/replies/${instructorReplyId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { body: 'Hijacked reply' },
    });
    assert.equal(nonAuthorEditReply.status, 403);

    const authorEditReply = await api(`/api/discussions/replies/${learner2ReplyId}`, {
      method: 'PATCH',
      token: learner2Token,
      body: { body: 'Updated learner reply.' },
    });
    assert.equal(authorEditReply.status, 200);
    assert.equal(authorEditReply.data.reply.isEdited, true);

    const authorEditThread = await api(`/api/discussions/threads/${createdThreadId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { title: 'Updated Express testing question' },
    });
    assert.equal(authorEditThread.status, 200);
    assert.equal(authorEditThread.data.thread.isEdited, true);

    const nonAuthorDeleteThread = await api(`/api/discussions/threads/${createdThreadId}`, {
      method: 'DELETE',
      token: instructorToken,
    });
    assert.equal(nonAuthorDeleteThread.status, 403);

    const authorDeleteReply = await api(`/api/discussions/replies/${learner2ReplyId}`, {
      method: 'DELETE',
      token: learner2Token,
    });
    assert.equal(authorDeleteReply.status, 200);

    const authorDeleteThread = await api(`/api/discussions/threads/${createdThreadId}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(authorDeleteThread.status, 200);

    const missingDetail = await api(`/api/discussions/threads/${createdThreadId}`);
    assert.equal(missingDetail.status, 404);
  });

  it('disables demo reset endpoint outside local development', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodReset = await api('/api/discussions/dev/reset', {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(prodReset.status, 404);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
