function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.path}` });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors: Object.values(error.errors).map((item) => item.message),
    });
  }
  if (error.name === "CastError") return res.status(400).json({ success: false, message: "Invalid resource identifier." });
  if (error.name === "MulterError") {
    if (error.code === "LIMIT_FILE_SIZE") return res.status(400).json({ success: false, message: "The image must be smaller than 5 MB." });
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error.code === 11000) return res.status(409).json({ success: false, message: "A record with that value already exists." });

  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ success: false, message: status >= 500 ? "An unexpected server error occurred." : error.message });
}

module.exports = { notFound, errorHandler };
