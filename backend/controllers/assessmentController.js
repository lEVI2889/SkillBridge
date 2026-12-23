const mongoose = require('mongoose');
const Course = require('../models/Course');
const Skill = require('../models/Skill');
const Enrollment = require('../models/Enrollment');
const Assessment = require('../models/Assessment');
const AssessmentAttempt = require('../models/AssessmentAttempt');
const Certificate = require('../models/Certificate');
const {
  computeCourseProgress,
  syncEnrollmentProgress,
  generateCertificateCode,
  generateUniquePublicSlug,
  getOrCreateLearnerUser,
} = require('../utils/learningHelpers');
const { resolveInstructorSummary } = require('./courseController');

const SUBMIT_GRACE_MS = 15 * 1000;

function stripAnswers(questions = []) {
  return questions.map((q) => ({
    _id: String(q._id),
    prompt: q.prompt,
    options: q.options || [],
  }));
}

function canManageCourse(reqUser, course) {
  return reqUser.role === 'admin' || String(course.instructor) === String(reqUser.id);
}

async function getManagedAssessment(req, res) {
  if (!mongoose.isValidObjectId(req.params.courseId)) {
    return res.status(400).json({ message: 'Invalid course identifier.' });
  }
  const course = await Course.findById(req.params.courseId).select('title instructor status');
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (!canManageCourse(req.user, course)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this course.' });
  }
  const assessment = await Assessment.findOne({ course: course._id }).lean();
  return res.json({
    course: { _id: String(course._id), title: course.title, status: course.status },
    assessment: assessment || null,
  });
}

async function upsertManagedAssessment(req, res) {
  if (!mongoose.isValidObjectId(req.params.courseId)) {
    return res.status(400).json({ message: 'Invalid course identifier.' });
  }
  const course = await Course.findById(req.params.courseId).select('title instructor status');
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (!canManageCourse(req.user, course)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this course.' });
  }

  const title = String(req.body.title || '').trim();
  if (!title) {
    return res.status(400).json({ message: 'Assessment title is required.' });
  }
  const description = String(req.body.description || '').trim();
  const durationMinutes = Number(req.body.durationMinutes ?? 15);
  const passScorePercent = Number(req.body.passScorePercent ?? 70);
  const rawMaxAttempts = req.body.maxAttempts;
  const maxAttempts =
    rawMaxAttempts === null || rawMaxAttempts === '' || rawMaxAttempts === undefined
      ? null
      : Number(rawMaxAttempts);
  const isPublished = req.body.isPublished === true;

  if (!Array.isArray(req.body.questions)) {
    return res.status(400).json({ message: 'questions must be an array.' });
  }

  const cleanedQuestions = req.body.questions.map((q) => {
    const item = {
      prompt: String(q?.prompt || '').trim(),
      options: Array.isArray(q?.options)
        ? q.options.map((opt) => String(opt ?? '').trim()).filter(Boolean)
        : [],
      correctIndex: Number(q?.correctIndex),
      explanation: String(q?.explanation || '').trim(),
    };
    if (q?._id && mongoose.isValidObjectId(q._id)) {
      item._id = q._id;
    }
    return item;
  });

  let assessment = await Assessment.findOne({ course: course._id });
  if (!assessment) {
    assessment = new Assessment({
      course: course._id,
      createdBy: req.user.id,
      title,
      description,
      durationMinutes,
      passScorePercent,
      maxAttempts,
      isPublished,
      questions: cleanedQuestions,
    });
  } else {
    assessment.title = title;
    assessment.description = description;
    assessment.durationMinutes = durationMinutes;
    assessment.passScorePercent = passScorePercent;
    assessment.maxAttempts = maxAttempts;
    assessment.isPublished = isPublished;
    assessment.questions = cleanedQuestions;
  }

  await assessment.save();
  return res.json({ assessment });
}

async function expireStaleAttempts(learnerId, assessmentId, now) {
  await AssessmentAttempt.updateMany(
    {
      learner: learnerId,
      assessment: assessmentId,
      status: 'in_progress',
      expiresAt: { $lt: new Date(now.getTime() - SUBMIT_GRACE_MS) },
    },
    { $set: { status: 'expired', submittedAt: now } }
  );
}

