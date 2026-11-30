const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const app = require('../app');

let server;
let baseUrl;
let recruiter1Token;
let recruiter2Token;
let learnerToken;
let seededSkillIds = [];
let createdJobId;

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

describe('Recruiter Job Posts API', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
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

    const r1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiter1Token = r1.data.token;

    const r2 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000002' },
    });
    recruiter2Token = r2.data.token;

    const l1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000003' },
    });
    learnerToken = l1.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await api('/api/jobs/mine');
    assert.equal(res.status, 401);

    const createRes = await api('/api/jobs', {
      method: 'POST',
      body: { title: 'Test' },
    });
    assert.equal(createRes.status, 401);
  });

  it('rejects non-recruiter (learner) requests with 403', async () => {
    const res = await api('/api/jobs/mine', { token: learnerToken });
    assert.equal(res.status, 403);

    const createRes = await api('/api/jobs', {
      method: 'POST',
      token: learnerToken,
      body: {
        title: 'Backend Engineer',
        description: 'Build APIs',
        salaryMin: 40000,
        salaryMax: 70000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: futureDateISO(10),
        requiredSkills: [seededSkillIds[0]],
      },
    });
    assert.equal(createRes.status, 403);
  });

  it('rejects invalid salary ranges', async () => {
    const res = await api('/api/jobs', {
      method: 'POST',
      token: recruiter1Token,
      body: {
        title: 'Frontend Developer',
        description: 'React & Tailwind',
        salaryMin: 80000,
        salaryMax: 50000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: futureDateISO(10),
        requiredSkills: [seededSkillIds[0]],
      },
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.errors.salaryMax);
  });

  it('rejects past or invalid deadlines', async () => {
    const res = await api('/api/jobs', {
      method: 'POST',
      token: recruiter1Token,
      body: {
        title: 'Frontend Developer',
        description: 'React & Tailwind',
        salaryMin: 40000,
        salaryMax: 70000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: new Date(Date.now() - 86400000).toISOString(),
        requiredSkills: [seededSkillIds[0]],
      },
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.errors.deadline);
  });

  it('rejects unknown skill IDs', async () => {
    const unknownId = new mongoose.Types.ObjectId().toString();
    const res = await api('/api/jobs', {
      method: 'POST',
      token: recruiter1Token,
      body: {
        title: 'Frontend Developer',
        description: 'React & Tailwind',
        salaryMin: 40000,
        salaryMax: 70000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: futureDateISO(10),
        requiredSkills: [unknownId],
      },
    });
    assert.equal(res.status, 400);
    assert.ok(res.data.errors.skills);
  });

  it('creates, edits, closes, and reopens a recruiter job post', async () => {
    const createRes = await api('/api/jobs', {
      method: 'POST',
      token: recruiter1Token,
      body: {
        title: 'Junior MERN Stack Developer',
        description: 'Build SkillBridge modules in React and Node.js.',
        salaryMin: 45000,
        salaryMax: 75000,
        location: 'Dhaka (Hybrid)',
        jobType: 'full-time',
        deadline: futureDateISO(20),
        requiredSkills: [seededSkillIds[0], seededSkillIds[1]],
        niceToHaveSkills: [seededSkillIds[2]],
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.job.status, 'open');
    assert.equal(createRes.data.job.currency, 'BDT');
    assert.equal(createRes.data.job.requiredSkills.length, 2);
    assert.equal(createRes.data.job.niceToHaveSkills.length, 1);
    createdJobId = createRes.data.job._id;

    const editRes = await api(`/api/jobs/${createdJobId}`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: {
        title: 'MERN Stack Developer (Updated)',
        salaryMax: 85000,
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.job.title, 'MERN Stack Developer (Updated)');
    assert.equal(editRes.data.job.salaryMax, 85000);

    const closeRes = await api(`/api/jobs/${createdJobId}/close`, {
      method: 'PATCH',
      token: recruiter1Token,
    });
    assert.equal(closeRes.status, 200);
    assert.equal(closeRes.data.job.status, 'closed');

    const reopenRes = await api(`/api/jobs/${createdJobId}/reopen`, {
      method: 'PATCH',
      token: recruiter1Token,
    });
    assert.equal(reopenRes.status, 200);
    assert.equal(reopenRes.data.job.status, 'open');
  });

  it('blocks another recruiter from editing, closing, reopening, or deleting the post (403)', async () => {
    const editOther = await api(`/api/jobs/${createdJobId}`, {
      method: 'PATCH',
      token: recruiter2Token,
      body: { title: 'Hijacked' },
    });
    assert.equal(editOther.status, 403);

    const closeOther = await api(`/api/jobs/${createdJobId}/close`, {
      method: 'PATCH',
      token: recruiter2Token,
    });
    assert.equal(closeOther.status, 403);

    const reopenOther = await api(`/api/jobs/${createdJobId}/reopen`, {
      method: 'PATCH',
      token: recruiter2Token,
    });
    assert.equal(reopenOther.status, 403);

    const deleteOther = await api(`/api/jobs/${createdJobId}`, {
      method: 'DELETE',
      token: recruiter2Token,
    });
    assert.equal(deleteOther.status, 403);
  });

  it('rejects non-numeric and blank-coerced salary inputs while allowing valid zero', async () => {
    const invalidValues = [null, true, false, '', '   ', [], [50000], {}];

    for (const badVal of invalidValues) {
      const res = await api('/api/jobs', {
        method: 'POST',
        token: recruiter1Token,
        body: {
          title: 'Salary Type Check',
          description: 'Testing strict salary validation.',
          salaryMin: badVal,
          salaryMax: 50000,
          location: 'Dhaka',
          jobType: 'internship',
          deadline: futureDateISO(10),
          requiredSkills: [seededSkillIds[0]],
        },
      });
      assert.equal(res.status, 400, `Expected 400 for salaryMin=${JSON.stringify(badVal)}`);
      assert.ok(res.data.errors.salaryMin);
    }

    const zeroSalaryRes = await api('/api/jobs', {
      method: 'POST',
      token: recruiter1Token,
      body: {
        title: 'Unpaid Research Intern',
        description: 'Zero salary should be accepted.',
        salaryMin: 0,
        salaryMax: 0,
        location: 'Remote',
        jobType: 'internship',
        deadline: futureDateISO(10),
        requiredSkills: [seededSkillIds[0]],
      },
    });
    assert.equal(zeroSalaryRes.status, 201);
    assert.equal(zeroSalaryRes.data.job.salaryMin, 0);
    assert.equal(zeroSalaryRes.data.job.salaryMax, 0);

    await api(`/api/jobs/${zeroSalaryRes.data.job._id}`, {
      method: 'DELETE',
      token: recruiter1Token,
    });
  });

  it('enforces salary order and required-skill precedence on partial PATCH', async () => {
    const badOrderPatch = await api(`/api/jobs/${createdJobId}`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: { salaryMin: 120000 },
    });
    assert.equal(badOrderPatch.status, 400);
    assert.ok(badOrderPatch.data.errors.salaryMax);

    const overlapPatch = await api(`/api/jobs/${createdJobId}`, {
      method: 'PATCH',
      token: recruiter1Token,
      body: {
        niceToHaveSkills: [seededSkillIds[0], seededSkillIds[3]],
      },
    });
    assert.equal(overlapPatch.status, 200);
    const niceIds = overlapPatch.data.job.niceToHaveSkills.map((s) => String(s._id));
    assert.equal(niceIds.includes(seededSkillIds[0]), false);
    assert.equal(niceIds.includes(seededSkillIds[3]), true);
  });

  it('allows the owning recruiter to delete their post', async () => {
    const delRes = await api(`/api/jobs/${createdJobId}`, {
      method: 'DELETE',
      token: recruiter1Token,
    });
    assert.equal(delRes.status, 200);

    const getRes = await api(`/api/jobs/${createdJobId}`);
    assert.equal(getRes.status, 404);
  });

  it('disables dev-login when NODE_ENV=production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await api('/api/auth/dev-login', {
        method: 'POST',
        body: { personaId: '640000000000000000000001' },
      });
      assert.equal(res.status, 404);
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
