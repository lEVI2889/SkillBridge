const express = require("express");
const { param } = require("express-validator");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/paymentController");

const router = express.Router();
router.post("/free/:courseId", currentUser, requireRole("learner"), param("courseId").isMongoId(), validate, asyncHandler(controller.freeEnrollment));

module.exports = router;
