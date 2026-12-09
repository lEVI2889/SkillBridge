const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/User');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const JobPost = require('../models/JobPost');
const Review = require('../models/Review');
const Report = require('../models/Report');
const { getJwtSecret } = require('../middleware/auth');

let mongoServer;
let server;
let baseUrl;
let tempForumDir;
let previousForumStorePath;

function signToken(user) {
  return jwt.sign(
    {
      id: String(user._id),
      role: user.role,
      name: user.name,
      email: user.email,
    },
    getJwtSecret(),
    { expiresIn: '1h' }
  );
}

async function apiFetch(path, { method = 'GET', token, body } = {}) {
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

test.before(async () => {
  previousForumStorePath = process.env.FORUM_STORE_PATH;
  tempForumDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-revrep-forum-'));
  process.env.FORUM_STORE_PATH = path.join(tempForumDir, 'forum-store.json');

  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
  if (previousForumStorePath === undefined) {
    delete process.env.FORUM_STORE_PATH;
  } else {
    process.env.FORUM_STORE_PATH = previousForumStorePath;
  }
  if (tempForumDir) {
    fs.rmSync(tempForumDir, { recursive: true, force: true });
  }
});

test.beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Skill.deleteMany({}),
    Course.deleteMany({}),
    JobPost.deleteMany({}),
    Review.deleteMany({}),
    Report.deleteMany({}),
  ]);
});

