const express = require('express');
const multer = require('multer');
const { requireAuth, requireRole } = require('../middleware/auth');
const controller = require('../controllers/uploadController');

const router = express.Router();

const thumbnailUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: controller.MAX_THUMBNAIL_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const mime = String(file?.mimetype || '').toLowerCase();
    if (!controller.ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
      const err = new Error(
        'Unsupported thumbnail file type. Allowed types: image/jpeg, image/png, image/webp.'
      );
      err.status = 400;
      return cb(err, false);
    }
    return cb(null, true);
  },
});

const lessonAttachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: controller.MAX_THUMBNAIL_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (!controller.isAllowedAttachment(file)) {
      const err = new Error(
        `Unsupported lesson attachment. Allowed file types: ${controller.ALLOWED_ATTACHMENT_EXTENSIONS.join(', ')}.`
      );
      err.status = 400;
      return cb(err, false);
    }
    return cb(null, true);
  },
});

router.get(
  '/cloudinary-signature',
  requireAuth,
  requireRole('instructor'),
  controller.thumbnailSignature
);

router.post(
  '/thumbnail',
  requireAuth,
  requireRole('instructor'),
  thumbnailUpload.single('thumbnail'),
  controller.uploadThumbnail
);

router.post(
  '/lesson-attachment',
  requireAuth,
  requireRole('instructor'),
  lessonAttachmentUpload.single('attachment'),
  controller.uploadLessonAttachment
);

router.post(
  '/report-evidence',
  requireAuth,
  thumbnailUpload.single('screenshot'),
  controller.uploadReportEvidence
);

module.exports = router;