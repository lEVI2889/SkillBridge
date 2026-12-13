const Course = require("../models/Course");
const CareerTrack = require("../models/CareerTrack");
const Enrollment = require("../models/Enrollment");
const { streamThumbnail, deleteThumbnail } = require("./uploadController");

async function listMine(req, res) {
  const tracks = await CareerTrack.find({ instructor: req.user._id })
    .populate("courses", "title status price isFree")
    .sort({ updatedAt: -1 });
  res.json({ tracks });
}

async function listPublished(req, res) {
  const tracks = await CareerTrack.find({ status: "published" })
    .populate({ path: "courses", select: "title thumbnailUrl level price isFree status" })
    .populate("instructor", "name")
    .sort({ updatedAt: -1 });
  const visible = tracks.filter((track) => track.courses.length && track.courses.every((course) => course?.status === "published"));
  res.json({ tracks: visible });
}

async function validateBundle(req, courses, price) {
  const ownedPublished = await Course.find({ _id: { $in: courses }, instructor: req.user._id, status: "published" }).select("price");
  if (ownedPublished.length !== courses.length) {
    const error = new Error("Only your published courses can be added to a career track.");
    error.status = 400;
    throw error;
  }
  const total = ownedPublished.reduce((sum, course) => sum + Number(course.price || 0), 0);
  if (Number(price) > total) {
    const error = new Error(`Bundle price cannot exceed the course sum of BDT ${total.toFixed(2)}.`);
    error.status = 400;
    throw error;
  }
  return total;
}

async function create(req, res) {
  const { title, description, courses, thumbnail, thumbnailUrl = "", targetRole = "", price, bundlePrice, isFree = false } = req.body;
  if (!Array.isArray(courses) || courses.length < 1) return res.status(400).json({ message: "Select at least one course." });
  const uniqueCourses = [...new Set(courses.map(String))];
  if (uniqueCourses.length !== courses.length) return res.status(400).json({ message: "A track cannot contain duplicate courses." });
  await validateBundle(req, uniqueCourses, isFree ? 0 : bundlePrice ?? price);
  const track = await CareerTrack.create({
    title, description, courses: uniqueCourses,
    thumbnail: thumbnail && typeof thumbnail === "object" ? { url: thumbnail.url || "", publicId: thumbnail.publicId || null } : { url: thumbnailUrl || "", publicId: null },
    thumbnailUrl: thumbnail?.url || thumbnailUrl,
    targetRole, price: isFree ? 0 : Number(bundlePrice ?? price), bundlePrice: isFree ? 0 : Number(bundlePrice ?? price), isFree, instructor: req.user._id, status: "draft",
  });
  res.status(201).json({ track });
}

async function update(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  if (!["draft", "rejected", "published"].includes(track.status)) return res.status(409).json({ message: "Only draft, rejected, or published tracks can be edited." });
  const { title, description, courses, thumbnail, thumbnailUrl = "", targetRole = track.targetRole || "", price, bundlePrice, isFree = false } = req.body;
  if (!Array.isArray(courses) || courses.length < 1) return res.status(400).json({ message: "Select at least one course." });
  const uniqueCourses = [...new Set(courses.map(String))];
  if (uniqueCourses.length !== courses.length) return res.status(400).json({ message: "A track cannot contain duplicate courses." });
  await validateBundle(req, uniqueCourses, isFree ? 0 : bundlePrice ?? price);
  const normalizedThumbnail = thumbnail && typeof thumbnail === "object"
    ? { url: thumbnail.url || "", publicId: thumbnail.publicId || null }
    : { url: thumbnailUrl || "", publicId: null };
  Object.assign(track, {
    title, description, courses: uniqueCourses,
    thumbnail: normalizedThumbnail,
    thumbnailUrl: normalizedThumbnail.url,
    targetRole, price: isFree ? 0 : Number(bundlePrice ?? price), bundlePrice: isFree ? 0 : Number(bundlePrice ?? price), isFree, status: "draft", rejectionReason: "", publishedAt: null,
  });
  await track.save();
  res.json({ track });
}

async function remove(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  const hasEnrollment = await Enrollment.exists({ track: track._id });
  if (track.status === "published" || hasEnrollment) {
    track.status = "archived";
    await track.save();
    return res.json({ message: "Career track archived to preserve purchase history." });
  }
  await deleteThumbnail(track.thumbnail?.publicId);
  await track.deleteOne();
  res.json({ message: "Career track deleted." });
}

async function publish(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!track) return res.status(404).json({ message: "Career track not found." });
  if (!["draft", "rejected"].includes(track.status)) return res.status(409).json({ message: "Only draft or rejected tracks can be published." });
  const publishedCount = await Course.countDocuments({ _id: { $in: track.courses }, status: "published" });
  if (publishedCount !== track.courses.length) {
    return res.status(400).json({ message: "Every course in a track must be published before publishing the track." });
  }
  track.status = "published";
  track.publishedAt = new Date();
  track.rejectionReason = "";
  await track.save();
  res.json({ track });
}

async function uploadThumbnail(req, res) {
  if (!req.file) return res.status(400).json({ success: false, message: "Choose a PNG, JPG, or WebP image." });
  const track = await CareerTrack.findOne({ _id: req.params.trackId, instructor: req.user._id });
  if (!track) return res.status(404).json({ success: false, message: "Career track not found." });
  const oldPublicId = track.thumbnail?.publicId;
  const thumbnail = await streamThumbnail(req.file);
  track.thumbnail = thumbnail;
  track.thumbnailUrl = thumbnail.url;
  await track.save();
  await deleteThumbnail(oldPublicId);
  res.status(200).json({ success: true, thumbnail, url: thumbnail.url, publicId: thumbnail.publicId });
}

async function removeThumbnail(req, res) {
  const track = await CareerTrack.findOne({ _id: req.params.trackId, instructor: req.user._id });
  if (!track) return res.status(404).json({ success: false, message: "Career track not found." });
  await deleteThumbnail(track.thumbnail?.publicId);
  track.thumbnail = { url: "", publicId: null };
  track.thumbnailUrl = "";
  await track.save();
  res.json({ success: true, thumbnail: track.thumbnail });
}

module.exports = { listMine, listPublished, create, update, remove, uploadThumbnail, removeThumbnail, publish };
