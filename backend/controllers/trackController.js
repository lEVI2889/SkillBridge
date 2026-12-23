const mongoose = require('mongoose');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');
const Enrollment = require('../models/Enrollment');
const { isBdtAmount } = require('../utils/money');
const { resolveInstructorSummary } = require('./courseController');

function validateTrackPricing(isFree, price) {
  const numPrice = Number(price);
  if (!Number.isFinite(numPrice) || numPrice < 0 || !isBdtAmount(numPrice)) {
    const error = new Error('Track price must use BDT with at most two decimal places.');
    error.status = 400;
    throw error;
  }
  if (isFree && numPrice !== 0) {
    const error = new Error('Free tracks must have a price of 0 BDT.');
    error.status = 400;
    throw error;
  }
  if (!isFree && numPrice <= 0) {
    const error = new Error('Paid tracks must have a positive BDT price.');
    error.status = 400;
    throw error;
  }
  return numPrice;
}

/**
 * Validates that courses is a nonempty ordered list of unique existing Course IDs
 * owned by the authenticated instructor.
 */
async function validateOwnedTrackCourses(courses, instructorId) {
  if (!Array.isArray(courses) || courses.length < 1) {
    const error = new Error('Select at least one course for this career track.');
    error.status = 400;
    throw error;
  }

  const orderedIds = courses.map((item) => (typeof item === 'string' ? item.trim() : ''));
  if (orderedIds.some((id) => !id || !mongoose.isValidObjectId(id))) {
    const error = new Error('Every selected course must have a valid course identifier.');
    error.status = 400;
    throw error;
  }

  if (new Set(orderedIds).size !== orderedIds.length) {
    const error = new Error('A career track cannot contain duplicate courses.');
    error.status = 400;
    throw error;
  }

  const foundCourses = await Course.find({ _id: { $in: orderedIds } })
    .select('_id instructor status title')
    .lean();

  if (foundCourses.length !== orderedIds.length) {
    const error = new Error('One or more selected courses do not exist.');
    error.status = 400;
    throw error;
  }

  const foreignCourse = foundCourses.find(
    (course) => String(course.instructor) !== String(instructorId)
  );
  if (foreignCourse) {
    const error = new Error('Forbidden: career tracks may contain only your own courses.');
    error.status = 403;
    throw error;
  }

  return orderedIds;
}

function serializeCourseSummary(course, { includeStatus = false } = {}) {
  const plain = typeof course.toObject === 'function' ? course.toObject() : { ...course };
  const summary = {
    _id: plain._id,
    title: plain.title,
    level: plain.level,
    thumbnailUrl: plain.thumbnailUrl || '',
    price: plain.price,
    isFree: Boolean(plain.isFree),
  };
  if (plain.description !== undefined) {
    summary.description = plain.description;
  }
  if (Array.isArray(plain.skills)) {
    summary.skills = plain.skills;
  }
  if (plain.publishedAt !== undefined) {
    summary.publishedAt = plain.publishedAt;
  }
  if (plain.instructor) {
    summary.instructor = resolveInstructorSummary(plain, { includeEmail: false });
  }
  if (includeStatus && plain.status !== undefined) {
    summary.status = plain.status;
  }
  return summary;
}

function orderCoursesForTrack(rawCourseOrder = [], populatedDocs = [], options = {}) {
  const byId = new Map();
  for (const doc of populatedDocs || []) {
    if (doc && doc._id) {
      byId.set(String(doc._id), doc);
    }
  }
  return (rawCourseOrder || [])
    .map((entry) => {
      const id = String(entry && entry._id ? entry._id : entry);
      const doc = byId.get(id);
      if (!doc) return null;
      return serializeCourseSummary(doc, options);
    })
    .filter(Boolean);
}

function serializeTrack(track, rawOrder = null, options = {}) {
  const plain = typeof track.toObject === 'function' ? track.toObject() : { ...track };
  const resolvedInstructor = plain.instructor
    ? resolveInstructorSummary(plain, { includeEmail: false })
    : undefined;

  if (Array.isArray(rawOrder) && Array.isArray(plain.courses)) {
    plain.courses = orderCoursesForTrack(rawOrder, plain.courses, options);
  } else if (Array.isArray(plain.courses) && plain.courses.some((c) => c && c.title)) {
    plain.courses = plain.courses.map((c) => serializeCourseSummary(c, options));
  }

  if (resolvedInstructor) {
    plain.instructor = resolvedInstructor;
  }
  return plain;
}

