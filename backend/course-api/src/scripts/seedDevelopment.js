const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const mongoose = require("mongoose");
const User = require("../models/User");
const Skill = require("../models/Skill");

async function seed() {
  if (process.env.NODE_ENV === "production") throw new Error("Development seed is disabled in production.");
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI before seeding.");
  await mongoose.connect(process.env.MONGODB_URI);
  const fixtures = [
    { name: "SkillBridge Instructor", email: "instructor@example.test", role: "instructor" },
    { name: "SkillBridge Learner One", email: "learner1@example.test", role: "learner" },
    { name: "SkillBridge Learner Two", email: "learner2@example.test", role: "learner" },
    { name: "SkillBridge Admin", email: "admin@example.test", role: "admin" },
  ];
  for (const fixture of fixtures) {
    const user = await User.findOneAndUpdate(
      { email: fixture.email },
      { $setOnInsert: fixture },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`${fixture.role.toUpperCase()} ${fixture.email} ${String(user._id)}`);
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
