function isAuthor(user, doc) {
  const userId = user?.id || user?._id;
  if (!userId || !doc?.authorId) return false;
  return String(userId) === String(doc.authorId);
}

function canEditOrDeletePost(user, doc) {
  return isAuthor(user, doc);
}

function canAcceptAnswer(user, thread) {
  return isAuthor(user, thread);
}

module.exports = {
  isAuthor,
  canEditOrDeletePost,
  canAcceptAnswer,
};