async function fetchTrackCourseOrderMap(trackIds) {
  if (!trackIds.length) return new Map();
  const rawTracks = await CareerTrack.find({ _id: { $in: trackIds } })
    .select('_id courses')
    .lean();
  return new Map(rawTracks.map((t) => [String(t._id), (t.courses || []).map(String)]));
}

async function listMine(req, res) {
  const tracks = await CareerTrack.find({ instructor: req.user.id })
    .populate('courses', 'title status level thumbnailUrl price isFree')
    .sort({ updatedAt: -1 });

  const orderMap = await fetchTrackCourseOrderMap(tracks.map((t) => t._id));
  const serialized = tracks.map((track) =>
    serializeTrack(track, orderMap.get(String(track._id)), { includeStatus: true })
  );
  res.json({ tracks: serialized });
}

async function listPublished(req, res) {
  const tracks = await CareerTrack.find({ status: { $in: ['approved', 'published'] } })
    .populate({
      path: 'courses',
      select:
        'title description level skills thumbnailUrl price isFree status instructor instructorName publishedAt',
      populate: { path: 'skills', select: 'name slug category' },
    })
    .sort({ approvedAt: -1, updatedAt: -1 });

  const orderMap = await fetchTrackCourseOrderMap(tracks.map((t) => t._id));
  const visible = [];

  for (const track of tracks) {
    const rawOrder = orderMap.get(String(track._id)) || [];
    if (!rawOrder.length) continue;

    const docById = new Map(
      (track.courses || []).filter((c) => c && c._id).map((c) => [String(c._id), c])
    );
    const allPresentAndApproved = rawOrder.every((courseId) => {
      const courseDoc = docById.get(courseId);
      return courseDoc && ['approved', 'published'].includes(courseDoc.status);
    });

    if (!allPresentAndApproved) continue;

    visible.push(serializeTrack(track, rawOrder, { includeStatus: false }));
  }

  res.json({ tracks: visible });
}

async function create(req, res) {
  const { title, description, courses, thumbnailUrl = '', targetRole = '', price, isFree = false } = req.body;
  const numericPrice = validateTrackPricing(Boolean(isFree), price);
  const orderedCourseIds = await validateOwnedTrackCourses(courses, req.user.id);

  const created = await CareerTrack.create({
    title: String(title).trim(),
    description: String(description).trim(),
    courses: orderedCourseIds,
    thumbnailUrl: String(thumbnailUrl || '').trim(),
    targetRole: String(targetRole || '').trim(),
    price: numericPrice,
    isFree: Boolean(isFree),
    instructor: req.user.id,
    status: 'draft',
  });

  const populated = await CareerTrack.findById(created._id).populate(
    'courses',
    'title status level thumbnailUrl price isFree'
  );
  res.status(201).json({
    track: serializeTrack(populated, orderedCourseIds, { includeStatus: true }),
  });
}

async function update(req, res) {
  const existing = await CareerTrack.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ message: 'Career track not found.' });
  }
  if (String(existing.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this career track.' });
  }
  if (!['draft', 'rejected', 'approved'].includes(existing.status)) {
    return res
      .status(409)
      .json({ message: 'Only draft, rejected, or published tracks can be edited.' });
  }

  const { title, description, courses, thumbnailUrl = '', targetRole = '', price, isFree = false } = req.body;
  const numericPrice = validateTrackPricing(Boolean(isFree), price);
  const orderedCourseIds = await validateOwnedTrackCourses(courses, req.user.id);

  // Editing an already-published track returns it to draft for explicit republication.
  const updated = await CareerTrack.findOneAndUpdate(
    {
      _id: req.params.id,
      instructor: req.user.id,
      status: { $in: ['draft', 'rejected', 'approved'] },
    },
    {
      $set: {
        title: String(title).trim(),
        description: String(description).trim(),
        courses: orderedCourseIds,
        thumbnailUrl: String(thumbnailUrl || '').trim(),
        targetRole: String(targetRole || '').trim(),
        price: numericPrice,
        isFree: Boolean(isFree),
        status: 'draft',
        rejectionReason: '',
        approvedAt: null,
      },
      $inc: { __v: 1 },
    },
    { new: true, runValidators: true }
  ).populate('courses', 'title status level thumbnailUrl price isFree');

  if (!updated) {
    return res
      .status(409)
      .json({ message: 'Career track status changed while saving edits; refresh and retry.' });
  }

  return res.json({
    track: serializeTrack(updated, orderedCourseIds, { includeStatus: true }),
  });
}

