// ============================================================
// FILE: controllers/cvController.js
// PURPOSE: All the business logic for CV operations
// ============================================================
// HOW IT WORKS:
// A "controller" contains the actual logic for each API endpoint.
// When a route receives a request, it calls the matching controller
// function. The controller:
//   1. Reads data from the request (body, params, file)
//   2. Talks to the database (create, read, update, delete)
//   3. Sends back a response (success or error)
//
// PATTERN: Each function follows this structure:
//   try { do the work } catch (error) { send error response }
// ============================================================

const CV = require('../models/CV');   // Import the CV model
const mongoose = require('mongoose'); // Needed for ObjectId validation
const fs = require('fs');             // Built-in: file system operations
const path = require('path');         // Built-in: file path utilities

// --- Helper: Extract text from uploaded file ---
// This function reads a PDF or DOCX file and returns its text content
const extractText = async (filePath, fileType) => {
  try {
    if (fileType === 'pdf') {
      // pdf-parse reads a PDF buffer and returns an object with a .text property
      const pdfParse = require('pdf-parse');
      const fileBuffer = fs.readFileSync(filePath);  // Read file as raw bytes
      const pdfData = await pdfParse(fileBuffer);     // Parse the PDF
      return (pdfData.text || '').trim();             // Return clean extracted text
    } else if (fileType === 'docx') {
      // mammoth converts DOCX to plain text
      const mammoth = require('mammoth');
      const result = await mammoth.extractRawText({ path: filePath });
      return (result.value || '').trim();             // .value contains the extracted text
    }
    return '';  // If neither PDF nor DOCX, return empty string
  } catch (error) {
    console.error(`⚠️ Text extraction failed: ${error.message}`);
    return '[Text extraction failed — please try re-uploading]';
  }
};

// --- Helper: Validate MongoDB ID cleanly (good for viva error handling!) ---
const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

