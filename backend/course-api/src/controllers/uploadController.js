const fs = require("fs");
const cloudinary = require("../config/cloudinary");

function requireCloudinary() {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    const error = new Error("Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
    error.status = 503;
    throw error;
  }
}

function streamThumbnail(file) {
  requireCloudinary();
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: "skillbridge/course-thumbnails", resource_type: "image" },
      (error, result) => {
        if (error) return reject(error);
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(file.buffer);
  });
}

async function uploadFile(file, resourceType, folder) {
  requireCloudinary();
  try {
    const result = await cloudinary.uploader.upload(file.path, {
      folder,
      resource_type: resourceType,
      chunk_size: resourceType === "video" ? 6000000 : undefined,
      use_filename: true,
      unique_filename: true,
    });
    return {
      url: result.secure_url,
      publicId: result.public_id,
      durationMinutes: resourceType === "video" && Number.isFinite(result.duration)
        ? Math.ceil(result.duration / 60)
        : undefined,
    };
  } finally {
    fs.unlink(file.path, () => {});
  }
}

async function copyAsset(url, resourceType, folder) {
  requireCloudinary();
  if (!url) return null;
  const result = await cloudinary.uploader.upload(url, {
    folder,
    resource_type: resourceType,
  });
  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
}

async function deleteAsset(publicId, resourceType = "image") {
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
}

async function deleteThumbnail(publicId) {
  if (!publicId) return;
  await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
}

function thumbnailSignature(req, res) {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return res.status(503).json({ message: "Cloudinary uploads are not configured." });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `skillbridge/course-thumbnails/${req.user._id}`;
  const allowed_formats = "jpg,png,jpeg,webp";
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder, allowed_formats }, process.env.CLOUDINARY_API_SECRET);
  res.json({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    timestamp,
    folder,
    allowed_formats,
    signature,
  });
}

async function uploadLessonVideo(req, res) {
  if (!req.file) return res.status(400).json({ success: false, message: "Choose an MP4, WebM, MOV, or M4V video." });
  const uploaded = await uploadFile(req.file, "video", "skillbridge/lesson-videos");
  res.status(201).json({
    success: true,
    video: { url: uploaded.url, publicId: uploaded.publicId, durationMinutes: uploaded.durationMinutes || 0 },
  });
}

async function uploadLessonAttachments(req, res) {
  if (!req.files?.length) return res.status(400).json({ success: false, message: "Choose at least one attachment." });
  const attachments = [];
  for (const file of req.files) {
    const resourceType = ["image/png", "image/jpeg"].includes(file.mimetype) ? "image" : "raw";
    const uploaded = await uploadFile(file, resourceType, "skillbridge/lesson-attachments");
    attachments.push({
      name: file.originalname,
      url: uploaded.url,
      publicId: uploaded.publicId,
      size: file.size,
      mimeType: file.mimetype,
    });
  }
  res.status(201).json({ success: true, attachments });
}

async function uploadThumbnail(req, res) {
  if (!req.file) return res.status(400).json({ message: "Choose a PNG, JPG, or WebP image." });
  const thumbnail = await streamThumbnail(req.file);
  res.status(201).json({ thumbnail, url: thumbnail.url, publicId: thumbnail.publicId });
}

module.exports = { thumbnailSignature, uploadLessonVideo, uploadLessonAttachments, uploadThumbnail, streamThumbnail, uploadFile, copyAsset, deleteAsset, deleteThumbnail };
