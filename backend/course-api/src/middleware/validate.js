const { validationResult } = require("express-validator");

function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const errors = result.array().map(({ path, msg }) => ({ field: path, message: msg }));
    console.warn(`[request-validation] ${req.method} ${req.originalUrl} status=400 ${errors.map(({ field, message }) => `${field}: ${message}`).join("; ")}`);
    return res.status(400).json({
      success: false,
      message: "Request validation failed.",
      errors,
    });
  }
  next();
}

module.exports = validate;
