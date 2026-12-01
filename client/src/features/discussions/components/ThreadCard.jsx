import { Link } from "react-router-dom";
import { MessageSquare, CheckCircle2, Award } from "lucide-react";
import UpvoteButton from "./UpvoteButton";

const CATEGORY_STYLES = {
  general: "bg-slate-100 text-slate-700 border-slate-200",
  course: "bg-sky-50 text-sky-700 border-sky-200",
  skill: "bg-purple-50 text-purple-700 border-purple-200",
};

export default function ThreadCard({ thread, onToggleVote, onTagClick }) {
  const formattedDate = new Date(thread.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="group bg-white rounded-2xl border border-slate-200/90 hover:border-indigo-300 hover:shadow-md transition p-4 sm:p-5 flex gap-4">
      {/* Left Upvote Column */}
      <div className="shrink-0">
        <UpvoteButton
          count={thread.upvoteCount}
          upvoted={thread.hasUpvoted}
          onToggle={() => onToggleVote(thread._id)}
        />
      </div>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        {/* Top Metadata Row */}
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <span
            className={`text-[11px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
              CATEGORY_STYLES[thread.category] || CATEGORY_STYLES.general
            }`}
          >
            {thread.category}
          </span>

          {thread.course && (
            <span className="text-xs font-medium text-sky-800 bg-sky-50 px-2 py-0.5 rounded-md">
              {thread.course.code} · {thread.course.title}
            </span>
          )}

          {thread.skill && (
            <span className="text-xs font-medium text-purple-800 bg-purple-50 px-2 py-0.5 rounded-md">
              {thread.skill.name}
            </span>
          )}

          {thread.acceptedReplyId && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Solved
            </span>
          )}
        </div>

        {/* Thread Title */}
        <Link
          to={`/discussions/${thread._id}`}
          className="block text-base sm:text-lg font-bold text-slate-900 group-hover:text-indigo-600 transition line-clamp-2"
        >
          {thread.title}
        </Link>

        {/* Preview Snippet */}
        <p className="text-sm text-slate-600 mt-1 line-clamp-2">{thread.body}</p>

        {/* Skill Tags */}
        {thread.skillTagDetails?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {thread.skillTagDetails.map((tag) => (
              <button
                key={tag._id}
                type="button"
                onClick={() => onTagClick?.(tag._id)}
                className="text-xs font-medium bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-700 px-2.5 py-0.5 rounded-md transition cursor-pointer"
              >
                #{tag.name}
              </button>
            ))}
          </div>
        )}

        {/* Footer Author + Reply Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3.5 pt-3 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700">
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

          <Link
            to={`/discussions/${thread._id}`}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-indigo-600 transition"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {thread.replyCount} {thread.replyCount === 1 ? "reply" : "replies"}
          </Link>
        </div>
      </div>
    </div>
  );
}