const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const controller = require('../controllers/reportController');

const router = express.Router();

// Authenticated user reporting endpoints
router.post('/', requireAuth, controller.createReport);
router.get('/mine', requireAuth, controller.listMyReports);

// Admin grouped & prioritized moderation queue
router.get('/admin/grouped', requireAuth, requireRole('admin'), controller.listGroupedAdminReports);
router.patch(
  '/admin/:targetType/:targetId',
  requireAuth,
  requireRole('admin'),
  controller.resolveGroupedReports
);

module.exports = router;