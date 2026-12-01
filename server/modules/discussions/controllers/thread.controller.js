import { readDB, writeDB, resetDB, generateId } from "../store/jsonStore.js";
import {
  getUsersList,
  getUserById,
  getCoursesList,
  getCourseById,
  getSkillsList,
  getSkillById,
  getSkillsByIds,
} from "../adapters/external.adapter.js";
import { canEditOrDeletePost, canAcceptAnswer } from "../utils/permissions.js";

const enrichThread = (thread, votes, currentUserId) => ({
  ...thread,
  author: getUserById(thread.authorId),
  course: thread.courseId ? getCourseById(thread.courseId) : null,
  skill: thread.skillId ? getSkillById(thread.skillId) : null,
  skillTagDetails: getSkillsByIds(thread.skillTags || []),
  hasUpvoted: votes.some(
    (v) =>
      v.userId === currentUserId &&
      v.targetType === "thread" &&
      v.targetId === thread._id
  ),
});

// GET /api/discussions/meta
export const getMeta = (req, res) => {
  res.json({
    courses: getCoursesList(),
    skills: getSkillsList(),
    mockUsers: process.env.USE_MOCK_ADAPTERS === "true" ? getUsersList() : [],
  });
};

// POST /api/discussions/dev/reset (handy button to restore starter sample data)
export const resetDemoData = (req, res) => {
  if (process.env.USE_MOCK_ADAPTERS !== "true") {
    return res.status(403).json({ message: "Disabled in production" });
  }
  resetDB();
  res.json({ message: "Demo data reset to initial state" });
};

// GET /api/discussions/threads
export const listThreads = (req, res) => {
  const { category, courseId, skillId, tag, sort = "newest", search } = req.query;
  const db = readDB();

  let list = [...db.threads];

  // Context-aware filtering (Option 1 URLs)
  if (courseId) {
    list = list.filter((t) => t.category === "course" && t.courseId === courseId);
  } else if (skillId) {
    list = list.filter((t) => t.category === "skill" && t.skillId === skillId);
  } else if (category && ["general", "skill", "course"].includes(category)) {
    list = list.filter((t) => t.category === category);
  }

  // Skill tag filtering (comma-separated skill IDs)
  if (tag) {
    const tagIds = tag
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tagIds.length > 0) {
      list = list.filter((t) =>
        tagIds.every((id) => (t.skillTags || []).includes(id))
      );
    }
  }

  // Unanswered filter
  if (sort === "unanswered") {
    list = list.filter((t) => !t.acceptedReplyId);
  }

  // Search filter
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(
      (t) =>
        t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)
    );
  }

  // Sorting
  if (sort === "upvotes") {
    list.sort(
      (a, b) =>
        b.upvoteCount - a.upvoteCount ||
        new Date(b.createdAt) - new Date(a.createdAt)
    );
  } else {
    list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  const enriched = list.map((t) => enrichThread(t, db.votes, req.user._id));
  res.json({ threads: enriched });
};

// POST /api/discussions/threads
export const createThread = (req, res) => {
  const {
    title,
    body,
    category = "general",
    courseId = null,
    skillId = null,
    skillTags = [],
  } = req.body;

  if (!title?.trim() || !body?.trim()) {
    return res.status(400).json({ message: "Title and body are required" });
  }

  if (!["general", "skill", "course"].includes(category)) {
    return res.status(400).json({ message: "Invalid category" });
  }

  let resolvedCourseId = null;
  let resolvedSkillId = null;

  if (category === "course") {
    if (!courseId || !getCourseById(courseId)) {
      return res
        .status(400)
        .json({ message: "Please select a valid course for a course thread" });
    }
    resolvedCourseId = courseId;
  }

  if (category === "skill") {
    if (!skillId || !getSkillById(skillId)) {
      return res
        .status(400)
        .json({ message: "Please select a valid skill for a skill thread" });
    }
    resolvedSkillId = skillId;
  }

  const validSkillTags = [
    ...new Set(
      (Array.isArray(skillTags) ? skillTags : []).filter((id) =>
        Boolean(getSkillById(id))
      )
    ),
  ];

  const now = new Date().toISOString();
  const newThread = {
    _id: generateId(),
    title: title.trim(),
    body: body.trim(),
    category,
    courseId: resolvedCourseId,
    skillId: resolvedSkillId,
    skillTags: validSkillTags,
    authorId: req.user._id,
    acceptedReplyId: null,
    upvoteCount: 0,
    replyCount: 0,
    isEdited: false,
    createdAt: now,
    updatedAt: now,
  };

  const db = readDB();
  db.threads.push(newThread);
  writeDB(db);

  res.status(201).json({
    thread: enrichThread(newThread, db.votes, req.user._id),
  });
};

