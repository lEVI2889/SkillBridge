const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const User = require('../models/User');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const Course = require('../models/Course');
const Review = require('../models/Review');
const LearningGoal = require('../models/LearningGoal');
const app = require('../app');

let server;
let baseUrl;
let recruiterToken;
let learner1Token;
let skillsBySlug = {};
let tempForumStorePath;

const RECRUITER_1_ID = '640000000000000000000001';
const LEARNER_1_ID = '640000000000000000000003';
const INSTRUCTOR_ID = '640000000000000000000005';

async function api(urlPath, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${urlPath}`, {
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

describe('Module 3 Tier B #5: Skill Gap Analyzer, Skill Pages & Learning Goals', () => {
  let dockerCourseId;

  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    tempForumStorePath = path.join(
      os.tmpdir(),
      `skillbridge-skillgap-forum-${process.pid}-${Date.now()}.json`
    );
    process.env.FORUM_STORE_PATH = tempForumStorePath;

    await connectDB();
    await seedSkills();

    const allSkills = await Skill.find().lean();
    for (const s of allSkills) {
      skillsBySlug[s.slug] = s;
    }

    const js = skillsBySlug['javascript'];
    const react = skillsBySlug['react'];
    const docker = skillsBySlug['docker'];
    const python = skillsBySlug['python'];

    // Write an isolated forum store containing a thread tagged with Docker
    fs.writeFileSync(
      tempForumStorePath,
      JSON.stringify(
        {
          threads: [
            {
              _id: '660000000000000000009001',
              title: 'Best Docker multi-stage build setup for Node APIs?',
              body: 'How do you keep Docker images small in production?',
              category: 'skill',
              courseId: null,
              skillId: String(docker._id),
              skillTags: [String(docker._id)],
              authorId: LEARNER_1_ID,
              authorSnapshot: { name: 'Arif Hasan (Learner)', role: 'learner' },
              acceptedReplyId: null,
              upvoteCount: 7,
              replyCount: 3,
              createdAt: '2026-12-01T10:00:00.000Z',
              updatedAt: '2026-12-01T10:00:00.000Z',
            },
          ],
          replies: [],
          votes: [],
        },
        null,
        2
      ),
      'utf-8'
    );

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const r1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: RECRUITER_1_ID },
    });
    recruiterToken = r1.data.token;

    const l1 = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: LEARNER_1_ID },
    });
    learner1Token = l1.data.token;

    // Learner 1 owns JavaScript (CV) and React (verifiedSkill)
    await CV.create({
      userId: LEARNER_1_ID,
      fileName: 'Arif_CV.pdf',
      originalName: 'Arif_CV.pdf',
      filePath: '/tmp/arif-sg.pdf',
      storedFileName: 'arif-sg.pdf',
      fileType: 'pdf',
      isActive: true,
      skills: [{ name: 'JS', level: 'Intermediate' }],
    });

    await User.create({
      _id: LEARNER_1_ID,
      name: 'Arif Hasan (Learner)',
      email: 'arif.learner@skillbridge.local',
      role: 'learner',
      verifiedSkills: [{ skill: react._id, assessmentScore: 95 }],
    });

    // Approved course teaching Docker + review rating
    const course = await Course.create({
      title: 'Docker & Containers for Bangladesh Devs',
      description: 'Hands-on Docker containerization course.',
      level: 'intermediate',
      skills: [docker._id],
      instructor: INSTRUCTOR_ID,
      instructorName: 'Farhan Chowdhury (Instructor)',
      price: 1500,
      isFree: false,
      status: 'approved',
      sections: [
        {
          title: 'Basics',
          order: 0,
          lessons: [
            {
              title: 'Intro to Docker',
              type: 'text',
              textContent: 'Containers overview',
              order: 0,
            },
          ],
        },
      ],
    });
    dockerCourseId = String(course._id);

    await Review.create({
      targetType: 'course',
      targetId: course._id,
      reviewer: LEARNER_1_ID,
      reviewerName: 'Arif Hasan (Learner)',
      reviewerRole: 'learner',
      rating: 5,
      title: 'Super practical',
      comment: 'Clear Docker examples for production deployment.',
    });

    // Job 1 (BDT): React + Docker (missing Docker -> direct qualify!)
    await api('/api/jobs', {
      method: 'POST',
      token: recruiterToken,
      body: {
        title: 'DevOps Frontend Engineer',
        description: 'React + Docker role in Dhaka',
        salaryMin: 60000,
        salaryMax: 90000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: futureDateISO(20),
        requiredSkills: [react._id, docker._id],
        niceToHaveSkills: [],
      },
    });

    // Job 2 (BDT): JavaScript + Docker (missing Docker -> direct qualify!)
    await api('/api/jobs', {
      method: 'POST',
      token: recruiterToken,
      body: {
        title: 'Containerized JS Developer',
        description: 'JS + Docker role in Dhaka',
        salaryMin: 80000,
        salaryMax: 110000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: futureDateISO(20),
        requiredSkills: [js._id, docker._id],
        niceToHaveSkills: [],
      },
    });

    // Job 3 (Adzuna GBP): Docker + Python (should NOT pollute Bangladesh BDT average salary!)
    await JobPost.create({
      source: 'adzuna',
      externalId: 'adz-sg-1',
      externalMarket: 'gb',
      marketLabel: 'United Kingdom (gb)',
      externalUrl: 'https://www.adzuna.co.uk/jobs/details/999',
      companyName: 'UK Cloud Ltd',
      title: 'Platform Python & Docker Engineer',
      description: 'UK role with GBP salary',
      location: 'London, UK',
      salaryMin: 500000,
      salaryMax: 700000,
      currency: 'GBP',
      status: 'open',
      deadline: null,
      requiredSkills: [docker._id, python._id],
    });
  });

  after(async () => {
    delete process.env.FORUM_STORE_PATH;
    if (tempForumStorePath && fs.existsSync(tempForumStorePath)) {
      fs.unlinkSync(tempForumStorePath);
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  it('requires learner auth for /api/skills/gap and /api/skills/goals', async () => {
    const unauthGap = await api('/api/skills/gap');
    assert.equal(unauthGap.status, 401);

    const recGap = await api('/api/skills/gap', { token: recruiterToken });
    assert.equal(recGap.status, 403);

    const unauthGoals = await api('/api/skills/goals');
    assert.equal(unauthGoals.status, 401);

    const recPostGoal = await api('/api/skills/goals', {
      method: 'POST',
      token: recruiterToken,
      body: { skillId: String(skillsBySlug['docker']._id) },
    });
    assert.equal(recPostGoal.status, 403);
  });

  it('ranks missing skills by unlocked jobs and computes BDT-only Bangladesh salary averages', async () => {
    const res = await api('/api/skills/gap', { token: learner1Token });
    assert.equal(res.status, 200);

    const { summary, gaps } = res.data;
    assert.equal(summary.totalOpenJobs, 3);
    assert.equal(summary.cvSkillCount, 1);
    assert.equal(summary.verifiedSkillCount, 1);

    // Owned skills (JavaScript & React) must not appear in gaps
    assert.ok(!gaps.some((g) => g.skill.slug === 'javascript'));
    assert.ok(!gaps.some((g) => g.skill.slug === 'react'));

    // Docker unlocks 3 jobs (2 BD + 1 UK), Python unlocks 1 -> Docker ranked #1
    assert.equal(gaps[0].skill.slug, 'docker');
    assert.equal(gaps[0].unlockedJobCount, 3);
    assert.equal(gaps[0].directQualifyCount, 2);
    assert.equal(gaps[0].headline, 'Learn Docker to unlock 3 more jobs');
    assert.equal(gaps[0].recommendedCourseCount, 1);

    // Bangladesh BDT average must strictly average Job 1 (60k-90k) and Job 2 (80k-110k) -> 70k-100k, excluding GBP 500k-700k
    assert.equal(gaps[0].bangladeshSalary.currency, 'BDT');
    assert.equal(gaps[0].bangladeshSalary.sampleCount, 2);
    assert.equal(gaps[0].bangladeshSalary.avgMin, 70000);
    assert.equal(gaps[0].bangladeshSalary.avgMax, 100000);

    assert.equal(gaps[1].skill.slug, 'python');
    assert.equal(gaps[1].unlockedJobCount, 1);
    assert.equal(gaps[1].bangladeshSalary.sampleCount, 0);
  });

  it('serves upgraded /api/skills/:slug with demand, BD salary, unlocked jobs match boost, courses & discussions', async () => {
    const res = await api('/api/skills/docker', { token: learner1Token });
    assert.equal(res.status, 200);

    assert.equal(res.data.skill.slug, 'docker');
    assert.equal(res.data.demand.openJobCount, 3);
    assert.equal(res.data.demand.totalOpenJobs, 3);
    assert.equal(res.data.demand.demandPercent, 100);
    assert.equal(res.data.demand.requiredCount, 3);

    assert.equal(res.data.bangladeshSalary.avgMin, 70000);
    assert.equal(res.data.bangladeshSalary.avgMax, 100000);
    assert.equal(res.data.bangladeshSalary.sampleCount, 2);

    assert.ok(Array.isArray(res.data.relatedJobs));
    assert.equal(res.data.unlockedJobs.length, 3);
    const devopsJob = res.data.unlockedJobs.find((j) => j.title === 'DevOps Frontend Engineer');
    assert.ok(devopsJob);
    assert.equal(devopsJob.isRequired, true);
    // Learner has verified React (2*1.0=2) out of React+Docker (4) -> 50%, adding Docker CV (2*0.7=1.4) -> 3.4/4 = 85%
    assert.equal(devopsJob.currentMatchPercentage, 50);
    assert.equal(devopsJob.projectedMatchPercentage, 85);

    assert.equal(res.data.relatedCourses.length, 1);
    assert.equal(String(res.data.relatedCourses[0]._id), dockerCourseId);
    assert.equal(res.data.relatedCourses[0].averageRating, 5);
    assert.equal(res.data.relatedCourses[0].reviewCount, 1);

    assert.equal(res.data.relatedDiscussions.length, 1);
    assert.equal(
      res.data.relatedDiscussions[0].title,
      'Best Docker multi-stage build setup for Node APIs?'
    );
  });

  it('supports Learning Goal CRUD and excludes learned skills from Skill Gap', async () => {
    const dockerId = String(skillsBySlug['docker']._id);

    // Invalid ID / missing skill validation
    const badPost = await api('/api/skills/goals', {
      method: 'POST',
      token: learner1Token,
      body: { skillId: 'bad-id' },
    });
    assert.equal(badPost.status, 400);

    const unknownSkill = await api('/api/skills/goals', {
      method: 'POST',
      token: learner1Token,
      body: { skillId: String(new mongoose.Types.ObjectId()) },
    });
    assert.equal(unknownSkill.status, 404);

    // Add Docker as 'learning'
    const addRes = await api('/api/skills/goals', {
      method: 'POST',
      token: learner1Token,
      body: { skillId: dockerId, status: 'learning' },
    });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.data.goal.status, 'learning');

    // While 'learning', Docker stays in gaps with goalStatus: 'learning'
    const gapWhileLearning = await api('/api/skills/gap', { token: learner1Token });
    assert.equal(gapWhileLearning.data.gaps[0].skill.slug, 'docker');
    assert.equal(gapWhileLearning.data.gaps[0].goalStatus, 'learning');

    // Mark Docker as 'learned'
    const patchRes = await api(`/api/skills/goals/${dockerId}`, {
      method: 'PATCH',
      token: learner1Token,
      body: { status: 'learned' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.goal.status, 'learned');
    assert.ok(patchRes.data.goal.learnedAt);

    // Skill Gap now excludes Docker and promotes Python to #1
    const gapAfterLearned = await api('/api/skills/gap', { token: learner1Token });
    assert.ok(!gapAfterLearned.data.gaps.some((g) => g.skill.slug === 'docker'));
    assert.equal(gapAfterLearned.data.gaps[0].skill.slug, 'python');
    assert.equal(gapAfterLearned.data.summary.learnedGoalCount, 1);

    // Remove goal -> Docker returns to Skill Gap
    const delRes = await api(`/api/skills/goals/${dockerId}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.removed, true);

    const listGoals = await api('/api/skills/goals', { token: learner1Token });
    assert.equal(listGoals.status, 200);
    assert.equal(listGoals.data.goals.length, 0);

    const gapAfterDelete = await api('/api/skills/gap', { token: learner1Token });
    assert.equal(gapAfterDelete.data.gaps[0].skill.slug, 'docker');
    assert.equal(await LearningGoal.countDocuments({ learner: LEARNER_1_ID }), 0);
  });
});
