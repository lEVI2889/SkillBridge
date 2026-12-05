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
const allowedOrigins = new Set([process.env.COURSE_CLIENT_URL || "http://localhost:5174"]);
if (process.env.NODE_ENV !== "production") {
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
app.use("/api/courses", require("./routes/courseRoutes"));
app.use("/api/tracks", require("./routes/trackRoutes"));
app.use("/api/coupons", require("./routes/couponRoutes"));
app.use("/api/payments", require("./routes/paymentRoutes"));
app.use("/api/admin", require("./routes/adminRoutes"));
app.use("/api/skills", require("./routes/skillRoutes"));
app.use("/api/uploads", require("./routes/uploadRoutes"));
app.use(notFound);
app.use(errorHandler);

const port = Number(process.env.COURSE_API_PORT || 5001);
async function start() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is required.");
  await mongoose.connect(process.env.MONGODB_URI);
  const expiryTimer = setInterval(() => {
    expirePendingPayments().catch((error) => console.error("Pending payment cleanup failed:", error.message));
  }, 60 * 1000);
  expiryTimer.unref();
  app.listen(port, () => console.log(`SkillBridge API listening on port ${port}`));
}

if (require.main === module) start().catch((error) => {
  console.error("API startup failed:", error.message);
  process.exitCode = 1;
});

module.exports = app;
