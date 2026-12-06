const mongoose = require('mongoose');
const Skill = require('../../../models/Skill');
const Course = require('../../../models/Course');
const { DEV_PERSONAS } = require('../../../routes/authRoutes');
const { DEMO_COURSES, LEGACY_SAMPLE_AUTHORS } = require('../store/jsonStore');

const DEMO_COURSES_MAP = new Map(DEMO_COURSES.map((c) => [String(c._id), c]));

function normalizeSkillDoc(doc) {
  return {
    _id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    category: doc.category || 'General',
  };
}

function normalizeApprovedCourseSummary(doc) {
  return {
    _id: String(doc._id),
    title: doc.title,
    level: doc.level,
    status: doc.status,
    isAvailable: true,
    isDemo: false,
  };
}

async function getSkillsList() {
  const skills = await Skill.find()
    .select('_id name slug category')
    .sort({ name: 1 })
    .lean();
  return skills.map(normalizeSkillDoc);
}

async function getSkillById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    return null;
  }
  const skill = await Skill.findById(id)
    .select('_id name slug category')
    .lean();
  return skill ? normalizeSkillDoc(skill) : null;
}

async function getSkillsMap() {
  const list = await getSkillsList();
  const map = new Map();
  for (const s of list) {
    map.set(s._id, s);
  }
  return map;
}

/**
 * Returns minimal summaries of currently published (approved) courses
 * for live Forum selection and filtering.
 */
async function getCoursesList() {
  const courses = await Course.find({ status: 'approved' })
    .select('_id title level status publishedAt')
    .sort({ publishedAt: -1, title: 1 })
    .lean();
  return courses.map(normalizeApprovedCourseSummary);
}

/**
 * Validates and resolves an eligible approved Course summary by ID.
 * Returns null for drafts, pending/rejected/archived courses, deleted courses, and legacy demo IDs.
 */
async function getApprovedCourseById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(String(id))) {
    return null;
  }
  const course = await Course.findOne({ _id: String(id), status: 'approved' })
    .select('_id title level status')
    .lean();
  return course ? normalizeApprovedCourseSummary(course) : null;
}

/**
 * Batch-loads Course records referenced by stored threads so list/detail views remain readable
 * for approved courses, historical archived/pending/removed courses, and legacy demo threads.
 */
async function getForumCoursesLookup(threads = []) {
  const objectIds = [
    ...new Set(
      (threads || [])
        .map((t) => t?.courseId)
        .filter((id) => id && !DEMO_COURSES_MAP.has(String(id)) && mongoose.Types.ObjectId.isValid(String(id)))
        .map(String)
    ),
  ];

  const byId = new Map();
  if (objectIds.length > 0) {
    const docs = await Course.find({ _id: { $in: objectIds } })
      .select('_id title level status')
      .lean();
    for (const doc of docs) {
      byId.set(String(doc._id), doc);
    }
  }
  return byId;
}

function resolveThreadCourseSummary(thread, courseLookupMap = new Map()) {
  if (!thread || !thread.courseId) {
    return null;
  }
  const id = String(thread.courseId);

  const demo = DEMO_COURSES_MAP.get(id);
  if (demo) {
    return {
      _id: demo._id,
      title: demo.title,
      code: demo.code,
      isDemo: true,
      isAvailable: false,
      unavailableReason: 'legacy-demo',
    };
  }

  const doc = courseLookupMap.get(id);
  if (doc) {
    if (doc.status === 'approved') {
      return normalizeApprovedCourseSummary(doc);
    }
    return {
      _id: String(doc._id),
      title: doc.title,
      level: doc.level,
      status: doc.status,
      isAvailable: false,
      isDemo: false,
      unavailableReason: doc.status,
    };
  }

  return {
    _id: id,
    title: thread.courseTitleSnapshot || 'Unavailable Course',
    status: 'removed',
    isAvailable: false,
    isDemo: false,
    unavailableReason: 'removed',
  };
}

function resolveAuthor(authorId, authorSnapshot) {
  if (authorSnapshot && authorSnapshot.name) {
    const role = authorSnapshot.role || 'learner';
    return {
      _id: String(authorId || ''),
      name: authorSnapshot.name,
      role,
      isInstructor: role === 'instructor',
      avatarUrl: '',
    };
  }

  const fromPersona = (DEV_PERSONAS || []).find((p) => p.id === String(authorId));
  if (fromPersona) {
    return {
      _id: fromPersona.id,
      name: fromPersona.name,
      role: fromPersona.role,
      isInstructor: fromPersona.role === 'instructor',
      avatarUrl: '',
    };
  }

  const fromLegacy = LEGACY_SAMPLE_AUTHORS[String(authorId)];
  if (fromLegacy) {
    return {
      _id: fromLegacy._id,
      name: fromLegacy.name,
      role: fromLegacy.role,
      isInstructor: fromLegacy.role === 'instructor',
      avatarUrl: '',
    };
  }

  return {
    _id: String(authorId || ''),
    name: 'SkillBridge Member',
    role: 'learner',
    isInstructor: false,
    avatarUrl: '',
  };
}

module.exports = {
  getSkillsList,
  getSkillById,
  getSkillsMap,
  getCoursesList,
  getApprovedCourseById,
  getCourseById: getApprovedCourseById,
  getForumCoursesLookup,
  resolveThreadCourseSummary,
  resolveAuthor,
};
