// ============================================================
// FILE: routes/hiringRoutes.js
// PURPOSE: REST endpoints for Module 3 Tier B Anonymized
//          Candidate Search, Shortlisting & Hiring Pipeline
// ============================================================

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  searchCandidates,
  getRecruiterPipeline,
  shortlistCandidate,
  sendInterviewInvite,
  recordHiringOutcome,
  removeFromPipeline,
  getMyInvites,
  respondToInvite,
} = require('../controllers/hiringController');

const router = express.Router();

// Recruiter / Hiring Partner endpoints
router.get('/candidates', requireAuth, requireRole('recruiter'), searchCandidates);
router.get('/pipeline', requireAuth, requireRole('recruiter'), getRecruiterPipeline);
router.post('/shortlist', requireAuth, requireRole('recruiter'), shortlistCandidate);
router.post('/pipeline/:id/invite', requireAuth, requireRole('recruiter'), sendInterviewInvite);
router.patch('/pipeline/:id/outcome', requireAuth, requireRole('recruiter'), recordHiringOutcome);
router.delete('/pipeline/:id', requireAuth, requireRole('recruiter'), removeFromPipeline);

// Learner privacy-consent endpoints
router.get('/my-invites', requireAuth, requireRole('learner'), getMyInvites);
router.patch('/my-invites/:id/respond', requireAuth, requireRole('learner'), respondToInvite);

module.exports = router;
