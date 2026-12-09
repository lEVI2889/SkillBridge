const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const CV = require('../models/CV');
const CVAnalysis = require('../models/CVAnalysis');
const Skill = require('../models/Skill');
const User = require('../models/User');
const { seedSkills } = require('../scripts/seedSkills');
const { analyzeCVWithOpenAI } = require('../services/cvAnalyzer');
const {
  createCVAnalysisHandlers,
  serializeAnalysisReport,
} = require('../controllers/cvAnalysisController');
const app = require('../app');

let server;
let baseUrl;
let learner1Token;
let learner1Id;
let learner2Token;
let learner2Id;
let recruiterToken;
let cv1Id;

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

describe('Module 2: AI CV Analysis, Bangla/English Feedback, Quota & Skill Links', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    process.env.FREE_MONTHLY_CV_SCANS = '3';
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
    learner2Id = l2.data.user.id;

    const rec = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiterToken = rec.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  beforeEach(async () => {
    await CV.deleteMany({});
    await CVAnalysis.deleteMany({});
    await User.deleteMany({});

    const cv = await CV.create({
      userId: learner1Id,
      fileName: 'Frontend CV v1',
      originalName: 'naim_cv.pdf',
      filePath: '/tmp/naim_cv.pdf',
      storedFileName: '1-naim_cv.pdf',
      fileType: 'pdf',
      fileSize: 2048,
      extractedText: 'Naim Ahmed Rafi\nBuilt React web app for CSE471.\nSkills: JavaScript, React',
      extractionStatus: 'extracted',
      isActive: true,
      targetRole: 'Junior Frontend Developer',
      skills: [{ name: 'React', level: 'Intermediate' }],
      version: 1,
    });
    cv1Id = cv._id;
  });

  it('requires authenticated learner role for quota and analysis endpoints', async () => {
    const unauth = await apiJson('/api/cv-analysis/quota');
    assert.equal(unauth.status, 401);

    const wrongRole = await apiJson('/api/cv-analysis/quota', { token: recruiterToken });
    assert.equal(wrongRole.status, 403);

    const ok = await apiJson('/api/cv-analysis/quota', { token: learner1Token });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.quota.plan, 'free');
    assert.equal(ok.data.quota.monthlyLimit, 3);
    assert.equal(ok.data.quota.remaining, 3);
  });

  it('requires OPENAI_API_KEY and normalizes OpenAI English/Bangla output + skill links', async () => {
    const prevKey = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    const cv = await CV.findById(cv1Id).lean();
    await assert.rejects(
      () => analyzeCVWithOpenAI({ cv, language: 'en' }),
      (err) => err.status === 503 && err.expose === true
    );

    const missingKeyHttp = await apiJson('/api/cv-analysis/analyze', {
      method: 'POST',
      token: learner1Token,
      body: { language: 'en' },
    });
    assert.equal(missingKeyHttp.status, 503);
    assert.ok(missingKeyHttp.data.message.includes('OPENAI_API_KEY'));

    process.env.OPENAI_API_KEY = 'test-key';
    await assert.rejects(
      () =>
        analyzeCVWithOpenAI(
          { cv, language: 'en' },
          {
            httpPost: async () => {
              const e = new Error('Request failed with status code 429');
              e.response = {
                status: 429,
                data: {
                  error: {
                    code: 'credit_balance_exhausted',
                    type: 'insufficient_quota',
                    message: 'You have no credits remaining.',
                  },
                },
              };
              throw e;
            },
          }
        ),
      (err) =>
        err.status === 502 &&
        err.expose === true &&
        /credits|billing/i.test(err.message)
    );
    const mockHttpPost = async (_url, body) => {
      assert.ok(body.messages[0].content.includes('Bangla'));
      return {
        data: {
          model: 'gpt-4o-mini',
          choices: [
            {
              message: {
                content: JSON.stringify({
                  overallScore: 81,
                  breakdown: {
                    formatting: 85,
                    clarity: 80,
                    impact: 72,
                    skills: 84,
                    atsFriendliness: 84,
                  },
                  summary: 'সিভিটি ভালোভাবে সাজানো হয়েছে, তবে পরিমাণগত ফলাফল যোগ করা দরকার।',
                  suggestions: [
                    {
                      lineNumber: 2,
                      originalLine: 'Built React web app for CSE471.',
                      issue: 'কোনো মেট্রিক বা ফলাফল উল্লেখ নেই।',
                      recommendation: 'কাজের প্রভাব সংখ্যায় লিখুন।',
                      suggestedRewrite: 'Built a React + Express app improving load speed by 35%.',
                      severity: 'high',
                    },
                  ],
                  suggestedSkills: [
                    { name: 'TypeScript', reason: 'ফ্রন্টএন্ড কোডের মান বাড়াতে সহায়ক।' },
                    { name: 'Docker', reason: 'ডিপ্লয়মেন্ট কাজের জন্য চাহিদাসম্পন্ন।' },
                  ],
                }),
              },
            },
          ],
        },
      };
    };

    const result = await analyzeCVWithOpenAI(
      { cv, language: 'bn' },
      { httpPost: mockHttpPost }
    );

    assert.equal(result.language, 'bn');
    assert.equal(result.overallScore, 81);
    assert.equal(result.breakdown.atsFriendliness, 84);
    assert.equal(result.suggestions.length, 1);
    assert.equal(result.suggestedSkills[0].slug, 'typescript');
    assert.ok(result.suggestedSkills[0].skillId);

    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  });

  it('enforces Free monthly scan cap + basic suggestion gating, and unlocks unlimited/detailed for Premium', async () => {
    const sampleAnalysisResult = {
      language: 'en',
      overallScore: 76,
      breakdown: { formatting: 80, clarity: 78, impact: 68, skills: 75, atsFriendliness: 79 },
      summary: 'Solid structure; quantify bullet outcomes.',
      suggestions: [
        { lineNumber: 1, originalLine: 'L1', issue: 'I1', recommendation: 'R1', suggestedRewrite: 'RW1', severity: 'high' },
        { lineNumber: 2, originalLine: 'L2', issue: 'I2', recommendation: 'R2', suggestedRewrite: 'RW2', severity: 'medium' },
        { lineNumber: 3, originalLine: 'L3', issue: 'I3', recommendation: 'R3', suggestedRewrite: 'RW3', severity: 'medium' },
        { lineNumber: 4, originalLine: 'L4', issue: 'I4', recommendation: 'R4', suggestedRewrite: 'RW4', severity: 'low' },
      ],
      suggestedSkills: [{ name: 'TypeScript', slug: 'typescript', skillId: null, category: 'Frontend', reason: 'Strong demand' }],
      modelUsed: 'gpt-4o-mini',
    };

    const handlers = createCVAnalysisHandlers({
      analyzeFn: async ({ language }) => ({ ...sampleAnalysisResult, language }),
    });

    const invokeHandler = async (handler, { userId, body = {}, params = {}, query = {} }) => {
      const req = { user: { id: userId, role: 'learner' }, body, params, query };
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

    // Free user: 3 scans allowed, preview capped at 3 suggestions without suggestedRewrite
    for (let i = 1; i <= 3; i += 1) {
      const r = await invokeHandler(handlers.analyzeActiveCV, {
        userId: learner1Id,
        body: { language: 'en' },
      });
      assert.equal(r.status, 201);
      assert.equal(r.data.data.detailedSuggestionsLocked, true);
      assert.equal(r.data.data.suggestions.length, 3);
      assert.equal(r.data.data.lockedSuggestionsCount, 1);
      assert.equal(r.data.data.suggestions[0].suggestedRewrite, '');
      assert.equal(r.data.quota.remaining, 3 - i);
    }

    // 4th scan blocked on Free plan
    const blocked = await invokeHandler(handlers.analyzeActiveCV, {
      userId: learner1Id,
      body: { language: 'en' },
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'SCAN_LIMIT_REACHED');

    // Upgrade learner1 to active Premium subscription
    await User.create({
      _id: learner1Id,
      name: 'Arif Hasan (Learner)',
      email: 'arif.learner@skillbridge.local',
      role: 'learner',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: new Date(Date.now() + 7 * 86400000),
    });

    // Bump CV version to v2 and run 4th scan as Premium user
    await CV.findByIdAndUpdate(cv1Id, { version: 2 });
    const premiumScan = await invokeHandler(handlers.analyzeActiveCV, {
      userId: learner1Id,
      body: { language: 'bn' },
    });
    assert.equal(premiumScan.status, 201);
    assert.equal(premiumScan.data.quota.isPremium, true);
    assert.equal(premiumScan.data.quota.remaining, null);
    assert.equal(premiumScan.data.data.detailedSuggestionsLocked, false);
    assert.equal(premiumScan.data.data.suggestions.length, 4);
    assert.equal(premiumScan.data.data.suggestions[0].suggestedRewrite, 'RW1');

    // History tracks across v1 and v2
    const hist = await apiJson('/api/cv-analysis/history', { token: learner1Token });
    assert.equal(hist.status, 200);
    assert.equal(hist.data.count, 4);
    assert.equal(hist.data.data[0].cvVersion, 2);

    // Ownership isolation: learner2 cannot read learner1's analysis
    const forbidden = await apiJson(`/api/cv-analysis/${premiumScan.data.data._id}`, {
      token: learner2Token,
    });
    assert.equal(forbidden.status, 403);
  });

  it('serves Skill Page metadata via GET /api/skills/:slug', async () => {
    const reactSkill = await apiJson('/api/skills/react');
    assert.equal(reactSkill.status, 200);
    assert.equal(reactSkill.data.skill.name, 'React');

    const missing = await apiJson('/api/skills/non-existent-skill-xyz');
    assert.equal(missing.status, 404);
  });
});
