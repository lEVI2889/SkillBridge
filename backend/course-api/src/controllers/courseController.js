const mongoose = require("mongoose");
const Course = require("../models/Course");
const Skill = require("../models/Skill");
const Enrollment = require("../models/Enrollment");
const CareerTrack = require("../models/CareerTrack");
const { streamThumbnail, deleteThumbnail, deleteAsset, copyAsset } = require("./uploadController");

function courseFields(body) {
  const { title, description, level, skills, thumbnail, thumbnailUrl, price, isFree, sections } = body;
  const normalizedThumbnail = thumbnail && typeof thumbnail === "object"
    ? { url: thumbnail.url || "", publicId: thumbnail.publicId || null }
    : { url: thumbnailUrl || "", publicId: null };
  return { title, description, level, skills, thumbnail: normalizedThumbnail, thumbnailUrl: normalizedThumbnail.url, price, isFree, sections };
}

function validateSubmissionContent(course) {
  const sections = course.sections || [];
  const issues = [];
  if (typeof course.title !== "string" || course.title.trim().length < 3) issues.push("Enter a course title.");
  if (typeof course.description !== "string" || course.description.trim().length < 20) issues.push("Enter a course description.");
  if (!["beginner", "intermediate", "advanced", "all-levels"].includes(course.level)) issues.push("Select a course level.");
  if (!Array.isArray(course.skills) || !course.skills.length) issues.push("Select at least one skill.");
  if (!(course.thumbnail?.url || course.thumbnailUrl)) issues.push("Add a course thumbnail.");
  if (course.isFree && Number(course.price) !== 0) issues.push("Free courses must have a price of 0 BDT.");
  if (!course.isFree && (!Number.isFinite(Number(course.price)) || Number(course.price) <= 0)) issues.push("Paid courses need a price greater than 0 BDT.");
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
  const withCounts = await Promise.all(courses.map(async (course) => {
    const enrollmentCount = await Enrollment.countDocuments({ course: course._id, status: { $in: ["active", "completed"] } });
    return { ...course.toObject(), enrollmentCount };
  }));
  res.json({ courses: withCounts });
}

async function listPublished(req, res) {
  const courses = await Course.find({ status: "published" })
    .select("title description level skills thumbnail thumbnailUrl price isFree instructor publishedAt")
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
    status: submitForApproval ? "pending_approval" : "draft",
    submittedAt: submitForApproval ? new Date() : null,
  });
  res.status(201).json({ course });
}

async function update(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (!["draft", "rejected", "published"].includes(course.status)) {
    return res.status(409).json({ message: "Pending courses cannot be edited until an administrator reviews them." });
  }

  const submitForApproval = req.body.submitForApproval === true;
  const wasPublished = course.status === "published";
  const resubmissionRequired = !wasPublished && submitForApproval;
  const fields = courseFields(req.body);
  await validateSkillIds(fields.skills);
  if (wasPublished || resubmissionRequired) validateSubmissionContent({ sections: fields.sections });
  const oldSections = course.sections.map((section) => section.toObject ? section.toObject() : section);
  Object.assign(course, fields, {
    status: wasPublished ? "published" : resubmissionRequired ? "pending_approval" : "draft",
    rejectionReason: "",
    submittedAt: resubmissionRequired ? new Date() : null,
  });
  await course.save();

  const oldLessonAssets = new Map();
  for (const section of oldSections) {
    for (const lesson of section.lessons || []) {
      if (lesson._id) oldLessonAssets.set(String(lesson._id), lesson);
    }
  }
  for (const section of course.sections) {
    for (const lesson of section.lessons || []) {
      const oldLesson = oldLessonAssets.get(String(lesson._id));
      if (oldLesson?.videoPublicId && oldLesson.videoPublicId !== lesson.videoPublicId) {
        await deleteAsset(oldLesson.videoPublicId, "video");
      }
      const remainingIds = new Set((lesson.attachments || []).map((item) => item.publicId).filter(Boolean));
      for (const attachment of oldLesson?.attachments || []) {
        if (attachment.publicId && !remainingIds.has(attachment.publicId)) {
          await deleteAsset(attachment.publicId, ["image/png", "image/jpeg"].includes(attachment.mimeType) ? "image" : "raw");
        }
      }
    }
  }
  res.json({ course });
}

