const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');

function getUploadDir() {
  const configured = process.env.CV_UPLOAD_DIR
    ? path.resolve(process.env.CV_UPLOAD_DIR)
    : process.env.VERCEL
      ? path.join(os.tmpdir(), 'skillbridge-private-uploads')
      : path.join(__dirname, '..', 'private_uploads');
  if (!fs.existsSync(configured)) {
    fs.mkdirSync(configured, { recursive: true });
  }
  return configured;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, getUploadDir());
  },
  filename: (req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  const isAllowedExt = ext === '.pdf' || ext === '.docx';

  if (
    isAllowedExt &&
    (allowedMimeTypes.includes(file.mimetype) || file.mimetype === 'application/octet-stream')
  ) {
    cb(null, true);
  } else {
    cb(new Error('Only PDF and DOCX files are allowed!'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE, 10) || 5 * 1024 * 1024,
  },
});

module.exports = upload;
module.exports.getUploadDir = getUploadDir;
