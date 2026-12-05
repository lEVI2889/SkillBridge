const express = require('express');
const { requireAuth, optionalAuth, isDevAuthEnabled } = require('../../../middleware/auth');
const {
  getMeta,
  resetDemoData,
  listThreads,
  createThread,
  getThreadDetail,
  updateThread,
  deleteThread,
  toggleAcceptedAnswer,
} = require('../controllers/thread.controller');
const {
  createReply,
  updateReply,
  deleteReply,
} = require('../controllers/reply.controller');
const { toggleVote } = require('../controllers/vote.controller');

const router = express.Router();

// Public metadata & read routes (optionalAuth enriches hasUpvoted when signed in)
router.get('/meta', optionalAuth, getMeta);
router.get('/threads', optionalAuth, listThreads);
router.get('/threads/:id', optionalAuth, getThreadDetail);

// Local-dev-only reset endpoint (disabled outside local development)
router.post(
  '/dev/reset',
  (req, res, next) => {
    if (!isDevAuthEnabled()) {
      return res.status(404).json({ message: 'Not found.' });
    }
    return next();
  },
  requireAuth,
  resetDemoData
);

// Authenticated write routes (author-only mutations enforced in controllers)
router.post('/threads', requireAuth, createThread);
router.patch('/threads/:id', requireAuth, updateThread);
router.delete('/threads/:id', requireAuth, deleteThread);
router.patch('/threads/:id/accept', requireAuth, toggleAcceptedAnswer);

router.post('/threads/:threadId/replies', requireAuth, createReply);
router.patch('/replies/:replyId', requireAuth, updateReply);
router.delete('/replies/:replyId', requireAuth, deleteReply);

router.post('/votes/toggle', requireAuth, toggleVote);

module.exports = router;