async function duplicate(req, res) {
  const source = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!source) return res.status(404).json({ success: false, message: "Course not found." });
  const copy = source.toObject();
  delete copy._id;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.publishedAt;
  delete copy.submittedAt;

  const copiedAssets = [];
  try {
    if (copy.thumbnail?.url) {
      const thumbnail = await copyAsset(copy.thumbnail.url, "image", "skillbridge/course-thumbnails");
      if (!thumbnail) throw new Error("Thumbnail copy failed.");
      copiedAssets.push({ publicId: thumbnail.publicId, resourceType: "image" });
      copy.thumbnail = thumbnail;
      copy.thumbnailUrl = thumbnail.url;
    }

    for (const section of copy.sections || []) {
      for (const lesson of section.lessons || []) {
        if (lesson.videoPublicId && lesson.videoUrl) {
          const video = await copyAsset(lesson.videoUrl, "video", "skillbridge/lesson-videos");
          if (!video) throw new Error("Lesson video copy failed.");
          copiedAssets.push({ publicId: video.publicId, resourceType: "video" });
          lesson.videoUrl = video.url;
          lesson.videoPublicId = video.publicId;
        }
        for (const attachment of lesson.attachments || []) {
          if (!attachment.url) continue;
          const resourceType = ["image/png", "image/jpeg"].includes(attachment.mimeType) ? "image" : "raw";
          const uploaded = await copyAsset(attachment.url, resourceType, "skillbridge/lesson-attachments");
          if (!uploaded) throw new Error(`Attachment copy failed: ${attachment.name || "untitled"}.`);
          copiedAssets.push({ publicId: uploaded.publicId, resourceType });
          attachment.url = uploaded.url;
          attachment.publicId = uploaded.publicId;
        }
      }
    }
  } catch (error) {
    for (const asset of copiedAssets.reverse()) await deleteAsset(asset.publicId, asset.resourceType).catch(() => {});
    const copyError = new Error(`Course duplicate failed because an asset could not be copied: ${error.message}`);
    copyError.status = 502;
    throw copyError;
  }

  let duplicate;
  try {
    duplicate = await Course.create({
      ...copy,
      title: `${copy.title || "Untitled course"} (Copy)`.slice(0, 180),
      instructor: req.user._id,
      status: "draft",
      rejectionReason: "",
    });
  } catch (error) {
    for (const asset of copiedAssets.reverse()) await deleteAsset(asset.publicId, asset.resourceType).catch(() => {});
    throw error;
  }
  res.status(201).json({ success: true, course: duplicate, message: "Course duplicated as a draft with independent copied Cloudinary assets." });
}

async function remove(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (course.status === "pending_approval") return res.status(409).json({ message: "A pending course cannot be deleted." });
  const hasEnrollments = await Enrollment.exists({ course: course._id });
  const hasTrack = await CareerTrack.exists({ courses: course._id, status: { $ne: "archived" } });
  if (course.status === "published" || hasEnrollments || hasTrack) {
    course.status = "archived";
    await course.save();
    return res.json({ message: "Course archived to preserve learner and track history." });
  }
  await deleteThumbnail(course.thumbnail?.publicId);
  for (const section of course.sections) {
    for (const lesson of section.lessons) {
      await deleteAsset(lesson.videoPublicId, "video");
      for (const attachment of lesson.attachments || []) {
        await deleteAsset(attachment.publicId, ["image/png", "image/jpeg"].includes(attachment.mimeType) ? "image" : "raw");
      }
    }
  }
  await course.deleteOne();
  res.json({ message: "Course deleted." });
}

async function reorderCurriculum(req, res) {
  const course = await Course.findOne({ _id: req.params.courseId, instructor: req.user._id });
  if (!course) return res.status(404).json({ success: false, message: "Course not found." });

  const sectionsPayload = req.body.sections;
  if (!Array.isArray(sectionsPayload)) {
    return res.status(400).json({ success: false, message: "sections must be an ordered array." });
  }

  const existingSectionIds = course.sections.map((section) => String(section._id));
  const payloadSectionIds = sectionsPayload.map((section) => String(section.sectionId));
  const uniquePayloadSectionIds = new Set(payloadSectionIds);
  if (payloadSectionIds.length !== existingSectionIds.length || uniquePayloadSectionIds.size !== payloadSectionIds.length
    || existingSectionIds.some((id) => !uniquePayloadSectionIds.has(id))) {
    return res.status(400).json({ success: false, message: "Every course section must appear exactly once." });
  }

  const existingLessonIds = [];
  const existingLessonsById = new Map();
  for (const section of course.sections) {
    for (const lesson of section.lessons) {
      const id = String(lesson._id);
      existingLessonIds.push(id);
      existingLessonsById.set(id, lesson);
    }
  }

  const payloadLessonIds = [];
  for (const sectionPayload of sectionsPayload) {
    if (!Array.isArray(sectionPayload.lessonIds)) {
      return res.status(400).json({ success: false, message: "Each section must include lessonIds." });
    }
    payloadLessonIds.push(...sectionPayload.lessonIds.map(String));
  }
  const uniquePayloadLessonIds = new Set(payloadLessonIds);
  if (payloadLessonIds.length !== existingLessonIds.length || uniquePayloadLessonIds.size !== payloadLessonIds.length
    || existingLessonIds.some((id) => !uniquePayloadLessonIds.has(id))) {
    return res.status(400).json({ success: false, message: "Every lesson must appear exactly once and may not move outside this course." });
  }

  const sectionById = new Map(course.sections.map((section) => [String(section._id), section]));
  course.sections = sectionsPayload.map((sectionPayload, sectionIndex) => {
    const section = sectionById.get(String(sectionPayload.sectionId));
    section.order = sectionIndex;
    section.lessons = sectionPayload.lessonIds.map((lessonId, lessonIndex) => {
      const lesson = existingLessonsById.get(String(lessonId));
      lesson.order = lessonIndex;
      return lesson;
    });
    return section;
  });
  course.markModified("sections");
  await course.save();
  res.json({ success: true, sections: course.sections });
}

