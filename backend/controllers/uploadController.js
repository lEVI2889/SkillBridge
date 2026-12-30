const cloudinary = require('../config/cloudinary');
const { configureCloudinary, getCloudinaryCredentials } = require('../config/cloudinary');
const { randomUUID } = require('node:crypto');
const path = require('node:path');

const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_IMAGE_FORMATS = ['jpg', 'png', 'jpeg', 'webp'];
const MAX_THUMBNAIL_SIZE_BYTES = Number(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_MIME_TYPES = {
  '.csv': ['text/csv', 'application/csv', 'application/vnd.ms-excel'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.jpeg': ['image/jpeg'],
  '.jpg': ['image/jpeg'],
  '.pdf': ['application/pdf'],
  '.png': ['image/png'],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.txt': ['text/plain'],
  '.webp': ['image/webp'],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.zip': ['application/zip', 'application/x-zip-compressed'],
};
const ALLOWED_ATTACHMENT_EXTENSIONS = Object.keys(ALLOWED_ATTACHMENT_MIME_TYPES);

/**
 * Inspect file header magic bytes so spoofed Content-Type headers cannot bypass
 * image format enforcement. Returns normalized format ('jpeg' | 'png' | 'webp') or null.
 */
function detectImageFormatFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  // WebP: "RIFF" <4 bytes> "WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function getInstructorThumbnailFolder(userId) {
  return `skillbridge/course-thumbnails/${userId}`;
}

function getInstructorAttachmentFolder(userId) {
  return `skillbridge/course-attachments/${userId}`;
}

function isAllowedAttachment(file) {
  const extension = path.extname(String(file?.originalname || '')).toLowerCase();
  const mimeType = String(file?.mimetype || '').toLowerCase();
  return ALLOWED_ATTACHMENT_MIME_TYPES[extension]?.includes(mimeType)
    || mimeType === 'application/octet-stream';
}

/**
 * Direct-upload signature endpoint (kept compatible with existing direct Cloudinary form uploads).
 * Note: Cloudinary /image/upload signatures bind folder, allowed_formats, and optional upload_preset,
 * NOT per-request file size. Actual direct-upload size limits require either configuring a signed
 * CLOUDINARY_UPLOAD_PRESET on the Cloudinary dashboard or routing uploads through POST /api/uploads/thumbnail.
 */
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
        message: `Thumbnail size hint must be between 1 byte and ${MAX_THUMBNAIL_SIZE_BYTES} bytes.`,
      });
    }
  }

  const { cloudName, apiKey, apiSecret, uploadPreset } = getCloudinaryCredentials();
  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({ message: 'Cloudinary uploads are not configured.' });
  }

  configureCloudinary();

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = getInstructorThumbnailFolder(req.user.id);
  const allowed_formats = ALLOWED_IMAGE_FORMATS.join(',');
  const paramsToSign = { timestamp, folder, allowed_formats };
  if (uploadPreset) {
    paramsToSign.upload_preset = uploadPreset;
  }

  const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);

  return res.json({
    cloudName,
    apiKey,
    timestamp,
    folder,
    allowed_formats,
    ...(uploadPreset ? { upload_preset: uploadPreset } : {}),
    allowedMimeTypes: ALLOWED_IMAGE_MIME_TYPES,
    maxFileSize: MAX_THUMBNAIL_SIZE_BYTES,
    sizeEnforcedServerSide: false,
    sizeEnforcedByPreset: Boolean(uploadPreset),
    recommendedUploadEndpoint: '/api/uploads/thumbnail',
    signature,
  });
}

/**
 * Reliable server-enforced thumbnail upload endpoint:
 * - Requires authenticated instructor (requireAuth + requireRole('instructor'))
 * - Enforces actual HTTP payload byte limit via Multer memoryStorage (MAX_THUMBNAIL_SIZE_BYTES)
 * - Validates both MIME type and binary magic bytes (JPEG, PNG, WebP)
 * - Streams directly to Cloudinary inside the instructor-scoped folder without exposing API keys/secrets
 */
