const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const controller = require('../controllers/learningController');

const router = express.Router();

router.use(requireAuth);

router.get('/my-courses', asyncHandler(controller.listMyLearning));
router.get('/courses/:courseId', asyncHandler(controller.getCourseLearningState));
router.put('/courses/:courseId/lessons/:lessonId', asyncHandler(controller.updateLessonProgress));
router.post('/courses/:courseId/lessons/:lessonId/notes', asyncHandler(controller.addLessonNote));
router.put(
  '/courses/:courseId/lessons/:lessonId/notes/:noteId',
  asyncHandler(controller.updateLessonNote)
);
router.delete(
  '/courses/:courseId/lessons/:lessonId/notes/:noteId',
  asyncHandler(controller.deleteLessonNote)
);

module.exports = router;