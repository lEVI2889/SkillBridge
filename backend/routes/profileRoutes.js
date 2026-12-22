const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const controller = require('../controllers/profileController');

const router = express.Router();

router.get('/me', requireAuth, asyncHandler(controller.getMyProfile));
router.put('/me', requireAuth, asyncHandler(controller.updateMyProfile));
router.get('/:slug', asyncHandler(controller.getPublicProfile));

module.exports = router;