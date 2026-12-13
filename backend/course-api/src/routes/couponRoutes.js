const express = require("express");
const { body, param } = require("express-validator");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/couponController");

const router = express.Router();
const bodyRules = [
  body("code").isString().trim().matches(/^[A-Za-z0-9_-]{3,32}$/),
  body("discountType").isIn(["percent", "fixed"]),
  body("discountValue").isFloat({ gt: 0 }).toFloat(),
  body("expiresAt").isISO8601().toDate(),
  body("startsAt").optional({ nullable: true }).isISO8601().toDate(),
  body("minPurchase").optional({ nullable: true }).isFloat({ min: 0 }).toFloat(),
  body("usageLimit").optional({ nullable: true }).isInt({ min: 1 }).toInt(),
  body("perUserLimit").isInt({ min: 1 }).toInt(),
  body("applicableCourses").isArray(),
  body("applicableTracks").isArray(),
  body("isActive").isBoolean().toBoolean(),
];

router.get("/mine", currentUser, requireRole("instructor"), asyncHandler(controller.listMine));
router.post("/", currentUser, requireRole("instructor"), bodyRules, validate, asyncHandler(controller.create));
router.put("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), bodyRules, validate, asyncHandler(controller.update));
router.delete("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.remove));

module.exports = router;
