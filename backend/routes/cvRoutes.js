// ============================================================
// FILE: routes/cvRoutes.js
// PURPOSE: Define all the URL paths (routes) for CV operations
// ============================================================
// HOW IT WORKS:
// A "route" maps a URL + HTTP method to a controller function.
// Think of routes like a menu at a restaurant:
//   - POST   /api/cv/upload       → Upload a new CV
//   - GET    /api/cv              → See all CVs
//   - GET    /api/cv/:id          → See one CV in detail
//   - PUT    /api/cv/:id/rename   → Rename a CV
//   - DELETE /api/cv/:id          → Delete a CV
//   ...and so on.
//
// HTTP Methods explained:
//   GET    = Read/fetch data (like looking at a menu)
//   POST   = Create new data (like placing an order)
//   PUT    = Update existing data (like modifying your order)
//   DELETE = Remove data (like cancelling your order)
// ============================================================

const express = require('express');
const router = express.Router();  // Create a new Router instance

// Import the controller functions
const {
  uploadCV,
  getAllCVs,
  getCVById,
  renameCV,
  replaceCV,
  deleteCV,
  setActiveCV,
  setTargetRole,
  addSkill,
  editSkill,
  deleteSkill,
} = require('../controllers/cvController');

// Import the file upload middleware
const upload = require('../middleware/upload');

// ============================================================
// ROUTE DEFINITIONS
// ============================================================
// Format: router.METHOD(PATH, [middleware], controllerFunction)
//
// When middleware is included (like upload.single('cvFile')),
// it runs BEFORE the controller. The middleware processes the
// file upload, and then the controller handles the rest.
// ============================================================

// --- CV CRUD Routes ---
router.post('/upload',       upload.single('cvFile'), uploadCV);    // Upload new CV
router.get('/',              getAllCVs);                              // List all CVs
router.get('/:id',           getCVById);                             // Get single CV
router.put('/:id/rename',   renameCV);                              // Rename a CV
router.put('/:id/replace',  upload.single('cvFile'), replaceCV);   // Replace CV file
router.delete('/:id',       deleteCV);                              // Delete a CV

// --- CV Settings Routes ---
router.put('/:id/set-active',   setActiveCV);                       // Set as active CV
router.put('/:id/target-role',  setTargetRole);                     // Set target job role

// --- Skills CRUD Routes ---
router.post('/:id/skills',              addSkill);                  // Add a skill
router.put('/:id/skills/:skillId',      editSkill);                 // Edit a skill
router.delete('/:id/skills/:skillId',   deleteSkill);               // Remove a skill

// Export the router so server.js can use it
module.exports = router;
