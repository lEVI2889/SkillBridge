const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const TailoredDocument = require('../models/TailoredDocument');
const Skill = require('../models/Skill');
const { seedSkills } = require('../scripts/seedSkills');
const { generateTailoredApplication } = require('../services/tailorGenerator');
const { createTailorHandlers } = require('../controllers/tailorController');
const app = require('../app');

let server;
let baseUrl;
let learner1Token;
let learner1Id;
let learner2Token;
let recruiterToken;
let recruiterId;
let cv1Id;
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

describe('Module 3 Tier A: Job-Tailored CV Summary, Bullets, Cover Letter & PDF Export', () => {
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

    const rec = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiterToken = rec.data.token;
    recruiterId = rec.data.user.id;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  beforeEach(async () => {
    await CV.deleteMany({});
    await JobPost.deleteMany({});
    await TailoredDocument.deleteMany({});

    const reactSkill = await Skill.findOne({ slug: 'react' }).lean();
    const cv = await CV.create({
      userId: learner1Id,
      fileName: 'Frontend CV v1',
      originalName: 'naim_cv.pdf',
      filePath: '/tmp/naim_cv.pdf',
      storedFileName: '1-naim_cv.pdf',
      fileType: 'pdf',
      fileSize: 2048,
      extractedText: 'Built React and Node.js apps for BRACU CSE471 projects.',
      extractionStatus: 'extracted',
      isActive: true,
      targetRole: 'Junior Frontend Developer',
      skills: [{ name: 'React', level: 'Intermediate' }],
      version: 1,
    });
    cv1Id = cv._id;

    const job = await JobPost.create({
      recruiter: recruiterId,
      recruiterName: 'Abu Musa Rohan',
      companyName: 'Dhaka Tech Labs',
      title: 'Junior React Engineer',
      description: 'Build accessible React interfaces and REST integrations.',
      salaryMin: 35000,
      salaryMax: 55000,
      location: 'Dhaka',
      jobType: 'full-time',
      deadline: new Date(Date.now() + 14 * 86400000),
      requiredSkills: reactSkill ? [reactSkill._id] : [],
      status: 'open',
    });
    jobId = job._id;
  });

  it('enforces learner auth & role guard on /api/tailor endpoints', async () => {
    const unauth = await apiJson('/api/tailor');
    assert.equal(unauth.status, 401);

    const recBlocked = await apiJson('/api/tailor', { token: recruiterToken });
    assert.equal(recBlocked.status, 403);

    const emptyList = await apiJson('/api/tailor', { token: learner1Token });
    assert.equal(emptyList.status, 200);
    assert.equal(emptyList.data.count, 0);
  });

  it('requires OPENAI_API_KEY and parses tailored JSON output in EN and BN', async () => {
    const prevKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const cv = await CV.findById(cv1Id).lean();
    const job = await JobPost.findById(jobId).populate('requiredSkills', 'name').lean();

    await assert.rejects(
      () => generateTailoredApplication({ cv, job, tone: 'professional', language: 'en' }),
      (err) => err.status === 503 && err.expose === true
    );

    process.env.OPENAI_API_KEY = 'test-key';
    const result = await generateTailoredApplication(
      { cv, job, tone: 'concise', language: 'bn' },
      {
        httpPost: async (_url, body) => {
          assert.ok(body.messages[0].content.includes('Bangla'));
          assert.ok(body.messages[1].content.includes('Junior React Engineer'));
          return {
            data: {
              model: 'gpt-4o-mini',
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      tailoredSummary: 'ঢাকা টেক ল্যাবসের জুনিয়র React ইঞ্জিনিয়ার পদের জন্য উপযুক্ত ফ্রন্টএন্ড ডেভেলপার।',
                      rewrittenBullets: [
                        {
                          originalBullet: 'Built React and Node.js apps for BRACU CSE471 projects.',
                          rewrittenBullet: 'Engineered responsive React UI components backed by Express REST APIs.',
                          impactNote: 'Highlights direct React production readiness.',
                        },
                      ],
                      coverLetter: 'প্রিয় নিয়োগকারী দল,\nআমি Junior React Engineer পদের জন্য আবেদন করছি।',
                    }),
                  },
                },
              ],
            },
          };
        },
      }
    );

    assert.equal(result.language, 'bn');
    assert.equal(result.tone, 'concise');
    assert.equal(result.rewrittenBullets.length, 1);
    assert.ok(result.coverLetter.includes('Junior React Engineer'));

    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  });

  it('supports generate -> save -> list -> edit -> cross-learner isolation -> PDF export -> delete', async () => {
    const handlers = createTailorHandlers({
      generateFn: async ({ tone, language }) => ({
        tailoredSummary: 'Results-driven Junior React Engineer experienced in React & Express.',
        rewrittenBullets: [
          {
            originalBullet: 'Built React apps',
            rewrittenBullet: 'Delivered accessible React 19 UI workflows with TailwindCSS.',
            impactNote: 'Matches required React skill.',
          },
        ],
        coverLetter: 'Dear Dhaka Tech Labs Hiring Team,\nI am excited to apply for Junior React Engineer.',
        tone,
        language,
        modelUsed: 'gpt-4o-mini',
      }),
    });

    const invoke = async (handler, { userId, body = {}, params = {} }) => {
      const req = { user: { id: userId, role: 'learner' }, body, params };
      let statusCode = 200;
      let payload = null;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(data) {
          payload = data;
          return this;
        },
      };
      await handler(req, res, (err) => {
        if (err) throw err;
      });
      return { status: statusCode, data: payload };
    };

    // 1. Generate and persist
    const gen = await invoke(handlers.generateDocument, {
      userId: learner1Id,
      body: { jobId: String(jobId), tone: 'professional', language: 'en' },
    });
    assert.equal(gen.status, 201);
    const docId = String(gen.data.data._id);

    // 2. List & get via HTTP
    const listRes = await apiJson('/api/tailor', { token: learner1Token });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.count, 1);

    // 3. Edit saved document via HTTP
    const editRes = await apiJson(`/api/tailor/${docId}`, {
      method: 'PUT',
      token: learner1Token,
      body: {
        title: 'Custom Junior React Application',
        tailoredSummary: 'Updated tailored summary for Dhaka Tech Labs.',
        coverLetter: 'Updated cover letter paragraph.',
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.data.title, 'Custom Junior React Application');

    // 4. Cross-learner isolation (learner 2 gets 403)
    const forbidden = await apiJson(`/api/tailor/${docId}`, { token: learner2Token });
    assert.equal(forbidden.status, 403);

    // 5. Export valid PDF via HTTP
    const pdfRes = await fetch(`${baseUrl}/api/tailor/${docId}/pdf`, {
      headers: { Authorization: `Bearer ${learner1Token}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBytes.subarray(0, 5).toString('utf8') === '%PDF-');

    // 6. Delete document
    const delRes = await apiJson(`/api/tailor/${docId}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(delRes.status, 200);

    const afterDel = await apiJson('/api/tailor', { token: learner1Token });
    assert.equal(afterDel.data.count, 0);
  });
});
