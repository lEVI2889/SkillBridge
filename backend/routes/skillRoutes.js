const express = require('express');
const Skill = require('../models/Skill');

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

module.exports = router;
