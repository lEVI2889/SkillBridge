const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  uploadCV,
  getAllCVs,
  getCVById,
  streamCVFile,
  renameCV,
  replaceCV,
  deleteCV,
  setActiveCV,
  setTargetRole,
  addSkill,
  editSkill,
  deleteSkill,
} = require('../controllers/cvController');

const router = express.Router();

// All CV operations require an authenticated learner.
// Ownership (cv.userId === req.user.id) is enforced per record in the controller.
router.use(requireAuth, requireRole('learner'));

router.post('/upload', upload.single('cvFile'), uploadCV);
router.get('/', getAllCVs);
router.get('/:id', getCVById);
router.get('/:id/file', streamCVFile);
router.put('/:id/rename', renameCV);
router.put('/:id/replace', upload.single('cvFile'), replaceCV);
router.delete('/:id', deleteCV);

router.put('/:id/set-active', setActiveCV);
router.put('/:id/target-role', setTargetRole);

router.post('/:id/skills', addSkill);
router.put('/:id/skills/:skillId', editSkill);
router.delete('/:id/skills/:skillId', deleteSkill);

module.exports = router;
