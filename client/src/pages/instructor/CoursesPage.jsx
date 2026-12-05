import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import Notice from "../../components/Notice";
import CourseEditor from "./CourseEditor";

export default function CoursesPage() {
  const [courses, setCourses] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setCourses((await api("/courses/mine")).courses); setError(""); }
    catch (reason) { setError(reason.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function remove(course) {
    if (!window.confirm(`Delete or archive "${course.title}"?`)) return;
    try { await api(`/courses/${course._id}`, { method: "DELETE" }); await load(); }
    catch (reason) { setError(reason.message); }
  }

  const filters = [
    ["all", "All courses"],
    ["draft", "Drafts"],
    ["pending", "Submitted to admin"],
    ["rejected", "Needs changes"],
    ["approved", "Published"],
    ["archived", "Archived"],
  ];
  const visibleCourses = statusFilter === "all" ? courses : courses.filter((course) => course.status === statusFilter);
  const counts = courses.reduce((result, course) => {
    result[course.status] = (result[course.status] || 0) + 1;
    return result;
  }, {});

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Instructor studio</p><h1 className="mt-1 text-3xl font-black">Your courses</h1><p className="mt-2 text-slate-600">Drafts are saved here. Submitting a course moves its status to pending for admin review.</p></div>
        {!creating && !editing && <button className="btn-primary" onClick={() => { setEditing(null); setError(""); setSuccess(""); setEditorVersion((version) => version + 1); setCreating(true); }}>Create course</button>}
      </div>
      <Notice>{error}</Notice>
      <Notice tone="success">{success}</Notice>
      {(creating || editing) && <CourseEditor key={editing?._id || `new-${editorVersion}`} course={editing} onCancel={() => { setEditing(null); setCreating(false); }} onSaved={({ submitted }) => { setEditing(null); setCreating(false); setStatusFilter("all"); setSuccess(submitted ? "Course submitted to admin. It is now listed as pending approval." : "Draft saved. It is now listed under Drafts."); load(); }} />}
      {!loading && <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter courses by status">
        {filters.map(([status, label]) => {
          const count = status === "all" ? courses.length : counts[status] || 0;
          return <button key={status} role="tab" aria-selected={statusFilter === status} className={`rounded-full px-3 py-2 text-sm font-semibold ${statusFilter === status ? "bg-indigo-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`} onClick={() => setStatusFilter(status)}>{label} <span className="ml-1 opacity-75">{count}</span></button>;
        })}
      </div>}
      {loading ? <div className="panel text-slate-500">Loading your courses…</div> : !courses.length ? <div className="panel text-slate-600">No courses yet. Create your first draft.</div> : !visibleCourses.length ? <div className="panel text-slate-600">No courses in this status yet. Drafts are saved here when you choose “Save draft”.</div> : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleCourses.map((course) => <article key={course._id} className="panel">
            <div className="flex gap-4">
              {course.thumbnailUrl && <img src={course.thumbnailUrl} alt="" className="h-20 w-24 rounded-xl object-cover" />}
              <div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><h2 className="font-bold">{course.title}</h2><StatusBadge status={course.status} /></div><p className="mt-1 line-clamp-2 text-sm text-slate-600">{course.description}</p><p className="mt-2 text-xs text-slate-500">{course.level} · {course.isFree ? "Free" : `BDT ${course.price}`}</p></div>
            </div>
            {course.rejectionReason && <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Review note: {course.rejectionReason}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {["draft", "rejected", "approved"].includes(course.status) && <button className="btn-secondary" onClick={() => { setCreating(false); setEditing(course); }}>{course.status === "draft" ? "Resume draft" : "Edit"}</button>}
              {["draft", "rejected"].includes(course.status) && <button className="btn-primary" onClick={async () => { try { await api(`/courses/${course._id}/submit`, { method: "POST" }); setSuccess("Course submitted to admin. It is now in the approval queue."); await load(); } catch (reason) { setError(reason.message); } }}>Submit to admin</button>}
              <button className="btn-danger" onClick={() => remove(course)}>Delete / archive</button>
            </div>
          </article>)}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  const colors = {
    draft: "bg-slate-100 text-slate-700",
    pending: "bg-amber-100 text-amber-800",
    rejected: "bg-rose-100 text-rose-800",
    approved: "bg-emerald-100 text-emerald-800",
    archived: "bg-slate-200 text-slate-600",
  };
  const label = status === "approved" ? "Published" : status === "pending" ? "Pending approval" : status === "rejected" ? "Needs changes" : status;
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${colors[status] || colors.archived}`}>{label}</span>;
}
