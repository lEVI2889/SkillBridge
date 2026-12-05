const { readDB, writeDB, generateId } = require('../store/jsonStore');
const { getSkillsList } = require('../adapters/external.adapter');

exports.toggleVote = async (req, res, next) => {
  try {
    const { targetType, targetId } = req.body || {};

    if (!['thread', 'reply'].includes(targetType) || !targetId) {
      return res.status(400).json({
        message: "Valid targetType ('thread' or 'reply') and targetId are required",
      });
    }

    const skills = await getSkillsList();
    const db = readDB(skills);
    const collection = targetType === 'thread' ? db.threads : db.replies;
    const target = collection.find((item) => item._id === targetId);

    if (!target) {
      return res.status(404).json({ message: `${targetType} not found` });
    }

    const existingIndex = db.votes.findIndex(
      (v) =>
        String(v.userId) === String(req.user.id) &&
        v.targetType === targetType &&
        v.targetId === targetId
    );

    if (existingIndex !== -1) {
      db.votes.splice(existingIndex, 1);
      target.upvoteCount = Math.max(0, target.upvoteCount - 1);
      writeDB(db);
      return res.json({ upvoted: false, upvoteCount: target.upvoteCount });
    }

    db.votes.push({
      _id: generateId(),
      userId: req.user.id,
      targetType,
      targetId,
    });
    target.upvoteCount += 1;
    writeDB(db);

    return res.json({ upvoted: true, upvoteCount: target.upvoteCount });
  } catch (err) {
    return next(err);
  }
};