// ============================================================
// 1. UPLOAD CV — POST /api/cv/upload
// ============================================================
// What it does: Receives an uploaded file, extracts its text,
//               and saves everything to the database.
// ============================================================
exports.uploadCV = async (req, res) => {
  try {
    // --- Step 1: Check if a file was actually uploaded ---
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please select a PDF or DOCX file.',
      });
    }

    // --- Step 2: Determine the file type ---
    // path.extname() gets the extension: "/uploads/resume.pdf" → ".pdf"
    // .slice(1) removes the dot: ".pdf" → "pdf"
    const fileType = path.extname(req.file.originalname).slice(1).toLowerCase();

    // --- Step 3: Extract text from the uploaded file ---
    const extractedText = await extractText(req.file.path, fileType);

    // --- Step 4: Determine next version number & whether this is the first CV ---
    const cvCount = await CV.countDocuments({ userId: 'user_naim' });
    const latestCV = await CV.findOne({ userId: 'user_naim' }).sort({ version: -1 });
    const nextVersion = latestCV ? latestCV.version + 1 : 1;

    // --- Step 5: Create a new CV document in the database ---
    const displayName = (req.body.fileName && req.body.fileName.trim()) || req.file.originalname;
    const newCV = await CV.create({
      userId: 'user_naim',
      fileName: displayName,
      originalName: req.file.originalname,
      filePath: req.file.path,
      storedFileName: req.file.filename,
      fileType: fileType,
      fileSize: req.file.size,
      extractedText: extractedText,
      isActive: cvCount === 0,  // First CV uploaded becomes active automatically
      targetRole: (req.body.targetRole || '').trim(),
      skills: [],               // Start with no skills; user adds them manually
      version: nextVersion,     // Always higher than previous max version
    });

    // --- Step 6: Send success response ---
    res.status(201).json({
      success: true,
      message: 'CV uploaded and text extracted successfully!',
      data: newCV,
    });

  } catch (error) {
    console.error('❌ Upload Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while uploading CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 2. GET ALL CVs — GET /api/cv
// ============================================================
// What it does: Returns a list of all CVs for the current user.
//               Sorted by newest first (most recently updated).
// ============================================================
exports.getAllCVs = async (req, res) => {
  try {
    // .find() with a filter returns all matching documents
    // .sort({ updatedAt: -1 }) sorts newest first (-1 = descending)
    // .select('-extractedText') EXCLUDES the big text field from the list
    //   (we don't need the full text when just showing a list of CVs)
    const cvs = await CV.find({ userId: 'user_naim' })
      .sort({ updatedAt: -1 })
      .select('-extractedText');

    res.status(200).json({
      success: true,
      count: cvs.length,     // How many CVs were found
      data: cvs,
    });

  } catch (error) {
    console.error('❌ Get All CVs Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching CVs.',
      error: error.message,
    });
  }
};

// ============================================================
// 3. GET SINGLE CV — GET /api/cv/:id
// ============================================================
// What it does: Returns full details of one CV (including extracted text).
// The ":id" in the URL is a parameter — e.g., /api/cv/abc123
// ============================================================
exports.getCVById = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    // req.params.id gets the "id" from the URL
    const cv = await CV.findById(req.params.id);

    // If no CV found with that ID
    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    res.status(200).json({
      success: true,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Get CV Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 4. RENAME CV — PUT /api/cv/:id/rename
// ============================================================
// What it does: Changes the display name of a CV.
// Request body: { "fileName": "My New CV Name" }
// ============================================================
exports.renameCV = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    const { fileName } = req.body;  // Destructure: pull "fileName" from request body

    if (!fileName || fileName.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Please provide a new file name.',
      });
    }

    // findByIdAndUpdate: finds a document by ID and updates it
    // { new: true } means "return the UPDATED document, not the old one"
    const cv = await CV.findByIdAndUpdate(
      req.params.id,
      { fileName: fileName.trim() },
      { new: true }
    );

    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    res.status(200).json({
      success: true,
      message: `CV renamed to "${cv.fileName}"`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Rename Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while renaming CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 5. REPLACE CV — PUT /api/cv/:id/replace
// ============================================================
// What it does: Replaces the file of an existing CV.
//               Deletes the old file, saves the new one,
//               and re-extracts the text.
// ============================================================
exports.replaceCV = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded for replacement.',
      });
    }

    // --- Find the existing CV ---
    const cv = await CV.findById(req.params.id);
    if (!cv) {
      // Clean up newly uploaded orphan file if CV doesn't exist
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Delete the old file from disk ---
    // fs.existsSync checks if the file exists before trying to delete
    if (cv.filePath && fs.existsSync(cv.filePath)) {
      fs.unlinkSync(cv.filePath);  // unlinkSync = delete file
    }

    // --- Extract text from the new file ---
    const fileType = path.extname(req.file.originalname).slice(1).toLowerCase();
    const extractedText = await extractText(req.file.path, fileType);

    // --- Update the CV document ---
    cv.originalName = req.file.originalname;
    cv.filePath = req.file.path;
    cv.storedFileName = req.file.filename;
    cv.fileType = fileType;
    cv.fileSize = req.file.size;
    cv.extractedText = extractedText;
    cv.version = cv.version + 1;  // Increment version since file changed
    await cv.save();  // Save changes to database

    res.status(200).json({
      success: true,
      message: 'CV file replaced and text re-extracted!',
      data: cv,
    });

  } catch (error) {
    console.error('❌ Replace Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while replacing CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 6. DELETE CV — DELETE /api/cv/:id
// ============================================================
// What it does: Permanently deletes a CV and its file.
// ============================================================
exports.deleteCV = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    const cv = await CV.findById(req.params.id);

    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Delete the physical file from the uploads folder ---
    if (fs.existsSync(cv.filePath)) {
      fs.unlinkSync(cv.filePath);
    }

    // --- Delete the document from the database ---
    await CV.findByIdAndDelete(req.params.id);

    // --- If deleted CV was active, make the newest remaining CV active ---
    if (cv.isActive) {
      const newestCV = await CV.findOne({ userId: 'user_naim' })
        .sort({ updatedAt: -1 });
      if (newestCV) {
        newestCV.isActive = true;
        await newestCV.save();
      }
    }

    res.status(200).json({
      success: true,
      message: `CV "${cv.fileName}" deleted successfully.`,
    });

  } catch (error) {
    console.error('❌ Delete Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 7. SET ACTIVE CV — PUT /api/cv/:id/set-active
// ============================================================
// What it does: Makes one CV the "active" version.
//               First deactivates ALL CVs, then activates the chosen one.
//               (Only one CV can be active at a time)
// ============================================================
exports.setActiveCV = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    // --- Step 1: Check CV exists first before modifying others ---
    const targetCV = await CV.findById(req.params.id);
    if (!targetCV) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Step 2: Deactivate ALL CVs for this user ---
    // updateMany updates ALL documents that match the filter
    await CV.updateMany(
      { userId: 'user_naim' },
      { isActive: false }
    );

    // --- Step 3: Activate the chosen CV ---
    targetCV.isActive = true;
    const cv = await targetCV.save();

    res.status(200).json({
      success: true,
      message: `"${cv.fileName}" is now your active CV.`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Set Active Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while setting active CV.',
      error: error.message,
    });
  }
};

// ============================================================
// 8. SET TARGET ROLE — PUT /api/cv/:id/target-role
// ============================================================
// What it does: Sets the target job role for a CV.
// Request body: { "targetRole": "Junior Frontend Developer" }
// ============================================================
exports.setTargetRole = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    const { targetRole } = req.body;

    const cv = await CV.findByIdAndUpdate(
      req.params.id,
      { targetRole: (targetRole || '').trim() },
      { new: true }
    );

    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    res.status(200).json({
      success: true,
      message: `Target role set to "${cv.targetRole}"`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Target Role Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while setting target role.',
      error: error.message,
    });
  }
};

