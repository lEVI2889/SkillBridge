const { readDB, writeDB, resetDB, generateId } = require('../store/jsonStore');
const {
  getCoursesList,
  getApprovedCourseById,
  getForumCoursesLookup,
  resolveThreadCourseSummary,
  getSkillsList,
  getSkillById,
  getSkillsMap,
  resolveAuthor,
} = require('../adapters/external.adapter');
const { canEditOrDeletePost, canAcceptAnswer } = require('../utils/permissions');
const { isDevAuthEnabled } = require('../../../middleware/auth');

function enrichThread(thread, votes, currentUserId, skillsMap, courseLookupMap = new Map()) {
  const tagDetails = (thread.skillTags || [])
    .map((id) => skillsMap.get(String(id)))
    .filter(Boolean);

  return {
    ...thread,
    author: resolveAuthor(thread.authorId, thread.authorSnapshot),
    course: resolveThreadCourseSummary(thread, courseLookupMap),
    skill: thread.skillId ? skillsMap.get(String(thread.skillId)) || null : null,
    skillTagDetails: tagDetails,
    hasUpvoted: currentUserId
      ? votes.some(
          (v) =>
            String(v.userId) === String(currentUserId) &&
            v.targetType === 'thread' &&
            v.targetId === thread._id
        )
      : false,
  };
}

exports.getMeta = async (req, res, next) => {
  try {
    const [courses, skills] = await Promise.all([getCoursesList(), getSkillsList()]);
    return res.json({
      courses,
      coursesAreDemo: false,
      skills,
      devResetEnabled: isDevAuthEnabled(),
    });
  } catch (err) {
    return next(err);
  }
};

exports.resetDemoData = async (req, res, next) => {
  try {
    if (!isDevAuthEnabled()) {
      return res.status(404).json({ message: 'Not found.' });
    }
    const skills = await getSkillsList();
    resetDB(skills);
    return res.json({ message: 'Demo data reset to initial state' });
  } catch (err) {
    return next(err);
  }
};

exports.listThreads = async (req, res, next) => {
  try {
    const { category, courseId, skillId, tag, sort = 'newest', search } = req.query;
    const skillsMap = await getSkillsMap();
    const db = readDB(Array.from(skillsMap.values()));

    let list = [...db.threads];

    if (courseId) {
      list = list.filter((t) => t.category === 'course' && t.courseId === courseId);
    } else if (skillId) {
      list = list.filter((t) => t.category === 'skill' && String(t.skillId) === String(skillId));
    } else if (category && ['general', 'skill', 'course'].includes(category)) {
      list = list.filter((t) => t.category === category);
    }

    if (tag) {
      const tagIds = String(tag)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (tagIds.length > 0) {
        list = list.filter((t) =>
          tagIds.every((id) => (t.skillTags || []).map(String).includes(id))
        );
      }
    }

    if (sort === 'unanswered') {
      list = list.filter((t) => !t.acceptedReplyId);
    }

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)
      );
    }

    if (sort === 'upvotes') {
      list.sort(
        (a, b) =>
          b.upvoteCount - a.upvoteCount ||
          new Date(b.createdAt) - new Date(a.createdAt)
      );
    } else {
      list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const currentUserId = req.user ? req.user.id : null;
    const courseLookupMap = await getForumCoursesLookup(list);
    const enriched = list.map((t) =>
      enrichThread(t, db.votes, currentUserId, skillsMap, courseLookupMap)
    );
    return res.json({ threads: enriched });
  } catch (err) {
    return next(err);
  }
};

exports.createThread = async (req, res, next) => {
  try {
    const {
      title,
      body,
      category = 'general',
      courseId = null,
      skillId = null,
      skillTags = [],
    } = req.body || {};

    if (!title || !String(title).trim() || !body || !String(body).trim()) {
      return res.status(400).json({ message: 'Title and body are required' });
    }

    if (!['general', 'skill', 'course'].includes(category)) {
      return res.status(400).json({ message: 'Invalid category' });
    }

    let resolvedCourseId = null;
    let courseTitleSnapshot = null;
    let resolvedCourseSummary = null;
    let resolvedSkillId = null;

    if (category === 'course') {
      resolvedCourseSummary = await getApprovedCourseById(courseId);
      if (!courseId || !resolvedCourseSummary) {
        return res
          .status(400)
          .json({ message: 'Please select an approved published course for a course thread' });
      }
      resolvedCourseId = resolvedCourseSummary._id;
      courseTitleSnapshot = resolvedCourseSummary.title;
    }

    if (category === 'skill') {
      const skillDoc = await getSkillById(skillId);
      if (!skillDoc) {
        return res
          .status(400)
          .json({ message: 'Please select a valid skill for a skill thread' });
      }
      resolvedSkillId = skillDoc._id;
    }

    const skillsMap = await getSkillsMap();
    const validSkillTags = [
      ...new Set(
        (Array.isArray(skillTags) ? skillTags : [])
          .map(String)
          .filter((id) => skillsMap.has(id))
      ),
    ];

    const now = new Date().toISOString();
    const newThread = {
      _id: generateId(),
      title: String(title).trim(),
      body: String(body).trim(),
      category,
      courseId: resolvedCourseId,
      ...(courseTitleSnapshot ? { courseTitleSnapshot } : {}),
      skillId: resolvedSkillId,
      skillTags: validSkillTags,
      authorId: req.user.id,
      authorSnapshot: {
        name: req.user.name || 'SkillBridge Member',
        role: req.user.role,
      },
      acceptedReplyId: null,
      upvoteCount: 0,
      replyCount: 0,
      isEdited: false,
      createdAt: now,
      updatedAt: now,
    };

    const db = readDB(Array.from(skillsMap.values()));
    db.threads.push(newThread);
    writeDB(db);

    const courseLookupMap = resolvedCourseSummary
      ? new Map([[String(resolvedCourseSummary._id), { ...resolvedCourseSummary, status: 'approved' }]])
      : new Map();

    return res.status(201).json({
      thread: enrichThread(newThread, db.votes, req.user.id, skillsMap, courseLookupMap),
    });
  } catch (err) {
    return next(err);
  }
};

