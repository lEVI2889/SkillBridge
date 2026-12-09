const express = require('express');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const controller = require('../controllers/reviewController');

const router = express.Router();

// Specific /reply and /:reviewId routes MUST come before /:targetType/:targetId
router.post('/:reviewId/reply', requireAuth, controller.replyToReview);
router.patch('/:reviewId', requireAuth, controller.updateReview);
router.delete('/:reviewId', requireAuth, controller.deleteReview);

router.get('/:targetType/:targetId', optionalAuth, controller.listReviews);
router.post('/:targetType/:targetId', requireAuth, controller.createReview);

module.exports = router;