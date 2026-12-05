const express = require('express');
const { body, param } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/courseController');

const router = express.Router();

const courseBodyRules = [
  body('title')
    .isString()
    .withMessage('Course title is required.')
    .bail()
    .trim()
    .isLength({ min: 3, max: 180 })
    .withMessage('Course title must be between 3 and 180 characters.'),
  body('description')
    .isString()
    .withMessage('Course description is required.')
    .bail()
    .trim()
    .isLength({ min: 20, max: 10000 })
    .withMessage('Course description must be between 20 and 10000 characters.'),
  body('level')
    .isIn(['beginner', 'intermediate', 'advanced', 'all-levels'])
    .withMessage('Choose a valid course level.'),
  body('skills')
    .isArray({ min: 1 })
    .withMessage('Select at least one skill.')
    .bail()
    .custom((values) => values.every((id) => typeof id === 'string'))
    .withMessage('Each selected skill must have a valid identifier.'),
  body('thumbnailUrl')
    .optional({ values: 'falsy' })
    .isURL({ protocols: ['http', 'https'], require_protocol: true })
    .withMessage('Thumbnail URL must use http:// or https://.'),
  body('price')
    .isFloat({ min: 0 })
    .withMessage('Course price must be zero or a positive BDT amount.')
    .bail()
    .toFloat(),
  body('isFree').isBoolean().withMessage('Specify whether this course is free.').bail().toBoolean(),
  body('sections').isArray().withMessage('Sections must be provided as a list.'),
  body('submitForApproval').optional().isBoolean().toBoolean(),
];

router.get('/', asyncHandler(controller.listPublished));
router.get('/mine', requireAuth, requireRole('instructor'), asyncHandler(controller.listMine));
router.get('/:id', param('id').isMongoId(), validate, asyncHandler(controller.getPublishedDetails));
router.post(
  '/',
  requireAuth,
  requireRole('instructor'),
  courseBodyRules,
  validate,
  asyncHandler(controller.create)
);
router.put(
  '/:id',
  requireAuth,
  requireRole('instructor'),
  param('id').isMongoId(),
  courseBodyRules,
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
  '/:id/submit',
  requireAuth,
  requireRole('instructor'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.submit)
);
router.get(
  '/:id/content',
  requireAuth,
  requireRole('learner'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.learnerContent)
);

module.exports = router;
