const express = require("express");
const { body, param } = require("express-validator");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/trackController");

const router = express.Router();
const bodyRules = [
  body("title").isString().trim().isLength({ min: 3, max: 180 }),
  body("description").isString().trim().isLength({ min: 20, max: 10000 }),
  body("courses").isArray({ min: 1 }).custom((values) => values.every((id) => typeof id === "string")),
  body("thumbnailUrl").optional({ values: "falsy" }).isURL({ require_protocol: true }),
  body("price").isFloat({ min: 0 }).toFloat(),
  body("isFree").isBoolean().toBoolean(),
];

router.get("/", asyncHandler(controller.listPublished));
router.get("/mine", authenticate, requireRole("instructor"), asyncHandler(controller.listMine));
router.post("/", authenticate, requireRole("instructor"), bodyRules, validate, asyncHandler(controller.create));
router.put("/:id", authenticate, requireRole("instructor"), param("id").isMongoId(), bodyRules, validate, asyncHandler(controller.update));
router.delete("/:id", authenticate, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.remove));
router.post("/:id/publish", authenticate, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.publish));

module.exports = router;
