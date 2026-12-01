import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, Sparkles, X, AlertCircle } from "lucide-react";

export default function ContextBanner({
  courseId,
  skillId,
  courses,
  skills,
  returnTo,
  onClearContext,
}) {
  if (!courseId && !skillId && !returnTo) return null;

  const matchedCourse = courseId
    ? courses.find((c) => c._id === courseId)
    : null;
  const matchedSkill = skillId ? skills.find((s) => s._id === skillId) : null;

  const missingTarget =
    (courseId && courses.length > 0 && !matchedCourse) ||
    (skillId && skills.length > 0 && !matchedSkill);

  return (
    <div className="mb-5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        {returnTo && (
          <Link
            to={returnTo}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-white border border-indigo-200 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        )}

        {matchedCourse && (
          <div className="flex items-center gap-2 text-sm text-slate-800">
            <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              Viewing discussions for{" "}
              <strong className="font-semibold text-indigo-950">
                {matchedCourse.code}: {matchedCourse.title}
              </strong>
            </span>
          </div>
        )}

        {matchedSkill && (
          <div className="flex items-center gap-2 text-sm text-slate-800">
            <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
            <span>
              Viewing skill forum for{" "}
              <strong className="font-semibold text-purple-950">
                {matchedSkill.name}
              </strong>
            </span>
          </div>
        )}

        {missingTarget && (
          <div className="flex items-center gap-2 text-sm text-amber-800">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              The linked course or skill was not found. Showing filtered feed.
            </span>
          </div>
        )}
      </div>

      {(courseId || skillId) && (
        <button
          type="button"
          onClick={onClearContext}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded hover:bg-indigo-100/70 transition cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          Show all discussions
        </button>
      )}
    </div>
  );
}