// ============================================================
// 9. ADD SKILL — POST /api/cv/:id/skills
// ============================================================
// What it does: Adds a new skill to a CV's skills array.
// Request body: { "name": "React", "level": "Intermediate" }
// ============================================================
exports.addSkill = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    }
    const { name, level } = req.body;
    const validLevels = ['Beginner', 'Intermediate', 'Advanced'];

    if (!name || name.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Skill name is required.',
      });
    }

    if (level && !validLevels.includes(level)) {
      return res.status(400).json({
        success: false,
        message: 'Level must be Beginner, Intermediate, or Advanced.',
      });
    }

    const cv = await CV.findById(req.params.id);
    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Check for duplicate skill ---
    const duplicate = cv.skills.find(
      (s) => s.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: `Skill "${name}" already exists on this CV.`,
      });
    }

    // --- Add the skill to the array ---
    // .push() adds a new element to the end of an array
    cv.skills.push({
      name: name.trim(),
      level: level || 'Beginner',
    });
    await cv.save();  // Save to database

    res.status(201).json({
      success: true,
      message: `Skill "${name}" added successfully!`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Add Skill Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while adding skill.',
      error: error.message,
    });
  }
};

// ============================================================
// 10. EDIT SKILL — PUT /api/cv/:id/skills/:skillId
// ============================================================
// What it does: Updates an existing skill's name or level.
// Request body: { "name": "React.js", "level": "Advanced" }
// ============================================================
exports.editSkill = async (req, res) => {
  try {
    if (!isValidId(req.params.id) || !isValidId(req.params.skillId)) {
      return res.status(400).json({ success: false, message: 'Invalid CV or Skill ID format.' });
    }
    const { name, level } = req.body;
    const validLevels = ['Beginner', 'Intermediate', 'Advanced'];
    if (level && !validLevels.includes(level)) {
      return res.status(400).json({
        success: false,
        message: 'Level must be Beginner, Intermediate, or Advanced.',
      });
    }

    const cv = await CV.findById(req.params.id);

    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Find the skill by its sub-document ID ---
    // .id() is a Mongoose helper that finds a sub-document by _id
    const skill = cv.skills.id(req.params.skillId);
    if (!skill) {
      return res.status(404).json({
        success: false,
        message: 'Skill not found.',
      });
    }

    // --- Prevent renaming into an existing duplicate skill ---
    if (name && name.trim()) {
      const duplicate = cv.skills.find(
        (s) => s._id.toString() !== req.params.skillId && s.name.toLowerCase() === name.trim().toLowerCase()
      );
      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: `Skill "${name.trim()}" already exists on this CV.`,
        });
      }
      skill.name = name.trim();
    }
    if (level) skill.level = level;
    await cv.save();

    res.status(200).json({
      success: true,
      message: `Skill updated to "${skill.name}" (${skill.level})`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Edit Skill Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while editing skill.',
      error: error.message,
    });
  }
};

// ============================================================
// 11. DELETE SKILL — DELETE /api/cv/:id/skills/:skillId
// ============================================================
// What it does: Removes a skill from a CV's skills array.
// ============================================================
exports.deleteSkill = async (req, res) => {
  try {
    if (!isValidId(req.params.id) || !isValidId(req.params.skillId)) {
      return res.status(400).json({ success: false, message: 'Invalid CV or Skill ID format.' });
    }
    const cv = await CV.findById(req.params.id);

    if (!cv) {
      return res.status(404).json({
        success: false,
        message: 'CV not found.',
      });
    }

    // --- Find and remove the skill ---
    const skill = cv.skills.id(req.params.skillId);
    if (!skill) {
      return res.status(404).json({
        success: false,
        message: 'Skill not found.',
      });
    }

    // .pull() removes an element from a Mongoose array by its _id
    cv.skills.pull(req.params.skillId);
    await cv.save();

    res.status(200).json({
      success: true,
      message: `Skill "${skill.name}" removed.`,
      data: cv,
    });

  } catch (error) {
    console.error('❌ Delete Skill Error:', error.message);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting skill.',
      error: error.message,
    });
  }
};