test('Reviews: rate courses/instructors/jobs, enforce single owner reply, and block replies on Adzuna jobs', async () => {
  const [instructor, learnerA, learnerB, recruiter, admin] = await User.create([
    { name: 'Dr. Rafiq', email: 'rafiq@test.bd', role: 'instructor' },
    { name: 'Nadia Islam', email: 'nadia@test.bd', role: 'learner' },
    { name: 'Tariq Hasan', email: 'tariq@test.bd', role: 'learner' },
    { name: 'Ayesha Rahman', email: 'ayesha@test.bd', role: 'recruiter' },
    { name: 'Admin User', email: 'admin@test.bd', role: 'admin' },
  ]);

  const skill = await Skill.create({ name: 'Node.js', slug: 'nodejs' });

  const course = await Course.create({
    title: 'Backend Engineering with Node.js',
    description: 'Build production APIs in Node and Express.',
    level: 'intermediate',
    skills: [skill._id],
    instructor: instructor._id,
    instructorName: instructor.name,
    price: 1500,
    isFree: false,
    status: 'approved',
  });

  const futureDeadline = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  const localJob = await JobPost.create({
    title: 'Junior Node.js Developer',
    description: 'Full-time role in Dhaka.',
    jobType: 'full-time',
    location: 'Dhaka',
    salaryMin: 35000,
    salaryMax: 50000,
    deadline: futureDeadline,
    source: 'recruiter',
    recruiter: recruiter._id,
    recruiterName: recruiter.name,
    companyName: 'Dhaka Tech Ltd',
    status: 'open',
  });

  const adzunaJob = await JobPost.create({
    title: 'External Cloud Engineer',
    description: 'Imported from Adzuna.',
    jobType: 'full-time',
    location: 'London',
    deadline: futureDeadline,
    source: 'adzuna',
    recruiter: null,
    externalId: 'adz-998877',
    externalUrl: 'https://www.adzuna.co.uk/jobs/details/998877',
    companyName: 'Global Cloud Co',
    status: 'open',
  });

  const instructorToken = signToken(instructor);
  const learnerAToken = signToken(learnerA);
  const learnerBToken = signToken(learnerB);
  const recruiterToken = signToken(recruiter);
  const adminToken = signToken(admin);

  // 1. Owner cannot review their own course
  const selfReview = await apiFetch(`/api/reviews/course/${course._id}`, {
    method: 'POST',
    token: instructorToken,
    body: { rating: 5, comment: 'My own course is amazing!' },
  });
  assert.equal(selfReview.status, 403);

  // 2. Two learners rate the course -> average rating = 4.5
  const rev1 = await apiFetch(`/api/reviews/course/${course._id}`, {
    method: 'POST',
    token: learnerAToken,
    body: { rating: 5, title: 'Clear explanations', comment: 'Loved the hands-on Express modules.' },
  });
  assert.equal(rev1.status, 201);

  const rev2 = await apiFetch(`/api/reviews/course/${course._id}`, {
    method: 'POST',
    token: learnerBToken,
    body: { rating: 4, title: 'Solid pacing', comment: 'Very practical projects and clean examples.' },
  });
  assert.equal(rev2.status, 201);
  assert.equal(rev2.data.summary.averageRating, 4.5);
  assert.equal(rev2.data.summary.totalReviews, 2);

  // 3. Non-owner cannot reply to a course review
  const badReply = await apiFetch(`/api/reviews/${rev1.data.review._id}/reply`, {
    method: 'POST',
    token: recruiterToken,
    body: { body: 'I am not the instructor.' },
  });
  assert.equal(badReply.status, 403);

  // 4. Course owner replies once -> 201, second reply -> 409 Conflict
  const firstReply = await apiFetch(`/api/reviews/${rev1.data.review._id}/reply`, {
    method: 'POST',
    token: instructorToken,
    body: { body: 'Thank you Nadia! Glad the Express labs helped.' },
  });
  assert.equal(firstReply.status, 201);
  assert.equal(firstReply.data.review.ownerReply.repliedByName, 'Dr. Rafiq');

  const secondReply = await apiFetch(`/api/reviews/${rev1.data.review._id}/reply`, {
    method: 'POST',
    token: instructorToken,
    body: { body: 'Trying to post a second reply.' },
  });
  assert.equal(secondReply.status, 409);

  // 5. Adzuna external job can be reviewed, but nobody (not even recruiter/admin) can post an owner reply
  const adzunaReview = await apiFetch(`/api/reviews/job/${adzunaJob._id}`, {
    method: 'POST',
    token: learnerAToken,
    body: { rating: 4, comment: 'Good external listing with clear requirements.' },
  });
  assert.equal(adzunaReview.status, 201);

  const adzunaReplyAttempt = await apiFetch(
    `/api/reviews/${adzunaReview.data.review._id}/reply`,
    {
      method: 'POST',
      token: recruiterToken,
      body: { body: 'Claiming ownership of external Adzuna job.' },
    }
  );
  assert.equal(adzunaReplyAttempt.status, 403);

  // 6. Local recruiter job allows 1 owner reply from its recruiter
  const localJobReview = await apiFetch(`/api/reviews/job/${localJob._id}`, {
    method: 'POST',
    token: learnerBToken,
    body: { rating: 5, comment: 'Fast interview process and transparent BDT salary.' },
  });
  assert.equal(localJobReview.status, 201);

  // Verify GET /api/reviews/job/:id optionalAuth and stringified ownerId/targetId/isExternal
  const recruiterListView = await apiFetch(`/api/reviews/job/${localJob._id}`, {
    token: recruiterToken,
  });
  assert.equal(recruiterListView.status, 200);
  assert.equal(recruiterListView.data.target.targetId, String(localJob._id));
  assert.equal(recruiterListView.data.target.ownerId, String(recruiter._id));
  assert.equal(recruiterListView.data.target.isExternal, false);
  assert.equal(recruiterListView.data.isTargetOwner, true);
  assert.equal(recruiterListView.data.reviews[0].canReply, true);
  assert.equal(recruiterListView.data.reviews[0].canEdit, false);

  const reviewerListView = await apiFetch(`/api/reviews/job/${localJob._id}`, {
    token: learnerBToken,
  });
  assert.equal(reviewerListView.status, 200);
  assert.equal(reviewerListView.data.isTargetOwner, false);
  assert.equal(reviewerListView.data.reviews[0].canEdit, true);
  assert.equal(reviewerListView.data.reviews[0].canReply, false);

  const adzunaListView = await apiFetch(`/api/reviews/job/${adzunaJob._id}`);
  assert.equal(adzunaListView.status, 200);
  assert.equal(adzunaListView.data.target.targetId, String(adzunaJob._id));
  assert.equal(adzunaListView.data.target.ownerId, null);
  assert.equal(adzunaListView.data.target.isExternal, true);
  assert.equal(adzunaListView.data.isTargetOwner, false);

  const localJobReply = await apiFetch(
    `/api/reviews/${localJobReview.data.review._id}/reply`,
    {
      method: 'POST',
      token: recruiterToken,
      body: { body: 'Thanks Tariq! Wishing you the best in your role.' },
    }
  );
  assert.equal(localJobReply.status, 201);
  assert.ok(adminToken);
});

