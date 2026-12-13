const express = require("express");
const multer = require("multer");
const { body, param } = require("express-validator");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/trackController");

const router = express.Router();
const thumbnailUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, callback) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) {
      return callback(Object.assign(new Error("Only PNG, JPG, and WebP images are allowed."), { status: 400 }));
    }
    callback(null, true);
  },
});
const bodyRules = [
  body("title").isString().trim().isLength({ min: 3, max: 180 }),
  body("description").isString().trim().isLength({ min: 20, max: 10000 }),
  body("courses").isArray({ min: 1 }).custom((values) => values.every((id) => typeof id === "string")),
  body("thumbnailUrl").optional({ values: "falsy" }).isURL({ require_protocol: true }),
  body("price").isFloat({ min: 0 }).toFloat(),
  body("isFree").isBoolean().toBoolean(),
  body("targetRole").optional({ values: "falsy" }).isString().trim().isLength({ max: 160 }),
  body("bundlePrice").optional({ nullable: true }).isFloat({ min: 0 }).toFloat(),
  body("price").optional({ nullable: true }).isFloat({ min: 0 }).toFloat(),
];

router.get("/", asyncHandler(controller.listPublished));
router.get("/mine", currentUser, requireRole("instructor"), asyncHandler(controller.listMine));
router.post("/", currentUser, requireRole("instructor"), bodyRules, validate, asyncHandler(controller.create));
router.put("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), bodyRules, validate, asyncHandler(controller.update));
router.delete("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.remove));
router.post("/:id/publish", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.publish));
router.post("/:trackId/thumbnail", currentUser, requireRole("instructor"), param("trackId").isMongoId(), validate, thumbnailUpload.single("file"), asyncHandler(controller.uploadThumbnail));
router.delete("/:trackId/thumbnail", currentUser, requireRole("instructor"), param("trackId").isMongoId(), validate, asyncHandler(controller.removeThumbnail));

module.exports = router;
