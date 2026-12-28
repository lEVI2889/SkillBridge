// ============================================================
// FILE: controllers/mockInterviewController.js
// PURPOSE: CRUD & AI evaluation handlers for Module 3
//          AI Mock Interview Coach (Learner-only, owner-isolated)
// ============================================================

const mongoose = require('mongoose');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const MockInterview = require('../models/MockInterview');
const {
  DIFFICULTY_LEVELS,
} = require('../models/MockInterview');
const {
  DEFAULT_QUESTION_COUNT,
  generateInterviewQuestions,
  evaluateInterviewAnswers,
} = require('../services/mockInterviewService');

const VALID_DIFFICULTIES = DIFFICULTY_LEVELS;
const VALID_LANGUAGES = ['en', 'bn'];
const MAX_ANSWER_LENGTH = 4000;

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));

async function findOwnedInterview(id, userId, res) {
  if (!isValidId(id)) {
    res.status(400).json({ success: false, message: 'Invalid mock interview ID format.' });
    return null;
  }

  const doc = await MockInterview.findById(id);
  if (!doc) {
    res.status(404).json({ success: false, message: 'Mock interview session not found.' });
    return null;
  }

  if (String(doc.userId) !== String(userId)) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: you do not own this mock interview session.',
    });
    return null;
  }

  return doc;
}

function applyAnswersToQuestions(questions, answers) {
  if (!Array.isArray(answers)) return;
  const answerMap = new Map();
  for (const item of answers) {
    if (!item) continue;
    const qNum = Number(item.questionNumber);
    if (Number.isInteger(qNum) && qNum >= 1) {
      answerMap.set(qNum, String(item.userAnswer ?? '').trim().slice(0, MAX_ANSWER_LENGTH));
    }
  }
  for (const q of questions) {
    if (answerMap.has(q.questionNumber)) {
      q.userAnswer = answerMap.get(q.questionNumber);
    }
  }
}

function buildInterviewStats(sessions) {
  const completed = sessions.filter(
    (s) => s.status === 'completed' && typeof s.overallScore === 'number'
  );
  const completedCount = completed.length;

  let averageScore = null;
  let highestScore = null;
  let latestDelta = null;

  if (completedCount > 0) {
    const scores = completed.map((s) => s.overallScore);
    averageScore = Math.round(scores.reduce((sum, n) => sum + n, 0) / completedCount);
    highestScore = Math.max(...scores);
    if (completedCount >= 2) {
      // Sessions are sorted newest-first
      latestDelta = completed[0].overallScore - completed[1].overallScore;
    }
  }

  return {
    totalSessions: sessions.length,
    completedSessions: completedCount,
    averageScore,
    highestScore,
    latestDelta,
  };
}

