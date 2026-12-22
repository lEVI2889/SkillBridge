const mongoose = require('mongoose');
const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');
const LessonProgress = require('../models/LessonProgress');
const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const Certificate = require('../models/Certificate');
const { computeCourseProgress, syncEnrollmentProgress } = require('../utils/learningHelpers');
const { resolveInstructorSummary } = require('./courseController');

async function requireEnrollmentAndCourse(learnerId, courseId) {
  if (!mongoose.isValidObjectId(courseId)) {
    const err = new Error('Invalid course identifier.');
    err.status = 400;
    throw err;
  }
  const enrollment = await Enrollment.findOne({
    learner: learnerId,
    course: courseId,
    status: { $in: ['active', 'completed'] },
  });
  if (!enrollment) {
    const err = new Error('You must be enrolled in this course to track progress or notes.');
    err.status = 403;
    throw err;
  }
  const course = await Course.findById(courseId).populate('skills', 'name slug normalizedName category');
  if (!course) {
    const err = new Error('Course not found.');
    err.status = 404;
    throw err;
  }
  return { enrollment, course };
}

async function listMyLearning(req, res) {
  const enrollments = await Enrollment.find({
    learner: req.user.id,
    status: { $in: ['active', 'completed'] },
  })
    .populate({
      path: 'course',
      populate: { path: 'skills', select: 'name slug category' },
    })
    .sort({ enrolledAt: -1 });

  const courseIds = enrollments.map((e) => e.course?._id).filter(Boolean);
  const [assessments, certificates, passedAttempts] = await Promise.all([
    Assessment.find({ course: { $in: courseIds }, isPublished: true })
      .select('course title durationMinutes passScorePercent questions')
      .lean(),
    Certificate.find({ learner: req.user.id, course: { $in: courseIds } }).lean(),
    AssessmentAttempt.find({
      learner: req.user.id,
      course: { $in: courseIds },
      status: 'submitted',
    })
      .select('course scorePercent passed')
      .lean(),
  ]);

  const assessmentByCourse = new Map(assessments.map((a) => [String(a.course), a]));
  const certByCourse = new Map(certificates.map((c) => [String(c.course), c]));
  const bestScoreByCourse = new Map();
  for (const att of passedAttempts) {
    const key = String(att.course);
    const prev = bestScoreByCourse.get(key);
    if (prev === undefined || att.scorePercent > prev) {
      bestScoreByCourse.set(key, att.scorePercent);
    }
  }

  const items = [];
  for (const enrollment of enrollments) {
    if (!enrollment.course) continue;
    const progress = await computeCourseProgress(req.user.id, enrollment.course);
    await syncEnrollmentProgress(enrollment, progress.progressPercent);
    const cid = String(enrollment.course._id);
    const assessment = assessmentByCourse.get(cid);
    const certificate = certByCourse.get(cid);

    items.push({
      enrollmentId: String(enrollment._id),
      status: enrollment.status,
      enrolledAt: enrollment.enrolledAt,
      completedAt: enrollment.completedAt,
      progressPercent: progress.progressPercent,
      completedCount: progress.completedCount,
      totalLessons: progress.totalLessons,
      course: {
        _id: cid,
        title: enrollment.course.title,
        level: enrollment.course.level,
        thumbnailUrl: enrollment.course.thumbnailUrl || '',
        skills: enrollment.course.skills || [],
        instructor: resolveInstructorSummary(enrollment.course),
      },
      assessment: assessment
        ? {
            title: assessment.title,
            durationMinutes: assessment.durationMinutes,
            passScorePercent: assessment.passScorePercent,
            questionCount: (assessment.questions || []).length,
          }
        : null,
      bestScorePercent: bestScoreByCourse.has(cid) ? bestScoreByCourse.get(cid) : null,
      certificate: certificate
        ? {
            certificateCode: certificate.certificateCode,
            scorePercent: certificate.scorePercent,
            issuedAt: certificate.issuedAt,
          }
        : null,
    });
  }

  res.json({ items });
}

async function getCourseLearningState(req, res) {
  const { enrollment, course } = await requireEnrollmentAndCourse(req.user.id, req.params.courseId);
  const progress = await computeCourseProgress(req.user.id, course);
  await syncEnrollmentProgress(enrollment, progress.progressPercent);

  const [assessment, certificate] = await Promise.all([
    Assessment.findOne({ course: course._id, isPublished: true })
      .select('title description durationMinutes passScorePercent maxAttempts questions')
      .lean(),
    Certificate.findOne({ learner: req.user.id, course: course._id }).lean(),
  ]);

  res.json({
    courseId: String(course._id),
    enrollmentStatus: enrollment.status,
    completedAt: enrollment.completedAt,
    totalLessons: progress.totalLessons,
    completedCount: progress.completedCount,
    completedLessonIds: progress.completedLessonIds,
    progressPercent: progress.progressPercent,
    progressByLessonId: progress.progressByLessonId,
    assessment: assessment
      ? {
          _id: String(assessment._id),
          title: assessment.title,
          description: assessment.description,
          durationMinutes: assessment.durationMinutes,
          passScorePercent: assessment.passScorePercent,
          maxAttempts: assessment.maxAttempts,
          questionCount: (assessment.questions || []).length,
          unlocked: progress.progressPercent === 100,
        }
      : null,
    certificate: certificate
      ? {
          certificateCode: certificate.certificateCode,
          scorePercent: certificate.scorePercent,
          issuedAt: certificate.issuedAt,
          skillsAwarded: certificate.skillsAwarded || [],
        }
      : null,
  });
}

