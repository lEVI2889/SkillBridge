import { useCallback, useEffect, useRef, useState } from "react";
import { api, jsonBody } from "../../api";
import Notice from "../../components/Notice";
import { Link } from "react-router-dom";

export default function ApprovalsPage() {
  const [courses, setCourses] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const requestInFlight = useRef(false);
  const load = useCallback(async (quiet = false) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    if (!quiet) setLoading(true);
    try { setCourses((await api("/admin/courses/pending")).courses); setError(""); }
    catch (reason) {
      setError(reason.message === "You do not have permission to perform this action."
        ? "Admin access required. The saved token is not for an admin account. Replace it with the admin JWT above, then refresh the queue."
        : reason.message);
    }
    finally {
      requestInFlight.current = false;
      if (!quiet) setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
    const interval = window.setInterval(() => load(true), 10000);
    return () => window.clearInterval(interval);
  }, [load]);

  async function review(course, decision) {
    let reason = "";
    if (decision === "reject") {
      reason = window.prompt(`Why are you rejecting "${course.title}"?`) || "";
      if (!reason.trim()) return;
    } else if (!window.confirm(`Approve "${course.title}" and publish it?`)) return;
    try {
      await api(`/admin/courses/${course._id}/review`, { method: "POST", body: jsonBody({ decision, reason }) });
      await load();
    } catch (failure) { setError(failure.message); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Admin console</p><h1 className="mt-1 text-3xl font-black">Course approvals</h1><p className="mt-2 text-slate-600">New course submissions appear here automatically. This list refreshes every 10 seconds. Drafts stay in <Link className="font-semibold text-indigo-700 underline" to="/instructor/courses">Instructor → Courses → Drafts</Link>.</p></div>
        <button className="btn-secondary" disabled={loading} onClick={load}>{loading ? "Refreshing…" : "Refresh queue"}</button>
      </div>
      <Notice>{error}</Notice>
      {loading ? <div className="panel text-slate-500">Loading submissions…</div> : error ? null : !courses.length ? <div className="panel text-slate-600">No submitted courses are waiting for review. A saved draft will not appear here until its instructor submits it.</div> : <div className="space-y-4">{courses.map((course) => <article key={course._id} className="panel">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1"><h2 className="text-xl font-bold">{course.title}</h2><p className="mt-1 text-sm text-slate-500">By {course.instructor?.name || course.instructor?.email} · {course.level} · {course.isFree ? "Free" : `BDT ${course.price}`}</p></div>
          <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Pending approval</span>
            <p className="text-xs text-slate-500">Submitted {new Date(course.submittedAt).toLocaleString()}</p>
          </div>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{course.description}</p>
        <p className="mt-3 text-sm"><strong>Skills:</strong> {course.skills.map((skill) => skill.name).join(", ")}</p>
        {course.thumbnail?.url || course.thumbnailUrl ? <img src={course.thumbnail?.url || course.thumbnailUrl} alt="Course thumbnail" className="mt-4 h-40 w-64 rounded-xl object-cover" /> : null}
        <div className="mt-4 space-y-3">{[...course.sections].sort((a, b) => a.order - b.order).map((section) => <div key={section._id} className="rounded-xl bg-slate-50 p-4"><h3 className="font-semibold">Section {section.order + 1}: {section.title}</h3><div className="mt-3 space-y-2">{[...section.lessons].sort((a, b) => a.order - b.order).map((lesson, lessonIndex) => <div key={lesson._id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold">Lesson {lessonIndex + 1}: {lesson.title} · {lesson.type}</p>{lesson.type === "video" && lesson.videoUrl && <a className="mt-1 block text-indigo-700 underline" href={lesson.videoUrl} target="_blank" rel="noreferrer">Open video</a>}{lesson.type === "text" && <pre className="mt-2 whitespace-pre-wrap font-sans text-slate-700">{lesson.textContent}</pre>}{lesson.type === "attachments" && <div className="mt-2 space-y-1">{lesson.attachments?.map((attachment, index) => <a key={attachment.publicId || index} className="block text-indigo-700 underline" href={attachment.url} target="_blank" rel="noreferrer">{attachment.name}</a>)}</div>}</div>)}</div></div>)}</div>
        <div className="mt-5 flex gap-3"><button className="btn-primary" onClick={() => review(course, "approve")}>Approve and publish</button><button className="btn-danger" onClick={() => review(course, "reject")}>Reject</button></div>
      </article>)}</div>}
    </div>
  );
}
