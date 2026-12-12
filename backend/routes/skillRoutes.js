const express = require('express');
const mongoose = require('mongoose');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');
const LearningGoal = require('../models/LearningGoal');
const { GOAL_STATUSES } = require('../models/LearningGoal');
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const { computeSkillGap, getSkillPageDetails } = require('../services/skillGapService');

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
 * GET /api/skills/gap
 * Learner-only endpoint ranking missing skills by how many open jobs each unlocks.
 */
router.get('/gap', requireAuth, requireRole('learner'), async (req, res, next) => {
  try {
    const report = await computeSkillGap(req.user.id);
    return res.json(report);
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/skills/goals
 * Learner-only endpoint listing learning goals ("learning" and "learned").
 */
router.get('/goals', requireAuth, requireRole('learner'), async (req, res, next) => {
  try {
    const goals = await LearningGoal.find({ learner: req.user.id })
      .populate('skill', '_id name slug category description')
      .sort({ status: 1, updatedAt: -1 })
      .lean();

    return res.json({
      goals: goals.filter((g) => Boolean(g.skill)),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/skills/goals
 * Add (or upsert) a skill to the learner's learning goal list.
 */
router.post('/goals', requireAuth, requireRole('learner'), async (req, res, next) => {
  try {
    const { skillId, status = 'learning', notes = '' } = req.body || {};
    if (!mongoose.isValidObjectId(String(skillId || ''))) {
      return res.status(400).json({ message: 'A valid skillId is required.' });
    }
    if (!GOAL_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Goal status must be one of: ${GOAL_STATUSES.join(', ')}.`,
      });
    }
    const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';

    const skillExists = await Skill.exists({ _id: skillId });
    if (!skillExists) {
      return res.status(404).json({ message: 'Skill not found in catalog.' });
    }

    const now = new Date();
    const goal = await LearningGoal.findOneAndUpdate(
      { learner: req.user.id, skill: skillId },
      {
        $set: {
          status,
          notes: cleanNotes,
          learnedAt: status === 'learned' ? now : null,
        },
        $setOnInsert: {
          learner: req.user.id,
          skill: skillId,
          startedAt: now,
        },
      },
      { upsert: true, new: true }
    )
      .populate('skill', '_id name slug category description')
      .lean();

    return res.status(201).json({ goal });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/skills/goals/:skillId
 * Update a learning goal's status ("learning" | "learned") or notes.
 */
router.patch('/goals/:skillId', requireAuth, requireRole('learner'), async (req, res, next) => {
  try {
    const { skillId } = req.params;
    if (!mongoose.isValidObjectId(String(skillId || ''))) {
      return res.status(400).json({ message: 'Invalid skill identifier.' });
    }

    const { status, notes } = req.body || {};
    if (status !== undefined && !GOAL_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Goal status must be one of: ${GOAL_STATUSES.join(', ')}.`,
      });
    }
    if (status === undefined && notes === undefined) {
      return res.status(400).json({ message: 'Provide status or notes to update.' });
    }

    const goal = await LearningGoal.findOne({ learner: req.user.id, skill: skillId });
    if (!goal) {
      return res.status(404).json({ message: 'Learning goal not found.' });
    }

    if (status !== undefined) {
      goal.status = status;
      goal.learnedAt = status === 'learned' ? new Date() : null;
    }
    if (notes !== undefined) {
      goal.notes = typeof notes === 'string' ? notes.trim().slice(0, 500) : '';
    }

    await goal.save();
    await goal.populate('skill', '_id name slug category description');

    return res.json({ goal: goal.toObject() });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/skills/goals/:skillId
 * Remove a skill from the learner's learning goal list.
 */
router.delete('/goals/:skillId', requireAuth, requireRole('learner'), async (req, res, next) => {
  try {
    const { skillId } = req.params;
    if (!mongoose.isValidObjectId(String(skillId || ''))) {
      return res.status(400).json({ message: 'Invalid skill identifier.' });
    }

    await LearningGoal.deleteOne({ learner: req.user.id, skill: skillId });
    return res.json({ removed: true, skillId: String(skillId) });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/skills/:slug
 * Public skill detail endpoint (optionalAuth enriches match previews & goal status for learners).
 * Returns demand stats, Bangladesh BDT salary averages, unlocked jobs, recommended courses, and discussions.
 */
router.get('/:slug', optionalAuth, async (req, res, next) => {
  try {
    const slug = normalizeSkillSlug(req.params.slug);
    if (!slug) {
      return res.status(400).json({ message: 'Invalid skill identifier.' });
    }

    const learnerId = req.user?.role === 'learner' ? req.user.id : null;
    const details = await getSkillPageDetails(slug, learnerId);

    if (!details) {
      return res.status(404).json({
        message: 'Skill not found in catalog.',
        slug,
      });
    }

    return res.json(details);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
