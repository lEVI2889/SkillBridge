const express = require("express");
const multer = require("multer");
const os = require("os");
const path = require("path");
const { currentUser, requireRole } = require("../middleware/devAuth");
const controller = require("../controllers/uploadController");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      return callback(Object.assign(new Error("Only PNG, JPG, and WebP images are allowed."), { status: 400 }));
    }
    callback(null, true);
  },
});

const diskStorage = multer.diskStorage({
  destination: os.tmpdir(),
  filename(req, file, callback) {
    callback(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname)}`);
  },
});

const videoUpload = multer({
  storage: diskStorage,
  limits: { fileSize: Number(process.env.LESSON_VIDEO_MAX_MB || 200) * 1024 * 1024 },
  fileFilter(req, file, callback) {
    if (!["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"].includes(file.mimetype)) {
      return callback(Object.assign(new Error("Only MP4, WebM, MOV, or M4V videos are allowed."), { status: 400 }));
    }
    callback(null, true);
  },
});

const attachmentUpload = multer({
  storage: diskStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    const allowed = ["application/pdf", "application/zip", "application/x-zip-compressed", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "image/png", "image/jpeg"];
    if (!allowed.includes(file.mimetype)) {
      return callback(Object.assign(new Error("Only PDF, ZIP, DOCX, PPTX, PNG, or JPG attachments are allowed."), { status: 400 }));
    }
    callback(null, true);
  },
});

const router = express.Router();
router.get("/cloudinary-signature", currentUser, requireRole("instructor"), controller.thumbnailSignature);
router.post("/thumbnail", currentUser, requireRole("instructor"), upload.single("file"), controller.uploadThumbnail);
router.post("/lesson-video", currentUser, requireRole("instructor"), videoUpload.single("file"), (req, res, next) => {
  req.on("aborted", () => { if (req.file?.path) require("fs").unlink(req.file.path, () => {}); });
  req.on("close", () => { if (!res.writableEnded && req.file?.path) require("fs").unlink(req.file.path, () => {}); });
  next();
}, controller.uploadLessonVideo);
router.post("/lesson-attachments", currentUser, requireRole("instructor"), attachmentUpload.array("files", 10), (req, res, next) => {
  req.on("aborted", () => { for (const file of req.files || []) require("fs").unlink(file.path, () => {}); });
  req.on("close", () => { if (!res.writableEnded) for (const file of req.files || []) require("fs").unlink(file.path, () => {}); });
  next();
}, controller.uploadLessonAttachments);

module.exports = router;
