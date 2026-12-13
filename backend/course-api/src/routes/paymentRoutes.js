const express = require("express");
const { body, param } = require("express-validator");
const rateLimit = require("express-rate-limit");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/paymentController");
const salesController = require("../controllers/salesController");

const router = express.Router();
const callbackLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
const keyByAuthenticatedUser = (req) => req.user?._id ? `user:${req.user._id}` : `ip:${req.ip}`;
const purchaseLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: keyByAuthenticatedUser });
const couponValidateLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: keyByAuthenticatedUser });
const couponRules = [
  body("code").optional({ values: "falsy" }).isString().trim().isLength({ max: 32 }),
  body("itemType").isIn(["course", "track"]),
  body("itemId").isMongoId(),
];

router.get("/pricing", asyncHandler(controller.pricing));
router.post("/initiate", currentUser, requireRole("learner"), purchaseLimiter, [
  body("itemType").isIn(["course", "track", "premium"]),
  body("itemId").if((value, { req }) => req.body.itemType !== "premium").isMongoId(),
  body("couponCode").optional({ values: "falsy" }).isString().trim().isLength({ min: 3, max: 32 }),
  body("plan").optional().isIn(["monthly", "yearly"]),
  body("phone").optional().isString().trim().isLength({ max: 20 }),
], validate, asyncHandler(controller.initiate));
router.get("/status/:tranId", currentUser, requireRole("learner"), param("tranId").isLength({ min: 1, max: 64 }), validate, asyncHandler(controller.paymentStatus));
router.all("/success", callbackLimiter, asyncHandler(controller.successCallback));
router.all("/fail", callbackLimiter, asyncHandler(controller.failCallback));
router.all("/cancel", callbackLimiter, asyncHandler(controller.cancelCallback));
router.all("/ipn", callbackLimiter, asyncHandler(controller.ipnCallback));
router.post("/coupon/validate", currentUser, requireRole("learner"), couponValidateLimiter, couponRules, validate, asyncHandler(controller.validateCoupon));
router.get("/sales/mine", currentUser, requireRole("instructor"), asyncHandler(salesController.instructorSales));
router.get("/mine", currentUser, asyncHandler(controller.myPayments));
router.get("/enrollments", currentUser, requireRole("learner"), asyncHandler(controller.myEnrollments));
router.get("/:id/receipt/view", currentUser, param("id").isMongoId(), validate, asyncHandler(controller.receiptView));
router.get("/:id/receipt", currentUser, param("id").isMongoId(), validate, asyncHandler(controller.receipt));

module.exports = router;
