// ============================================================
// FILE: routes/cvAnalysisRoutes.js
// PURPOSE: REST endpoints for Module 2 AI CV Analysis
// ============================================================

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  getQuota,
  analyzeActiveCV,
  getAnalysisHistory,
  getAnalysisById,
} = require('../controllers/cvAnalysisController');

const router = express.Router();

// All AI CV analysis endpoints require an authenticated learner
router.use(requireAuth, requireRole('learner'));

router.get('/quota', getQuota);
router.get('/history', getAnalysisHistory);
router.post('/analyze', analyzeActiveCV);
router.get('/:analysisId', getAnalysisById);

module.exports = router;
