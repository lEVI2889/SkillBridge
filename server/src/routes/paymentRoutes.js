const express = require("express");
const { body, param } = require("express-validator");
const rateLimit = require("express-rate-limit");
const { authenticate, requireRole } = require("../middleware/auth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/paymentController");

const router = express.Router();
const callbackLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
const purchaseLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const couponRules = [
  body("code").isString().trim().isLength({ min: 3, max: 32 }),
  body("itemType").isIn(["course", "careerTrack"]),
  body("itemId").isMongoId(),
];

router.get("/pricing", asyncHandler(controller.pricing));
router.post("/coupon/validate", authenticate, requireRole("learner"), purchaseLimiter, couponRules, validate, asyncHandler(controller.validateCoupon));
router.post("/checkout", authenticate, requireRole("learner"), purchaseLimiter, [
  body("itemType").isIn(["course", "careerTrack", "premium"]),
  body("itemId").if((value, { req }) => req.body.itemType !== "premium").isMongoId(),
  body("couponCode").optional({ values: "falsy" }).isString().trim().isLength({ min: 3, max: 32 }),
  body("phone").isString().trim().isLength({ min: 8, max: 20 }),
], validate, asyncHandler(controller.checkout));
router.post("/callback/success", callbackLimiter, asyncHandler(controller.successCallback));
router.post("/callback/fail", callbackLimiter, asyncHandler(controller.failureCallback));
router.post("/callback/cancel", callbackLimiter, asyncHandler(controller.cancelCallback));
router.post("/callback/ipn", callbackLimiter, asyncHandler(controller.ipnCallback));
router.get("/mine", authenticate, asyncHandler(controller.myPayments));
router.get("/enrollments", authenticate, requireRole("learner"), asyncHandler(controller.myEnrollments));
router.get("/:id/receipt", authenticate, param("id").isMongoId(), validate, asyncHandler(controller.receipt));

module.exports = router;
