const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const CV = require('../models/CV');
const User = require('../models/User');
const JobPost = require('../models/JobPost');
const Skill = require('../models/Skill');
const HiringPipeline = require('../models/HiringPipeline');
const { seedSkills } = require('../scripts/seedSkills');
const app = require('../app');

let server;
let baseUrl;
let recruiter1Token;
let recruiter1Id;
let recruiter2Token;
let learner1Token;
let learner1Id;
let learner2Token;
let learner2Id;
let reactSkill;
let nodeSkill;
let jobId;

async function apiJson(routePath, { method = 'GET', token, body } = {}) {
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

describe('Module 3 Tier B: Anonymized Candidate Search & Hiring Pipeline', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedSkills();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    const r1 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiter1Token = r1.data.token;
    recruiter1Id = r1.data.user.id;

    const r2 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000002' },
    });
    recruiter2Token = r2.data.token;

    const l1 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000003' },
    });
    learner1Token = l1.data.token;
    learner1Id = l1.data.user.id;

    const l2 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000004' },
    });
    learner2Token = l2.data.token;
    learner2Id = l2.data.user.id;

    reactSkill = await Skill.findOne({ slug: 'react' }).lean();
    nodeSkill = await Skill.findOne({ slug: 'node-js' }).lean();
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  beforeEach(async () => {
    await CV.deleteMany({});
    await User.deleteMany({});
    await JobPost.deleteMany({});
    await HiringPipeline.deleteMany({});

    // Candidate 1: verified React (92%) + Node.js (88%) -> top match
    await User.create({
      _id: learner1Id,
      name: 'Arif Hasan Private',
      email: 'arif.secret@example.com',
      role: 'learner',
      verifiedSkills: [
        { skill: reactSkill._id, assessmentScore: 92 },
        { skill: nodeSkill._id, assessmentScore: 88 },
      ],
    });
    await CV.create({
      userId: learner1Id,
      fileName: 'Arif_Secret_Resume.pdf',
      originalName: 'Arif_Secret_Resume.pdf',
      filePath: '/tmp/arif.pdf',
      storedFileName: '1-arif.pdf',
      fileType: 'pdf',
      extractedText: 'Full stack developer',
      isActive: true,
      targetRole: 'Full Stack Engineer',
      skills: [
        { name: 'React', level: 'Advanced' },
        { name: 'Node.js', level: 'Intermediate' },
      ],
    });

    // Candidate 2: unverified React only (lower match & lower assessment score)
    await User.create({
      _id: learner2Id,
      name: 'Nusrat Jahan Private',
      email: 'nusrat.secret@example.com',
      role: 'learner',
      verifiedSkills: [{ skill: reactSkill._id, assessmentScore: 65 }],
    });
    await CV.create({
      userId: learner2Id,
      fileName: 'Nusrat_CV.pdf',
      originalName: 'Nusrat_CV.pdf',
      filePath: '/tmp/nusrat.pdf',
      storedFileName: '1-nusrat.pdf',
      fileType: 'pdf',
      extractedText: 'Frontend developer',
      isActive: true,
      targetRole: 'Junior Frontend Developer',
      skills: [{ name: 'React', level: 'Beginner' }],
    });

    const job = await JobPost.create({
      recruiter: recruiter1Id,
      recruiterName: 'Abu Musa Rohan',
      companyName: 'Dhaka Tech Labs',
      title: 'Full Stack Engineer',
      description: 'React + Node.js role',
      salaryMin: 40000,
      salaryMax: 70000,
      location: 'Dhaka',
      jobType: 'full-time',
      deadline: new Date(Date.now() + 14 * 86400000),
      requiredSkills: [reactSkill._id, nodeSkill._id],
      status: 'open',
    });
    jobId = job._id;
  });

  it('enforces recruiter/learner roles and anonymizes candidate search & ranking', async () => {
    const unauth = await apiJson('/api/hiring/candidates');
    assert.equal(unauth.status, 401);

    const learnerBlocked = await apiJson('/api/hiring/candidates', { token: learner1Token });
    assert.equal(learnerBlocked.status, 403);

    const search = await apiJson(`/api/hiring/candidates?jobId=${jobId}`, {
      token: recruiter1Token,
    });
    assert.equal(search.status, 200);
    assert.equal(search.data.count, 2);

    // Ranked highest match % first (learner1 has 100%, learner2 has 50%)
    const first = search.data.candidates[0];
    const second = search.data.candidates[1];
    assert.equal(first.candidateId, learner1Id);
    assert.equal(first.matchPercentage, 100);
    assert.equal(second.matchPercentage, 50);

    // Strict anonymization check: no real names, emails, or CV filenames exposed
    const rawJson = JSON.stringify(search.data);
    assert.ok(first.anonymousLabel.startsWith('Candidate #'));
    assert.ok(!rawJson.includes('Arif Hasan Private'));
    assert.ok(!rawJson.includes('arif.secret@example.com'));
    assert.ok(!rawJson.includes('Arif_Secret_Resume.pdf'));

    // Keyword filter cannot probe real names
    const probeByName = await apiJson('/api/hiring/candidates?q=Arif', {
      token: recruiter1Token,
    });
    assert.equal(probeByName.data.count, 0);

    // Filter by verified skill + minimum assessment score
    const filtered = await apiJson(
      `/api/hiring/candidates?verifiedSkillIds=${reactSkill._id}&minAssessmentScore=85`,
      { token: recruiter1Token }
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.count, 1);
    assert.equal(filtered.data.candidates[0].candidateId, learner1Id);
  });

  it('reveals contact details ONLY after candidate accepts invite and enforces consent before recording outcomes', async () => {
    // 1. Shortlist Candidate 1
    const shortlist = await apiJson('/api/hiring/shortlist', {
      method: 'POST',
      token: recruiter1Token,
      body: { candidateId: learner1Id, jobId: String(jobId), matchPercentage: 100 },
    });
    assert.equal(shortlist.status, 201);
    assert.equal(shortlist.data.data.contactRevealed, false);
    assert.equal(shortlist.data.data.contactDetails, null);
    const pipelineId = shortlist.data.data._id;

    // 2. Send interview invite (still hidden)
    const invite = await apiJson(`/api/hiring/pipeline/${pipelineId}/invite`, {
      method: 'POST',
      token: recruiter1Token,
      body: {
        inviteMessage: 'Would you like to interview for Full Stack Engineer?',
        interviewScheduledAt: new Date(Date.now() + 3 * 86400000).toISOString(),
      },
    });
    assert.equal(invite.status, 200);
    assert.equal(invite.data.data.stage, 'invited');
    assert.equal(invite.data.data.candidateResponse, 'pending');
    assert.equal(invite.data.data.contactRevealed, false);
    assert.equal(invite.data.data.contactDetails, null);

    // 3. Cannot record interviewed/hired before candidate accepts
    const prematureOutcome = await apiJson(`/api/hiring/pipeline/${pipelineId}/outcome`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: { outcome: 'interviewed' },
    });
    assert.equal(prematureOutcome.status, 400);

    // 4. Learner 2 cannot respond to Learner 1's invite
    const wrongLearner = await apiJson(`/api/hiring/my-invites/${pipelineId}/respond`, {
      method: 'PATCH',
      token: learner2Token,
      body: { decision: 'accepted' },
    });
    assert.equal(wrongLearner.status, 403);

    // 5. Learner 1 views invite & accepts
    const myInvites = await apiJson('/api/hiring/my-invites', { token: learner1Token });
    assert.equal(myInvites.status, 200);
    assert.equal(myInvites.data.count, 1);

    const accept = await apiJson(`/api/hiring/my-invites/${pipelineId}/respond`, {
      method: 'PATCH',
      token: learner1Token,
      body: { decision: 'accepted' },
    });
    assert.equal(accept.status, 200);

    // 6. Recruiter 1 now sees contact details; Recruiter 2 still sees NOTHING in search
    const pipelineAfterAccept = await apiJson('/api/hiring/pipeline', {
      token: recruiter1Token,
    });
    assert.equal(pipelineAfterAccept.data.pipeline[0].contactRevealed, true);
    assert.equal(pipelineAfterAccept.data.pipeline[0].contactDetails.name, 'Arif Hasan Private');
    assert.equal(pipelineAfterAccept.data.pipeline[0].contactDetails.email, 'arif.secret@example.com');

    const recruiter2Search = await apiJson('/api/hiring/candidates', {
      token: recruiter2Token,
    });
    const rawR2 = JSON.stringify(recruiter2Search.data);
    assert.ok(!rawR2.includes('Arif Hasan Private'));
    assert.ok(!rawR2.includes('arif.secret@example.com'));

    // 7. Record interviewed & hired outcomes
    const interviewed = await apiJson(`/api/hiring/pipeline/${pipelineId}/outcome`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: { outcome: 'interviewed', outcomeNotes: 'Strong React system knowledge' },
    });
    assert.equal(interviewed.status, 200);
    assert.equal(interviewed.data.data.stage, 'interviewed');

    const hired = await apiJson(`/api/hiring/pipeline/${pipelineId}/outcome`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: { outcome: 'hired', outcomeNotes: 'Offer accepted' },
    });
    assert.equal(hired.status, 200);
    assert.equal(hired.data.data.stage, 'hired');
  });
});
