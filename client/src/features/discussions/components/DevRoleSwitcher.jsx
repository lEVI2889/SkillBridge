import { useNavigate } from "react-router-dom";
import { UserCheck, RotateCcw, ExternalLink } from "lucide-react";

export default function DevRoleSwitcher({
  mockUsers,
  currentUser,
  onSwitchUser,
  onResetDemo,
  resetting,
}) {
  const navigate = useNavigate();

  if (import.meta.env.VITE_USE_MOCK_AUTH !== "true" || !mockUsers?.length) {
    return null;
  }

  return (
    <div className="bg-slate-900 text-slate-100 border-b border-slate-700 px-4 py-2.5 text-xs">
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Role Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-400 uppercase tracking-wider">
            <UserCheck className="w-3.5 h-3.5" />
            Dev Role:
          </span>
          {mockUsers.map((user) => {
            const active = currentUser?._id === user._id;
            return (
              <button
                key={user._id}
                type="button"
                onClick={() => onSwitchUser(user._id)}
                className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {user.name}{" "}
                <span className="opacity-75">
                  ({user.isInstructor ? "Instructor" : "Student"})
                </span>
              </button>
            );
          })}
        </div>

        {/* Option 1 Teammate URL Simulator + Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400 hidden sm:inline">
            Test Teammate Links:
          </span>
          <button
            type="button"
            onClick={() =>
              navigate(
                "/discussions?category=course&courseId=660000000000000000000201&returnTo=/discussions"
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 transition cursor-pointer"
          >
            <ExternalLink className="w-3 h-3" />
            CS-301 Course
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                "/discussions?category=course&courseId=660000000000000000000201&compose=true"
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 transition cursor-pointer"
          >
            <ExternalLink className="w-3 h-3" />
            Ask in CS-301
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                "/discussions?category=skill&skillId=660000000000000000000302"
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-purple-300 transition cursor-pointer"
          >
            <ExternalLink className="w-3 h-3" />
            React Skill
          </button>

          <button
            type="button"
            onClick={onResetDemo}
            disabled={resetting}
            title="Restore starter threads and replies"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-800/60 transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            {resetting ? "Resetting..." : "Reset Data"}
          </button>
        </div>
      </div>
    </div>
  );
}