async function updateLessonProgress(req, res) {
  const { courseId, lessonId } = req.params;
  if (!mongoose.isValidObjectId(lessonId)) {
    return res.status(400).json({ message: 'Invalid lesson identifier.' });
  }

  const { enrollment, course } = await requireEnrollmentAndCourse(req.user.id, courseId);
  const before = await computeCourseProgress(req.user.id, course);
  if (!before.validLessonIds.has(String(lessonId))) {
    return res.status(404).json({ message: 'Lesson not found in this course.' });
  }

  const setFields = { enrollment: enrollment._id };
  if (req.body.completed !== undefined) {
    if (typeof req.body.completed !== 'boolean') {
      return res.status(400).json({ message: 'completed must be a boolean.' });
    }
    setFields.completed = req.body.completed;
    setFields.completedAt = req.body.completed ? new Date() : null;
  }
  if (req.body.lastPositionSeconds !== undefined) {
    const pos = Number(req.body.lastPositionSeconds);
    if (!Number.isFinite(pos) || pos < 0) {
      return res.status(400).json({ message: 'lastPositionSeconds must be a non-negative number.' });
    }
    setFields.lastPositionSeconds = Math.floor(pos);
  }

  const lessonDoc = await LessonProgress.findOneAndUpdate(
    { learner: req.user.id, course: course._id, lessonId },
    { $set: setFields },
    { new: true, upsert: true, runValidators: true }
  );

  const after = await computeCourseProgress(req.user.id, course);
  await syncEnrollmentProgress(enrollment, after.progressPercent);

  return res.json({
    lessonId: String(lessonId),
    completed: lessonDoc.completed,
    completedAt: lessonDoc.completedAt,
    lastPositionSeconds: lessonDoc.lastPositionSeconds,
    totalLessons: after.totalLessons,
    completedCount: after.completedCount,
    completedLessonIds: after.completedLessonIds,
    progressPercent: after.progressPercent,
    assessmentUnlocked: after.progressPercent === 100,
  });
}

async function addLessonNote(req, res) {
  const { courseId, lessonId } = req.params;
  if (!mongoose.isValidObjectId(lessonId)) {
    return res.status(400).json({ message: 'Invalid lesson identifier.' });
  }
  const text = String(req.body.text || '').trim();
  if (!text) {
    return res.status(400).json({ message: 'Note text is required.' });
  }
  if (text.length > 5000) {
    return res.status(400).json({ message: 'Note text must be 5000 characters or fewer.' });
  }
  const timestampSeconds = Math.max(0, Math.floor(Number(req.body.timestampSeconds || 0) || 0));

  const { enrollment, course } = await requireEnrollmentAndCourse(req.user.id, courseId);
  const progress = await computeCourseProgress(req.user.id, course);
  if (!progress.validLessonIds.has(String(lessonId))) {
    return res.status(404).json({ message: 'Lesson not found in this course.' });
  }

  const lessonDoc = await LessonProgress.findOneAndUpdate(
    { learner: req.user.id, course: course._id, lessonId },
    {
      $setOnInsert: { enrollment: enrollment._id },
      $push: { notes: { text, timestampSeconds } },
    },
    { new: true, upsert: true, runValidators: true }
  );

  const createdNote = lessonDoc.notes[lessonDoc.notes.length - 1];
  return res.status(201).json({
    note: createdNote,
    notes: lessonDoc.notes,
  });
}

async function updateLessonNote(req, res) {
  const { courseId, lessonId, noteId } = req.params;
  if (
    !mongoose.isValidObjectId(courseId) ||
    !mongoose.isValidObjectId(lessonId) ||
    !mongoose.isValidObjectId(noteId)
  ) {
    return res.status(400).json({ message: 'Invalid resource identifier.' });
  }
  const text = String(req.body.text || '').trim();
  if (!text) {
    return res.status(400).json({ message: 'Note text is required.' });
  }
  if (text.length > 5000) {
    return res.status(400).json({ message: 'Note text must be 5000 characters or fewer.' });
  }

  const lessonDoc = await LessonProgress.findOne({
    learner: req.user.id,
    course: courseId,
    lessonId,
  });
  if (!lessonDoc) {
    return res.status(404).json({ message: 'Note not found.' });
  }
  const note = lessonDoc.notes.id(noteId);
  if (!note) {
    return res.status(404).json({ message: 'Note not found.' });
  }
  note.text = text;
  if (req.body.timestampSeconds !== undefined) {
    note.timestampSeconds = Math.max(0, Math.floor(Number(req.body.timestampSeconds) || 0));
  }
  await lessonDoc.save();
  return res.json({ note, notes: lessonDoc.notes });
}

async function deleteLessonNote(req, res) {
  const { courseId, lessonId, noteId } = req.params;
  if (
    !mongoose.isValidObjectId(courseId) ||
    !mongoose.isValidObjectId(lessonId) ||
    !mongoose.isValidObjectId(noteId)
  ) {
    return res.status(400).json({ message: 'Invalid resource identifier.' });
  }

  const lessonDoc = await LessonProgress.findOne({
    learner: req.user.id,
    course: courseId,
    lessonId,
  });
  if (!lessonDoc || !lessonDoc.notes.id(noteId)) {
    return res.status(404).json({ message: 'Note not found.' });
  }
  lessonDoc.notes.pull(noteId);
  await lessonDoc.save();
  return res.json({ deleted: true, notes: lessonDoc.notes });
}

module.exports = {
  listMyLearning,
  getCourseLearningState,
  updateLessonProgress,
  addLessonNote,
  updateLessonNote,
  deleteLessonNote,
};