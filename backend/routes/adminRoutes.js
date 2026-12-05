const express = require('express');
const { body, param } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/courseController');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));
router.get('/pending', asyncHandler(controller.listPending));
router.post(
  '/:id/review',
  param('id').isMongoId(),
  body('decision').isIn(['approve', 'reject']),
  body('reason').optional().isString().isLength({ max: 1000 }),
  validate,
  asyncHandler(controller.review)
);

module.exports = router;