async function getLearnerAssessmentSummary(req, res) {
  if (!mongoose.isValidObjectId(req.params.courseId)) {
    return res.status(400).json({ message: 'Invalid course identifier.' });
  }
  const enrollment = await Enrollment.findOne({
    learner: req.user.id,
    course: req.params.courseId,
    status: { $in: ['active', 'completed'] },
  });
  if (!enrollment) {
    return res.status(403).json({ message: 'You must be enrolled in this course.' });
  }

  const course = await Course.findById(req.params.courseId).populate('skills', 'name slug category');
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }

  const progress = await computeCourseProgress(req.user.id, course);
  await syncEnrollmentProgress(enrollment, progress.progressPercent);

  const assessment = await Assessment.findOne({ course: course._id, isPublished: true }).lean();
  if (!assessment) {
    return res.json({
      course: { _id: String(course._id), title: course.title },
      progressPercent: progress.progressPercent,
      assessment: null,
      attempts: [],
      activeAttempt: null,
      certificate: null,
    });
  }

  const now = new Date();
  await expireStaleAttempts(req.user.id, assessment._id, now);

  const [attempts, certificate] = await Promise.all([
    AssessmentAttempt.find({ learner: req.user.id, assessment: assessment._id })
      .sort({ startedAt: -1 })
      .select('attemptNumber status startedAt expiresAt submittedAt scorePercent correctCount totalQuestions passed')
      .lean(),
    Certificate.findOne({ learner: req.user.id, course: course._id }).lean(),
  ]);

  const activeAttempt = attempts.find((a) => a.status === 'in_progress') || null;
  const attemptsUsed = attempts.length;
  const maxAttemptsReached =
    assessment.maxAttempts !== null &&
    assessment.maxAttempts !== undefined &&
    attemptsUsed >= assessment.maxAttempts &&
    !activeAttempt;

  return res.json({
    serverNow: now.toISOString(),
    course: { _id: String(course._id), title: course.title, skills: course.skills || [] },
    progressPercent: progress.progressPercent,
    eligible: progress.progressPercent === 100,
    maxAttemptsReached,
    attemptsRemaining:
      assessment.maxAttempts !== null && assessment.maxAttempts !== undefined
        ? Math.max(0, assessment.maxAttempts - attemptsUsed)
        : null,
    assessment: {
      _id: String(assessment._id),
      title: assessment.title,
      description: assessment.description,
      durationMinutes: assessment.durationMinutes,
      passScorePercent: assessment.passScorePercent,
      maxAttempts: assessment.maxAttempts,
      questionCount: (assessment.questions || []).length,
    },
    activeAttempt,
    attempts,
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

async function startAttempt(req, res) {
  if (!mongoose.isValidObjectId(req.params.courseId)) {
    return res.status(400).json({ message: 'Invalid course identifier.' });
  }
  const enrollment = await Enrollment.findOne({
    learner: req.user.id,
    course: req.params.courseId,
    status: { $in: ['active', 'completed'] },
  });
  if (!enrollment) {
    return res.status(403).json({ message: 'You must be enrolled in this course to take its assessment.' });
  }

  const course = await Course.findById(req.params.courseId);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }

  const progress = await computeCourseProgress(req.user.id, course);
  await syncEnrollmentProgress(enrollment, progress.progressPercent);
  if (progress.totalLessons === 0 || progress.progressPercent < 100) {
    return res.status(403).json({
      message: 'Complete all course lessons (100% progress) before starting the final assessment.',
      progressPercent: progress.progressPercent,
    });
  }

  const assessment = await Assessment.findOne({ course: course._id, isPublished: true }).lean();
  if (!assessment || !assessment.questions?.length) {
    return res.status(404).json({ message: 'No published assessment is available for this course.' });
  }

  const now = new Date();
  await expireStaleAttempts(req.user.id, assessment._id, now);

  // Resume unexpired in-progress attempt so page reloads never reset the timer.
  const existingActive = await AssessmentAttempt.findOne({
    learner: req.user.id,
    assessment: assessment._id,
    status: 'in_progress',
  });
  if (existingActive) {
    return res.json({
      resumed: true,
      serverNow: now.toISOString(),
      attempt: existingActive,
      assessment: {
        _id: String(assessment._id),
        title: assessment.title,
        description: assessment.description,
        durationMinutes: existingActive.durationMinutes,
        passScorePercent: existingActive.passScorePercent,
        questions: stripAnswers(assessment.questions),
      },
    });
  }

  const totalAttempts = await AssessmentAttempt.countDocuments({
    learner: req.user.id,
    assessment: assessment._id,
  });
  if (assessment.maxAttempts && totalAttempts >= assessment.maxAttempts) {
    return res.status(403).json({
      message: `Maximum attempts reached (${assessment.maxAttempts}).`,
    });
  }

  const expiresAt = new Date(now.getTime() + assessment.durationMinutes * 60 * 1000);
  const attempt = await AssessmentAttempt.create({
    learner: req.user.id,
    course: course._id,
    assessment: assessment._id,
    attemptNumber: totalAttempts + 1,
    status: 'in_progress',
    startedAt: now,
    expiresAt,
    durationMinutes: assessment.durationMinutes,
    passScorePercent: assessment.passScorePercent,
    totalQuestions: assessment.questions.length,
  });

  return res.status(201).json({
    resumed: false,
    serverNow: now.toISOString(),
    attempt,
    assessment: {
      _id: String(assessment._id),
      title: assessment.title,
      description: assessment.description,
      durationMinutes: assessment.durationMinutes,
      passScorePercent: assessment.passScorePercent,
      questions: stripAnswers(assessment.questions),
    },
  });
}

async function issueCertificateAndVerifiedSkills({ reqUser, course, assessment, attempt, enrollment, now }) {
  const user = await getOrCreateLearnerUser(reqUser);
  const skillDocs = await Skill.find({ _id: { $in: course.skills || [] } })
    .select('name slug normalizedName')
    .lean();

  const skillsAwarded = skillDocs.map((s) => ({
    skill: s._id,
    name: s.name,
    slug: s.slug,
    normalizedName: s.normalizedName,
  }));

  const instructor = resolveInstructorSummary(course);
  const learnerName = (user && user.name) || reqUser.name || 'SkillBridge Learner';
  const learnerEmail = (user && user.email) || reqUser.email || '';

  let certificate = await Certificate.findOne({ learner: reqUser.id, course: course._id });
  if (!certificate) {
    try {
      certificate = await Certificate.create({
        certificateCode: generateCertificateCode(),
        learner: reqUser.id,
        course: course._id,
        assessment: assessment._id,
        attempt: attempt._id,
        learnerName,
        learnerEmail,
        courseTitle: course.title,
        courseLevel: course.level || '',
        instructorName: instructor.name,
        skillsAwarded,
        scorePercent: attempt.scorePercent,
        passScorePercent: attempt.passScorePercent,
        issuedAt: now,
      });
    } catch (err) {
      if (err && err.code === 11000) {
        certificate = await Certificate.findOne({ learner: reqUser.id, course: course._id });
      } else {
        throw err;
      }
    }
  } else if (attempt.scorePercent > certificate.scorePercent) {
    certificate.scorePercent = attempt.scorePercent;
    certificate.attempt = attempt._id;
    certificate.skillsAwarded = skillsAwarded;
    await certificate.save();
  }

  if (enrollment) {
    enrollment.progressPercent = 100;
    enrollment.status = 'completed';
    if (!enrollment.completedAt) {
      enrollment.completedAt = now;
    }
    await enrollment.save();
  }

  if (user && certificate) {
    if (!user.publicSlug) {
      user.publicSlug = await generateUniquePublicSlug(learnerName, user._id);
    }
    if (!Array.isArray(user.verifiedSkills)) {
      user.verifiedSkills = [];
    }
    for (const s of skillsAwarded) {
      const idx = user.verifiedSkills.findIndex(
        (existing) => existing.normalizedName === s.normalizedName
      );
      if (idx === -1) {
        user.verifiedSkills.push({
          skill: s.skill,
          name: s.name,
          slug: s.slug,
          normalizedName: s.normalizedName,
          course: course._id,
          certificate: certificate._id,
          scorePercent: attempt.scorePercent,
          assessmentScore: attempt.scorePercent,
          verifiedAt: now,
        });
      } else if (
        attempt.scorePercent >
        Math.max(
          user.verifiedSkills[idx].scorePercent ?? -1,
          user.verifiedSkills[idx].assessmentScore ?? -1
        )
      ) {
        user.verifiedSkills[idx].scorePercent = attempt.scorePercent;
        user.verifiedSkills[idx].assessmentScore = attempt.scorePercent;
        user.verifiedSkills[idx].course = course._id;
        user.verifiedSkills[idx].certificate = certificate._id;
        user.verifiedSkills[idx].verifiedAt = now;
      }
    }
    await user.save();
  }

  return certificate;
}

async function submitAttempt(req, res) {
  if (!mongoose.isValidObjectId(req.params.attemptId)) {
    return res.status(400).json({ message: 'Invalid attempt identifier.' });
  }
  const attempt = await AssessmentAttempt.findById(req.params.attemptId);
  if (!attempt) {
    return res.status(404).json({ message: 'Assessment attempt not found.' });
  }
  if (String(attempt.learner) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this attempt.' });
  }
  if (attempt.status !== 'in_progress') {
    return res.status(409).json({
      message: `This attempt has already been ${attempt.status}.`,
      attempt,
    });
  }

  const now = new Date();
  if (now.getTime() > attempt.expiresAt.getTime() + SUBMIT_GRACE_MS) {
    attempt.status = 'expired';
    attempt.submittedAt = attempt.expiresAt;
    await attempt.save();
    return res.status(409).json({
      message: 'Time expired. This assessment attempt can no longer be submitted.',
      attempt,
    });
  }

  const [assessment, course, enrollment] = await Promise.all([
    Assessment.findById(attempt.assessment).lean(),
    Course.findById(attempt.course),
    Enrollment.findOne({
      learner: req.user.id,
      course: attempt.course,
      status: { $in: ['active', 'completed'] },
    }),
  ]);
  if (!assessment || !assessment.questions?.length || !course) {
    return res.status(404).json({ message: 'Assessment or course no longer exists.' });
  }

  const submittedMap = new Map();
  if (Array.isArray(req.body.answers)) {
    for (const entry of req.body.answers) {
      if (entry && entry.questionId !== undefined) {
        const idx = entry.selectedIndex;
        submittedMap.set(
          String(entry.questionId),
          Number.isInteger(idx) && idx >= 0 ? idx : null
        );
      }
    }
  }

  let correctCount = 0;
  const gradedAnswers = [];
  const rawFeedback = [];

  for (const question of assessment.questions) {
    const qid = String(question._id);
    const selectedIndex = submittedMap.has(qid) ? submittedMap.get(qid) : null;
    const isCorrect = selectedIndex !== null && selectedIndex === question.correctIndex;
    if (isCorrect) correctCount += 1;

    gradedAnswers.push({ questionId: question._id, selectedIndex, isCorrect });
    rawFeedback.push({
      questionId: qid,
      prompt: question.prompt,
      options: question.options,
      selectedIndex,
      isCorrect,
      correctIndex: question.correctIndex,
      explanation: question.explanation || '',
    });
  }

  const totalQuestions = assessment.questions.length;
  const scorePercent = Math.round((correctCount / totalQuestions) * 100);
  const passed = scorePercent >= attempt.passScorePercent;

  attempt.answers = gradedAnswers;
  attempt.totalQuestions = totalQuestions;
  attempt.correctCount = correctCount;
  attempt.scorePercent = scorePercent;
  attempt.passed = passed;
  attempt.status = 'submitted';
  attempt.submittedAt = now;
  await attempt.save();

  let certificate = null;
  if (passed) {
    certificate = await issueCertificateAndVerifiedSkills({
      reqUser: req.user,
      course,
      assessment,
      attempt,
      enrollment,
      now,
    });
  }

  const totalAttempts = await AssessmentAttempt.countDocuments({
    learner: req.user.id,
    assessment: assessment._id,
  });
  const attemptsRemaining = assessment.maxAttempts
    ? Math.max(0, assessment.maxAttempts - totalAttempts)
    : null;
  const revealSolutions = passed || attemptsRemaining === 0;

  return res.json({
    attempt,
    passed,
    scorePercent,
    correctCount,
    totalQuestions,
    passScorePercent: attempt.passScorePercent,
    attemptsRemaining,
    feedback: rawFeedback.map((item) => ({
      questionId: item.questionId,
      prompt: item.prompt,
      options: item.options,
      selectedIndex: item.selectedIndex,
      isCorrect: item.isCorrect,
      ...(revealSolutions
        ? { correctIndex: item.correctIndex, explanation: item.explanation }
        : {}),
    })),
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

module.exports = {
  getManagedAssessment,
  upsertManagedAssessment,
  getLearnerAssessmentSummary,
  startAttempt,
  submitAttempt,
};