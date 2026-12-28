const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const Skill = require('../models/Skill');
const MockInterview = require('../models/MockInterview');
const { seedSkills } = require('../scripts/seedSkills');
const {
  computeMissingSkills,
  deriveReadinessLevel,
  generateInterviewQuestions,
  evaluateInterviewAnswers,
} = require('../services/mockInterviewService');
const { createMockInterviewHandlers } = require('../controllers/mockInterviewController');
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

function createMockRes() {
  const state = { statusCode: 200, body: null };
  return {
    state,
    status(code) {
      state.statusCode = code;
      return this;
    },
    json(payload) {
      state.body = payload;
      return this;
    },
  };
}

describe('Module 3: AI Mock Interview Coach', () => {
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
    await MockInterview.deleteMany({});

    const reactSkill = await Skill.findOne({ slug: 'react' }).lean();
    const dockerSkill = await Skill.findOne({ slug: 'docker' }).lean();

    const cv = await CV.create({
      userId: learner1Id,
      fileName: 'Frontend CV v1',
      originalName: 'naim_cv.pdf',
      filePath: '/tmp/naim_cv.pdf',
      storedFileName: '1-naim_cv.pdf',
      fileType: 'pdf',
      fileSize: 2048,
      extractedText: 'Built React dashboards and REST APIs using Node.js and MongoDB.',
      extractionStatus: 'extracted',
      isActive: true,
      targetRole: 'Junior Frontend Developer',
      skills: [{ name: 'React', level: 'Intermediate' }],
      version: 1,
    });
    cv1Id = String(cv._id);

    const job = await JobPost.create({
      recruiter: recruiterId,
      recruiterName: 'Abu Musa Rohan',
      companyName: 'Dhaka Tech Labs',
      title: 'Junior Full-Stack Engineer',
      description: 'Build scalable web apps using React and containerized deployments with Docker.',
      salaryMin: 35000,
      salaryMax: 55000,
      location: 'Dhaka',
      jobType: 'full-time',
      deadline: new Date(Date.now() + 30 * 86400000),
      requiredSkills: [reactSkill?._id, dockerSkill?._id].filter(Boolean),
      status: 'open',
    });
    jobId = String(job._id);
  });

  it('blocks unauthenticated requests (401) and non-learner roles (403)', async () => {
    const unauth = await apiJson('/api/mock-interviews');
    assert.equal(unauth.status, 401);

    const recBlocked = await apiJson('/api/mock-interviews', { token: recruiterToken });
    assert.equal(recBlocked.status, 403);

    const recStartBlocked = await apiJson('/api/mock-interviews/start', {
      method: 'POST',
      token: recruiterToken,
      body: { jobId, difficulty: 'junior', language: 'en' },
    });
    assert.equal(recStartBlocked.status, 403);
  });

  it('validates difficulty, language, active CV presence, and invalid IDs', async () => {
    const badDifficulty = await apiJson('/api/mock-interviews/start', {
      method: 'POST',
      token: learner1Token,
      body: { jobId, difficulty: 'impossible', language: 'en' },
    });
    assert.equal(badDifficulty.status, 400);

    const badLang = await apiJson('/api/mock-interviews/start', {
      method: 'POST',
      token: learner1Token,
      body: { jobId, difficulty: 'junior', language: 'fr' },
    });
    assert.equal(badLang.status, 400);

    const noActiveCv = await apiJson('/api/mock-interviews/start', {
      method: 'POST',
      token: learner2Token,
      body: { jobId, difficulty: 'junior', language: 'en' },
    });
    assert.equal(noActiveCv.status, 400);

    const badJobId = await apiJson('/api/mock-interviews/start', {
      method: 'POST',
      token: learner1Token,
      body: { jobId: 'not-an-object-id', difficulty: 'junior', language: 'en' },
    });
    assert.equal(badJobId.status, 400);
  });

  it('runs full injected start -> draft -> submit -> stats -> delete lifecycle with owner isolation', async () => {
    let callCount = 0;
    const handlers = createMockInterviewHandlers({
      generateFn: async ({ cv, job, difficulty, language }) => {
        callCount += 1;
        return {
          questions: [
            {
              questionNumber: 1,
              category: 'project',
              focusSkill: 'React',
              questionText: `Explain a ${job?.title || cv.targetRole} React project.`,
              userAnswer: '',
              score: null,
              feedback: '',
              strengths: [],
              improvements: [],
              modelAnswer: '',
            },
            {
              questionNumber: 2,
              category: 'skill-gap',
              focusSkill: 'Docker',
              questionText: 'How would you containerize a Node.js app using Docker?',
              userAnswer: '',
              score: null,
              feedback: '',
              strengths: [],
              improvements: [],
              modelAnswer: '',
            },
          ],
          missingSkillsTested: ['Docker'],
          modelUsed: `mock-${difficulty}-${language}`,
        };
      },
      evaluateFn: async ({ questions }) => {
        const isFirstRun = callCount === 1;
        const overallScore = isFirstRun ? 65 : 85;
        return {
          overallScore,
          overallSummary: isFirstRun ? 'Solid foundation.' : 'Great improvement!',
          readinessLevel: deriveReadinessLevel(overallScore),
          evaluations: questions.map((q) => ({
            questionNumber: q.questionNumber,
            score: q.userAnswer.trim() ? (isFirstRun ? 7 : 9) : 0,
            feedback: q.userAnswer.trim() ? 'Clear answer.' : 'Blank answer.',
            strengths: q.userAnswer.trim() ? ['Good structure'] : [],
            improvements: ['Add metrics'],
            modelAnswer: 'Use STAR format and concrete numbers.',
          })),
          modelUsed: 'mock-grader',
        };
      },
    });

    // 1. Start session #1
    const startRes1 = createMockRes();
    await handlers.startMockInterview(
      {
        user: { id: learner1Id, role: 'learner' },
        body: { jobId, cvId: cv1Id, difficulty: 'junior', language: 'en' },
      },
      startRes1,
      (err) => {
        throw err;
      }
    );
    assert.equal(startRes1.state.statusCode, 201);
    const session1Id = String(startRes1.state.body.data._id);
    assert.equal(startRes1.state.body.data.status, 'in_progress');
    assert.deepEqual(startRes1.state.body.data.missingSkillsTested, ['Docker']);

    // 2. Reject empty submit (all answers blank)
    const blankSubmit = createMockRes();
    await handlers.submitMockInterview(
      { user: { id: learner1Id }, params: { id: session1Id }, body: { answers: [] } },
      blankSubmit,
      (err) => {
        throw err;
      }
    );
    assert.equal(blankSubmit.state.statusCode, 400);

    // 3. Save draft answer
    const draftRes = createMockRes();
    await handlers.saveDraftAnswers(
      {
        user: { id: learner1Id },
        params: { id: session1Id },
        body: {
          answers: [{ questionNumber: 1, userAnswer: 'I built a dashboard with React hooks.' }],
        },
      },
      draftRes,
      (err) => {
        throw err;
      }
    );
    assert.equal(draftRes.state.statusCode, 200);
    assert.equal(
      draftRes.state.body.data.questions[0].userAnswer,
      'I built a dashboard with React hooks.'
    );

    // 4. Cross-learner isolation via real HTTP routes
    const l2Id = '640000000000000000000004';
    const otherGet = await apiJson(`/api/mock-interviews/${session1Id}`, { token: learner2Token });
    assert.equal(otherGet.status, 403);
    const otherDraft = await apiJson(`/api/mock-interviews/${session1Id}/draft`, {
      method: 'PATCH',
      token: learner2Token,
      body: { answers: [{ questionNumber: 1, userAnswer: 'Hijacked' }] },
    });
    assert.equal(otherDraft.status, 403);
    const otherSubmit = await apiJson(`/api/mock-interviews/${session1Id}/submit`, {
      method: 'POST',
      token: learner2Token,
      body: { answers: [{ questionNumber: 1, userAnswer: 'Hijacked' }] },
    });
    assert.equal(otherSubmit.status, 403);
    const otherDelete = await apiJson(`/api/mock-interviews/${session1Id}`, {
      method: 'DELETE',
      token: learner2Token,
    });
    assert.equal(otherDelete.status, 403);
    assert.notEqual(learner1Id, l2Id);

    // 5. Submit session #1 for grading
    const submitRes1 = createMockRes();
    await handlers.submitMockInterview(
      { user: { id: learner1Id }, params: { id: session1Id }, body: {} },
      submitRes1,
      (err) => {
        throw err;
      }
    );
    assert.equal(submitRes1.state.statusCode, 200);
    assert.equal(submitRes1.state.body.data.status, 'completed');
    assert.equal(submitRes1.state.body.data.overallScore, 65);
    assert.equal(submitRes1.state.body.data.readinessLevel, 'almost_ready');
    assert.equal(submitRes1.state.body.data.questions[1].score, 0);

    // 6. Double submit rejected
    const doubleSubmit = createMockRes();
    await handlers.submitMockInterview(
      { user: { id: learner1Id }, params: { id: session1Id }, body: {} },
      doubleSubmit,
      (err) => {
        throw err;
      }
    );
    assert.equal(doubleSubmit.state.statusCode, 400);

    // 7. Start & submit session #2 to check trend delta (+20)
    const startRes2 = createMockRes();
    await handlers.startMockInterview(
      {
        user: { id: learner1Id, role: 'learner' },
        body: { targetRole: 'Frontend Engineer', difficulty: 'mid', language: 'bn' },
      },
      startRes2,
      (err) => {
        throw err;
      }
    );
    const session2Id = String(startRes2.state.body.data._id);
    const submitRes2 = createMockRes();
    await handlers.submitMockInterview(
      {
        user: { id: learner1Id },
        params: { id: session2Id },
        body: {
          answers: [
            { questionNumber: 1, userAnswer: 'State lifting and custom hooks.' },
            { questionNumber: 2, userAnswer: 'Dockerfile + multi-stage builds.' },
          ],
        },
      },
      submitRes2,
      (err) => {
        throw err;
      }
    );
    assert.equal(submitRes2.state.body.data.overallScore, 85);
    assert.equal(submitRes2.state.body.data.readinessLevel, 'interview_ready');

    // 8. List & verify stats + trend delta
    const listRes = await apiJson('/api/mock-interviews', { token: learner1Token });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.count, 2);
    assert.equal(listRes.data.stats.completedSessions, 2);
    assert.equal(listRes.data.stats.averageScore, 75);
    assert.equal(listRes.data.stats.highestScore, 85);
    assert.equal(listRes.data.stats.latestDelta, 20);

    // 9. Delete session #1
    const delRes = await apiJson(`/api/mock-interviews/${session1Id}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(delRes.status, 200);
    const afterDel = await apiJson(`/api/mock-interviews/${session1Id}`, { token: learner1Token });
    assert.equal(afterDel.status, 404);
  });

  it('computes missing skills, normalizes AI JSON, forces blank answers to 0, and maps errors safely', async () => {
    const missing = computeMissingSkills(
      {
        skills: [{ name: 'React' }],
        extractedText: 'Worked with Node.js and Express.',
      },
      {
        requiredSkills: [{ name: 'React' }, { name: 'Node.js' }, { name: 'Docker' }, { name: 'Redis' }],
      }
    );
    assert.deepEqual(missing, ['Docker', 'Redis']);

    const prevKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'gsk_test_secret_123';

    try {
      const gen = await generateInterviewQuestions(
        {
          cv: { fileName: 'CV', extractedText: 'React experience', skills: [{ name: 'React' }] },
          job: { title: 'Frontend Dev', requiredSkills: [{ name: 'React' }, { name: 'Docker' }] },
          difficulty: 'junior',
          language: 'bn',
          questionCount: 2,
        },
        {
          httpPost: async () => ({
            data: {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      questions: [
                        { questionNumber: 9, category: 'UNKNOWN', focusSkill: 'React', questionText: 'React hooks কী?' },
                        { questionNumber: 10, category: 'skill-gap', focusSkill: 'Docker', questionText: 'Docker কী?' },
                      ],
                    }),
                  },
                },
              ],
            },
          }),
        }
      );
      assert.equal(gen.questions.length, 2);
      assert.equal(gen.questions[0].questionNumber, 1);
      assert.equal(gen.questions[0].category, 'technical');
      assert.deepEqual(gen.missingSkillsTested, ['Docker']);

      const evaluated = await evaluateInterviewAnswers(
        {
          jobTitle: 'Frontend Dev',
          difficulty: 'junior',
          language: 'en',
          questions: [
            { questionNumber: 1, category: 'technical', questionText: 'Q1?', userAnswer: 'Good answer' },
            { questionNumber: 2, category: 'skill-gap', questionText: 'Q2?', userAnswer: '   ' },
          ],
        },
        {
          httpPost: async () => ({
            data: {
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      overallScore: 'not-a-number',
                      overallSummary: 'Keep practicing.',
                      evaluations: [
                        { questionNumber: 1, score: 15, feedback: 'Great', strengths: ['Clear'], improvements: [], modelAnswer: 'Ideal' },
                        { questionNumber: 2, score: 9, feedback: 'Should be zero', strengths: [], improvements: ['Answer it'], modelAnswer: 'Ideal 2' },
                      ],
                    }),
                  },
                },
              ],
            },
          }),
        }
      );
      assert.equal(evaluated.evaluations[0].score, 10);
      assert.equal(evaluated.evaluations[1].score, 0);
      assert.equal(evaluated.overallScore, 50);
      assert.equal(evaluated.readinessLevel, 'almost_ready');

      await assert.rejects(
        () =>
          generateInterviewQuestions(
            { cv: { extractedText: 'CV' } },
            {
              httpPost: async () => {
                const err = new Error('fail');
                err.response = { status: 401, data: { error: { message: 'Bad key' } } };
                throw err;
              },
            }
          ),
        (err) => err.status === 502 && err.expose === true && /401/.test(err.message)
      );

      await assert.rejects(
        () =>
          generateInterviewQuestions(
            { cv: { extractedText: 'CV' } },
            {
              httpPost: async () => {
                const err = new Error('fail');
                err.response = {
                  status: 429,
                  data: { error: { code: 'credit_balance_exhausted', message: 'No credits' } },
                };
                throw err;
              },
            }
          ),
        (err) => err.status === 502 && err.expose === true && /credits/i.test(err.message)
      );

      await assert.rejects(
        () =>
          generateInterviewQuestions(
            { cv: { extractedText: 'CV' } },
            {
              httpPost: async () => {
                const err = new Error('fail');
                err.response = {
                  status: 500,
                  data: { error: { message: 'Rejected key gsk_abc123 and sk-xyz789' } },
                };
                throw err;
              },
            }
          ),
        (err) =>
          err.status === 502 &&
          err.expose === true &&
          !err.message.includes('gsk_abc123') &&
          !err.message.includes('sk-xyz789') &&
          err.message.includes('[redacted]')
      );

      await assert.rejects(
        () =>
          generateInterviewQuestions(
            { cv: { extractedText: 'CV' } },
            {
              httpPost: async () => ({
                data: { choices: [{ message: { content: 'not valid json {{{' } }] },
              }),
            }
          ),
        (err) => err.status === 502 && err.expose === true && /malformed JSON/i.test(err.message)
      );
    } finally {
      if (prevKey === undefined) {
        delete process.env.OPENAI_API_KEY;
      } else {
        process.env.OPENAI_API_KEY = prevKey;
      }
    }
  });
});