async function remove(req, res) {
  const existing = await CareerTrack.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ message: 'Career track not found.' });
  }
  if (String(existing.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this career track.' });
  }

  if (existing.status === 'archived') {
    return res.json({
      message: 'Career track is already archived.',
      archived: true,
      track: serializeTrack(existing),
    });
  }

  const hasEnrollment = Boolean(await Enrollment.exists({ careerTrack: existing._id }));
  if (['approved', 'published'].includes(existing.status) || hasEnrollment) {
    const archivedTrack = await CareerTrack.findOneAndUpdate(
      {
        _id: existing._id,
        instructor: req.user.id,
        status: { $ne: 'archived' },
      },
      { $set: { status: 'archived' } },
      { new: true }
    );
    if (!archivedTrack) {
      return res.status(409).json({
        message: 'Career track state changed during archive request; refresh and retry.',
      });
    }
    return res.json({
      message: 'Career track archived to preserve enrollment and purchase history.',
      archived: true,
      track: serializeTrack(archivedTrack),
    });
  }

  const deleted = await CareerTrack.findOneAndDelete({
    _id: existing._id,
    instructor: req.user.id,
    status: { $in: ['draft', 'rejected'] },
  });

  if (!deleted) {
    return res.status(409).json({
      message: 'Career track status changed while deleting; refresh and try again.',
    });
  }

  return res.json({ message: 'Career track deleted.', deleted: true });
}

async function publish(req, res) {
  const existing = await CareerTrack.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ message: 'Career track not found.' });
  }
  if (String(existing.instructor) !== String(req.user.id)) {
    return res.status(403).json({ message: 'Forbidden: you do not own this career track.' });
  }
  if (!['draft', 'rejected'].includes(existing.status)) {
    return res.status(409).json({ message: 'Only draft or rejected tracks can be published.' });
  }

  const rawCourseIds = (existing.courses || []).map(String);
  if (!rawCourseIds.length) {
    return res
      .status(400)
      .json({ message: 'Select at least one approved course before publishing.' });
  }

  const componentCourses = await Course.find({ _id: { $in: rawCourseIds } })
    .select('_id instructor status title')
    .lean();

  const missingOrForeign =
    componentCourses.length !== rawCourseIds.length ||
    componentCourses.some((c) => String(c.instructor) !== String(req.user.id));

  if (missingOrForeign) {
    return res.status(400).json({
      message: 'Every course in a track must exist and belong to you before publishing.',
    });
  }

  const unapproved = componentCourses.filter((c) => !['approved', 'published'].includes(c.status));
  if (unapproved.length > 0) {
    return res.status(400).json({
      message: `Every course in a track must be approved before publishing (${unapproved
        .map((c) => `"${c.title}" (${c.status})`)
        .join(', ')}).`,
    });
  }

  const publishCondition = {
    _id: existing._id,
    instructor: req.user.id,
    status: existing.status,
    updatedAt: existing.updatedAt,
    courses: existing.courses,
  };
  if (typeof existing.__v === 'number') {
    publishCondition.__v = existing.__v;
  }

  const updated = await CareerTrack.findOneAndUpdate(
    publishCondition,
    {
      $set: {
        status: 'approved',
        approvedAt: new Date(),
        rejectionReason: '',
      },
      $inc: { __v: 1 },
    },
    { new: true, runValidators: true }
  ).populate('courses', 'title status level thumbnailUrl price isFree');

  if (!updated) {
    return res.status(409).json({
      message: 'Career track changed while validating publication; refresh and try again.',
    });
  }

  return res.json({
    track: serializeTrack(updated, rawCourseIds, { includeStatus: true }),
  });
}

module.exports = {
  listMine,
  listPublished,
  create,
  update,
  remove,
  publish,
};