test('Reports: attach Cloudinary screenshot evidence, group by target, and prioritize severe reports for admins', async () => {
  const [learnerA, learnerB, recruiter, admin] = await User.create([
    { name: 'Nadia Islam', email: 'nadia@test.bd', role: 'learner' },
    { name: 'Tariq Hasan', email: 'tariq@test.bd', role: 'learner' },
    { name: 'Scam Poster', email: 'scam@test.bd', role: 'recruiter' },
    { name: 'Mod Admin', email: 'mod@test.bd', role: 'admin' },
  ]);

  const riskyJob = await JobPost.create({
    title: 'Pay 5000 BDT Fee for Guaranteed Visa Job',
    description: 'Suspicious upfront payment request.',
    jobType: 'full-time',
    location: 'Dhaka',
    salaryMin: 20000,
    salaryMax: 30000,
    deadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    source: 'recruiter',
    recruiter: recruiter._id,
    recruiterName: recruiter.name,
    status: 'open',
  });

  const minorForumThreadId = 'thr_demo_spam_1';

  const learnerAToken = signToken(learnerA);
  const learnerBToken = signToken(learnerB);
  const adminToken = signToken(admin);

  // Report 1 (low severity): single spam report on a forum post
  const rForum = await apiFetch('/api/reports', {
    method: 'POST',
    token: learnerAToken,
    body: {
      targetType: 'forum_post',
      targetId: minorForumThreadId,
      category: 'spam',
      description: 'Promotional link repeated in thread.',
    },
  });
  assert.equal(rForum.status, 201);

  // Report on an actual jsonStore forum thread resolves real title & author snapshot
  const rRealForum = await apiFetch('/api/reports', {
    method: 'POST',
    token: learnerBToken,
    body: {
      targetType: 'forum_post',
      targetId: '660000000000000000001001',
      category: 'other',
      description: 'Checking real forum thread snapshot resolution.',
    },
  });
  assert.equal(rRealForum.status, 201);
  assert.equal(
    rRealForum.data.report.targetSnapshot.title,
    'How should we structure Express routes for modular team projects?'
  );
  assert.equal(rRealForum.data.report.targetSnapshot.authorName, 'Arif Hasan (Learner)');
  assert.equal(rRealForum.data.report.targetSnapshot.subtitle, 'Forum (course)');

  // Reports 2 & 3 (high severity + volume + Cloudinary screenshot evidence) on the same job
  const rJob1 = await apiFetch('/api/reports', {
    method: 'POST',
    token: learnerAToken,
    body: {
      targetType: 'job',
      targetId: String(riskyJob._id),
      category: 'fraud_or_scam',
      description: 'Recruiter asked applicants to send money before interview.',
      evidence: [
        {
          url: 'https://res.cloudinary.com/demo/image/upload/v1/skillbridge/report-evidence/proof1.png',
          publicId: 'skillbridge/report-evidence/proof1',
          format: 'png',
          bytes: 24500,
        },
      ],
    },
  });
  assert.equal(rJob1.status, 201);

  const rJob2 = await apiFetch('/api/reports', {
    method: 'POST',
    token: learnerBToken,
    body: {
      targetType: 'job',
      targetId: String(riskyJob._id),
      category: 'fraud_or_scam',
      description: 'Confirmed advance-fee scam via WhatsApp screenshot.',
    },
  });
  assert.equal(rJob2.status, 201);

  // Admin fetches grouped & prioritized report queue
  const queue = await apiFetch('/api/reports/admin/grouped?status=active', {
    token: adminToken,
  });
  assert.equal(queue.status, 200);
  assert.equal(queue.data.groups.length, 3);

  // Fraudulent job with 2 reports + screenshot evidence MUST rank #1 above single spam report
  const topGroup = queue.data.groups[0];
  assert.equal(topGroup.targetType, 'job');
  assert.equal(topGroup.targetId, String(riskyJob._id));
  assert.equal(topGroup.totalCount, 2);
  assert.equal(topGroup.evidenceCount, 1);
  assert.equal(topGroup.priorityTier, 'critical');

  // Admin resolves the grouped reports in one action
  const resolveRes = await apiFetch(`/api/reports/admin/job/${riskyJob._id}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      status: 'resolved',
      adminNote: 'Verified scam evidence and removed fraudulent listing.',
    },
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.data.modifiedCount, 2);
});