const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../../.env") });
const mongoose = require("mongoose");
const Course = require("../models/Course");
const Skill = require("../models/Skill");
const User = require("../models/User");

const courseFixtures = [
  {
    title: "Demo: Web Development Foundations",
    description: "Build a strong foundation in HTML, CSS, and the structure of modern websites.",
    level: "beginner",
    thumbnailUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=80",
    lesson: "Explore how HTML, CSS, and browser tools work together to create a responsive webpage.",
  },
  {
    title: "Demo: JavaScript Essentials",
    description: "Learn JavaScript fundamentals, functions, arrays, and practical problem solving.",
    level: "beginner",
    thumbnailUrl: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=80",
    lesson: "Practice values, functions, arrays, and the small steps that make programs easier to reason about.",
  },
  {
    title: "Demo: React Interface Design",
    description: "Create reusable React components and compose them into clear user interfaces.",
    level: "intermediate",
    thumbnailUrl: "https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=900&q=80",
    lesson: "Build component-based interfaces and learn how props and state keep views in sync.",
  },
  {
    title: "Demo: Node.js API Basics",
    description: "Create a small HTTP API and understand routes, requests, and JSON responses.",
    level: "intermediate",
    thumbnailUrl: "https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=900&q=80",
    lesson: "Trace a request through a route handler and return a useful JSON response.",
  },
  {
    title: "Demo: MongoDB Data Modeling",
    description: "Understand documents, collections, and practical data relationships in MongoDB.",
    level: "beginner",
    thumbnailUrl: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&w=900&q=80",
    lesson: "Choose document shapes that make common reads clear and keep related records consistent.",
  },
];

async function seedDemo() {
  if (process.env.NODE_ENV === "production") throw new Error("Demo seed is disabled in production.");
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  await mongoose.connect(process.env.MONGODB_URI);

  const instructor = process.env.DEMO_INSTRUCTOR_ID
    ? await User.findOne({ _id: process.env.DEMO_INSTRUCTOR_ID, role: "instructor" })
    : await User.findOne({ role: "instructor" }).sort({ createdAt: 1 });
  if (!instructor) throw new Error("No instructor found. Run the development seed first.");

  const skillNames = ["JavaScript", "React", "Node.js", "MongoDB", "HTML"];
  for (const name of skillNames) await Skill.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  const skills = await Skill.find({ name: { $in: skillNames } }).sort({ name: 1 }).select("_id name");
  let created = 0;
  for (const [index, fixture] of courseFixtures.entries()) {
    const course = await Course.findOne({ instructor: instructor._id, title: fixture.title });
    const publishedAt = course?.publishedAt || new Date();
    const values = {
      title: fixture.title,
      description: fixture.description,
      level: fixture.level,
      skills: [skills[index % skills.length]._id],
      instructor: instructor._id,
      thumbnail: { url: fixture.thumbnailUrl, publicId: null },
      thumbnailUrl: fixture.thumbnailUrl,
      price: 0,
      isFree: true,
      status: "published",
      publishedAt,
      rejectionReason: "",
      sections: [{
        title: "Start here",
        order: 0,
        lessons: [{ title: "Welcome", type: "text", textContent: fixture.lesson, order: 0, isPreview: true }],
      }],
    };
    if (course) {
      Object.assign(course, values);
      await course.save();
    } else {
      await Course.create(values);
      created += 1;
    }
  }
  console.log(`Demo catalog ready: ${courseFixtures.length} free published courses (${created} newly created) for instructor ${instructor._id}.`);
  await mongoose.disconnect();
}

seedDemo().catch(async (error) => {
  console.error("Demo seed failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});