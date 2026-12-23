const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const { getJwtSecret } = require('../middleware/auth');
const User = require('../models/User');
const Skill = require('../models/Skill');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const Certificate = require('../models/Certificate');

function signToken(user) {
  return jwt.sign(
    { id: String(user._id), role: user.role, name: user.name, email: user.email },
    getJwtSecret(),
    { expiresIn: '1h' }
  );
}

describe('Tier A Item #3: Learning, Timed Assessments, Certificates & Verified Skills', () => {
  let mongoServer;
  let server;
  let baseUrl;
  let instructor;
  let otherInstructor;
  let learner;
  let skillReact;
  let skillNode;
  let course;
  let lesson1Id;
  let lesson2Id;

  async function apiFetch(path, { method = 'GET', token, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/pdf')
      ? Buffer.from(await res.arrayBuffer())
      : await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, data };
  }

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Skill.deleteMany({}),
      Course.deleteMany({}),
      Enrollment.deleteMany({}),
      LessonProgress.deleteMany({}),
      Assessment.deleteMany({}),
      AssessmentAttempt.deleteMany({}),
      Certificate.deleteMany({}),
    ]);

    [instructor, otherInstructor, learner] = await User.create([
      { name: 'Ada Instructor', email: 'ada@skillbridge.test', role: 'instructor' },
      { name: 'Other Instructor', email: 'other@skillbridge.test', role: 'instructor' },
      { name: 'Rahim Learner', email: 'rahim@skillbridge.test', role: 'learner' },
    ]);

    [skillReact, skillNode] = await Skill.create([
      { name: 'React', category: 'Frontend' },
      { name: 'Node.js', category: 'Backend' },
    ]);

    course = await Course.create({
      title: 'Fullstack Web Essentials',
      description: 'Learn React and Node.js end to end.',
      level: 'intermediate',
      skills: [skillReact._id, skillNode._id],
      instructor: instructor._id,
      instructorName: instructor.name,
      price: 0,
      isFree: true,
      status: 'approved',
      approvedAt: new Date(),
      publishedAt: new Date(),
      sections: [
        {
          title: 'Getting Started',
          order: 0,
          lessons: [
            { title: 'Intro to React', type: 'text', textContent: 'React basics', order: 0 },
            { title: 'Intro to Node', type: 'text', textContent: 'Node basics', order: 1 },
          ],
        },
      ],
    });

    lesson1Id = String(course.sections[0].lessons[0]._id);
    lesson2Id = String(course.sections[0].lessons[1]._id);

    await Enrollment.create({
      learner: learner._id,
      course: course._id,
      status: 'active',
    });
  });

  it('tracks lesson completion, notes, and syncs progressPercent onto Enrollment', async () => {
    const token = signToken(learner);

    const complete1 = await apiFetch(`/api/learning/courses/${course._id}/lessons/${lesson1Id}`, {
      method: 'PUT',
      token,
      body: { completed: true, lastPositionSeconds: 95 },
    });
    assert.equal(complete1.status, 200);
    assert.equal(complete1.data.progressPercent, 50);

    const addNote = await apiFetch(
      `/api/learning/courses/${course._id}/lessons/${lesson1Id}/notes`,
      {
        method: 'POST',
        token,
        body: { text: 'Remember useEffect cleanup.', timestampSeconds: 42 },
      }
    );
    assert.equal(addNote.status, 201);
    const noteId = addNote.data.note._id;

    const editNote = await apiFetch(
      `/api/learning/courses/${course._id}/lessons/${lesson1Id}/notes/${noteId}`,
      {
        method: 'PUT',
        token,
        body: { text: 'Updated cleanup note.' },
      }
    );
    assert.equal(editNote.status, 200);
    assert.equal(editNote.data.note.text, 'Updated cleanup note.');

    const state = await apiFetch(`/api/learning/courses/${course._id}`, { token });
    assert.equal(state.status, 200);
    assert.equal(state.data.progressPercent, 50);
    assert.equal(state.data.progressByLessonId[lesson1Id].notes.length, 1);

    const delNote = await apiFetch(
      `/api/learning/courses/${course._id}/lessons/${lesson1Id}/notes/${noteId}`,
      { method: 'DELETE', token }
    );
    assert.equal(delNote.status, 200);
    assert.equal(delNote.data.notes.length, 0);

    const enrollment = await Enrollment.findOne({ learner: learner._id, course: course._id });
    assert.equal(enrollment.progressPercent, 50);
  });

  it('enforces owner management, 100% progress gate, no answer leak, and timer expiry', async () => {
    const instToken = signToken(instructor);
    const otherToken = signToken(otherInstructor);
    const learnerToken = signToken(learner);

    const quizPayload = {
      title: 'Final Assessment',
      durationMinutes: 10,
      passScorePercent: 50,
      isPublished: true,
      questions: [
        {
          prompt: 'Which hook manages local state in React?',
          options: ['useState', 'useSql', 'useRoute'],
          correctIndex: 0,
          explanation: 'useState stores component-local state.',
        },
        {
          prompt: 'Which runtime executes Node.js?',
          options: ['JVM', 'V8', 'CPython'],
          correctIndex: 1,
          explanation: 'Node.js runs on Chrome V8.',
        },
      ],
    };

    const denied = await apiFetch(`/api/assessments/course/${course._id}/manage`, {
      method: 'PUT',
      token: otherToken,
      body: quizPayload,
    });
    assert.equal(denied.status, 403);

    const saved = await apiFetch(`/api/assessments/course/${course._id}/manage`, {
      method: 'PUT',
      token: instToken,
      body: quizPayload,
    });
    assert.equal(saved.status, 200);

    // Blocked before 100% completion
    const blockedStart = await apiFetch(`/api/assessments/course/${course._id}/start`, {
      method: 'POST',
      token: learnerToken,
    });
    assert.equal(blockedStart.status, 403);

    // Complete both lessons
    await apiFetch(`/api/learning/courses/${course._id}/lessons/${lesson1Id}`, {
      method: 'PUT',
      token: learnerToken,
      body: { completed: true },
    });
    await apiFetch(`/api/learning/courses/${course._id}/lessons/${lesson2Id}`, {
      method: 'PUT',
      token: learnerToken,
      body: { completed: true },
    });

    const started = await apiFetch(`/api/assessments/course/${course._id}/start`, {
      method: 'POST',
      token: learnerToken,
    });
    assert.equal(started.status, 201);
    assert.equal(started.data.assessment.questions[0].correctIndex, undefined);
    assert.equal(started.data.assessment.questions[0].explanation, undefined);

    // Calling start again resumes the exact same attempt
    const resumed = await apiFetch(`/api/assessments/course/${course._id}/start`, {
      method: 'POST',
      token: learnerToken,
    });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.data.resumed, true);
    assert.equal(resumed.data.attempt._id, started.data.attempt._id);

    // Force timer expiry past grace buffer
    await AssessmentAttempt.findByIdAndUpdate(started.data.attempt._id, {
      expiresAt: new Date(Date.now() - 60 * 1000),
    });

    const expiredSubmit = await apiFetch(
      `/api/assessments/attempts/${started.data.attempt._id}/submit`,
      { method: 'POST', token: learnerToken, body: { answers: [] } }
    );
    assert.equal(expiredSubmit.status, 409);
    assert.equal(expiredSubmit.data.attempt.status, 'expired');
  });

  it('issues certificate, verifies skills idempotently, serves PDF, and guards public profile privacy', async () => {
    const instToken = signToken(instructor);
    const learnerToken = signToken(learner);

    const saved = await apiFetch(`/api/assessments/course/${course._id}/manage`, {
      method: 'PUT',
      token: instToken,
      body: {
        title: 'Final Assessment',
        durationMinutes: 10,
        passScorePercent: 50,
        isPublished: true,
        questions: [
          {
            prompt: 'Which hook manages state?',
            options: ['useState', 'useCSS'],
            correctIndex: 0,
            explanation: 'useState manages state.',
          },
          {
            prompt: 'What runs Node.js?',
            options: ['Ruby', 'V8'],
            correctIndex: 1,
            explanation: 'V8 executes JavaScript.',
          },
        ],
      },
    });
    const [q1, q2] = saved.data.assessment.questions;

    await apiFetch(`/api/learning/courses/${course._id}/lessons/${lesson1Id}`, {
      method: 'PUT',
      token: learnerToken,
      body: { completed: true },
    });
    await apiFetch(`/api/learning/courses/${course._id}/lessons/${lesson2Id}`, {
      method: 'PUT',
      token: learnerToken,
      body: { completed: true },
    });

    // Attempt 1: score 50% (pass)
    const start1 = await apiFetch(`/api/assessments/course/${course._id}/start`, {
      method: 'POST',
      token: learnerToken,
    });
    const sub1 = await apiFetch(`/api/assessments/attempts/${start1.data.attempt._id}/submit`, {
      method: 'POST',
      token: learnerToken,
      body: {
        answers: [
          { questionId: q1._id, selectedIndex: 0 },
          { questionId: q2._id, selectedIndex: 0 },
        ],
      },
    });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.data.passed, true);
    assert.equal(sub1.data.scorePercent, 50);
    assert.ok(sub1.data.certificate?.certificateCode);
    const certCode = sub1.data.certificate.certificateCode;

    // Attempt 2: score 100% — upgrades score without duplicating certificate or verifiedSkills
    const start2 = await apiFetch(`/api/assessments/course/${course._id}/start`, {
      method: 'POST',
      token: learnerToken,
    });
    const sub2 = await apiFetch(`/api/assessments/attempts/${start2.data.attempt._id}/submit`, {
      method: 'POST',
      token: learnerToken,
      body: {
        answers: [
          { questionId: q1._id, selectedIndex: 0 },
          { questionId: q2._id, selectedIndex: 1 },
        ],
      },
    });
    assert.equal(sub2.data.scorePercent, 100);
    assert.equal(sub2.data.certificate.certificateCode, certCode);

    assert.equal(await Certificate.countDocuments({ learner: learner._id }), 1);
    const updatedUser = await User.findById(learner._id);
    assert.equal(updatedUser.verifiedSkills.length, 2);
    assert.ok(updatedUser.verifiedSkills.every((s) => s.scorePercent === 100));

    const enrollment = await Enrollment.findOne({ learner: learner._id, course: course._id });
    assert.equal(enrollment.status, 'completed');
    assert.equal(enrollment.progressPercent, 100);

    // Public verification works without token & omits email
    const verify = await apiFetch(`/api/certificates/${certCode.toLowerCase()}/verify`);
    assert.equal(verify.status, 200);
    assert.equal(verify.data.valid, true);
    assert.equal(verify.data.certificate.learnerEmail, undefined);
    assert.equal(verify.data.certificate.learnerPublicSlug, null);

    // Public PDF download returns real PDF bytes
    const pdfRes = await apiFetch(`/api/certificates/${certCode}/pdf`);
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /application\/pdf/);
    assert.equal(pdfRes.data.slice(0, 5).toString('utf8'), '%PDF-');

    // Profile is private until opted in
    const privateRes = await apiFetch(`/api/profiles/${updatedUser.publicSlug}`);
    assert.equal(privateRes.status, 404);

    const enabled = await apiFetch('/api/profiles/me', {
      method: 'PUT',
      token: learnerToken,
      body: {
        isProfilePublic: true,
        publicSlug: 'rahim-dev',
        headline: 'Fullstack Learner',
      },
    });
    assert.equal(enabled.status, 200);

    const publicRes = await apiFetch('/api/profiles/rahim-dev');
    assert.equal(publicRes.status, 200);
    assert.equal(publicRes.data.profile.headline, 'Fullstack Learner');
    assert.equal(publicRes.data.profile.verifiedSkills.length, 2);
    assert.equal(publicRes.data.profile.email, undefined);
  });
});