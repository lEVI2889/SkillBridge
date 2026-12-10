const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const User = require('../models/User');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const SavedJob = require('../models/SavedJob');
const {
  computeJobMatch,
  resolveLearnerSkills,
  isRemoteJob,
} = require('../services/jobMatcher');
const app = require('../app');

let server;
let baseUrl;
let recruiterToken;
let learner1Token;
let learner2Token;
let skillsBySlug = {};

const LEARNER_1_ID = '640000000000000000000003';
const LEARNER_2_ID = '640000000000000000000004';

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function futureDateISO(daysAhead = 14) {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

describe('Module 3 Tier A #2: Job Match %, Filters & Saved Jobs', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedSkills();

    const allSkills = await Skill.find().lean();
    for (const s of allSkills) {
      skillsBySlug[s.slug] = s;
    }

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const r1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiterToken = r1.data.token;

    const l1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: LEARNER_1_ID },
    });
    learner1Token = l1.data.token;

    const l2 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: LEARNER_2_ID },
    });
    learner2Token = l2.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  describe('Pure jobMatcher unit behavior', () => {
    it('weights verified skills (100%) strictly higher than unverified CV skills (70%)', () => {
      const react = skillsBySlug['react'];
      const node = skillsBySlug['node-js'];
      const docker = skillsBySlug['docker'];

      const job = {
        requiredSkills: [react, node],
        niceToHaveSkills: [docker],
      };

      const cvOnlyProfile = {
        cvSkillIds: new Set([String(react._id), String(node._id)]),
        verifiedSkillIds: new Set(),
      };
      const verifiedProfile = {
        cvSkillIds: new Set([String(node._id)]),
        verifiedSkillIds: new Set([String(react._id), String(node._id)]),
      };

      const cvOnlyMatch = computeJobMatch(job, cvOnlyProfile);
      const verifiedMatch = computeJobMatch(job, verifiedProfile);

      // Total weight = 2 + 2 + 1 = 5.
      // cvOnly: (2*0.7 + 2*0.7) / 5 = 2.8 / 5 = 56%
      // verified: (2*1.0 + 2*1.0) / 5 = 4.0 / 5 = 80%
      assert.equal(cvOnlyMatch.percentage, 56);
      assert.equal(verifiedMatch.percentage, 80);
      assert.ok(verifiedMatch.percentage > cvOnlyMatch.percentage);
      assert.equal(verifiedMatch.verifiedMatchCount, 2);
      assert.equal(cvOnlyMatch.verifiedMatchCount, 0);
      assert.equal(verifiedMatch.missingSkills.length, 1);
      assert.equal(verifiedMatch.missingSkills[0].slug, 'docker');
    });

    it('weights required skills (2.0) higher than nice-to-have skills (1.0)', () => {
      const react = skillsBySlug['react'];
      const docker = skillsBySlug['docker'];

      const job = {
        requiredSkills: [react],
        niceToHaveSkills: [docker],
      };

      const hasRequiredOnly = computeJobMatch(job, {
        cvSkillIds: new Set(),
        verifiedSkillIds: new Set([String(react._id)]),
      });
      const hasNiceOnly = computeJobMatch(job, {
        cvSkillIds: new Set(),
        verifiedSkillIds: new Set([String(docker._id)]),
      });

      assert.equal(hasRequiredOnly.percentage, 67);
      assert.equal(hasNiceOnly.percentage, 33);
      assert.ok(hasRequiredOnly.percentage > hasNiceOnly.percentage);
    });

    it('returns hasSkillTags: false and 0% when a job has no skills tagged', () => {
      const result = computeJobMatch(
        { requiredSkills: [], niceToHaveSkills: [] },
        { cvSkillIds: new Set([String(skillsBySlug['react']._id)]), verifiedSkillIds: new Set() }
      );
      assert.equal(result.hasSkillTags, false);
      assert.equal(result.percentage, 0);
      assert.deepEqual(result.matchedSkills, []);
      assert.deepEqual(result.missingSkills, []);
    });

    it('classifies remote jobs by jobType or location text', () => {
      assert.equal(isRemoteJob({ jobType: 'remote', location: 'Dhaka' }), true);
      assert.equal(isRemoteJob({ jobType: 'full-time', location: 'Remote - BD' }), true);
      assert.equal(isRemoteJob({ jobType: 'full-time', location: 'Dhaka, Bangladesh' }), false);
    });
  });

  describe('API integration: Match %, Filters, and Saved Jobs', () => {
    let fullMatchJobId;
    let partialRemoteJobId;
    let adzunaJobId;
    let deletableJobId;

    before(async () => {
      const js = skillsBySlug['javascript'];
      const react = skillsBySlug['react'];
      const node = skillsBySlug['node-js'];
      const docker = skillsBySlug['docker'];
      const python = skillsBySlug['python'];

      // Learner 1 has an active CV with aliases ("js", "NodeJS") and 1 verified skill (React)
      await CV.create({
        userId: LEARNER_1_ID,
        fileName: 'Arif_Fullstack_CV.pdf',
        originalName: 'Arif_Fullstack_CV.pdf',
        filePath: '/tmp/arif.pdf',
        storedFileName: 'arif.pdf',
        fileType: 'pdf',
        isActive: true,
        skills: [
          { name: 'js', level: 'Advanced' },
          { name: 'NodeJS', level: 'Intermediate' },
        ],
      });

      await User.create({
        _id: LEARNER_1_ID,
        name: 'Arif Hasan (Learner)',
        email: 'arif.learner@skillbridge.local',
        role: 'learner',
        verifiedSkills: [
          {
            skill: react._id,
            assessmentScore: 92,
          },
        ],
      });

      // Learner 2 has CV with Python only (no User document yet)
      await CV.create({
        userId: LEARNER_2_ID,
        fileName: 'Nusrat_Python_CV.pdf',
        originalName: 'Nusrat_Python_CV.pdf',
        filePath: '/tmp/nusrat.pdf',
        storedFileName: 'nusrat.pdf',
        fileType: 'pdf',
        isActive: true,
        skills: [{ name: 'Python', level: 'Intermediate' }],
      });

      const job1Res = await api('/api/jobs', {
        method: 'POST',
        token: recruiterToken,
        body: {
          title: 'Frontend React Specialist',
          description: 'Build modern React apps in Dhaka',
          salaryMin: 60000,
          salaryMax: 90000,
          location: 'Dhaka',
          jobType: 'full-time',
          deadline: futureDateISO(20),
          requiredSkills: [react._id, js._id],
          niceToHaveSkills: [],
        },
      });
      assert.equal(job1Res.status, 201);
      fullMatchJobId = job1Res.data.job._id;

      const job2Res = await api('/api/jobs', {
        method: 'POST',
        token: recruiterToken,
        body: {
          title: 'Remote Backend Engineer',
          description: 'Node.js and Docker microservices',
          salaryMin: 100000,
          salaryMax: 150000,
          location: 'Remote (Bangladesh)',
          jobType: 'remote',
          deadline: futureDateISO(20),
          requiredSkills: [node._id, docker._id],
          niceToHaveSkills: [python._id],
        },
      });
      assert.equal(job2Res.status, 201);
      partialRemoteJobId = job2Res.data.job._id;

      const job3Res = await api('/api/jobs', {
        method: 'POST',
        token: recruiterToken,
        body: {
          title: 'Temporary QA Role',
          description: 'Short contract to test delete cascade',
          salaryMin: 25000,
          salaryMax: 35000,
          location: 'Chattogram',
          jobType: 'contract',
          deadline: futureDateISO(10),
          requiredSkills: [js._id],
        },
      });
      assert.equal(job3Res.status, 201);
      deletableJobId = job3Res.data.job._id;

      const adzunaJob = await JobPost.create({
        source: 'adzuna',
        externalId: 'adz-match-1',
        externalMarket: 'gb',
        marketLabel: 'United Kingdom (gb)',
        externalUrl: 'https://www.adzuna.co.uk/jobs/details/1',
        companyName: 'London Tech',
        title: 'Python Data Developer',
        description: 'Python analytics role in London',
        location: 'London, UK',
        salaryMin: 50000,
        salaryMax: 70000,
        currency: 'GBP',
        status: 'open',
        deadline: null,
        requiredSkills: [python._id],
      });
      adzunaJobId = String(adzunaJob._id);
    });

    it('resolves aliases and verifiedSkills in resolveLearnerSkills', async () => {
      const profile1 = await resolveLearnerSkills(LEARNER_1_ID);
      assert.equal(profile1.activeCvName, 'Arif_Fullstack_CV.pdf');
      assert.equal(profile1.cvSkillCount, 2); // js + NodeJS
      assert.equal(profile1.verifiedSkillCount, 1); // React
      assert.equal(profile1.totalMappedSkillCount, 3);

      const profile2 = await resolveLearnerSkills(LEARNER_2_ID);
      assert.equal(profile2.cvSkillCount, 1);
      assert.equal(profile2.verifiedSkillCount, 0);
    });

    it('keeps unauthenticated GET /api/jobs backwards-compatible without match payload', async () => {
      const res = await api('/api/jobs?status=open');
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.data.jobs));
      assert.equal(res.data.learnerSkillSummary, undefined);
      assert.equal(res.data.jobs[0].match, undefined);
    });

    it('returns weighted Match % sorted best-match-first for authenticated learners', async () => {
      const res = await api('/api/jobs?status=open&sort=match', { token: learner1Token });
      assert.equal(res.status, 200);
      assert.equal(res.data.learnerSkillSummary.verifiedSkillCount, 1);
      assert.equal(res.data.learnerSkillSummary.cvSkillCount, 2);

      const jobs = res.data.jobs;
      assert.ok(jobs.length >= 4);

      const reactJob = jobs.find((j) => j._id === fullMatchJobId);
      const remoteJob = jobs.find((j) => j._id === partialRemoteJobId);
      const pythonJob = jobs.find((j) => j._id === adzunaJobId);

      // reactJob: React verified (2*1.0) + JS CV (2*0.7) = 3.4 / 4 = 85%
      assert.equal(reactJob.match.percentage, 85);
      assert.equal(reactJob.match.verifiedMatchCount, 1);
      assert.equal(reactJob.match.missingSkills.length, 0);

      // remoteJob: NodeJS CV (2*0.7) / (2+2+1) = 1.4 / 5 = 28%
      assert.equal(remoteJob.match.percentage, 28);
      assert.equal(remoteJob.match.missingSkills.length, 2);

      // pythonJob: 0%
      assert.equal(pythonJob.match.percentage, 0);

      // Sorted descending by match percentage
      assert.ok(jobs[0].match.percentage >= jobs[1].match.percentage);
      assert.equal(jobs[0]._id, fullMatchJobId);
    });

    it('filters by keyword, location, workMode (remote/onsite), jobType, salary, and minMatch', async () => {
      // Keyword matching skill name ("Docker")
      const qRes = await api('/api/jobs?q=Docker', { token: learner1Token });
      assert.equal(qRes.status, 200);
      assert.equal(qRes.data.jobs.length, 1);
      assert.equal(qRes.data.jobs[0]._id, partialRemoteJobId);

      // workMode=remote
      const remoteRes = await api('/api/jobs?workMode=remote', { token: learner1Token });
      assert.equal(remoteRes.status, 200);
      assert.ok(remoteRes.data.jobs.every((j) => isRemoteJob(j)));
      assert.ok(remoteRes.data.jobs.some((j) => j._id === partialRemoteJobId));

      // workMode=onsite
      const onsiteRes = await api('/api/jobs?workMode=onsite', { token: learner1Token });
      assert.equal(onsiteRes.status, 200);
      assert.ok(onsiteRes.data.jobs.every((j) => !isRemoteJob(j)));

      // location
      const locRes = await api('/api/jobs?location=London');
      assert.equal(locRes.status, 200);
      assert.equal(locRes.data.jobs.length, 1);
      assert.equal(locRes.data.jobs[0]._id, adzunaJobId);

      // jobType
      const typeRes = await api('/api/jobs?jobType=full-time');
      assert.equal(typeRes.status, 200);
      assert.ok(typeRes.data.jobs.every((j) => j.jobType === 'full-time'));

      // Salary range overlap
      const salRes = await api('/api/jobs?minSalary=95000');
      assert.equal(salRes.status, 200);
      assert.equal(salRes.data.jobs.length, 1);
      assert.equal(salRes.data.jobs[0]._id, partialRemoteJobId);

      // minMatch
      const minMatchRes = await api('/api/jobs?minMatch=50', { token: learner1Token });
      assert.equal(minMatchRes.status, 200);
      assert.ok(minMatchRes.data.jobs.every((j) => j.match.percentage >= 50));
      assert.ok(minMatchRes.data.jobs.some((j) => j._id === fullMatchJobId));
      assert.ok(!minMatchRes.data.jobs.some((j) => j._id === partialRemoteJobId));

      // sort=salary
      const salSortRes = await api('/api/jobs?sort=salary', { token: learner1Token });
      assert.equal(salSortRes.status, 200);
      assert.equal(salSortRes.data.jobs[0]._id, partialRemoteJobId);
    });

    it('enforces learner auth on saved jobs and supports idempotent save/list/unsave + delete cleanup', async () => {
      // Unauthenticated -> 401
      const unauthGet = await api('/api/jobs/saved');
      assert.equal(unauthGet.status, 401);
      const unauthSave = await api(`/api/jobs/${fullMatchJobId}/save`, { method: 'POST' });
      assert.equal(unauthSave.status, 401);

      // Recruiter -> 403
      const recSave = await api(`/api/jobs/${fullMatchJobId}/save`, {
        method: 'POST',
        token: recruiterToken,
      });
      assert.equal(recSave.status, 403);

      // Nonexistent job -> 404
      const missingId = new mongoose.Types.ObjectId();
      const missingRes = await api(`/api/jobs/${missingId}/save`, {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(missingRes.status, 404);

      // Invalid ID -> 400
      const badIdRes = await api('/api/jobs/not-an-id/save', {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(badIdRes.status, 400);

      // Save idempotently
      const save1 = await api(`/api/jobs/${fullMatchJobId}/save`, {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(save1.status, 200);
      assert.equal(save1.data.saved, true);

      const save1Again = await api(`/api/jobs/${fullMatchJobId}/save`, {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(save1Again.status, 200);

      const save2 = await api(`/api/jobs/${deletableJobId}/save`, {
        method: 'POST',
        token: learner1Token,
      });
      assert.equal(save2.status, 200);

      // List saved jobs
      const savedList = await api('/api/jobs/saved', { token: learner1Token });
      assert.equal(savedList.status, 200);
      assert.equal(savedList.data.savedCount, 2);
      assert.equal(savedList.data.jobs.length, 2);
      assert.ok(savedList.data.jobs.every((j) => j.isSaved === true));

      // savedOnly=true filter
      const savedOnlyRes = await api('/api/jobs?savedOnly=true', { token: learner1Token });
      assert.equal(savedOnlyRes.status, 200);
      assert.equal(savedOnlyRes.data.jobs.length, 2);

      // Unsave one
      const unsaveRes = await api(`/api/jobs/${fullMatchJobId}/save`, {
        method: 'DELETE',
        token: learner1Token,
      });
      assert.equal(unsaveRes.status, 200);
      assert.equal(unsaveRes.data.saved, false);

      // Deleting the other job cleans up SavedJob documents
      const delJobRes = await api(`/api/jobs/${deletableJobId}`, {
        method: 'DELETE',
        token: recruiterToken,
      });
      assert.equal(delJobRes.status, 200);

      const remainingSaved = await SavedJob.countDocuments({ job: deletableJobId });
      assert.equal(remainingSaved, 0);

      const finalSavedList = await api('/api/jobs/saved', { token: learner1Token });
      assert.equal(finalSavedList.status, 200);
      assert.equal(finalSavedList.data.jobs.length, 0);
    });
  });
});