// GET /api/discussions/threads/:id
export const getThreadDetail = (req, res) => {
  const { id } = req.params;
  const db = readDB();

  const thread = db.threads.find((t) => t._id === id);
  if (!thread) {
    return res.status(404).json({ message: "Thread not found" });
  }

  const replies = db.replies
    .filter((r) => r.threadId === thread._id)
    .map((r) => ({
      ...r,
      author: getUserById(r.authorId),
      isAccepted: thread.acceptedReplyId === r._id,
      hasUpvoted: db.votes.some(
        (v) =>
          v.userId === req.user._id &&
          v.targetType === "reply" &&
          v.targetId === r._id
      ),
    }))
    .sort((a, b) => {
      // Pin Accepted Answer to the very top, then sort by upvotes, then oldest first
      if (a.isAccepted && !b.isAccepted) return -1;
      if (!a.isAccepted && b.isAccepted) return 1;
      if (b.upvoteCount !== a.upvoteCount) return b.upvoteCount - a.upvoteCount;
      return new Date(a.createdAt) - new Date(b.createdAt);
    });

  res.json({
    thread: enrichThread(thread, db.votes, req.user._id),
    replies,
  });
};

// PATCH /api/discussions/threads/:id
export const updateThread = (req, res) => {
  const { id } = req.params;
  const { title, body, skillTags } = req.body;
  const db = readDB();

  const thread = db.threads.find((t) => t._id === id);
  if (!thread) {
    return res.status(404).json({ message: "Thread not found" });
  }

  if (!canEditOrDeletePost(req.user, thread)) {
    return res
      .status(403)
      .json({ message: "Only the thread author can edit this thread" });
  }

  if (title !== undefined) {
    if (!title.trim()) {
      return res.status(400).json({ message: "Title cannot be empty" });
    }
    thread.title = title.trim();
  }

  if (body !== undefined) {
    if (!body.trim()) {
      return res.status(400).json({ message: "Body cannot be empty" });
    }
    thread.body = body.trim();
  }

  if (Array.isArray(skillTags)) {
    thread.skillTags = [
      ...new Set(skillTags.filter((sid) => Boolean(getSkillById(sid)))),
    ];
  }

  thread.isEdited = true;
  thread.updatedAt = new Date().toISOString();
  writeDB(db);

  res.json({ thread: enrichThread(thread, db.votes, req.user._id) });
};

// DELETE /api/discussions/threads/:id
export const deleteThread = (req, res) => {
  const { id } = req.params;
  const db = readDB();

  const thread = db.threads.find((t) => t._id === id);
  if (!thread) {
    return res.status(404).json({ message: "Thread not found" });
  }

  if (!canEditOrDeletePost(req.user, thread)) {
    return res
      .status(403)
      .json({ message: "Only the thread author can delete this thread" });
  }

  const replyIds = new Set(
    db.replies.filter((r) => r.threadId === id).map((r) => r._id)
  );

  db.threads = db.threads.filter((t) => t._id !== id);
  db.replies = db.replies.filter((r) => r.threadId !== id);
  db.votes = db.votes.filter(
    (v) =>
      !(v.targetType === "thread" && v.targetId === id) &&
      !(v.targetType === "reply" && replyIds.has(v.targetId))
  );

  writeDB(db);
  res.json({ message: "Thread deleted successfully" });
};

// PATCH /api/discussions/threads/:id/accept
export const toggleAcceptedAnswer = (req, res) => {
  const { id } = req.params;
  const { replyId } = req.body;
  const db = readDB();

  const thread = db.threads.find((t) => t._id === id);
  if (!thread) {
    return res.status(404).json({ message: "Thread not found" });
  }

  if (!canAcceptAnswer(req.user, thread)) {
    return res
      .status(403)
      .json({ message: "Only the thread author can mark an accepted answer" });
  }

  // Clicking again on the already-accepted reply unmarks it
  if (!replyId || thread.acceptedReplyId === replyId) {
    thread.acceptedReplyId = null;
    writeDB(db);
    return res.json({ acceptedReplyId: null });
  }

  const replyExists = db.replies.some(
    (r) => r._id === replyId && r.threadId === thread._id
  );
  if (!replyExists) {
    return res.status(404).json({ message: "Reply not found in this thread" });
  }

  thread.acceptedReplyId = replyId;
  writeDB(db);

  res.json({ acceptedReplyId: thread.acceptedReplyId });
};