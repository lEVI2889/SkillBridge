const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth, requireRole } = require('../middleware/auth');
const controller = require('../controllers/mentorshipController');

const router = express.Router();

// Public discovery & OAuth redirect callback (authenticated via HMAC-signed state)
router.get('/mentors', asyncHandler(controller.listMentors));
router.get('/mentors/:slug', asyncHandler(controller.getMentorBySlug));
router.get('/mentors/:slug/slots', asyncHandler(controller.getMentorSlots));
router.get('/google/callback', asyncHandler(controller.handleGoogleCallback));

// Authenticated routes
router.use(requireAuth);

router.get('/google/status', asyncHandler(controller.getGoogleStatus));
router.post('/google/connect', asyncHandler(controller.startGoogleConnect));
router.patch('/google/settings', asyncHandler(controller.updateGoogleSettings));
router.delete('/google/disconnect', asyncHandler(controller.disconnectGoogleAccount));

router.get('/mentor/profile', requireRole('instructor'), asyncHandler(controller.getMyMentorProfile));
router.put('/mentor/profile', requireRole('instructor'), asyncHandler(controller.upsertMyMentorProfile));

router.post('/sessions', asyncHandler(controller.createSession));
router.get('/sessions', asyncHandler(controller.listSessions));
router.get('/sessions/:id', asyncHandler(controller.getSessionById));
router.get('/sessions/:id/ics', asyncHandler(controller.downloadSessionIcs));
router.patch('/sessions/:id/status', asyncHandler(controller.updateSessionStatus));
router.patch('/sessions/:id/reschedule', asyncHandler(controller.rescheduleSession));
router.post('/sessions/:id/sync-calendar', asyncHandler(controller.syncSessionCalendar));

module.exports = router;