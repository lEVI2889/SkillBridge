const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth, requireRole } = require('../middleware/auth');
const controller = require('../controllers/assessmentController');

const router = express.Router();

router.use(requireAuth);

// Instructor / Admin quiz builder
router.get(
  '/course/:courseId/manage',
  requireRole('instructor', 'admin'),
  asyncHandler(controller.getManagedAssessment)
);
router.put(
  '/course/:courseId/manage',
  requireRole('instructor', 'admin'),
  asyncHandler(controller.upsertManagedAssessment)
);

// Learner quiz flow
router.get('/course/:courseId', asyncHandler(controller.getLearnerAssessmentSummary));
router.post('/course/:courseId/start', asyncHandler(controller.startAttempt));
router.post('/attempts/:attemptId/submit', asyncHandler(controller.submitAttempt));

module.exports = router;