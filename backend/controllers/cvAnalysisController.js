// ============================================================
// FILE: controllers/cvAnalysisController.js
// PURPOSE: Business logic for AI CV Analysis, Scan Quota & History
// ============================================================
// HOW IT WORKS:
// 1. Determines whether the learner is Free or Premium by checking
//    User.subscriptionStatus / Subscription expiration
// 2. Counts this month's scans in CVAnalysis for Free users (default 3/month)
// 3. Loads the learner's active CV (or specified owned CV)
// 4. Calls OpenAI via services/cvAnalyzer.js and stores the report
// 5. Applies Free vs. Premium detail gating when serializing the report
// ============================================================

const mongoose = require('mongoose');
const CV = require('../models/CV');
const CVAnalysis = require('../models/CVAnalysis');
const User = require('../models/User');
const Subscription = require('../models/Subscription');
const { analyzeCVWithOpenAI } = require('../services/cvAnalyzer');

const DEFAULT_FREE_MONTHLY_SCANS = 3;
const FREE_SUGGESTION_PREVIEW_LIMIT = 3;

function getFreeMonthlyLimit() {
  const raw = Number(process.env.FREE_MONTHLY_CV_SCANS);
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_FREE_MONTHLY_SCANS;
}

function getCurrentMonthWindow(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return { start, end };
}

/**
 * Determine whether the learner currently holds an active SkillBridge Premium subscription.
 */
async function checkIsPremiumLearner(userId) {
  const now = new Date();
  if (mongoose.Types.ObjectId.isValid(String(userId))) {
    const userDoc = await User.findById(userId)
      .select('subscriptionStatus subscriptionExpiresAt')
      .lean();
    if (
      userDoc &&
      userDoc.subscriptionStatus === 'active' &&
      userDoc.subscriptionExpiresAt &&
      new Date(userDoc.subscriptionExpiresAt) > now
    ) {
      return true;
    }

    const activeSub = await Subscription.findOne({
      user: userId,
      status: 'active',
      expiresAt: { $gt: now },
    })
      .select('_id')
      .lean();
    if (activeSub) return true;
  }
  return false;
}

/**
 * Build monthly scan quota summary for a learner.
 */
async function getLearnerQuota(userId) {
  const isPremium = await checkIsPremiumLearner(userId);
  const { start, end } = getCurrentMonthWindow();
  const usedThisMonth = await CVAnalysis.countDocuments({
    userId: String(userId),
    createdAt: { $gte: start, $lt: end },
  });

  const monthlyLimit = isPremium ? null : getFreeMonthlyLimit();
  const remaining = isPremium ? null : Math.max(0, monthlyLimit - usedThisMonth);

  return {
    plan: isPremium ? 'premium' : 'free',
    isPremium,
    usedThisMonth,
    monthlyLimit,
    remaining,
    detailedSuggestionsEnabled: isPremium,
    resetsAt: end.toISOString(),
  };
}

/**
 * Apply Free vs. Premium visibility rules to line-by-line suggestions:
 * - Premium: all suggestions + concrete suggestedRewrite text
 * - Free: top 3 suggestions without detailed suggestedRewrite text
 */
function serializeAnalysisReport(doc, isPremium) {
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const allSuggestions = Array.isArray(plain.suggestions) ? plain.suggestions : [];

  if (isPremium) {
    return {
      ...plain,
      detailedSuggestionsLocked: false,
      totalSuggestionsCount: allSuggestions.length,
      lockedSuggestionsCount: 0,
      suggestions: allSuggestions,
    };
  }

  const visibleSuggestions = allSuggestions
    .slice(0, FREE_SUGGESTION_PREVIEW_LIMIT)
    .map(({ suggestedRewrite, ...basic }) => ({
      ...basic,
      suggestedRewrite: '',
    }));

  return {
    ...plain,
    detailedSuggestionsLocked: true,
    totalSuggestionsCount: allSuggestions.length,
    lockedSuggestionsCount: Math.max(0, allSuggestions.length - visibleSuggestions.length),
    suggestions: visibleSuggestions,
  };
}

/**
 * Factory allowing dependency injection of analyzeFn for tests.
 */
