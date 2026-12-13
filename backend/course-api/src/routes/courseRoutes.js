const express = require("express");
const multer = require("multer");
const { body, param } = require("express-validator");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/courseController");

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
const courseBodyRules = [
  body("title").optional({ values: "falsy" }).isString().bail().trim()
    .isLength({ min: 3, max: 180 }).withMessage("Course title must be between 3 and 180 characters."),
  body("description").optional({ values: "falsy" }).isString().bail().trim()
    .isLength({ min: 20, max: 10000 }).withMessage("Course description must be between 20 and 10000 characters."),
  body("level").optional({ values: "falsy" }).isIn(["beginner", "intermediate", "advanced", "all-levels"])
    .withMessage("Choose a valid course level."),
  body("skills").optional({ values: "falsy" }).isArray()
    .bail().custom((values) => values.every((id) => typeof id === "string"))
    .withMessage("Each selected skill must have a valid identifier."),
  body("thumbnailUrl").optional({ values: "falsy" }).isURL({ require_protocol: true })
    .withMessage("Thumbnail URL must be a valid URL."),
  body("price").optional({ values: "falsy" }).isFloat({ min: 0 }).bail().toFloat(),
  body("isFree").optional({ values: "falsy" }).isBoolean().bail().toBoolean(),
  body("sections").optional({ values: "falsy" }).isArray(),
  body("submitForApproval").optional().isBoolean().toBoolean(),
];

router.get("/", asyncHandler(controller.listPublished));
router.get("/mine", currentUser, requireRole("instructor"), asyncHandler(controller.listMine));
router.post("/", currentUser, requireRole("instructor"), courseBodyRules, validate, asyncHandler(controller.create));
router.put("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), courseBodyRules, validate, asyncHandler(controller.update));
router.post("/:id/duplicate", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.duplicate));
router.delete("/:id", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.remove));
router.post("/:id/submit", currentUser, requireRole("instructor"), param("id").isMongoId(), validate, asyncHandler(controller.submit));
router.patch("/:courseId/curriculum/reorder", currentUser, requireRole("instructor"), param("courseId").isMongoId(), validate, asyncHandler(controller.reorderCurriculum));
router.post("/:courseId/thumbnail", currentUser, requireRole("instructor"), param("courseId").isMongoId(), validate, thumbnailUpload.single("file"), asyncHandler(controller.uploadThumbnail));
router.delete("/:courseId/thumbnail", currentUser, requireRole("instructor"), param("courseId").isMongoId(), validate, asyncHandler(controller.removeThumbnail));
router.get("/:id/content", currentUser, requireRole("learner"), param("id").isMongoId(), validate, asyncHandler(controller.learnerContent));

module.exports = router;
