const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Enrollment = require("../models/Enrollment");

async function listMine(req, res) {
  const tracks = await CareerTrack.find({ instructor: req.user._id })
    .populate("courses", "title status price isFree")
    .sort({ updatedAt: -1 });
  res.json({ tracks });
}

async function listPublished(req, res) {
  const tracks = await CareerTrack.find({ status: "approved" })
    .populate({ path: "courses", select: "title thumbnailUrl level price isFree status" })
    .populate("instructor", "name")
    .sort({ updatedAt: -1 });
  const visible = tracks.filter((track) => track.courses.length && track.courses.every((course) => course?.status === "approved"));
  res.json({ tracks: visible });
}

async function create(req, res) {
  const { title, description, courses, thumbnailUrl = "", price, isFree = false } = req.body;
  if (!Array.isArray(courses) || courses.length < 1) return res.status(400).json({ message: "Select at least one course." });
  const uniqueCourses = [...new Set(courses.map(String))];
  if (uniqueCourses.length !== courses.length) return res.status(400).json({ message: "A track cannot contain duplicate courses." });
  const owned = await Course.countDocuments({ _id: { $in: uniqueCourses }, instructor: req.user._id });
  if (owned !== uniqueCourses.length) return res.status(400).json({ message: "Tracks may contain only your courses." });
  const track = await CareerTrack.create({
    title, description, courses: uniqueCourses, thumbnailUrl, price, isFree, instructor: req.user._id, status: "draft",
  });
  res.status(201).json({ track });
}

async function update(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  if (!["draft", "rejected", "approved"].includes(track.status)) return res.status(409).json({ message: "Only draft, rejected, or published tracks can be edited." });
  const { title, description, courses, thumbnailUrl = "", price, isFree = false } = req.body;
  if (!Array.isArray(courses) || courses.length < 1) return res.status(400).json({ message: "Select at least one course." });
  const uniqueCourses = [...new Set(courses.map(String))];
  if (uniqueCourses.length !== courses.length) return res.status(400).json({ message: "A track cannot contain duplicate courses." });
  const owned = await Course.countDocuments({ _id: { $in: uniqueCourses }, instructor: req.user._id });
  if (owned !== uniqueCourses.length) return res.status(400).json({ message: "Tracks may contain only your courses." });
  Object.assign(track, { title, description, courses: uniqueCourses, thumbnailUrl, price, isFree, status: "draft", rejectionReason: "", approvedAt: null });
  await track.save();
  res.json({ track });
}

async function remove(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  const hasEnrollment = await Enrollment.exists({ careerTrack: track._id });
  if (track.status === "approved" || hasEnrollment) {
    track.status = "archived";
    await track.save();
    return res.json({ message: "Career track archived to preserve purchase history." });
  }
  await track.deleteOne();
  res.json({ message: "Career track deleted." });
}

async function publish(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  if (!["draft", "rejected"].includes(track.status)) return res.status(409).json({ message: "Only draft or rejected tracks can be published." });
  const publishedCount = await Course.countDocuments({ _id: { $in: track.courses }, status: "approved" });
  if (publishedCount !== track.courses.length) {
    return res.status(400).json({ message: "Every course in a track must be approved before publishing the track." });
  }
  track.status = "approved";
  track.approvedAt = new Date();
  track.rejectionReason = "";
  await track.save();
  res.json({ track });
}

module.exports = { listMine, listPublished, create, update, remove, publish };
