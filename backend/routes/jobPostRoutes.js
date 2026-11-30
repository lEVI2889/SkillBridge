const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  listPublicJobs,
  listMyJobs,
  getJobById,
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

// Public read routes (for downstream Job Browser / Match % / Skill Gap)
router.get('/', listPublicJobs);
router.get('/:id', getJobById);

module.exports = router;
