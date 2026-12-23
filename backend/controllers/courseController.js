const mongoose = require('mongoose');
const Course = require('../models/Course');
const Skill = require('../models/Skill');
const Enrollment = require('../models/Enrollment');
const CareerTrack = require('../models/CareerTrack');
const { DEV_PERSONAS } = require('../routes/authRoutes');

function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return false;
  }
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function courseFields(body) {
  const { title, description, level, skills, thumbnailUrl, price, isFree, sections } = body;
  return { title, description, level, skills, thumbnailUrl, price, isFree, sections };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validateSectionsStructure(sections) {
  if (!Array.isArray(sections)) {
    const error = new Error('Sections must be an array.');
    error.status = 400;
    throw error;
  }

  const issues = [];
  for (const [sectionIndex, section] of sections.entries()) {
    const sectionLabel = `Section ${sectionIndex + 1}`;
    if (!isPlainObject(section)) {
      issues.push(`${sectionLabel} must be a non-null object.`);
      continue;
    }
    if (section.title !== undefined && typeof section.title !== 'string') {
      issues.push(`${sectionLabel} title must be a string.`);
    }
    if (
      section.order !== undefined &&
      (typeof section.order !== 'number' || !Number.isFinite(section.order) || section.order < 0)
    ) {
      issues.push(`${sectionLabel} order must be a non-negative number.`);
    }
    if (section.lessons !== undefined && !Array.isArray(section.lessons)) {
      issues.push(`${sectionLabel} lessons must be an array.`);
      continue;
    }

    for (const [lessonIndex, lesson] of (section.lessons || []).entries()) {
      const lessonLabel = `${sectionLabel}, lesson ${lessonIndex + 1}`;
      if (!isPlainObject(lesson)) {
        issues.push(`${lessonLabel} must be a non-null object.`);
        continue;
      }
      if (lesson.title !== undefined && typeof lesson.title !== 'string') {
        issues.push(`${lessonLabel} title must be a string.`);
      }
      if (
        lesson.type !== undefined &&
        (typeof lesson.type !== 'string' ||
          !['video', 'text', 'attachments'].includes(lesson.type))
      ) {
        issues.push(`${lessonLabel} type must be video, text, or attachments.`);
      }
      if (lesson.videoUrl !== undefined && typeof lesson.videoUrl !== 'string') {
        issues.push(`${lessonLabel} videoUrl must be a string.`);
      }
      if (lesson.textContent !== undefined && typeof lesson.textContent !== 'string') {
        issues.push(`${lessonLabel} textContent must be a string.`);
      }
      if (
        lesson.order !== undefined &&
        (typeof lesson.order !== 'number' || !Number.isFinite(lesson.order) || lesson.order < 0)
      ) {
        issues.push(`${lessonLabel} order must be a non-negative number.`);
      }
      if (
        lesson.durationMinutes !== undefined &&
        lesson.durationMinutes !== null &&
        (typeof lesson.durationMinutes !== 'number' ||
          !Number.isFinite(lesson.durationMinutes) ||
          lesson.durationMinutes < 0)
      ) {
        issues.push(`${lessonLabel} durationMinutes must be a non-negative number.`);
      }
      if (lesson.attachments !== undefined) {
        if (!Array.isArray(lesson.attachments)) {
          issues.push(`${lessonLabel} attachments must be an array.`);
        } else {
          for (const [attIndex, attachment] of lesson.attachments.entries()) {
            const attLabel = `${lessonLabel}, attachment ${attIndex + 1}`;
            if (!isPlainObject(attachment)) {
              issues.push(`${attLabel} must be a non-null object.`);
              continue;
            }
            if (attachment.name !== undefined && typeof attachment.name !== 'string') {
              issues.push(`${attLabel} name must be a string.`);
            }
            if (attachment.url !== undefined && typeof attachment.url !== 'string') {
              issues.push(`${attLabel} URL must be a string.`);
            }
          }
        }
      }
    }
  }

  if (issues.length) {
    const error = new Error(issues.join(' '));
    error.status = 400;
    throw error;
  }
}

/**
 * Validate any non-empty URL fields supplied inside draft or submitted lessons so
 * unsafe protocols (e.g. javascript:, data:) are never persisted even in drafts.
 */
function validateLessonUrls(sections = []) {
  validateSectionsStructure(sections);
  const issues = [];
  for (const [sectionIndex, section] of sections.entries()) {
    for (const [lessonIndex, lesson] of (section.lessons || []).entries()) {
      const location = `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1}`;
      if (typeof lesson.videoUrl === 'string' && lesson.videoUrl.trim()) {
        if (!isValidHttpUrl(lesson.videoUrl)) {
          issues.push(`${location} video URL must use http:// or https://.`);
        }
      }
      for (const [attIndex, attachment] of (lesson.attachments || []).entries()) {
        if (typeof attachment?.url === 'string' && attachment.url.trim()) {
          if (!isValidHttpUrl(attachment.url)) {
            issues.push(
              `${location}, attachment ${attIndex + 1} URL must use http:// or https://.`
            );
          }
        }
      }
    }
  }
  if (issues.length) {
    const error = new Error(issues.join(' '));
    error.status = 400;
    throw error;
  }
}

function validateSubmissionContent(course) {
  const sections = course.sections || [];
  const issues = [];
  if (!sections.length) {
    issues.push('Add at least one section before submitting.');
  }

  for (const [sectionIndex, section] of sections.entries()) {
    if (typeof section.title !== 'string' || !section.title.trim()) {
      issues.push(`Add a title to section ${sectionIndex + 1}.`);
    }
    if (!section.lessons?.length) {
      issues.push(`Add at least one lesson to section ${sectionIndex + 1}.`);
    }

    for (const [lessonIndex, lesson] of (section.lessons || []).entries()) {
      const location = `Section ${sectionIndex + 1}, lesson ${lessonIndex + 1}`;
      if (typeof lesson.title !== 'string' || !lesson.title.trim()) {
        issues.push(`${location} needs a title.`);
      }
      if (!['video', 'text', 'attachments'].includes(lesson.type)) {
        issues.push(`${location} needs a valid lesson type.`);
      } else if (lesson.type === 'video') {
        if (!isValidHttpUrl(lesson.videoUrl)) {
          issues.push(`${location} needs a valid video URL using http:// or https://.`);
        }
      } else if (
        lesson.type === 'text' &&
        (typeof lesson.textContent !== 'string' || !lesson.textContent.trim())
      ) {
        issues.push(`${location} needs lesson text.`);
      } else if (
        lesson.type === 'attachments' &&
        (!lesson.attachments?.length ||
          lesson.attachments.some(
            (attachment) =>
              typeof attachment.name !== 'string' ||
              !attachment.name.trim() ||
              !isValidHttpUrl(attachment.url)
          ))
      ) {
        issues.push(
          `${location} needs an attachment name and valid URL using http:// or https://.`
        );
      }
    }
  }

  if (issues.length) {
    const error = new Error(issues.join(' '));
    error.status = 400;
    throw error;
  }
}

async function validateSkillIds(ids) {
  if (!Array.isArray(ids) || !ids.length) {
    const error = new Error('Select at least one skill.');
    error.status = 400;
    throw error;
  }
  const uniqueIds = [...new Set(ids.map(String))];
  if (uniqueIds.length !== ids.length || !uniqueIds.every(mongoose.isValidObjectId)) {
    const error = new Error('Skills must be unique valid skill identifiers.');
    error.status = 400;
    throw error;
  }
  const count = await Skill.countDocuments({ _id: { $in: uniqueIds } });
  if (count !== uniqueIds.length) {
    const error = new Error('One or more selected skills do not exist.');
    error.status = 400;
    throw error;
  }
}

function buildPublishedSnapshot(course) {
  const plain = typeof course.toObject === 'function' ? course.toObject() : { ...course };
  delete plain.publishedSnapshot;
  return {
    _id: plain._id,
    title: plain.title,
    description: plain.description,
    level: plain.level,
    skills: plain.skills,
    instructor: plain.instructor,
    instructorName: plain.instructorName || '',
    instructorEmail: plain.instructorEmail || '',
    thumbnailUrl: plain.thumbnailUrl || '',
    price: plain.price,
    isFree: plain.isFree,
    sections: plain.sections || [],
    approvedAt: plain.approvedAt,
    publishedAt: plain.publishedAt,
  };
}

function resolveInstructorSummary(doc, { includeEmail = false } = {}) {
  const rawInstructor = doc.instructor;
  const instructorId =
    rawInstructor && typeof rawInstructor === 'object' && rawInstructor._id
      ? String(rawInstructor._id)
      : String(rawInstructor || '');

  const persona = (DEV_PERSONAS || []).find((p) => p.id === instructorId);
  const name =
    (rawInstructor && typeof rawInstructor === 'object' && rawInstructor.name) ||
    doc.instructorName ||
    persona?.name ||
    'SkillBridge Instructor';

  const summary = { _id: instructorId, name };
  if (includeEmail) {
    summary.email =
      (rawInstructor && typeof rawInstructor === 'object' && rawInstructor.email) ||
      doc.instructorEmail ||
      persona?.email ||
      '';
  }
  return summary;
}

function serializeCourse(course, options = {}) {
  const plain = typeof course.toObject === 'function' ? course.toObject() : { ...course };
  const resolvedInstructor = plain.instructor
    ? resolveInstructorSummary(plain, options)
    : undefined;

  delete plain.publishedSnapshot;
  delete plain.instructorEmail;

  if (resolvedInstructor) {
    plain.instructor = resolvedInstructor;
  }
  return plain;
}

function filterPreviewSections(sections = []) {
  return (sections || [])
    .map((section) => {
      const plainSection =
        typeof section.toObject === 'function' ? section.toObject() : { ...section };
      return {
        ...plainSection,
        lessons: (plainSection.lessons || []).filter((lesson) => lesson.isPreview),
      };
    })
    .filter((section) => section.lessons.length);
}

async function listMine(req, res) {
  const courses = await Course.find({ instructor: req.user.id })
    .populate('skills', 'name slug category')
    .sort({ updatedAt: -1 });
  res.json({ courses: courses.map((c) => serializeCourse(c)) });
}

async function listPublished(req, res) {
  const courses = await Course.find({ status: { $in: ['approved', 'published'] } })
    .select(
      'title description level skills thumbnailUrl price isFree instructor instructorName publishedAt'
    )
    .populate('skills', 'name slug category')
    .sort({ publishedAt: -1 });
  res.json({ courses: courses.map((c) => serializeCourse(c)) });
}

async function getPublishedDetails(req, res) {
  const course = await Course.findOne({ _id: req.params.id, status: { $in: ['approved', 'published'] } }).populate(
    'skills',
    'name slug category'
  );
  if (!course) {
    return res.status(404).json({ message: 'Published course not found.' });
  }
  const serialized = serializeCourse(course);
  serialized.sections = filterPreviewSections(serialized.sections);
  return res.json({ course: serialized, previewOnly: true });
}

async function create(req, res) {
  const fields = courseFields(req.body);
  await validateSkillIds(fields.skills);
  validateLessonUrls(fields.sections);
  const submitForApproval = req.body.submitForApproval === true;
  if (submitForApproval) {
    validateSubmissionContent({ sections: fields.sections });
  }

  const course = await Course.create({
    ...fields,
    instructor: req.user.id,
    instructorName: req.user.name || '',
    instructorEmail: req.user.email || '',
    status: submitForApproval ? 'pending' : 'draft',
    submittedAt: submitForApproval ? new Date() : null,
  });

  res.status(201).json({ course: serializeCourse(course) });
}

async function update(req, res) {
  const course = await Course.findById(req.params.id);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (String(course.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this course.' });
  }
  if (!['draft', 'rejected', 'approved'].includes(course.status)) {
    return res
      .status(409)
      .json({ message: 'Pending courses cannot be edited until an administrator reviews them.' });
  }

  const submitForApproval = req.body.submitForApproval === true;
  const wasApproved = ['approved', 'published'].includes(course.status);
  const resubmissionRequired = wasApproved || submitForApproval;
  const fields = courseFields(req.body);

  await validateSkillIds(fields.skills);
  validateLessonUrls(fields.sections);
  if (resubmissionRequired) {
    validateSubmissionContent({ sections: fields.sections });
  }

  // Preserve the currently approved content snapshot before updating live editable fields
  // so already-enrolled learners never lose access while re-approval is pending.
  if (wasApproved && !course.publishedSnapshot) {
    course.publishedSnapshot = buildPublishedSnapshot(course);
  }

  Object.assign(course, fields, {
    instructorName: req.user.name || course.instructorName || '',
    instructorEmail: req.user.email || course.instructorEmail || '',
    status: resubmissionRequired ? 'pending' : 'draft',
    rejectionReason: '',
    submittedAt: resubmissionRequired ? new Date() : null,
  });

  await course.save();
  return res.json({ course: serializeCourse(course) });
}

async function remove(req, res) {
  const course = await Course.findById(req.params.id);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (String(course.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this course.' });
  }
  if (course.status === 'pending') {
    return res.status(409).json({ message: 'A pending course cannot be deleted.' });
  }

  const hasEnrollments = await Enrollment.exists({ course: course._id });
  const hasTrack = await CareerTrack.exists({
    courses: course._id,
    status: { $ne: 'archived' },
  });

  if (['approved', 'published'].includes(course.status) || hasEnrollments || hasTrack) {
    if (['approved', 'published'].includes(course.status) && !course.publishedSnapshot) {
      course.publishedSnapshot = buildPublishedSnapshot(course);
    }
    course.status = 'archived';
    await course.save();
    return res.json({
      message: 'Course archived to preserve learner and track history.',
      archived: true,
    });
  }

  await course.deleteOne();
  return res.json({ message: 'Course deleted.', deleted: true });
}

async function submit(req, res) {
  const course = await Course.findById(req.params.id);
  if (!course) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (String(course.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this course.' });
  }
  if (!['draft', 'rejected'].includes(course.status)) {
    return res.status(409).json({ message: 'Only draft or rejected courses can be submitted.' });
  }

  validateSubmissionContent(course);
  course.status = 'pending';
  course.submittedAt = new Date();
  course.rejectionReason = '';
  await course.save();

  return res.json({ course: serializeCourse(course) });
}

async function listPending(req, res) {
  const courses = await Course.find({ status: 'pending' })
    .populate('skills', 'name slug category')
    .sort({ submittedAt: 1 });
  res.json({ courses: courses.map((c) => serializeCourse(c, { includeEmail: true })) });
}

async function review(req, res) {
  const { decision, reason = '' } = req.body;
  if (!['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ message: 'Decision must be approve or reject.' });
  }
  if (decision === 'reject' && !String(reason).trim()) {
    return res.status(400).json({ message: 'A rejection reason is required.' });
  }

  const existing = await Course.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ message: 'Course not found.' });
  }
  if (existing.status !== 'pending') {
    return res.status(409).json({
      message: `Only pending courses can be reviewed (current status: ${existing.status}).`,
    });
  }

  const now = new Date();
  const updateFields =
    decision === 'approve'
      ? {
          status: 'approved',
          rejectionReason: '',
          approvedAt: existing.approvedAt || now,
          publishedAt: existing.publishedAt || now,
          publishedSnapshot: buildPublishedSnapshot({
            ...(existing.toObject ? existing.toObject() : existing),
            approvedAt: existing.approvedAt || now,
            publishedAt: existing.publishedAt || now,
          }),
        }
      : {
          status: 'rejected',
          rejectionReason: String(reason).trim(),
        };

  // Atomic pending->reviewed guard prevents concurrent or duplicate admin review races.
  const updated = await Course.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { $set: updateFields },
    { new: true, runValidators: true }
  );
  if (!updated) {
    return res.status(409).json({ message: 'Course was already reviewed by another request.' });
  }

  return res.json({ course: serializeCourse(updated) });
}

async function learnerContent(req, res) {
  const course = await Course.findById(req.params.id).populate('skills', 'name slug category');
  if (!course) {
    return res.status(404).json({ message: 'Published course not found.' });
  }

  const enrollment = await Enrollment.findOne({
    learner: req.user.id,
    course: course._id,
    status: { $in: ['active', 'completed'] },
  }).select('status progressPercent').lean();

  if (enrollment) {
    const serializeEnrollment = (source) => {
      const serialized = serializeCourse(source);
      serialized.isCompleted =
        enrollment.status === 'completed' || Number(enrollment.progressPercent || 0) >= 100;
      return serialized;
    };
    // Serve live approved course if currently approved; otherwise serve the preserved
    // approved snapshot so re-submitted edits or archiving never lock out enrolled learners.
    if (['approved', 'published'].includes(course.status)) {
      return res.json({ course: serializeEnrollment(course), previewOnly: false });
    }
    if (course.publishedSnapshot) {
      const snapshotCourse = serializeEnrollment({
        ...course.publishedSnapshot,
        skills: course.skills,
        status: course.status,
      });
      return res.json({ course: snapshotCourse, previewOnly: false });
    }
    if (course.approvedAt || course.status === 'archived') {
      return res.json({ course: serializeEnrollment(course), previewOnly: false });
    }
    return res.status(404).json({ message: 'Published course not found.' });
  }

  if (!['approved', 'published'].includes(course.status)) {
    return res.status(404).json({ message: 'Published course not found.' });
  }

  const serialized = serializeCourse(course);
  serialized.sections = filterPreviewSections(serialized.sections);
  return res.json({ course: serialized, previewOnly: true });
}

module.exports = {
  listMine,
  listPublished,
  getPublishedDetails,
  create,
  update,
  remove,
  submit,
  listPending,
  review,
  learnerContent,
  validateSubmissionContent,
  validateSectionsStructure,
  validateLessonUrls,
  isValidHttpUrl,
  resolveInstructorSummary,
};
