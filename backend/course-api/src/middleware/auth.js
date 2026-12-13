const jwt = require("jsonwebtoken");
const User = require("../models/User");

async function authenticate(req, res, next) {
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Authentication required." });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const userId = payload.sub || payload.userId || payload.id;
    if (!userId) return res.status(401).json({ message: "Invalid authentication token." });

    const user = await User.findById(userId).select("_id role name email subscriptionStatus subscriptionExpiresAt");
    if (!user) return res.status(401).json({ success: false, message: "Account not found." });

    req.user = {
      _id: user._id,
      role: user.role,
      name: user.name || "",
      email: user.email,
    };
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Invalid or expired authentication token." });
    }
    next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "You do not have permission to perform this action." });
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