async function uploadThumbnail(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Thumbnail image file is required.' });
    }

    if (req.file.size <= 0 || req.file.buffer.length > MAX_THUMBNAIL_SIZE_BYTES) {
      return res.status(400).json({
        message: `Thumbnail file size must be between 1 byte and ${MAX_THUMBNAIL_SIZE_BYTES} bytes.`,
      });
    }

    const detectedFormat = detectImageFormatFromBuffer(req.file.buffer);
    if (!detectedFormat) {
      return res.status(400).json({
        message: 'Invalid image content. Only genuine JPEG, PNG, and WebP images are allowed.',
      });
    }

    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
      return res.status(503).json({ message: 'Cloudinary uploads are not configured.' });
    }

    configureCloudinary();

    const folder = getInstructorThumbnailFolder(req.user.id);
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: 'image',
          allowed_formats: ALLOWED_IMAGE_FORMATS,
          use_filename: false,
          unique_filename: true,
        },
        (error, uploaded) => {
          if (error) return reject(error);
          return resolve(uploaded);
        }
      );
      stream.end(req.file.buffer);
    });

    if (!result || !result.secure_url) {
      return res.status(502).json({ message: 'Cloudinary upload failed to return a secure URL.' });
    }

    return res.status(201).json({
      url: result.secure_url,
      publicId: result.public_id || '',
      format: result.format || detectedFormat,
      bytes: Number.isFinite(result.bytes) ? result.bytes : req.file.buffer.length,
      folder,
    });
  } catch (err) {
    return next(err);
  }
}

async function uploadLessonAttachment(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Lesson attachment file is required.' });
    }
    if (req.file.size <= 0 || req.file.buffer.length <= 0) {
      return res.status(400).json({ message: 'Lesson attachment cannot be empty.' });
    }
    if (!isAllowedAttachment(req.file)) {
      return res.status(400).json({
        message: `Unsupported lesson attachment. Allowed file types: ${ALLOWED_ATTACHMENT_EXTENSIONS.join(', ')}.`,
      });
    }

    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
      return res.status(503).json({ message: 'Cloudinary uploads are not configured.' });
    }

    configureCloudinary();
    const folder = getInstructorAttachmentFolder(req.user.id);
    const extension = path.extname(req.file.originalname).toLowerCase();
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          public_id: `${randomUUID()}${extension}`,
          resource_type: 'raw',
          use_filename: false,
          unique_filename: false,
        },
        (error, uploaded) => {
          if (error) return reject(error);
          return resolve(uploaded);
        }
      );
      stream.end(req.file.buffer);
    });

    if (!result || !result.secure_url) {
      return res.status(502).json({ message: 'Cloudinary upload failed to return a secure URL.' });
    }

    const name = String(req.file.originalname || 'Lesson attachment')
      .split(/[\\/]/)
      .pop()
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .slice(0, 180);
    return res.status(201).json({
      name: name || 'Lesson attachment',
      url: result.secure_url,
      publicId: result.public_id || '',
      format: extension.slice(1),
      bytes: Number.isFinite(result.bytes) ? result.bytes : req.file.buffer.length,
      folder,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  thumbnailSignature,
  uploadThumbnail,
  uploadLessonAttachment,
  uploadReportEvidence,
  detectImageFormatFromBuffer,
  getInstructorThumbnailFolder,
  getInstructorAttachmentFolder,
  isAllowedAttachment,
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_IMAGE_FORMATS,
  ALLOWED_ATTACHMENT_EXTENSIONS,
  MAX_THUMBNAIL_SIZE_BYTES,
};


function getReportEvidenceFolder(userId) {
  return `skillbridge/report-evidence/${userId}`;
}

async function uploadReportEvidence(req, res, next) {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ message: 'Evidence screenshot image file is required.' });
    }

    if (req.file.size <= 0 || req.file.buffer.length > MAX_THUMBNAIL_SIZE_BYTES) {
      return res.status(400).json({
        message: `Screenshot file size must be between 1 byte and ${MAX_THUMBNAIL_SIZE_BYTES} bytes.`,
      });
    }

    const detectedFormat = detectImageFormatFromBuffer(req.file.buffer);
    if (!detectedFormat) {
      return res.status(400).json({
        message: 'Invalid image content. Only genuine JPEG, PNG, and WebP screenshots are allowed.',
      });
    }

    const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
    if (!cloudName || !apiKey || !apiSecret) {
      return res.status(503).json({ message: 'Cloudinary uploads are not configured.' });
    }

    configureCloudinary();

    const folder = getReportEvidenceFolder(req.user.id);
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: 'image',
          allowed_formats: ALLOWED_IMAGE_FORMATS,
          use_filename: false,
          unique_filename: true,
        },
        (error, uploaded) => {
          if (error) return reject(error);
          return resolve(uploaded);
        }
      );
      stream.end(req.file.buffer);
    });

    if (!result || !result.secure_url) {
      return res.status(502).json({ message: 'Cloudinary upload failed to return a secure URL.' });
    }

    return res.status(201).json({
      url: result.secure_url,
      publicId: result.public_id || '',
      format: result.format || detectedFormat,
      bytes: Number.isFinite(result.bytes) ? result.bytes : req.file.buffer.length,
      folder,
    });
  } catch (err) {
    return next(err);
  }
}