async function uploadThumbnail(req, res) {
  if (!req.file) return res.status(400).json({ success: false, message: "Choose a PNG, JPG, or WebP image." });
  const course = await Course.findOne({ _id: req.params.courseId, instructor: req.user._id });
  if (!course) return res.status(404).json({ success: false, message: "Course not found." });
  const oldPublicId = course.thumbnail?.publicId;
  const thumbnail = await streamThumbnail(req.file);
  course.thumbnail = thumbnail;
  course.thumbnailUrl = thumbnail.url;
  await course.save();
  await deleteThumbnail(oldPublicId);
  res.status(200).json({ success: true, thumbnail, url: thumbnail.url, publicId: thumbnail.publicId });
}

async function removeThumbnail(req, res) {
  const course = await Course.findOne({ _id: req.params.courseId, instructor: req.user._id });
  if (!course) return res.status(404).json({ success: false, message: "Course not found." });
  await deleteThumbnail(course.thumbnail?.publicId);
  course.thumbnail = { url: "", publicId: null };
  course.thumbnailUrl = "";
  await course.save();
  res.json({ success: true, thumbnail: course.thumbnail });
}

async function submit(req, res) {
  const course = await Course.findOne({ _id: req.params.id, instructor: req.user._id });
  if (!course) return res.status(404).json({ message: "Course not found." });
  if (!["draft", "rejected"].includes(course.status)) {
    return res.status(409).json({ message: "Only draft or rejected courses can be submitted." });
  }
  validateSubmissionContent(course);
  course.status = "pending_approval";
  course.submittedAt = new Date();
  course.rejectionReason = "";
  await course.save();
  res.json({ course });
}

async function listPending(req, res) {
  const courses = await Course.find({ status: "pending_approval" })
    .populate("instructor", "name email")
    .populate("skills", "name")
    .sort({ submittedAt: 1 });
  res.json({ courses });
}

async function review(req, res) {
  const { decision, reason = "" } = req.body;
  if (!["approve", "reject"].includes(decision)) return res.status(400).json({ message: "Decision must be approve or reject." });
  if (decision === "reject" && !reason.trim()) return res.status(400).json({ message: "A rejection reason is required." });
  const course = await Course.findOne({ _id: req.params.id, status: "pending_approval" });
  if (!course) return res.status(404).json({ message: "Pending course not found." });
  course.status = decision === "approve" ? "published" : "rejected";
  course.rejectionReason = decision === "reject" ? reason.trim() : "";
  course.publishedAt = decision === "approve" ? new Date() : null;
  await course.save();
  res.json({ course });
}

async function learnerContent(req, res) {
  const course = await Course.findOne({ _id: req.params.id, status: "published" })
    .populate("skills", "name")
    .populate("instructor", "name");
  if (!course) return res.status(404).json({ message: "Published course not found." });
  const enrolled = await Enrollment.exists({
    learner: req.user._id,
    course: course._id,
    status: { $in: ["active", "completed"] },
  });
  if (!enrolled) {
    const previewSections = [...course.sections].sort((a, b) => a.order - b.order).map((section) => ({
      ...section.toObject(),
      lessons: [...section.lessons].filter((lesson) => lesson.isPreview).sort((a, b) => a.order - b.order),
    })).filter((section) => section.lessons.length);
    return res.json({ course: { ...course.toObject(), sections: previewSections }, previewOnly: true });
  }
  course.sections.sort((a, b) => a.order - b.order);
  course.sections.forEach((section) => section.lessons.sort((a, b) => a.order - b.order));
  res.json({ course, previewOnly: false });
}

module.exports = { listMine, listPublished, create, update, duplicate, remove, reorderCurriculum, uploadThumbnail, removeThumbnail, submit, listPending, review, learnerContent, validateSubmissionContent };
