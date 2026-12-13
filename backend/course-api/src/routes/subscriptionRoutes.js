const express = require("express");
const { currentUser, requireRole } = require("../middleware/devAuth");
const asyncHandler = require("../utils/asyncHandler");
const Subscription = require("../models/Subscription");

const router = express.Router();
router.get("/me", currentUser, requireRole("learner"), asyncHandler(async (req, res) => {
  const subscription = await Subscription.findOne({ user: req.user._id }).sort({ expiresAt: -1 });
  res.json({ success: true, subscription });
}));

module.exports = router;
