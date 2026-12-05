const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const controller = require('../controllers/uploadController');

const router = express.Router();

router.get(
  '/cloudinary-signature',
  requireAuth,
  requireRole('instructor'),
  controller.thumbnailSignature
);

module.exports = router;
