const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const { notFound, errorHandler } = require("./middleware/errors");
const { expirePendingPayments } = require("./controllers/paymentController");

const app = express();
app.use(helmet());
const allowedOrigins = new Set([process.env.FRONTEND_URL || process.env.COURSE_CLIENT_URL || "http://localhost:5174"]);
if (process.env.NODE_ENV !== "production") {
  allowedOrigins.add("http://localhost:5173");
  allowedOrigins.add("http://127.0.0.1:5173");
  allowedOrigins.add("http://localhost:5174");
  allowedOrigins.add("http://127.0.0.1:5174");
}
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false, limit: "2mb" }));

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.get("/api/dev/personas", async (req, res, next) => {
  if (process.env.ENABLE_DEV_AUTH !== "true") {
    return res.status(404).json({ success: false, message: "Development role switching is disabled." });
  }
  try {
    const User = require("./models/User");
    const personas = await User.find({ role: { $in: ["instructor", "learner", "admin"] } })
      .select("_id role name email")
      .sort({ role: 1, email: 1 });
    res.json({ personas });
  } catch (error) {
    next(error);
  }
});
app.use("/api/courses", require("./routes/courseRoutes"));
app.use("/api/tracks", require("./routes/trackRoutes"));
app.use("/api/coupons", require("./routes/couponRoutes"));
app.use("/api/payments", require("./routes/paymentRoutes"));
app.use("/api/enrollments", require("./routes/enrollmentRoutes"));
app.use("/api/subscription", require("./routes/subscriptionRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/skills", require("./routes/skillRoutes"));
app.use("/api/uploads", require("./routes/uploadRoutes"));
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.COURSE_API_PORT || 5001);
async function start() {
  if (process.env.NODE_ENV === "production") {
    const { getProviderName } = require("./services/paymentProvider");
    if (getProviderName() === "mock") throw new Error("Mock payments are disabled in production.");
    if (process.env.ENABLE_DEV_AUTH === "true") throw new Error("Dev authentication is disabled in production.");
  }
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  if (process.env.ENABLE_DEV_AUTH !== "true" && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required when ENABLE_DEV_AUTH=false.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  const expiryTimer = setInterval(() => {
    expirePendingPayments().catch((error) => console.error("Pending payment cleanup failed:", error.message));
  }, 5 * 60 * 1000);
  expiryTimer.unref();
  const Subscription = require("./models/Subscription");
  const subscriptionTimer = setInterval(async () => {
    await Subscription.updateMany(
      { status: "active", expiresAt: { $lte: new Date() } },
      { $set: { status: "expired" } }
    ).catch((error) => console.error("Subscription cleanup failed:", error.message));
  }, 60 * 60 * 1000);
  subscriptionTimer.unref();
  app.listen(port, () => console.log(`SkillBridge API listening on port ${port}`));
}

if (require.main === module) start().catch((error) => {
  console.error("API startup failed:", error.message);
  process.exitCode = 1;
});

module.exports = app;
