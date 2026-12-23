const crypto = require('crypto');
const mongoose = require('mongoose');
const LessonProgress = require('../models/LessonProgress');
const User = require('../models/User');

function getActiveSections(course) {
  if (!course) return [];
  if (course.status === 'approved') {
    return Array.isArray(course.sections) ? course.sections : [];
  }
  if (course.publishedSnapshot && Array.isArray(course.publishedSnapshot.sections)) {
    return course.publishedSnapshot.sections;
  }
  if (course.approvedAt || course.status === 'archived') {
    return Array.isArray(course.sections) ? course.sections : [];
  }
  return [];
}

function extractLessons(sections = []) {
  const lessons = [];
  const sortedSections = [...sections].sort((a, b) => (a.order || 0) - (b.order || 0));
  for (const section of sortedSections) {
    const sortedLessons = [...(section.lessons || [])].sort(
      (a, b) => (a.order || 0) - (b.order || 0)
    );
    for (const lesson of sortedLessons) {
      if (lesson && lesson._id) {
        lessons.push({
          ...((typeof lesson.toObject === 'function' ? lesson.toObject() : lesson)),
          sectionId: String(section._id || ''),
          sectionTitle: section.title || '',
        });
      }
    }
  }
  return lessons;
}

async function computeCourseProgress(learnerId, course) {
  const sections = getActiveSections(course);
  const lessons = extractLessons(sections);
  const validLessonIds = new Set(lessons.map((lesson) => String(lesson._id)));

  const records = await LessonProgress.find({
    learner: learnerId,
    course: course._id,
  }).lean();

  const progressByLessonId = {};
  const completedLessonIds = [];

  for (const record of records) {
    const lessonIdStr = String(record.lessonId);
    if (!validLessonIds.has(lessonIdStr)) continue;
    progressByLessonId[lessonIdStr] = {
      completed: Boolean(record.completed),
      completedAt: record.completedAt || null,
      lastPositionSeconds: record.lastPositionSeconds || 0,
      notes: (record.notes || []).map((note) => ({
        _id: String(note._id),
        text: note.text,
        timestampSeconds: note.timestampSeconds || 0,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      })),
    };
    if (record.completed) {
      completedLessonIds.push(lessonIdStr);
    }
  }

  const totalLessons = lessons.length;
  const completedCount = completedLessonIds.length;
  const progressPercent =
    totalLessons === 0 ? 0 : Math.min(100, Math.round((completedCount / totalLessons) * 100));

  return {
    sections,
    lessons,
    validLessonIds,
    totalLessons,
    completedCount,
    completedLessonIds,
    progressPercent,
    progressByLessonId,
  };
}

async function syncEnrollmentProgress(enrollment, progressPercent) {
  if (!enrollment) return;
  if (enrollment.progressPercent !== progressPercent) {
    enrollment.progressPercent = progressPercent;
    await enrollment.save();
  }
}

function generateCertificateCode() {
  const raw = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `SB-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function slugifyProfileBase(value) {
  const base = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base.length >= 3 ? base : 'learner';
}

function isValidPublicSlug(slug) {
  return /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(String(slug || ''));
}

async function generateUniquePublicSlug(name, excludeUserId = null) {
  const base = slugifyProfileBase(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = attempt === 0 ? crypto.randomBytes(2).toString('hex') : crypto.randomBytes(4).toString('hex');
    const candidate = `${base}-${suffix}`.slice(0, 60);
    const query = { publicSlug: candidate };
    if (excludeUserId && mongoose.isValidObjectId(excludeUserId)) {
      query._id = { $ne: excludeUserId };
    }
    const exists = await User.exists(query);
    if (!exists) return candidate;
  }
  return `learner-${crypto.randomBytes(6).toString('hex')}`;
}

async function getOrCreateLearnerUser(reqUser) {
  let user = await User.findById(reqUser.id);
  if (user) return user;
  if (!reqUser.email || !mongoose.isValidObjectId(reqUser.id)) {
    return null;
  }
  const normalizedEmail = String(reqUser.email).toLowerCase().trim();
  const emailTaken = await User.exists({ email: normalizedEmail });
  if (emailTaken) return null;
  user = await User.create({
    _id: reqUser.id,
    name: reqUser.name || '',
    email: normalizedEmail,
    role: reqUser.role || 'learner',
  });
  return user;
}

module.exports = {
  getActiveSections,
  extractLessons,
  computeCourseProgress,
  syncEnrollmentProgress,
  generateCertificateCode,
  slugifyProfileBase,
  isValidPublicSlug,
  generateUniquePublicSlug,
  getOrCreateLearnerUser,
};