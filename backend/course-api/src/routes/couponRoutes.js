const express = require("express");
const { body, param } = require("express-validator");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/couponController");

const router = express.Router();
const bodyRules = [
  body("code").isString().trim().matches(/^[A-Za-z0-9_-]{3,32}$/),
  body("discountType").isIn(["percent", "fixed"]),
  body("discountValue").isFloat({ gt: 0 }).toFloat(),
  body("expiresAt").isISO8601().toDate(),
  body("usageLimit").optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body("perUserLimit").isInt({ min: 1 }).toInt(),
  body("applicableCourses").isArray(),
  body("applicableTracks").isArray(),
  body("isActive").isBoolean().toBoolean(),
];

router.get("/mine", authenticate, requireRole("instructor"), asyncHandler(controller.listMine));
router.post("/", authenticate, requireRole("instructor"), bodyRules, validate, asyncHandler(controller.create));
router.put("/:id", authenticate, requireRole("instructor"), param("id").isMongoId(), bodyRules, validate, asyncHandler(controller.update));
router.delete("/:id", authenticate, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.remove));

module.exports = router;
