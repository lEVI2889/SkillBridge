// ============================================================
// FILE: middleware/upload.js
// PURPOSE: Handle file uploads using Multer
// ============================================================
// HOW IT WORKS:
// When a user uploads a CV file, the browser sends it as
// "multipart/form-data". Multer is a middleware that:
//   1. Receives the uploaded file from the request
//   2. Validates the file type (only PDF and DOCX allowed)
//   3. Saves it to the "uploads" folder with a unique name
//   4. Makes the file info available in req.file
//
// WHAT IS MIDDLEWARE?
// Middleware is a function that runs BETWEEN receiving a request
// and sending a response. Think of it like a security checkpoint
// at an airport — it checks your file before letting it through.
// ============================================================

const multer = require('multer');  // Library for handling file uploads
const path = require('path');      // Built-in Node.js module for file paths
const fs = require('fs');          // Built-in Node.js module to manage folders

// Ensure the uploads/ folder exists (especially after cloning from GitHub)
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// --- Storage Configuration ---
// This tells Multer WHERE to save files and WHAT to name them
const storage = multer.diskStorage({
  // destination: WHERE to save the uploaded file
  destination: (req, file, cb) => {
    // cb = callback function. cb(error, folderPath)
    // null means "no error", and we save to the "uploads" folder
    cb(null, uploadDir);
  },

  // filename: WHAT to name the saved file
  filename: (req, file, cb) => {
    // Replace spaces/special characters so static URLs never break
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    // Example: "1701234567890-resume.pdf"
    const uniqueName = `${Date.now()}-${safeName}`;
    cb(null, uniqueName);
  },
});

// --- File Filter ---
// This checks if the uploaded file type is allowed
const fileFilter = (req, file, cb) => {
  const allowedMimeTypes = [
    'application/pdf',                                                      // .pdf files
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx files
  ];
  const ext = path.extname(file.originalname).toLowerCase();
  const isAllowedExt = ext === '.pdf' || ext === '.docx';

  // Accept if extension is .pdf/.docx AND (MIME matches OR browser sent generic octet-stream)
  if (isAllowedExt && (allowedMimeTypes.includes(file.mimetype) || file.mimetype === 'application/octet-stream')) {
    cb(null, true);  // true = accept the file
  } else {
    // File type is NOT allowed — reject it with an error message
    cb(new Error('Only PDF and DOCX files are allowed!'), false);
  }
};

// --- Create the Multer Upload Instance ---
// Combines storage, file filter, and size limit into one config
const upload = multer({
  storage: storage,       // Use our custom storage settings
  fileFilter: fileFilter, // Use our custom file type checker
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024,
    // Max file size: 5MB (from .env or default)
    // 5 * 1024 * 1024 = 5,242,880 bytes = 5 MB
  },
});

// Export the upload middleware so routes can use it
module.exports = upload;
