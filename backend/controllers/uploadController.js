const cloudinary = require('../config/cloudinary');

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_IMAGE_FORMATS = ['jpg', 'png', 'jpeg', 'webp'];
const MAX_THUMBNAIL_SIZE_BYTES = Number(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024;

function thumbnailSignature(req, res) {
  const { mimeType, fileType, fileSize } = req.query || {};

  if (mimeType !== undefined && String(mimeType).trim() !== '') {
    const normalizedMime = String(mimeType).trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.includes(normalizedMime)) {
      return res.status(400).json({
        message: 'Unsupported thumbnail file type. Allowed types: image/jpeg, image/png, image/webp.',
      });
    }
  }

  if (fileType !== undefined && String(fileType).trim() !== '') {
    const normalizedType = String(fileType).trim().toLowerCase();
    if (
      !ALLOWED_IMAGE_FORMATS.includes(normalizedType) &&
      !ALLOWED_IMAGE_MIME_TYPES.includes(normalizedType)
    ) {
      return res.status(400).json({
        message: 'Unsupported thumbnail format. Allowed formats: jpg, jpeg, png, webp.',
      });
    }
  }

  if (fileSize !== undefined && String(fileSize).trim() !== '') {
    const numericSize = Number(fileSize);
    if (
      !Number.isFinite(numericSize) ||
      numericSize <= 0 ||
      numericSize > MAX_THUMBNAIL_SIZE_BYTES
    ) {
      return res.status(400).json({
        message: `Thumbnail size must be between 1 byte and ${MAX_THUMBNAIL_SIZE_BYTES} bytes.`,
      });
    }
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({ message: 'Cloudinary uploads are not configured.' });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `skillbridge/course-thumbnails/${req.user.id}`;
  const allowed_formats = ALLOWED_IMAGE_FORMATS.join(',');

  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder, allowed_formats },
    apiSecret
  );

  return res.json({
    cloudName,
    apiKey,
    timestamp,
    folder,
    allowed_formats,
    allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
    maxFileSize: MAX_THUMBNAIL_SIZE_BYTES,
    signature,
  });
}

module.exports = {
  thumbnailSignature,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_IMAGE_FORMATS,
  MAX_THUMBNAIL_SIZE_BYTES,
};