function createMockInterviewHandlers({
  generateFn = generateInterviewQuestions,
  evaluateFn = evaluateInterviewAnswers,
} = {}) {
  // POST /api/mock-interviews/start
  async function startMockInterview(req, res, next) {
    try {
      const userId = String(req.user.id);
      const {
        jobId = '',
        targetRole = '',
        cvId = '',
        difficulty = 'junior',
        language = 'en',
      } = req.body || {};

      if (!VALID_DIFFICULTIES.includes(difficulty)) {
        return res.status(400).json({
          success: false,
          message: `Difficulty must be one of: ${VALID_DIFFICULTIES.join(', ')}.`,
        });
      }

      if (!VALID_LANGUAGES.includes(language)) {
        return res.status(400).json({
          success: false,
          message: 'Language must be either "en" or "bn".',
        });
      }

      let job = null;
      if (jobId && String(jobId).trim() !== '') {
        if (!isValidId(jobId)) {
          return res.status(400).json({ success: false, message: 'Invalid job ID format.' });
        }
        job = await JobPost.findById(jobId)
          .populate('requiredSkills', 'name slug')
          .populate('niceToHaveSkills', 'name slug')
          .lean();
        if (!job) {
          return res.status(404).json({ success: false, message: 'Selected job listing not found.' });
        }
      }

      let cv;
      if (cvId && String(cvId).trim() !== '') {
        if (!isValidId(cvId)) {
          return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
        }
        cv = await CV.findById(cvId).lean();
        if (!cv) {
          return res.status(404).json({ success: false, message: 'CV not found.' });
        }
        if (String(cv.userId) !== userId) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: you do not own this CV.',
          });
        }
      } else {
        cv = await CV.findOne({ userId, isActive: true }).lean();
        if (!cv) {
          return res.status(400).json({
            success: false,
            message: 'No active CV found. Upload a CV or mark one version as Active first.',
          });
        }
      }

      if (!cv.extractedText || !cv.extractedText.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Your selected CV has no extracted text. Upload a text-based PDF or DOCX CV first.',
        });
      }

      const resolvedJobTitle =
        job?.title ||
        String(targetRole || '').trim().slice(0, 160) ||
        String(cv.targetRole || '').trim().slice(0, 160) ||
        'Software Developer';
      const companyName = job?.companyName || job?.recruiterName || '';

      const generated = await generateFn({
        cv,
        job,
        targetRole: resolvedJobTitle,
        difficulty,
        language,
        questionCount: DEFAULT_QUESTION_COUNT,
      });

      const created = await MockInterview.create({
        userId,
        cvId: cv._id,
        cvName: cv.fileName || 'Active CV',
        cvVersion: cv.version || 1,
        jobId: job ? job._id : null,
        jobTitle: resolvedJobTitle,
        companyName,
        difficulty,
        language,
        status: 'in_progress',
        questions: generated.questions,
        missingSkillsTested: generated.missingSkillsTested || [],
        modelUsed: generated.modelUsed || 'gpt-4o-mini',
      });

      return res.status(201).json({
        success: true,
        message: `Mock interview ready! Answer the ${created.questions.length} tailored questions below.`,
        data: created,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/mock-interviews
  async function listMockInterviews(req, res, next) {
    try {
      const userId = String(req.user.id);
      const sessions = await MockInterview.find({ userId })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean();

      return res.json({
        success: true,
        count: sessions.length,
        stats: buildInterviewStats(sessions),
        data: sessions,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/mock-interviews/:id
  async function getMockInterviewById(req, res, next) {
    try {
      const doc = await findOwnedInterview(req.params.id, req.user.id, res);
      if (!doc) return;
      return res.json({ success: true, data: doc });
    } catch (err) {
      return next(err);
    }
  }

  // PATCH /api/mock-interviews/:id/draft
  async function saveDraftAnswers(req, res, next) {
    try {
      const doc = await findOwnedInterview(req.params.id, req.user.id, res);
      if (!doc) return;

      if (doc.status === 'completed') {
        return res.status(400).json({
          success: false,
          message: 'This mock interview has already been graded and cannot be edited.',
        });
      }

      const { answers } = req.body || {};
      if (!Array.isArray(answers)) {
        return res.status(400).json({
          success: false,
          message: 'answers must be an array of { questionNumber, userAnswer }.',
        });
      }

      applyAnswersToQuestions(doc.questions, answers);
      doc.markModified('questions');
      await doc.save();

      return res.json({
        success: true,
        message: 'Draft answers saved.',
        data: doc,
      });
    } catch (err) {
      return next(err);
    }
  }

  // POST /api/mock-interviews/:id/submit
  async function submitMockInterview(req, res, next) {
    try {
      const doc = await findOwnedInterview(req.params.id, req.user.id, res);
      if (!doc) return;

      if (doc.status === 'completed') {
        return res.status(400).json({
          success: false,
          message: 'This mock interview has already been submitted and graded.',
        });
      }

      if (Array.isArray(req.body?.answers)) {
        applyAnswersToQuestions(doc.questions, req.body.answers);
      }

      const answeredCount = doc.questions.filter(
        (q) => q.userAnswer && String(q.userAnswer).trim().length > 0
      ).length;
      if (answeredCount === 0) {
        return res.status(400).json({
          success: false,
          message: 'Please answer at least one question before submitting for AI grading.',
        });
      }

      const cv = doc.cvId ? await CV.findById(doc.cvId).select('fileName version skills').lean() : null;

      const grading = await evaluateFn({
        jobTitle: doc.jobTitle,
        companyName: doc.companyName,
        difficulty: doc.difficulty,
        language: doc.language,
        cv,
        questions: doc.questions.map((q) => ({
          questionNumber: q.questionNumber,
          category: q.category,
          focusSkill: q.focusSkill,
          questionText: q.questionText,
          userAnswer: q.userAnswer,
        })),
      });

      const evalByNumber = new Map(
        (grading.evaluations || []).map((ev) => [ev.questionNumber, ev])
      );

      for (const q of doc.questions) {
        const ev = evalByNumber.get(q.questionNumber);
        if (ev) {
          q.score = ev.score;
          q.feedback = ev.feedback;
          q.strengths = ev.strengths || [];
          q.improvements = ev.improvements || [];
          q.modelAnswer = ev.modelAnswer || '';
        }
      }

      doc.overallScore = grading.overallScore;
      doc.overallSummary = grading.overallSummary;
      doc.readinessLevel = grading.readinessLevel;
      doc.modelUsed = grading.modelUsed || doc.modelUsed;
      doc.status = 'completed';
      doc.completedAt = new Date();
      doc.markModified('questions');
      await doc.save();

      return res.json({
        success: true,
        message: 'Mock interview graded!',
        data: doc,
      });
    } catch (err) {
      return next(err);
    }
  }

  // DELETE /api/mock-interviews/:id
  async function deleteMockInterview(req, res, next) {
    try {
      const doc = await findOwnedInterview(req.params.id, req.user.id, res);
      if (!doc) return;

      await MockInterview.deleteOne({ _id: doc._id });
      return res.json({
        success: true,
        message: 'Mock interview session deleted.',
        id: String(doc._id),
      });
    } catch (err) {
      return next(err);
    }
  }

  return {
    startMockInterview,
    listMockInterviews,
    getMockInterviewById,
    saveDraftAnswers,
    submitMockInterview,
    deleteMockInterview,
  };
}

const defaultHandlers = createMockInterviewHandlers();

module.exports = {
  ...defaultHandlers,
  createMockInterviewHandlers,
};
