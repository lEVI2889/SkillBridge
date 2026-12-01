import "dotenv/config";
import express from "express";
import cors from "cors";
import discussionRoutes from "./modules/discussions/routes/discussion.routes.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    allowedHeaders: ["Content-Type", "Authorization", "x-dev-user-id"],
  })
);
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", mode: "local-json-store" });
});

// Single line needed when merging into your team's server later
app.use("/api/discussions", discussionRoutes);

app.listen(PORT, () => {
  console.log(`Discussion backend running at http://localhost:${PORT}`);
});