const { readDB, writeDB, generateId } = require('../store/jsonStore');
const { getSkillsList, resolveAuthor } = require('../adapters/external.adapter');
const { canEditOrDeletePost } = require('../utils/permissions');

exports.createReply = async (req, res, next) => {
  try {
    const { threadId } = req.params;
    const { body } = req.body || {};

    if (!body || !String(body).trim()) {
      return res.status(400).json({ message: 'Reply content is required' });
    }

    const skills = await getSkillsList();
    const db = readDB(skills);
    const thread = db.threads.find((t) => t._id === threadId);
    if (!thread) {
      return res.status(404).json({ message: 'Thread not found' });
    }

    const now = new Date().toISOString();
    const newReply = {
      _id: generateId(),
      threadId: thread._id,
      authorId: req.user.id,
      authorSnapshot: {
        name: req.user.name || 'SkillBridge Member',
        role: req.user.role,
      },
      body: String(body).trim(),
      upvoteCount: 0,
      isEdited: false,
      createdAt: now,
      updatedAt: now,
    };

    db.replies.push(newReply);
    thread.replyCount += 1;
    writeDB(db);

    return res.status(201).json({
      reply: {
        ...newReply,
        author: resolveAuthor(newReply.authorId, newReply.authorSnapshot),
        isAccepted: false,
        hasUpvoted: false,
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateReply = async (req, res, next) => {
  try {
    const { replyId } = req.params;
    const { body } = req.body || {};

    if (!body || !String(body).trim()) {
      return res.status(400).json({ message: 'Reply content cannot be empty' });
    }

    const skills = await getSkillsList();
    const db = readDB(skills);
    const reply = db.replies.find((r) => r._id === replyId);
    if (!reply) {
      return res.status(404).json({ message: 'Reply not found' });
    }

    if (!canEditOrDeletePost(req.user, reply)) {
      return res
        .status(403)
        .json({ message: 'Only the reply author can edit this reply' });
    }

    reply.body = String(body).trim();
    reply.isEdited = true;
    reply.updatedAt = new Date().toISOString();
    writeDB(db);

    return res.json({
      reply: {
        ...reply,
        author: resolveAuthor(reply.authorId, reply.authorSnapshot),
      },
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteReply = async (req, res, next) => {
  try {
    const { replyId } = req.params;
    const skills = await getSkillsList();
    const db = readDB(skills);

    const reply = db.replies.find((r) => r._id === replyId);
    if (!reply) {
      return res.status(404).json({ message: 'Reply not found' });
    }

    if (!canEditOrDeletePost(req.user, reply)) {
      return res
        .status(403)
        .json({ message: 'Only the reply author can delete this reply' });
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
      (v) => !(v.targetType === 'reply' && v.targetId === replyId)
    );
    writeDB(db);

    return res.json({ message: 'Reply deleted successfully' });
  } catch (err) {
    return next(err);
  }
};
