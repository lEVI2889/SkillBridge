const express = require('express');
const { requireAuth, requireRole } = require('../../../middleware/auth');
const asyncHandler = require('../../../utils/asyncHandler');
const outcomes = require('../controllers/outcomesController');
const earnings = require('../controllers/earningsPayoutController');
const payouts = require('../controllers/payoutController');

const router = express.Router();

router.get(
  '/dashboard/outcomes',
  requireAuth,
  requireRole('instructor', 'admin'),
  asyncHandler(outcomes.outcomes)
);
router.post(
  '/dashboard/outcomes/employment',
  requireAuth,
  requireRole('instructor', 'admin'),
  asyncHandler(outcomes.recordEmploymentOutcome)
);
router.get('/earnings/mine', requireAuth, requireRole('instructor'), asyncHandler(earnings.earningsMine));
router.get('/earnings/summary', requireAuth, requireRole('instructor'), asyncHandler(earnings.earningsSummary));
router.post('/payouts', requireAuth, requireRole('instructor'), asyncHandler(payouts.createPayout));
router.get('/payouts/mine', requireAuth, requireRole('instructor'), asyncHandler(payouts.myPayouts));
router.post('/payouts/:id/cancel', requireAuth, requireRole('instructor'), asyncHandler(payouts.cancelPayout));
router.get('/admin/payouts', requireAuth, requireRole('admin'), asyncHandler(payouts.adminPayouts));
router.post('/admin/payouts/:id/approve', requireAuth, requireRole('admin'), asyncHandler(payouts.approvePayout));
router.post('/admin/payouts/:id/reject', requireAuth, requireRole('admin'), asyncHandler(payouts.rejectPayout));
router.post('/admin/payouts/:id/mark-paid', requireAuth, requireRole('admin'), asyncHandler(payouts.markPaidPayout));

module.exports = router;
