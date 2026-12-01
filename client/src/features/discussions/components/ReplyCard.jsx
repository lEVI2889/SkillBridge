import { useState } from "react";
import { Award, CheckCircle2, Pencil, Trash2 } from "lucide-react";
import UpvoteButton from "./UpvoteButton";

export default function ReplyCard({
  reply,
  currentUser,
  isThreadAuthor,
  onToggleVote,
  onToggleAccept,
  onEditReply,
  onDeleteReply,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftBody, setDraftBody] = useState(reply.body);
  const [saving, setSaving] = useState(false);

  const isReplyAuthor = currentUser?._id === reply.authorId;
  const isInstructor = Boolean(reply.author?.isInstructor);
  const isAccepted = Boolean(reply.isAccepted);

  // Distinct visual styling for Accepted Answer and Instructor Replies
  let cardClasses = "bg-white border-slate-200";
  if (isAccepted && isInstructor) {
    cardClasses =
      "bg-gradient-to-r from-emerald-50/70 to-amber-50/70 border-emerald-400 ring-2 ring-emerald-500/30";
  } else if (isAccepted) {
    cardClasses =
      "bg-emerald-50/50 border-emerald-400 ring-2 ring-emerald-500/30";
  } else if (isInstructor) {
    cardClasses = "bg-amber-50/60 border-l-4 border-l-amber-500 border-amber-200";
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!draftBody.trim()) return;
    try {
      setSaving(true);
      await onEditReply(reply._id, draftBody.trim());
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const formattedDate = new Date(reply.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 transition ${cardClasses}`}>
      {/* Highlight Badges Row */}
      {(isAccepted || isInstructor) && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          {isAccepted && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-600 text-white px-2.5 py-1 rounded-full shadow-xs">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Accepted Answer
            </span>
          )}
          {isInstructor && (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-500 text-white px-2.5 py-1 rounded-full shadow-xs">
              <Award className="w-3.5 h-3.5" />
              Instructor Answer
            </span>
          )}
        </div>
      )}

      <div className="flex gap-4">
        {/* Upvote Button */}
        <div className="shrink-0">
          <UpvoteButton
            count={reply.upvoteCount}
            upvoted={reply.hasUpvoted}
            onToggle={() => onToggleVote(reply._id)}
          />
        </div>

        {/* Body & Controls */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span className="font-bold text-slate-900 text-sm">
                {reply.author?.name}
              </span>
              {isInstructor && (
                <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                  Instructor
                </span>
              )}
              <span>·</span>
              <span>{formattedDate}</span>
              {reply.isEdited && (
                <span className="italic text-slate-400">(edited)</span>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              {isThreadAuthor && (
                <button
                  type="button"
                  onClick={() => onToggleAccept(reply._id)}
                  className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border transition cursor-pointer ${
                    isAccepted
                      ? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200"
                      : "bg-white text-slate-600 border-slate-200 hover:border-emerald-400 hover:text-emerald-700"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isAccepted ? "Unmark Accepted" : "Mark Accepted"}
                </button>
              )}

              {isReplyAuthor && !isEditing && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftBody(reply.body);
                      setIsEditing(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 px-2 py-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteReply(reply._id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 px-2 py-1 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Reply Text or Inline Editor */}
          {isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2.5 mt-2">
              <textarea
                rows={3}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Reply"}
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
              {reply.body}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}