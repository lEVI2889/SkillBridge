import { readDB, writeDB, generateId } from "../store/jsonStore.js";
import { getUserById } from "../adapters/external.adapter.js";
import { canEditOrDeletePost } from "../utils/permissions.js";

// POST /api/discussions/threads/:threadId/replies
export const createReply = (req, res) => {
  const { threadId } = req.params;
  const { body } = req.body;

  if (!body?.trim()) {
    return res.status(400).json({ message: "Reply content is required" });
  }

  const db = readDB();
  const thread = db.threads.find((t) => t._id === threadId);
  if (!thread) {
    return res.status(404).json({ message: "Thread not found" });
  }

  const now = new Date().toISOString();
  const newReply = {
    _id: generateId(),
    threadId: thread._id,
    authorId: req.user._id,
    body: body.trim(),
    upvoteCount: 0,
    isEdited: false,
    createdAt: now,
    updatedAt: now,
  };

  db.replies.push(newReply);
  thread.replyCount += 1;
  writeDB(db);

  res.status(201).json({
    reply: {
      ...newReply,
      author: getUserById(newReply.authorId),
      isAccepted: false,
      hasUpvoted: false,
    },
  });
};

// PATCH /api/discussions/replies/:replyId
export const updateReply = (req, res) => {
  const { replyId } = req.params;
  const { body } = req.body;

  if (!body?.trim()) {
    return res.status(400).json({ message: "Reply content cannot be empty" });
  }

  const db = readDB();
  const reply = db.replies.find((r) => r._id === replyId);
  if (!reply) {
    return res.status(404).json({ message: "Reply not found" });
  }

  if (!canEditOrDeletePost(req.user, reply)) {
    return res
      .status(403)
      .json({ message: "Only the reply author can edit this reply" });
  }

  reply.body = body.trim();
  reply.isEdited = true;
  reply.updatedAt = new Date().toISOString();
  writeDB(db);

  res.json({ reply });
};

// DELETE /api/discussions/replies/:replyId
export const deleteReply = (req, res) => {
  const { replyId } = req.params;
  const db = readDB();

  const reply = db.replies.find((r) => r._id === replyId);
  if (!reply) {
    return res.status(404).json({ message: "Reply not found" });
  }

  if (!canEditOrDeletePost(req.user, reply)) {
    return res
      .status(403)
      .json({ message: "Only the reply author can delete this reply" });
  }

  const thread = db.threads.find((t) => t._id === reply.threadId);
  if (thread) {
    thread.replyCount = Math.max(0, thread.replyCount - 1);
    if (thread.acceptedReplyId === reply._id) {
      thread.acceptedReplyId = null;
    }
  }

  db.replies = db.replies.filter((r) => r._id !== replyId);
  db.votes = db.votes.filter(
    (v) => !(v.targetType === "reply" && v.targetId === replyId)
  );
  writeDB(db);

  res.json({ message: "Reply deleted successfully" });
};