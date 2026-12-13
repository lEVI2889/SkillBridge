// TEMPORARY: my partners will replace this with real JWT login. Their login should populate the same req.user shape and the same useCurrentUser() hook.
const User = require("../models/User");
const { authenticate } = require("./auth");

async function currentUser(req, res, next) {
  if (process.env.ENABLE_DEV_AUTH !== "true") {
    return authenticate(req, res, next);
  }

  const userId = req.get("x-dev-user-id");
  if (!userId) {
    return res.status(401).json({ success: false, message: "Development user is required." });
  }

  try {
    const user = await User.findById(userId).select("_id role name email");
    if (!user) {
      return res.status(401).json({ success: false, message: "Development user not found." });
    }
    req.user = {
      _id: user._id,
      role: user.role,
      name: user.name || "",
      email: user.email,
    };
    next();
  } catch (error) {
    next(error);
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have permission to perform this action." });
    }
    next();
  };
}

module.exports = { currentUser, requireRole };
