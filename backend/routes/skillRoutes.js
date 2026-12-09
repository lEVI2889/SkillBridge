const express = require('express');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');
const JobPost = require('../models/JobPost');
const Course = require('../models/Course');

const router = express.Router();

/**
 * GET /api/skills
 * Public endpoint returning skills from the shared Skill catalog.
 * Optional query params: ?q=searchTerm&category=Frontend
 */
router.get('/', async (req, res, next) => {
  try {
    const { q, category } = req.query;
    const filter = {};

    if (category && String(category).trim()) {
      filter.category = String(category).trim();
    }

    if (q && String(q).trim()) {
      const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ name: regex }, { slug: regex }, { aliases: regex }];
    }

    const skills = await Skill.find(filter)
      .select('_id name slug category aliases description')
      .sort({ name: 1 })
      .lean();

    res.json({ skills });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/skills/:slug
 * Public skill detail endpoint for Module 2 suggested skill links.
 * Returns skill metadata plus open jobs and approved courses using this skill.
 */
router.get('/:slug', async (req, res, next) => {
  try {
    const slug = normalizeSkillSlug(req.params.slug);
    if (!slug) {
      return res.status(400).json({ message: 'Invalid skill identifier.' });
    }

    const skill = await Skill.findOne({ slug })
      .select('_id name slug category aliases description')
      .lean();

    if (!skill) {
      return res.status(404).json({
        message: 'Skill not found in catalog.',
        slug,
      });
    }

    const now = new Date();
    const [relatedJobs, relatedCourses] = await Promise.all([
      JobPost.find({
        status: 'open',
        $or: [{ deadline: null }, { deadline: { $gt: now } }],
        $and: [{ $or: [{ requiredSkills: skill._id }, { niceToHaveSkills: skill._id }] }],
      })
        .select('title companyName recruiterName location jobType salaryMin salaryMax currency source externalMarket marketLabel')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      Course.find({
        status: 'approved',
        skills: skill._id,
      })
        .select('title level price isFree instructorName')
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
    ]);

    return res.json({
      skill,
      relatedJobs,
      relatedCourses,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
