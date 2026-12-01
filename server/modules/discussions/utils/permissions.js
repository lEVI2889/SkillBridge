export const isAuthor = (user, doc) => {
  if (!user?._id || !doc?.authorId) return false;
  return user._id.toString() === doc.authorId.toString();
};

export const canEditOrDeletePost = (user, doc) => isAuthor(user, doc);

export const canAcceptAnswer = (user, thread) => isAuthor(user, thread);