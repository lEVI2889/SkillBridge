const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const CV = require('../models/CV');
const { getUploadDir } = require('../middleware/upload');

const VALID_SKILL_LEVELS = ['Beginner', 'Intermediate', 'Advanced'];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));

function cleanupUploadedFile(file) {
  if (file && file.path && fs.existsSync(file.path)) {
    try {
      fs.unlinkSync(file.path);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function isOwnedBy(cv, userId) {
  return String(cv.userId) === String(userId);
}

async function extractText(filePath, fileType) {
  try {
    let text = '';
    if (fileType === 'pdf') {
      const pdfParse = require('pdf-parse');
      const fileBuffer = fs.readFileSync(filePath);
      // Copy into an unpooled Uint8Array so pdf-parse's pdf.js never hits pooled Buffer byteOffset issues
      const pdfData = await pdfParse(Uint8Array.from(fileBuffer));
      text = (pdfData.text || '').trim();
    } else if (fileType === 'docx') {
      const mammoth = require('mammoth');
      const result = await mammoth.extractRawText({ path: filePath });
      text = (result.value || '').trim();
    }
    return {
      text,
      extractionStatus: text ? 'extracted' : 'empty',
      extractionError: '',
    };
  } catch (error) {
    console.error(`Text extraction failed: ${error.message}`);
    return {
      text: '',
      extractionStatus: 'failed',
      extractionError: error.message || 'Text extraction failed.',
    };
  }
}

function buildUploadMessage(verb, extractionStatus) {
  if (extractionStatus === 'failed') {
    return `CV ${verb}, but text extraction failed.`;
  }
  if (extractionStatus === 'empty') {
    return `CV ${verb}, but no selectable text was found in the file.`;
  }
  return verb === 'replaced'
    ? 'CV file replaced and text re-extracted!'
    : 'CV uploaded and text extracted successfully!';
}

async function findOwnedCV(id, userId, res) {
  if (!isValidId(id)) {
    res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
    return null;
  }

  const cv = await CV.findById(id);
  if (!cv) {
    res.status(404).json({ success: false, message: 'CV not found.' });
    return null;
  }

  if (!isOwnedBy(cv, userId)) {
    res.status(403).json({ success: false, message: 'Forbidden: you do not own this CV.' });
    return null;
  }

  return cv;
}

exports.uploadCV = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded. Please select a PDF or DOCX file.',
      });
    }

    const fileType = path.extname(req.file.originalname).slice(1).toLowerCase();
    const extraction = await extractText(req.file.path, fileType);

    const ownerId = req.user.id;
    const cvCount = await CV.countDocuments({ userId: ownerId });
    const latestCV = await CV.findOne({ userId: ownerId }).sort({ version: -1 });
    const nextVersion = latestCV ? latestCV.version + 1 : 1;

    const displayName = (req.body.fileName && req.body.fileName.trim()) || req.file.originalname;
    const newCV = await CV.create({
      userId: ownerId,
      fileName: displayName,
      originalName: req.file.originalname,
      filePath: req.file.path,
      storedFileName: req.file.filename,
      fileType,
      fileSize: req.file.size,
      extractedText: extraction.text,
      extractionStatus: extraction.extractionStatus,
      extractionError: extraction.extractionError,
      isActive: cvCount === 0,
      targetRole: (req.body.targetRole || '').trim(),
      skills: [],
      version: nextVersion,
    });

    return res.status(201).json({
      success: true,
      message: buildUploadMessage('uploaded', extraction.extractionStatus),
      data: newCV,
    });
  } catch (error) {
    cleanupUploadedFile(req.file);
    return next(error);
  }
};

exports.getAllCVs = async (req, res, next) => {
  try {
    const cvs = await CV.find({ userId: req.user.id })
      .sort({ updatedAt: -1 })
      .select('-extractedText');

    return res.status(200).json({
      success: true,
      count: cvs.length,
      data: cvs,
    });
  } catch (error) {
    return next(error);
  }
};

exports.getCVById = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    return res.status(200).json({
      success: true,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.streamCVFile = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    const uploadRoot = path.resolve(getUploadDir());
    const resolvedPath = path.resolve(cv.filePath || '');
    if (!resolvedPath.startsWith(`${uploadRoot}${path.sep}`)) {
      return res.status(403).json({ success: false, message: 'Forbidden: invalid file path.' });
    }

    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ success: false, message: 'Uploaded CV file not found on disk.' });
    }

    const mimeType =
      cv.fileType === 'pdf'
        ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const dispositionType =
      req.query.download === '1' || req.query.download === 'true' ? 'attachment' : 'inline';
    const safeDownloadName = (cv.originalName || `cv.${cv.fileType}`).replace(/["\r\n]/g, '_');

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `${dispositionType}; filename="${safeDownloadName}"`);
    return res.sendFile(resolvedPath);
  } catch (error) {
    return next(error);
  }
};

