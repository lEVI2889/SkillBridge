import { useState } from "react";
import { useCurrentUser } from "../context/RoleContext";

// TEMPORARY: my partners will replace this with real JWT login. Their login should populate the same req.user shape and the same useCurrentUser() hook.
export default function DevRoleSwitcher() {
  const [open, setOpen] = useState(true);
  const { role, switchRole } = useCurrentUser();
  if (import.meta.env.VITE_SHOW_DEV_SWITCHER !== "true") return null;

  return (
    <aside className="fixed bottom-4 right-4 z-50 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
      <button className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-bold" onClick={() => setOpen((value) => !value)}>
        <span>Dev Role Switcher</span><span aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="grid grid-cols-3 gap-1 pt-1">
        {["Instructor", "Learner", "Admin"].map((label) => {
          const value = label.toLowerCase();
          return (
            <button
              key={value}
              type="button"
              className={`rounded-lg px-2 py-2 text-xs font-bold ${role === value ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              onClick={() => switchRole(value)}
            >
              {label}
            </button>
          );
        })}
      </div>}
    </aside>
  );
}
