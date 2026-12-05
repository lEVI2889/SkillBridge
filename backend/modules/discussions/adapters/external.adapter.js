const mongoose = require('mongoose');
const Skill = require('../../../models/Skill');
const { DEV_PERSONAS } = require('../../../routes/authRoutes');
const { DEMO_COURSES, LEGACY_SAMPLE_AUTHORS } = require('../store/jsonStore');

function normalizeSkillDoc(doc) {
  return {
    _id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    category: doc.category || 'General',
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

function getCoursesList() {
  return DEMO_COURSES;
}

function getCourseById(id) {
  return DEMO_COURSES.find((c) => c._id === id) || null;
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
  getCourseById,
  resolveAuthor,
};
