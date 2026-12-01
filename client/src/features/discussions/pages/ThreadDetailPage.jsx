import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  CheckCircle2,
  Award,
  Send,
  MessageSquare,
} from "lucide-react";
import { discussionApi } from "../api/discussionApi";
import UpvoteButton from "../components/UpvoteButton";
import ReplyCard from "../components/ReplyCard";
import ThreadFormModal from "../components/ThreadFormModal";

export default function ThreadDetailPage({ meta, currentUser }) {
  const { threadId } = useParams();
  const navigate = useNavigate();

  const [thread, setThread] = useState(null);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [replyBody, setReplyBody] = useState("");
  const [postingReply, setPostingReply] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const loadThread = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await discussionApi.getThreadDetail(threadId);
      setThread(data.thread);
      setReplies(data.replies || []);
    } catch (err) {
      setError(err.message || "Failed to load thread");
    } finally {
      setLoading(false);
    }
  }, [threadId, currentUser?._id]);

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  const handleToggleThreadVote = async () => {
    if (!thread) return;
    const res = await discussionApi.toggleVote("thread", thread._id);
    setThread((prev) => ({
      ...prev,
      hasUpvoted: res.upvoted,
      upvoteCount: res.upvoteCount,
    }));
  };

  const handleEditThread = async (payload) => {
    await discussionApi.updateThread(thread._id, {
      title: payload.title,
      body: payload.body,
      skillTags: payload.skillTags,
    });
    await loadThread();
  };

  const handleDeleteThread = async () => {
    if (!window.confirm("Delete this discussion thread and all its replies?")) {
      return;
    }
    await discussionApi.deleteThread(thread._id);
    navigate("/discussions");
  };

  const handleAddReply = async (e) => {
    e.preventDefault();
    if (!replyBody.trim()) return;
    try {
      setPostingReply(true);
      await discussionApi.createReply(thread._id, replyBody.trim());
      setReplyBody("");
      await loadThread();
    } finally {
      setPostingReply(false);
    }
  };

  const handleToggleReplyVote = async (replyId) => {
    const res = await discussionApi.toggleVote("reply", replyId);
    setReplies((prev) =>
      prev.map((r) =>
        r._id === replyId
          ? { ...r, hasUpvoted: res.upvoted, upvoteCount: res.upvoteCount }
          : r
      )
    );
  };

  const handleToggleAccept = async (replyId) => {
    await discussionApi.toggleAcceptedAnswer(thread._id, replyId);
    await loadThread();
  };

  const handleEditReply = async (replyId, body) => {
    await discussionApi.updateReply(replyId, body);
    await loadThread();
  };

  const handleDeleteReply = async (replyId) => {
    if (!window.confirm("Delete this reply?")) return;
    await discussionApi.deleteReply(replyId);
    await loadThread();
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-slate-500 text-sm">
        Loading discussion...
      </div>
    );
  }

  if (error || !thread) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center">
          <p className="text-rose-700 font-semibold mb-3">
            {error || "Thread not found"}
          </p>
          <Link
            to="/discussions"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to all discussions
          </Link>
        </div>
      </div>
    );
  }

  const isThreadAuthor = currentUser?._id === thread.authorId;
  const formattedDate = new Date(thread.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Top Back Link */}
      <div className="mb-5">
        <Link
          to="/discussions"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600 transition"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Discussions
        </Link>
      </div>

      {/* Main Thread Post */}
      <article className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs mb-8">
        <div className="flex gap-4 sm:gap-5">
          <div className="shrink-0">
            <UpvoteButton
              count={thread.upvoteCount}
              upvoted={thread.hasUpvoted}
              onToggle={handleToggleThreadVote}
            />
          </div>

          <div className="flex-1 min-w-0">
            {/* Badges */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {thread.category}
                </span>
                {thread.course && (
                  <span className="text-xs font-semibold text-sky-800 bg-sky-50 px-2.5 py-0.5 rounded-md">
                    {thread.course.code} · {thread.course.title}
                  </span>
                )}
                {thread.skill && (
                  <span className="text-xs font-semibold text-purple-800 bg-purple-50 px-2.5 py-0.5 rounded-md">
                    {thread.skill.name}
                  </span>
                )}
                {thread.acceptedReplyId && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Solved
                  </span>
                )}
              </div>

              {/* Thread Author Edit/Delete */}
              {isThreadAuthor && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-indigo-600 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:border-indigo-300 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteThread}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              )}
            </div>

            {/* Title */}
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
              {thread.title}
            </h1>

            {/* Author Meta */}
            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500">
              <span>Posted by</span>
              <span className="font-semibold text-slate-800">
                {thread.author?.name}
              </span>
              {thread.author?.isInstructor && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                  <Award className="w-3 h-3" />
                  Instructor
                </span>
              )}
              <span>·</span>
              <span>{formattedDate}</span>
              {thread.isEdited && (
                <span className="italic text-slate-400">(edited)</span>
              )}
            </div>

            {/* Full Body */}
            <div className="mt-5 text-sm sm:text-base text-slate-800 whitespace-pre-line leading-relaxed">
              {thread.body}
            </div>

            {/* Skill Tags */}
            {thread.skillTagDetails?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-5 pt-4 border-t border-slate-100">
                {thread.skillTagDetails.map((tag) => (
                  <Link
                    key={tag._id}
                    to={`/discussions?tag=${tag._id}`}
                    className="text-xs font-medium bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 px-2.5 py-1 rounded-md transition"
                  >
                    #{tag.name}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </article>

      {/* Replies Section */}
      <section className="space-y-4 mb-8">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {replies.length} {replies.length === 1 ? "Reply" : "Replies"}
          </h2>
        </div>

        {replies.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No replies yet. Share the first answer below!
          </div>
        ) : (
          <div className="space-y-3.5">
            {replies.map((reply) => (
              <ReplyCard
                key={reply._id}
                reply={reply}
                currentUser={currentUser}
                isThreadAuthor={isThreadAuthor}
                onToggleVote={handleToggleReplyVote}
                onToggleAccept={handleToggleAccept}
                onEditReply={handleEditReply}
                onDeleteReply={handleDeleteReply}
              />
            ))}
          </div>
        )}
      </section>

      {/* New Reply Composer */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
        <h3 className="text-base font-bold text-slate-900 mb-3">
          Write a Reply{" "}
          {currentUser && (
            <span className="text-xs font-normal text-slate-500">
              as {currentUser.name}{" "}
              {currentUser.isInstructor ? "(Instructor)" : ""}
            </span>
          )}
        </h3>
        <form onSubmit={handleAddReply} className="space-y-3">
          <textarea
            rows={4}
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            placeholder="Share your answer, explanation, or follow-up question..."
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={postingReply || !replyBody.trim()}
              className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-5 py-2.5 rounded-xl shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {postingReply ? "Posting..." : "Post Reply"}
            </button>
          </div>
        </form>
      </section>

      {/* Edit Thread Modal */}
      <ThreadFormModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onSubmit={handleEditThread}
        courses={meta.courses}
        skills={meta.skills}
        initialValues={thread}
        isEditing={true}
      />
    </div>
  );
}