import { ArrowBigUp } from "lucide-react";

export default function UpvoteButton({
  count = 0,
  upvoted = false,
  onToggle,
  disabled = false,
  compact = false,
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle?.();
      }}
      disabled={disabled}
      title={upvoted ? "Remove upvote" : "Upvote"}
      className={`inline-flex ${
        compact
          ? "flex-row items-center gap-1.5 px-2.5 py-1 text-xs"
          : "flex-col items-center justify-center min-w-[3.25rem] px-2.5 py-2 text-xs"
      } rounded-xl border font-semibold transition cursor-pointer select-none disabled:opacity-50 ${
        upvoted
          ? "bg-indigo-600 border-indigo-600 text-white shadow-sm"
          : "bg-white border-slate-200 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50"
      }`}
    >
      <ArrowBigUp
        className={`w-4 h-4 ${upvoted ? "fill-white text-white" : "text-slate-500"}`}
      />
      <span>{count}</span>
    </button>
  );
}