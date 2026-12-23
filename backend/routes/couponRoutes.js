const express = require('express');
const mongoose = require('mongoose');
const { body, param } = require('express-validator');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/couponController');

const router = express.Router();

const couponBodyRules = [
  body('code')
    .isString()
    .withMessage('Coupon code is required.')
    .bail()
    .trim()
    .matches(/^[A-Za-z0-9_-]{3,32}$/)
    .withMessage('Coupon code must be 3–32 characters using letters, numbers, hyphens, or underscores.'),
  body('discountType')
    .isIn(['percent', 'fixed'])
    .withMessage('Discount type must be percent or fixed.'),
  body('discountValue')
    .isFloat({ gt: 0 })
    .withMessage('Discount value must be greater than zero.')
    .bail()
    .toFloat(),
  body('expiresAt')
    .isISO8601()
    .withMessage('Provide a valid ISO expiry date and time.')
    .bail()
    .toDate(),
  body('usageLimit')
    .optional({ nullable: true })
    .customSanitizer((val) => (val === '' || val === undefined || val === null ? null : val))
    .custom((val) => val === null || (Number.isInteger(Number(val)) && Number(val) >= 1))
    .withMessage('Total usage limit must be a positive whole number or null.')
    .bail()
    .customSanitizer((val) => (val === null ? null : parseInt(val, 10))),
  body('maxUses')
    .optional({ nullable: true })
    .customSanitizer((val) => (val === '' || val === undefined || val === null ? null : val))
    .custom((val) => val === null || (Number.isInteger(Number(val)) && Number(val) >= 1))
    .withMessage('Max uses must be a positive whole number or unlimited.')
    .bail()
    .customSanitizer((val) => (val === null ? null : parseInt(val, 10))),
  body('perUserLimit')
    .isInt({ min: 1 })
    .withMessage('Per-user limit must be a positive whole number.')
    .bail()
    .toInt(),
  body('applicableCourses')
    .optional()
    .isArray()
    .withMessage('Applicable courses must be provided as an array.')
    .bail()
    .custom((values) =>
      values.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id.trim()))
    )
    .withMessage('Each applicable course ID must be valid.'),
  body('applicableTracks')
    .optional()
    .isArray()
    .withMessage('Applicable tracks must be provided as an array.')
    .bail()
    .custom((values) =>
      values.every((id) => typeof id === 'string' && mongoose.isValidObjectId(id.trim()))
    )
    .withMessage('Each applicable track ID must be valid.'),
  body('isActive').optional().isBoolean().toBoolean(),
  body('startsAt').optional({ values: 'falsy' }).isISO8601().toDate(),
  body('minPurchase').optional().isFloat({ min: 0 }).toFloat(),
  body('applicablePlans')
    .optional()
    .isArray()
    .withMessage('Premium plan applicability must be an array.')
    .bail()
    .custom((plans) => plans.every((plan) => ['monthly', 'yearly'].includes(plan)))
    .withMessage('Premium plans must be monthly or yearly.'),
];

function instructorScopeOnly(req, res, next) {
  if (req.body.scope && req.body.scope !== 'instructor') {
    return res.status(403).json({ message: 'Only admins can create platform coupons.' });
  }
  return next();
}

router.get('/admin', requireAuth, requireRole('admin'), asyncHandler(controller.listAll));
router.post(
  '/admin',
  requireAuth,
  requireRole('admin'),
  couponBodyRules,
  validate,
  asyncHandler(controller.createPlatform)
);
router.put(
  '/admin/:id',
  requireAuth,
  requireRole('admin'),
  param('id').isMongoId(),
  couponBodyRules,
  validate,
  asyncHandler(controller.updatePlatform)
);
router.delete(
  '/admin/:id',
  requireAuth,
  requireRole('admin'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.removePlatform)
);
router.get('/mine', requireAuth, requireRole('instructor'), asyncHandler(controller.listMine));
router.post(
  '/',
  requireAuth,
  requireRole('instructor'),
  instructorScopeOnly,
  couponBodyRules,
  validate,
  asyncHandler(controller.create)
);
router.put(
  '/:id',
  requireAuth,
  requireRole('instructor'),
  instructorScopeOnly,
  param('id').isMongoId(),
  couponBodyRules,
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

module.exports = router;
