const express = require("express");
const { authenticate, requireRole } = require("../middleware/auth");
const controller = require("../controllers/uploadController");

const router = express.Router();
router.get("/cloudinary-signature", authenticate, requireRole("instructor"), controller.thumbnailSignature);

module.exports = router;
