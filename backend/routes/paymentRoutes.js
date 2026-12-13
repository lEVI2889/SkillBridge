const express = require('express');
const { body, param } = require('express-validator');
const rateLimit = require('express-rate-limit');
const { requireAuth, requireRole } = require('../middleware/auth');
const validate = require('../middleware/validate');
const asyncHandler = require('../utils/asyncHandler');
const controller = require('../controllers/paymentController');

const router = express.Router();

const callbackLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => (process.env.NODE_ENV === 'test' ? 1000 : 30),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});
const purchaseLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => (process.env.NODE_ENV === 'test' ? 1000 : 15),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

const couponRules = [
  body('code').isString().trim().isLength({ min: 3, max: 32 }),
  body('itemType').isIn(['course', 'careerTrack']),
  body('itemId').isMongoId(),
];

router.get('/pricing', asyncHandler(controller.pricing));
router.post(
  '/coupon/validate',
  requireAuth,
  requireRole('learner'),
  purchaseLimiter,
  couponRules,
  validate,
  asyncHandler(controller.validateCoupon)
);
router.post(
  '/checkout',
  requireAuth,
  requireRole('learner'),
  purchaseLimiter,
  [
    body('itemType').isIn(['course', 'careerTrack', 'premium']),
    body('itemId')
      .if((_value, { req }) => req.body.itemType !== 'premium')
      .isMongoId(),
    body('plan').optional({ values: 'falsy' }).isIn(['monthly', 'yearly']),
    body('couponCode').optional({ values: 'falsy' }).isString().trim().isLength({ min: 3, max: 32 }),
    body('phone').optional({ values: 'falsy' }).isString().trim().isLength({ min: 8, max: 20 }),
  ],
  validate,
  asyncHandler(controller.checkout)
);

router.post('/callback/success', callbackLimiter, asyncHandler(controller.successCallback));
router.get('/callback/success', callbackLimiter, asyncHandler(controller.successCallback));
router.post('/callback/fail', callbackLimiter, asyncHandler(controller.failureCallback));
router.get('/callback/fail', callbackLimiter, asyncHandler(controller.failureCallback));
router.post('/callback/cancel', callbackLimiter, asyncHandler(controller.cancelCallback));
router.get('/callback/cancel', callbackLimiter, asyncHandler(controller.cancelCallback));
router.post('/callback/ipn', callbackLimiter, asyncHandler(controller.ipnCallback));

router.get('/subscription/me', requireAuth, asyncHandler(controller.mySubscription));
router.get('/status/:transactionId', requireAuth, asyncHandler(controller.paymentStatus));
router.get(
  '/sales/mine',
  requireAuth,
  requireRole('instructor'),
  asyncHandler(controller.instructorSales)
);
router.get(
  '/admin',
  requireAuth,
  requireRole('admin'),
  asyncHandler(controller.adminListPayments)
);
router.post(
  '/admin/:id/refund',
  requireAuth,
  requireRole('admin'),
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.adminRefundPayment)
);

router.get('/mine', requireAuth, asyncHandler(controller.myPayments));
router.get('/enrollments', requireAuth, requireRole('learner'), asyncHandler(controller.myEnrollments));
router.get(
  '/:id/receipt',
  requireAuth,
  param('id').isMongoId(),
  validate,
  asyncHandler(controller.receipt)
);

module.exports = router;
