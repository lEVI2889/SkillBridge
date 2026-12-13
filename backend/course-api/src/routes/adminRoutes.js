const express = require("express");
const { body, param } = require("express-validator");
const { currentUser, requireRole } = require("../middleware/devAuth");
const validate = require("../middleware/validate");
const asyncHandler = require("../utils/asyncHandler");
const controller = require("../controllers/courseController");
const adminPaymentController = require("../controllers/adminPaymentController");

const router = express.Router();
router.use(currentUser, requireRole("admin"));
router.get("/courses/pending", asyncHandler(controller.listPending));
router.post("/courses/:id/review", param("id").isMongoId(), body("decision").isIn(["approve", "reject"]), body("reason").optional().isString().isLength({ max: 1000 }), validate, asyncHandler(controller.review));
router.post("/courses/:id/approve", param("id").isMongoId(), validate, asyncHandler((req, res, next) => { req.body = { decision: "approve", reason: "" }; controller.review(req, res, next); }));
router.post("/courses/:id/reject", param("id").isMongoId(), body("reason").isString().trim().isLength({ min: 1, max: 1000 }), validate, asyncHandler((req, res, next) => { req.body = { decision: "reject", reason: req.body.reason }; controller.review(req, res, next); }));
router.get("/payments", asyncHandler(adminPaymentController.listPayments));
router.post("/payments/:id/refund", param("id").isMongoId(), body("reason").isString().trim().isLength({ min: 1, max: 2000 }), validate, asyncHandler(adminPaymentController.refund));

module.exports = router;
