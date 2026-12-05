const mongoose = require("mongoose");
const Course = require("../models/Course");
const Skill = require("../models/Skill");
const Enrollment = require("../models/Enrollment");
const CareerTrack = require("../models/CareerTrack");

function courseFields(body) {
  const { title, description, level, skills, thumbnailUrl, price, isFree, sections } = body;
  return { title, description, level, skills, thumbnailUrl, price, isFree, sections };
}

function validateSubmissionContent(course) {
  const sections = course.sections || [];
  const issues = [];
  if (!sections.length) issues.push("Add at least one section before submitting.");

  for (const [sectionIndex, section] of sections.entries()) {
    if (typeof section.title !== "string" || !section.title.trim()) issues.push(`Add a title to section ${sectionIndex + 1}.`);
    if (!section.lessons?.length) issues.push(`Add at least one lesson to section ${sectionIndex + 1}.`);

    for (const [lessonIndex, lesson] of (section.lessons || []).entries()) {
      const location = `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1}`;
      if (typeof lesson.title !== "string" || !lesson.title.trim()) issues.push(`${location} needs a title.`);
      if (!["video", "text", "attachments"].includes(lesson.type)) {
        issues.push(`${location} needs a valid lesson type.`);
      } else if (lesson.type === "video" && (typeof lesson.videoUrl !== "string" || !lesson.videoUrl.trim())) {
        issues.push(`${location} needs a video URL.`);
      } else if (lesson.type === "text" && (typeof lesson.textContent !== "string" || !lesson.textContent.trim())) {
        issues.push(`${location} needs lesson text.`);
      } else if (lesson.type === "attachments" && (
        !lesson.attachments?.length ||
        lesson.attachments.some((attachment) => (
          typeof attachment.name !== "string" || !attachment.name.trim() ||
          typeof attachment.url !== "string" || !attachment.url.trim()
        ))
      )) {
        issues.push(`${location} needs an attachment name and URL.`);
      }
    }
  }

  if (issues.length) {
    const error = new Error(issues.join(" "));
    error.status = 400;
    throw error;
  }
}

async function validateSkillIds(ids) {
  if (!Array.isArray(ids) || !ids.length) {
    const error = new Error("Select at least one skill.");
    error.status = 400;
    throw error;
  }
  const uniqueIds = [...new Set(ids.map(String))];
  if (uniqueIds.length !== ids.length || !uniqueIds.every(mongoose.isValidObjectId)) {
    const error = new Error("Skills must be unique valid skill identifiers.");
    error.status = 400;
    throw error;
  }
  const count = await Skill.countDocuments({ _id: { $in: uniqueIds } });
  if (count !== uniqueIds.length) {
    const error = new Error("One or more selected skills do not exist.");
    error.status = 400;
    throw error;
  }
}

async function listMine(req, res) {
  const courses = await Course.find({ instructor: req.user._id }).populate("skills", "name").sort({ updatedAt: -1 });
  res.json({ courses });
}

async function listPublished(req, res) {
  const courses = await Course.find({ status: "approved" })
    .select("title description level skills thumbnailUrl price isFree instructor publishedAt")
    .populate("skills", "name")
    .populate("instructor", "name")
    .sort({ publishedAt: -1 });
  res.json({ courses });
}

async function create(req, res) {
  const fields = courseFields(req.body);
  await validateSkillIds(fields.skills);
  const submitForApproval = req.body.submitForApproval === true;
  if (submitForApproval) validateSubmissionContent({ sections: fields.sections });
  const course = await Course.create({
    ...fields,
    instructor: req.user._id,
    status: submitForApproval ? "pending" : "draft",
    submittedAt: submitForApproval ? new Date() : null,
  });
  res.status(201).json({ course });
}

async function update(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (!["draft", "rejected", "approved"].includes(course.status)) {
    return res.status(409).json({ message: "Pending courses cannot be edited until an administrator reviews them." });
  }

  const submitForApproval = req.body.submitForApproval === true;
  const resubmissionRequired = course.status === "approved" || submitForApproval;
  const fields = courseFields(req.body);
  await validateSkillIds(fields.skills);
  if (resubmissionRequired) validateSubmissionContent({ sections: fields.sections });
  Object.assign(course, fields, {
    status: resubmissionRequired ? "pending" : "draft",
    rejectionReason: "",
    submittedAt: resubmissionRequired ? new Date() : null,
  });
  await course.save();
  res.json({ course });
}

async function remove(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (course.status === "pending") return res.status(409).json({ message: "A pending course cannot be deleted." });
  const hasEnrollments = await Enrollment.exists({ course: course._id });
  const hasTrack = await CareerTrack.exists({ courses: course._id, status: { $ne: "archived" } });
  if (course.status === "approved" || hasEnrollments || hasTrack) {
    course.status = "archived";
    await course.save();
    return res.json({ message: "Course archived to preserve learner and track history." });
  }
  await course.deleteOne();
  res.json({ message: "Course deleted." });
}

async function submit(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (!["draft", "rejected"].includes(course.status)) {
    return res.status(409).json({ message: "Only draft or rejected courses can be submitted." });
  }
  validateSubmissionContent(course);
  course.status = "pending";
  course.submittedAt = new Date();
  course.rejectionReason = "";
  await course.save();
  res.json({ course });
}

async function listPending(req, res) {
  const courses = await Course.find({ status: "pending" })
    .populate("instructor", "name email")
    .populate("skills", "name")
    .sort({ submittedAt: 1 });
  res.json({ courses });
}

async function review(req, res) {
  const { decision, reason = "" } = req.body;
  if (!["approve", "reject"].includes(decision)) return res.status(400).json({ message: "Decision must be approve or reject." });
  if (decision === "reject" && !reason.trim()) return res.status(400).json({ message: "A rejection reason is required." });
  const course = await Course.findOne({ _id: req.params.id, status: "pending" });
  if (!course) return res.status(404).json({ message: "Pending course not found." });
  course.status = decision === "approve" ? "approved" : "rejected";
  course.rejectionReason = decision === "reject" ? reason.trim() : "";
  course.approvedAt = decision === "approve" ? new Date() : null;
  course.publishedAt = decision === "approve" ? new Date() : null;
  await course.save();
  res.json({ course });
}

async function learnerContent(req, res) {
  const course = await Course.findOne({ _id: req.params.id, status: "approved" })
    .populate("skills", "name")
    .populate("instructor", "name");
  if (!course) return res.status(404).json({ message: "Published course not found." });
  const enrolled = await Enrollment.exists({
    learner: req.user._id,
    course: course._id,
    status: { $in: ["active", "completed"] },
  });
  if (!enrolled) {
    const previewSections = course.sections.map((section) => ({
      ...section.toObject(),
      lessons: section.lessons.filter((lesson) => lesson.isPreview),
    })).filter((section) => section.lessons.length);
    return res.json({ course: { ...course.toObject(), sections: previewSections }, previewOnly: true });
  }
  res.json({ course, previewOnly: false });
}

module.exports = { listMine, listPublished, create, update, remove, submit, listPending, review, learnerContent, validateSubmissionContent };
