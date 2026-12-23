const express = require('express');
const { query, param } = require('express-validator');
const { requireAuth, requireRole, optionalAuth } = require('../../../middleware/auth');
const validate = require('../../../middleware/validate');
const asyncHandler = require('../../../utils/asyncHandler');
const controller = require('../controllers/catalogController');

const router = express.Router();

router.get('/courses', optionalAuth, asyncHandler(controller.listCatalogCourses));
router.get('/courses/:id', optionalAuth, param('id').isMongoId(), validate, asyncHandler(controller.getCatalogCourseDetail));
router.get('/tracks', optionalAuth, asyncHandler(controller.listCatalogTracks));
router.get('/tracks/:id', optionalAuth, param('id').isMongoId(), validate, asyncHandler(controller.getCatalogTrackDetail));
router.get(
  '/recommendations',
  requireAuth,
  requireRole('learner'),
  asyncHandler(controller.getRecommendations)
);
router.get(
  '/tracks/:id/readiness',
  requireAuth,
  requireRole('learner'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.getTrackReadiness)
);

module.exports = router;
