const express = require("express");
const { body, param } = require("express-validator");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/courseController");

const router = express.Router();
router.use(authenticate, requireRole("admin"));
router.get("/courses/pending", asyncHandler(controller.listPending));
router.post("/courses/:id/review", param("id").isMongoId(), body("decision").isIn(["approve", "reject"]), body("reason").optional().isString().isLength({ max: 1000 }), validate, asyncHandler(controller.review));

module.exports = router;
