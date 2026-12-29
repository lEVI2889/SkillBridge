// ============================================================
// FILE: controllers/tailorController.js
// PURPOSE: CRUD & PDF Export handlers for Module 3 Tier A
//          (Job-Tailored CV Summary, Bullets & Cover Letter)
// ============================================================

const mongoose = require('mongoose');
const CV = require('../models/CV');
const JobPost = require('../models/JobPost');
const TailoredDocument = require('../models/TailoredDocument');
const {
  generateTailoredApplication,
  renderTailoredDocumentPdf,
} = require('../services/tailorGenerator');

const VALID_TONES = ['professional', 'enthusiastic', 'concise'];
const VALID_LANGUAGES = ['en', 'bn'];

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''));

async function findOwnedDocument(id, userId, res) {
  if (!isValidId(id)) {
    res.status(400).json({ success: false, message: 'Invalid tailored document ID format.' });
    return null;
  }

  const doc = await TailoredDocument.findById(id);
  if (!doc) {
    res.status(404).json({ success: false, message: 'Tailored document not found.' });
    return null;
  }

  if (String(doc.userId) !== String(userId)) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: you do not own this tailored document.',
    });
    return null;
  }

  return doc;
}

function sanitizeBullets(bullets) {
  if (!Array.isArray(bullets)) return [];
  return bullets
    .filter((b) => b && typeof b.rewrittenBullet === 'string' && b.rewrittenBullet.trim() !== '')
    .slice(0, 12)
    .map((b) => ({
      originalBullet: String(b.originalBullet || '').trim(),
      rewrittenBullet: String(b.rewrittenBullet).trim(),
      impactNote: String(b.impactNote || '').trim(),
    }));
}

function createTailorHandlers({ generateFn = generateTailoredApplication } = {}) {
  // POST /api/tailor/generate
  async function generateDocument(req, res, next) {
    try {
      const userId = String(req.user.id);
      const { jobId, cvId, tone = 'professional', language = 'en', title } = req.body || {};

      if (!jobId || !isValidId(jobId)) {
        return res.status(400).json({
          success: false,
          message: 'Please select a valid job listing to tailor your application.',
        });
      }

      if (!VALID_TONES.includes(tone)) {
        return res.status(400).json({
          success: false,
          message: `Tone must be one of: ${VALID_TONES.join(', ')}.`,
        });
      }

      if (!VALID_LANGUAGES.includes(language)) {
        return res.status(400).json({
          success: false,
          message: 'Language must be either "en" or "bn".',
        });
      }

      const job = await JobPost.findById(jobId)
        .populate('requiredSkills', 'name slug')
        .populate('niceToHaveSkills', 'name slug')
        .lean();

      if (!job) {
        return res.status(404).json({ success: false, message: 'Selected job listing not found.' });
      }

      let cv;
      if (cvId) {
        if (!isValidId(cvId)) {
          return res.status(400).json({ success: false, message: 'Invalid CV ID format.' });
        }
        cv = await CV.findById(cvId).lean();
        if (!cv) {
          return res.status(404).json({ success: false, message: 'CV not found.' });
        }
        if (String(cv.userId) !== userId) {
          return res.status(403).json({ success: false, message: 'Forbidden: you do not own this CV.' });
        }
      } else {
        cv = await CV.findOne({ userId, isActive: true }).lean();
        if (!cv) {
          return res.status(400).json({
            success: false,
            message: 'No active CV found. Upload a CV or mark one version as Active first.',
          });
        }
      }

      if (!cv.extractedText || !cv.extractedText.trim()) {
        return res.status(400).json({
          success: false,
          message:
            'Your selected CV has no extracted text. Upload a text-based PDF or DOCX CV first.',
        });
      }

      const generated = await generateFn({ cv, job, tone, language });
      const companyName = job.companyName || job.recruiterName || '';
      const docTitle =
        (typeof title === 'string' && title.trim()) || `${job.title} — ${cv.fileName}`;

      const saved = await TailoredDocument.create({
        userId,
        cvId: cv._id,
        cvName: cv.fileName,
        cvVersion: cv.version || 1,
        jobId: job._id,
        jobTitle: job.title,
        companyName,
        title: docTitle,
        tailoredSummary: generated.tailoredSummary,
        rewrittenBullets: generated.rewrittenBullets,
        coverLetter: generated.coverLetter,
        tone: generated.tone || tone,
        language: generated.language || language,
        modelUsed: generated.modelUsed || 'gpt-4o-mini',
      });

      return res.status(201).json({
        success: true,
        message: 'Tailored CV summary, rewritten bullets, and cover letter generated!',
        data: saved,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/tailor
  async function listDocuments(req, res, next) {
    try {
      const userId = String(req.user.id);
      const docs = await TailoredDocument.find({ userId })
        .sort({ updatedAt: -1 })
        .lean();

      return res.json({
        success: true,
        count: docs.length,
        data: docs,
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/tailor/:id
  async function getDocumentById(req, res, next) {
    try {
      const doc = await findOwnedDocument(req.params.id, req.user.id, res);
      if (!doc) return undefined;

      return res.json({ success: true, data: doc });
    } catch (err) {
      return next(err);
    }
  }

  // PUT /api/tailor/:id
  async function updateDocument(req, res, next) {
    try {
      const doc = await findOwnedDocument(req.params.id, req.user.id, res);
      if (!doc) return undefined;

      const { title, tailoredSummary, rewrittenBullets, coverLetter } = req.body || {};

      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) {
          return res.status(400).json({ success: false, message: 'Document title cannot be empty.' });
        }
        doc.title = title.trim();
      }

      if (tailoredSummary !== undefined) {
        if (typeof tailoredSummary !== 'string' || !tailoredSummary.trim()) {
          return res
            .status(400)
            .json({ success: false, message: 'Tailored summary cannot be empty.' });
        }
        doc.tailoredSummary = tailoredSummary.trim();
      }

      if (coverLetter !== undefined) {
        if (typeof coverLetter !== 'string' || !coverLetter.trim()) {
          return res.status(400).json({ success: false, message: 'Cover letter cannot be empty.' });
        }
        doc.coverLetter = coverLetter.trim();
      }

      if (rewrittenBullets !== undefined) {
        doc.rewrittenBullets = sanitizeBullets(rewrittenBullets);
      }

      await doc.save();

      return res.json({
        success: true,
        message: 'Tailored application saved.',
        data: doc,
      });
    } catch (err) {
      return next(err);
    }
  }

  // DELETE /api/tailor/:id
  async function deleteDocument(req, res, next) {
    try {
      const doc = await findOwnedDocument(req.params.id, req.user.id, res);
      if (!doc) return undefined;

      await TailoredDocument.deleteOne({ _id: doc._id, userId: String(req.user.id) });

      return res.json({
        success: true,
        message: 'Tailored document deleted.',
        id: String(doc._id),
      });
    } catch (err) {
      return next(err);
    }
  }

  // GET /api/tailor/:id/pdf
  async function exportDocumentPdf(req, res, next) {
    try {
      const doc = await findOwnedDocument(req.params.id, req.user.id, res);
      if (!doc) return undefined;

      return await renderTailoredDocumentPdf(doc, res);
    } catch (err) {
      return next(err);
    }
  }

  return {
    generateDocument,
    listDocuments,
    getDocumentById,
    updateDocument,
    deleteDocument,
    exportDocumentPdf,
  };
}

const defaultHandlers = createTailorHandlers();

module.exports = {
  ...defaultHandlers,
  createTailorHandlers,
};
