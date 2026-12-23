// ============================================================
// FILE: routes/tailorRoutes.js
// PURPOSE: REST endpoints for Module 3 Tier A Tailored Applications
// ============================================================

const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const {
  generateDocument,
  listDocuments,
  getDocumentById,
  updateDocument,
  deleteDocument,
  exportDocumentPdf,
} = require('../controllers/tailorController');

const router = express.Router();

router.use(requireAuth, requireRole('learner'));

router.post('/generate', generateDocument);
router.get('/', listDocuments);
router.get('/:id/pdf', exportDocumentPdf);
router.get('/:id', getDocumentById);
router.put('/:id', updateDocument);
router.delete('/:id', deleteDocument);

module.exports = router;
