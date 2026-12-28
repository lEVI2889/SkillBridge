const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

function getStorePath() {
  if (process.env.FORUM_STORE_PATH) {
    return path.resolve(process.env.FORUM_STORE_PATH);
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), 'skillbridge-forum-store.json');
  }
  return path.join(__dirname, 'forum-store.json');
}

function generateId() {
  return crypto.randomBytes(12).toString('hex');
}

const DEMO_COURSES = [
  {
    _id: '660000000000000000000201',
    title: 'Full-Stack MERN Development (Demo Course)',
    code: 'CS-301',
    isDemo: true,
  },
  {
    _id: '660000000000000000000202',
    title: 'Database Design with MongoDB (Demo Course)',
    code: 'CS-204',
    isDemo: true,
  },
  {
    _id: '660000000000000000000203',
    title: 'Modern UI Engineering with Tailwind (Demo Course)',
    code: 'FE-110',
    isDemo: true,
  },
];

const LEGACY_SAMPLE_AUTHORS = {
  '640000000000000000000003': {
    _id: '640000000000000000000003',
    name: 'Arif Hasan (Learner)',
    role: 'learner',
  },
  '640000000000000000000004': {
    _id: '640000000000000000000004',
    name: 'Nusrat Jahan (Learner)',
    role: 'learner',
  },
  '640000000000000000000005': {
    _id: '640000000000000000000005',
    name: 'Farhan Chowdhury (Instructor)',
    role: 'instructor',
  },
};

function findSkillIdBySlug(skills, slug) {
  const match = (skills || []).find((s) => s.slug === slug);
  return match ? String(match._id) : null;
}

function buildInitialData(skills = []) {
  const jsId = findSkillIdBySlug(skills, 'javascript');
  const reactId = findSkillIdBySlug(skills, 'react');
  const nodeId = findSkillIdBySlug(skills, 'node-js');
  const restId = findSkillIdBySlug(skills, 'rest-apis');
  const tailwindId = findSkillIdBySlug(skills, 'tailwind-css');

  const compact = (arr) => arr.filter(Boolean);

  return {
    threads: [
      {
        _id: '660000000000000000001001',
        title: 'How should we structure Express routes for modular team projects?',
        body: 'Our team has 4 members working on different modules. Should we put every route in one index.js file or split them into separate feature routers?',
        category: 'course',
        courseId: '660000000000000000000201',
        skillId: null,
        skillTags: compact([nodeId, restId]),
        authorId: '640000000000000000000003',
        authorSnapshot: { name: 'Arif Hasan (Learner)', role: 'learner' },
        acceptedReplyId: '660000000000000000002002',
        upvoteCount: 2,
        replyCount: 2,
        isEdited: false,
        createdAt: '2026-11-28T09:30:00.000Z',
        updatedAt: '2026-11-28T09:30:00.000Z',
      },
      {
        _id: '660000000000000000001002',
        title: 'Best way to sync React filters with URL query parameters?',
        body: 'I want users to share filtered discussion links like /forum?category=skill&skillId=... Is useSearchParams from react-router-dom enough?',
        category: reactId ? 'skill' : 'general',
        courseId: null,
        skillId: reactId,
        skillTags: compact([jsId, reactId]),
        authorId: '640000000000000000000004',
        authorSnapshot: { name: 'Nusrat Jahan (Learner)', role: 'learner' },
        acceptedReplyId: null,
        upvoteCount: 1,
        replyCount: 1,
        isEdited: false,
        createdAt: '2026-11-29T14:15:00.000Z',
        updatedAt: '2026-11-29T14:15:00.000Z',
      },
      {
        _id: '660000000000000000001003',
        title: 'Welcome to the SkillBridge Community Discussion Board!',
        body: 'Introduce yourself, share CV feedback questions, or discuss Bangladesh tech career tracks with peers and instructors.',
        category: 'general',
        courseId: null,
        skillId: null,
        skillTags: compact([tailwindId]),
        authorId: '640000000000000000000005',
        authorSnapshot: { name: 'Farhan Chowdhury (Instructor)', role: 'instructor' },
        acceptedReplyId: null,
        upvoteCount: 1,
        replyCount: 0,
        isEdited: false,
        createdAt: '2026-11-30T08:00:00.000Z',
        updatedAt: '2026-11-30T08:00:00.000Z',
      },
    ],
    replies: [
      {
        _id: '660000000000000000002001',
        threadId: '660000000000000000001001',
        authorId: '640000000000000000000004',
        authorSnapshot: { name: 'Nusrat Jahan (Learner)', role: 'learner' },
        body: 'Splitting by feature kept merge conflicts near zero across our CSE471 team.',
        upvoteCount: 1,
        isEdited: false,
        createdAt: '2026-11-28T10:00:00.000Z',
        updatedAt: '2026-11-28T10:00:00.000Z',
      },
      {
        _id: '660000000000000000002002',
        threadId: '660000000000000000001001',
        authorId: '640000000000000000000005',
        authorSnapshot: { name: 'Farhan Chowdhury (Instructor)', role: 'instructor' },
        body: 'Create one express.Router() per module and mount it cleanly in backend/app.js (app.use("/api/discussions", discussionRoutes)).',
        upvoteCount: 2,
        isEdited: false,
        createdAt: '2026-11-28T11:20:00.000Z',
        updatedAt: '2026-11-28T11:20:00.000Z',
      },
      {
        _id: '660000000000000000002003',
        threadId: '660000000000000000001002',
        authorId: '640000000000000000000005',
        authorSnapshot: { name: 'Farhan Chowdhury (Instructor)', role: 'instructor' },
        body: 'Yes! useSearchParams() is the cleanest approach so back/forward navigation and shareable links stay in sync.',
        upvoteCount: 1,
        isEdited: false,
        createdAt: '2026-11-29T16:00:00.000Z',
        updatedAt: '2026-11-29T16:00:00.000Z',
      },
    ],
    votes: [
      {
        _id: '660000000000000000003001',
        userId: '640000000000000000000004',
        targetType: 'thread',
        targetId: '660000000000000000001001',
      },
      {
        _id: '660000000000000000003002',
        userId: '640000000000000000000005',
        targetType: 'thread',
        targetId: '660000000000000000001001',
      },
      {
        _id: '660000000000000000003003',
        userId: '640000000000000000000003',
        targetType: 'reply',
        targetId: '660000000000000000002002',
      },
      {
        _id: '660000000000000000003004',
        userId: '640000000000000000000004',
        targetType: 'reply',
        targetId: '660000000000000000002002',
      },
    ],
  };
}

function readDB(skills = []) {
  const storePath = getStorePath();
  if (!fs.existsSync(storePath)) {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const initial = buildInitialData(skills);
    fs.writeFileSync(storePath, JSON.stringify(initial, null, 2), 'utf-8');
    return structuredClone(initial);
  }
  const raw = fs.readFileSync(storePath, 'utf-8');
  return JSON.parse(raw);
}

function writeDB(data) {
  const storePath = getStorePath();
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2), 'utf-8');
}

function resetDB(skills = []) {
  const storePath = getStorePath();
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const initial = buildInitialData(skills);
  fs.writeFileSync(storePath, JSON.stringify(initial, null, 2), 'utf-8');
  return structuredClone(initial);
}

module.exports = {
  DEMO_COURSES,
  LEGACY_SAMPLE_AUTHORS,
  generateId,
  getStorePath,
  readDB,
  writeDB,
  resetDB,
};