exports.renameCV = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    const { fileName } = req.body || {};
    if (!fileName || typeof fileName !== 'string' || fileName.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Please provide a new file name.',
      });
    }

    cv.fileName = fileName.trim();
    await cv.save();

    return res.status(200).json({
      success: true,
      message: `CV renamed to "${cv.fileName}"`,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.replaceCV = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded for replacement.',
      });
    }

    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) {
      cleanupUploadedFile(req.file);
      return undefined;
    }

    const previousFilePath = cv.filePath;
    const fileType = path.extname(req.file.originalname).slice(1).toLowerCase();
    const extraction = await extractText(req.file.path, fileType);

    if (extraction.extractionStatus === 'failed') {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        success: false,
        message: 'Replacement file could not be parsed. Original CV preserved.',
        extractionStatus: 'failed',
        extractionError: extraction.extractionError,
      });
    }

    cv.originalName = req.file.originalname;
    cv.filePath = req.file.path;
    cv.storedFileName = req.file.filename;
    cv.fileType = fileType;
    cv.fileSize = req.file.size;
    cv.extractedText = extraction.text;
    cv.extractionStatus = extraction.extractionStatus;
    cv.extractionError = extraction.extractionError;
    cv.version = cv.version + 1;
    await cv.save();

    if (
      previousFilePath &&
      previousFilePath !== req.file.path &&
      fs.existsSync(previousFilePath)
    ) {
      try {
        fs.unlinkSync(previousFilePath);
      } catch {
        // Non-fatal cleanup of superseded file
      }
    }

    return res.status(200).json({
      success: true,
      message: buildUploadMessage('replaced', extraction.extractionStatus),
      data: cv,
    });
  } catch (error) {
    cleanupUploadedFile(req.file);
    return next(error);
  }
};

exports.deleteCV = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    if (cv.filePath && fs.existsSync(cv.filePath)) {
      fs.unlinkSync(cv.filePath);
    }

    await CV.deleteOne({ _id: cv._id, userId: req.user.id });

    if (cv.isActive) {
      const newestCV = await CV.findOne({ userId: req.user.id }).sort({ updatedAt: -1 });
      if (newestCV) {
        newestCV.isActive = true;
        await newestCV.save();
      }
    }

    return res.status(200).json({
      success: true,
      message: `CV "${cv.fileName}" deleted successfully.`,
    });
  } catch (error) {
    return next(error);
  }
};

exports.setActiveCV = async (req, res, next) => {
  try {
    const targetCV = await findOwnedCV(req.params.id, req.user.id, res);
    if (!targetCV) return undefined;

    await CV.updateMany({ userId: req.user.id }, { isActive: false });
    targetCV.isActive = true;
    const cv = await targetCV.save();

    return res.status(200).json({
      success: true,
      message: `"${cv.fileName}" is now your active CV.`,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.setTargetRole = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    const { targetRole } = req.body || {};
    cv.targetRole = typeof targetRole === 'string' ? targetRole.trim() : '';
    await cv.save();

    return res.status(200).json({
      success: true,
      message: 'Target role updated.',
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.addSkill = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    const { name, level } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({
        success: false,
        message: 'Skill name is required.',
      });
    }
    if (level && !VALID_SKILL_LEVELS.includes(level)) {
      return res.status(400).json({
        success: false,
        message: 'Level must be Beginner, Intermediate, or Advanced.',
      });
    }

    const duplicate = cv.skills.find(
      (s) => s.name.toLowerCase() === name.trim().toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: `Skill "${name.trim()}" already exists on this CV.`,
      });
    }

    cv.skills.push({
      name: name.trim(),
      level: level || 'Beginner',
    });
    await cv.save();

    return res.status(201).json({
      success: true,
      message: `Skill "${name.trim()}" added successfully!`,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.editSkill = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    if (!isValidId(req.params.skillId)) {
      return res.status(400).json({ success: false, message: 'Invalid Skill ID format.' });
    }

    const { name, level } = req.body || {};
    if (level && !VALID_SKILL_LEVELS.includes(level)) {
      return res.status(400).json({
        success: false,
        message: 'Level must be Beginner, Intermediate, or Advanced.',
      });
    }

    const skill = cv.skills.id(req.params.skillId);
    if (!skill) {
      return res.status(404).json({
        success: false,
        message: 'Skill not found.',
      });
    }

    if (name && typeof name === 'string' && name.trim()) {
      const duplicate = cv.skills.find(
        (s) =>
          s._id.toString() !== req.params.skillId &&
          s.name.toLowerCase() === name.trim().toLowerCase()
      );
      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: `Skill "${name.trim()}" already exists on this CV.`,
        });
      }
      skill.name = name.trim();
    }
    if (level) {
      skill.level = level;
    }

    await cv.save();

    return res.status(200).json({
      success: true,
      message: `Skill updated to "${skill.name}" (${skill.level})`,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};

exports.deleteSkill = async (req, res, next) => {
  try {
    const cv = await findOwnedCV(req.params.id, req.user.id, res);
    if (!cv) return undefined;

    if (!isValidId(req.params.skillId)) {
      return res.status(400).json({ success: false, message: 'Invalid Skill ID format.' });
    }

    const skill = cv.skills.id(req.params.skillId);
    if (!skill) {
      return res.status(404).json({
        success: false,
        message: 'Skill not found.',
      });
    }

    const removedName = skill.name;
    cv.skills.pull(req.params.skillId);
    await cv.save();

    return res.status(200).json({
      success: true,
      message: `Skill "${removedName}" removed.`,
      data: cv,
    });
  } catch (error) {
    return next(error);
  }
};
