import { readDB, writeDB, generateId } from "../store/jsonStore.js";

// POST /api/discussions/votes/toggle
export const toggleVote = (req, res) => {
  const { targetType, targetId } = req.body;

  if (!["thread", "reply"].includes(targetType) || !targetId) {
    return res
      .status(400)
      .json({ message: "Valid targetType ('thread' or 'reply') and targetId are required" });
  }

  const db = readDB();
  const collection = targetType === "thread" ? db.threads : db.replies;
  const target = collection.find((item) => item._id === targetId);

  if (!target) {
    return res.status(404).json({ message: `${targetType} not found` });
  }

  const existingIndex = db.votes.findIndex(
    (v) =>
      v.userId === req.user._id &&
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
    userId: req.user._id,
    targetType,
    targetId,
  });
  target.upvoteCount += 1;
  writeDB(db);

  res.json({ upvoted: true, upvoteCount: target.upvoteCount });
};