const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const controller = require('../controllers/certificateController');

const router = express.Router();

router.get('/mine', requireAuth, asyncHandler(controller.listMine));
router.get('/:code/verify', asyncHandler(controller.verifyCertificate));
router.get('/:code/pdf', asyncHandler(controller.downloadCertificatePdf));

module.exports = router;