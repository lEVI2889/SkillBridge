const express = require('express');
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const {
  listPublicJobs,
  listMyJobs,
  getJobById,
  listSavedJobs,
  saveJob,
  unsaveJob,
  createJob,
  updateJob,
  closeJob,
  reopenJob,
  deleteJob,
} = require('../controllers/jobPostController');

const router = express.Router();

// Recruiter-owned management routes
router.get('/mine', requireAuth, requireRole('recruiter'), listMyJobs);
router.post('/', requireAuth, requireRole('recruiter'), createJob);
router.patch('/:id', requireAuth, requireRole('recruiter'), updateJob);
router.patch('/:id/close', requireAuth, requireRole('recruiter'), closeJob);
router.patch('/:id/reopen', requireAuth, requireRole('recruiter'), reopenJob);
router.delete('/:id', requireAuth, requireRole('recruiter'), deleteJob);

// Learner saved-job routes (declared before /:id)
router.get('/saved', requireAuth, requireRole('learner'), listSavedJobs);
router.post('/:id/save', requireAuth, requireRole('learner'), saveJob);
router.delete('/:id/save', requireAuth, requireRole('learner'), unsaveJob);

// Public read routes (for downstream Job Browser / Match % / Skill Gap)
router.get('/', optionalAuth, listPublicJobs);
router.get('/:id', optionalAuth, getJobById);

module.exports = router;
