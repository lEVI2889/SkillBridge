const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Skill = require("../models/Skill");

async function seed() {
  if (process.env.NODE_ENV === "production") throw new Error("Development seed is disabled in production.");
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) throw new Error("Set MONGODB_URI and JWT_SECRET before seeding.");
  await mongoose.connect(process.env.MONGODB_URI);
  const fixtures = [
    { name: "SkillBridge Instructor", email: "instructor@example.test", role: "instructor" },
    { name: "SkillBridge Learner", email: "learner@example.test", role: "learner" },
    { name: "SkillBridge Admin", email: "admin@example.test", role: "admin" },
  ];
  for (const fixture of fixtures) {
    const user = await User.findOneAndUpdate(
      { email: fixture.email },
      { $setOnInsert: fixture },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const token = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "7d" });
    console.log(`${fixture.role.toUpperCase()}_TOKEN=${token}`);
  }
  for (const name of ["JavaScript", "React", "Node.js", "MongoDB", "Express"]) {
    await Skill.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  }
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error("Development seed failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
