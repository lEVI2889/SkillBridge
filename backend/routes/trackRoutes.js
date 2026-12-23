const express = require('express');
const mongoose = require('mongoose');
const { body, param } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/trackController');

const router = express.Router();

const trackBodyRules = [
  body('title')
    .isString()
    .withMessage('Track title is required.')
    .bail()
    .trim()
    .isLength({ min: 3, max: 180 })
    .withMessage('Track title must be between 3 and 180 characters.'),
  body('description')
    .isString()
    .withMessage('Track description is required.')
    .bail()
    .trim()
    .isLength({ min: 20, max: 10000 })
    .withMessage('Track description must be between 20 and 10000 characters.'),
  body('courses')
    .isArray({ min: 1 })
    .withMessage('Select at least one course for the career track.')
    .bail()
    .custom((values) =>
      values.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id.trim()))
    )
    .withMessage('Every course reference must be a valid course identifier.'),
  body('thumbnailUrl')
    .optional({ values: 'falsy' })
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Thumbnail URL must use http:// or https://.'),
  body('targetRole').optional({ values: 'falsy' }).isString().trim().isLength({ max: 120 }),
  body('price')
    .isFloat({ min: 0 })
    .withMessage('Track price must be zero or a positive BDT amount.')
    .bail()
    .toFloat(),
  body('isFree')
    .isBoolean()
    .withMessage('Specify whether this track is free.')
    .bail()
    .toBoolean(),
];

router.get('/', asyncHandler(controller.listPublished));
router.get(
  '/:id/readiness',
  requireAuth,
  requireRole('learner'),
  param('id').isMongoId(),
  validate,
  asyncHandler(require('../course-api/src/controllers/catalogController').getTrackReadiness)
);
router.get('/mine', requireAuth, requireRole('instructor'), asyncHandler(controller.listMine));
router.post(
  '/',
  requireAuth,
  requireRole('instructor'),
  trackBodyRules,
  validate,
  asyncHandler(controller.create)
);
router.put(
  '/:id',
  requireAuth,
  requireRole('instructor'),
  param('id').isMongoId(),
  trackBodyRules,
  validate,
  asyncHandler(controller.update)
);
router.delete(
  '/:id',
  requireAuth,
  requireRole('instructor'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.remove)
);
router.post(
  '/:id/publish',
  requireAuth,
  requireRole('instructor'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.publish)
);

module.exports = router;
