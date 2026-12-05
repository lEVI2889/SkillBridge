const cloudinary = require("../config/cloudinary");

function thumbnailSignature(req, res) {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return res.status(503).json({ message: "Cloudinary uploads are not configured." });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `skillbridge/course-thumbnails/${req.user._id}`;
  const allowed_formats = "jpg,png,jpeg,webp";
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder, allowed_formats }, process.env.CLOUDINARY_API_SECRET);
  res.json({
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    timestamp,
    folder,
    allowed_formats,
    signature,
  });
}

module.exports = { thumbnailSignature };