exports.getThreadDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const skillsMap = await getSkillsMap();
    const db = readDB(Array.from(skillsMap.values()));

    const thread = db.threads.find((t) => t._id === id);
    if (!thread) {
      return res.status(404).json({ message: 'Thread not found' });
    }

    const currentUserId = req.user ? req.user.id : null;
    const replies = db.replies
      .filter((r) => r.threadId === thread._id)
      .map((r) => ({
        ...r,
        author: resolveAuthor(r.authorId, r.authorSnapshot),
        isAccepted: thread.acceptedReplyId === r._id,
        hasUpvoted: currentUserId
          ? db.votes.some(
              (v) =>
                String(v.userId) === String(currentUserId) &&
                v.targetType === 'reply' &&
                v.targetId === r._id
            )
          : false,
      }))
      .sort((a, b) => {
        if (a.isAccepted && !b.isAccepted) return -1;
        if (!a.isAccepted && b.isAccepted) return 1;
        if (b.upvoteCount !== a.upvoteCount) return b.upvoteCount - a.upvoteCount;
        return new Date(a.createdAt) - new Date(b.createdAt);
      });

    const courseLookupMap = await getForumCoursesLookup([thread]);
    return res.json({
      thread: enrichThread(thread, db.votes, currentUserId, skillsMap, courseLookupMap),
      replies,
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateThread = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, body, skillTags, courseId } = req.body || {};
    const skillsMap = await getSkillsMap();
    const db = readDB(Array.from(skillsMap.values()));

    const thread = db.threads.find((t) => t._id === id);
    if (!thread) {
      return res.status(404).json({ message: 'Thread not found' });
    }

    if (!canEditOrDeletePost(req.user, thread)) {
      return res
        .status(403)
        .json({ message: 'Only the thread author can edit this thread' });
    }

    if (
      courseId !== undefined &&
      String(courseId || '') !== String(thread.courseId || '')
    ) {
      if (thread.category !== 'course') {
        return res
          .status(400)
          .json({ message: 'Only course threads can link to a course' });
      }
      const nextCourse = await getApprovedCourseById(courseId);
      if (!courseId || !nextCourse) {
        return res.status(400).json({
          message: 'Please select an approved published course when changing the course link',
        });
      }
      thread.courseId = nextCourse._id;
      thread.courseTitleSnapshot = nextCourse.title;
    }

    if (title !== undefined) {
      if (!String(title).trim()) {
        return res.status(400).json({ message: 'Title cannot be empty' });
      }
      thread.title = String(title).trim();
    }

    if (body !== undefined) {
      if (!String(body).trim()) {
        return res.status(400).json({ message: 'Body cannot be empty' });
      }
      thread.body = String(body).trim();
    }

    if (Array.isArray(skillTags)) {
      thread.skillTags = [
        ...new Set(skillTags.map(String).filter((sid) => skillsMap.has(sid))),
      ];
    }

    thread.isEdited = true;
    thread.updatedAt = new Date().toISOString();
    writeDB(db);

    const courseLookupMap = await getForumCoursesLookup([thread]);
    return res.json({
      thread: enrichThread(thread, db.votes, req.user.id, skillsMap, courseLookupMap),
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteThread = async (req, res, next) => {
  try {
    const { id } = req.params;
    const skills = await getSkillsList();
    const db = readDB(skills);

    const thread = db.threads.find((t) => t._id === id);
    if (!thread) {
      return res.status(404).json({ message: 'Thread not found' });
    }

    if (!canEditOrDeletePost(req.user, thread)) {
      return res
        .status(403)
        .json({ message: 'Only the thread author can delete this thread' });
    }

    const replyIds = new Set(
      db.replies.filter((r) => r.threadId === id).map((r) => r._id)
    );

    db.threads = db.threads.filter((t) => t._id !== id);
    db.replies = db.replies.filter((r) => r.threadId !== id);
    db.votes = db.votes.filter(
      (v) =>
        !(v.targetType === 'thread' && v.targetId === id) &&
        !(v.targetType === 'reply' && replyIds.has(v.targetId))
    );

    writeDB(db);
    return res.json({ message: 'Thread deleted successfully' });
  } catch (err) {
    return next(err);
  }
};

exports.toggleAcceptedAnswer = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { replyId } = req.body || {};
    const skills = await getSkillsList();
    const db = readDB(skills);

    const thread = db.threads.find((t) => t._id === id);
    if (!thread) {
      return res.status(404).json({ message: 'Thread not found' });
    }

    if (!canAcceptAnswer(req.user, thread)) {
      return res
        .status(403)
        .json({ message: 'Only the thread author can mark an accepted answer' });
    }

    if (!replyId || thread.acceptedReplyId === replyId) {
      thread.acceptedReplyId = null;
      writeDB(db);
      return res.json({ acceptedReplyId: null });
    }

    const replyExists = db.replies.some(
      (r) => r._id === replyId && r.threadId === thread._id
    );
    if (!replyExists) {
      return res.status(404).json({ message: 'Reply not found in this thread' });
    }

    thread.acceptedReplyId = replyId;
    writeDB(db);

    return res.json({ acceptedReplyId: thread.acceptedReplyId });
  } catch (err) {
    return next(err);
  }
};