function createCVAnalysisHandlers({ analyzeFn = analyzeCVWithOpenAI } = {}) {
  // GET /api/cv-analysis/quota
  async function getQuota(req, res, next) {
    try {
      const quota = await getLearnerQuota(req.user.id);
      return res.json({ success: true, quota });
    } catch (err) {
      return next(err);
    }
  }

  // POST /api/cv-analysis/analyze
  async function analyzeActiveCV(req, res, next) {
    try {
      const userId = String(req.user.id);
      const { language = 'en', cvId } = req.body || {};

      if (!['en', 'bn'].includes(language)) {
        return res.status(400).json({
          success: false,
          message: 'Language must be either "en" (English) or "bn" (Bangla).',
        });
      }

      // 1. Enforce monthly scan limit for Free users
      const quota = await getLearnerQuota(userId);
      if (!quota.isPremium && quota.remaining <= 0) {
        return res.status(403).json({
          success: false,
          code: 'SCAN_LIMIT_REACHED',
          message: `Free plan limit reached (${quota.monthlyLimit} CV scans/month). Upgrade to SkillBridge Premium for unlimited scans and detailed line rewrites.`,
          quota,
        });
      }

      // 2. Locate target CV (specified cvId or learner's active CV)
      let cv;
      if (cvId) {
        if (!mongoose.Types.ObjectId.isValid(String(cvId))) {
          return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
        }
        cv = await CV.findById(cvId);
        if (!cv) {
          return res.status(404).json({ success: false, message: 'CV not found.' });
        }
        if (String(cv.userId) !== userId) {
          return res.status(403).json({ success: false, message: 'Forbidden: you do not own this CV.' });
        }
      } else {
        cv = await CV.findOne({ userId, isActive: true });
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
          message:
            'Your active CV has no extracted text (it may be an image-only scan). Upload a text-based PDF or DOCX file first.',
        });
      }

      // 3. Run OpenAI analysis
      const result = await analyzeFn({ cv, language });

      // 4. Persist report in MongoDB
      const analysisDoc = await CVAnalysis.create({
        userId,
        cvId: cv._id,
        cvName: cv.fileName,
        cvVersion: cv.version || 1,
        targetRole: cv.targetRole || '',
        language: result.language,
        overallScore: result.overallScore,
        breakdown: result.breakdown,
        summary: result.summary,
        suggestions: result.suggestions,
        suggestedSkills: result.suggestedSkills,
        planAtScan: quota.isPremium ? 'premium' : 'free',
        modelUsed: result.modelUsed,
      });

      const updatedQuota = await getLearnerQuota(userId);

      return res.status(201).json({
        success: true,
        message: 'AI CV analysis completed successfully!',
        data: serializeAnalysisReport(analysisDoc, quota.isPremium),
        quota: updatedQuota,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/cv-analysis/history
  async function getAnalysisHistory(req, res, next) {
    try {
      const userId = String(req.user.id);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));

      const history = await CVAnalysis.find({ userId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .select(
          'cvId cvName cvVersion targetRole language overallScore breakdown planAtScan modelUsed createdAt'
        )
        .lean();

      return res.json({
        success: true,
        count: history.length,
        data: history,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/cv-analysis/:analysisId
  async function getAnalysisById(req, res, next) {
    try {
      const { analysisId } = req.params;
      if (!mongoose.Types.ObjectId.isValid(String(analysisId))) {
        return res.status(400).json({ success: false, message: 'Invalid analysis ID format.' });
      }

      const analysis = await CVAnalysis.findById(analysisId);
      if (!analysis) {
        return res.status(404).json({ success: false, message: 'Analysis report not found.' });
      }

      if (String(analysis.userId) !== String(req.user.id)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not own this analysis report.',
        });
      }

      const isPremium = await checkIsPremiumLearner(req.user.id);
      return res.json({
        success: true,
        data: serializeAnalysisReport(analysis, isPremium),
      });
    } catch (err) {
      return next(err);
    }
  }

  return {
    getQuota,
    analyzeActiveCV,
    getAnalysisHistory,
    getAnalysisById,
  };
}

const defaultHandlers = createCVAnalysisHandlers();

module.exports = {
  ...defaultHandlers,
  createCVAnalysisHandlers,
  getFreeMonthlyLimit,
  checkIsPremiumLearner,
  getLearnerQuota,
  serializeAnalysisReport,
};
