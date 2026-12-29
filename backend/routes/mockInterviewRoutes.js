// ============================================================
// FILE: routes/mockInterviewRoutes.js
// PURPOSE: REST endpoints for Module 3 AI Mock Interview Coach
// ============================================================

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  startMockInterview,
  listMockInterviews,
  getMockInterviewById,
  saveDraftAnswers,
  submitMockInterview,
  deleteMockInterview,
} = require('../controllers/mockInterviewController');

const router = express.Router();

router.use(requireAuth, requireRole('learner'));

router.post('/start', startMockInterview);
router.get('/', listMockInterviews);
router.get('/:id', getMockInterviewById);
router.patch('/:id/draft', saveDraftAnswers);
router.post('/:id/submit', submitMockInterview);
router.delete('/:id', deleteMockInterview);

module.exports = router;
