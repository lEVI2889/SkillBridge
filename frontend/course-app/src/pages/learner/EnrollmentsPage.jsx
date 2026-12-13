import { useEffect, useState } from "react";
import { api } from "../../api";
import Notice from "../../components/Notice";

export default function EnrollmentsPage() {
  const [enrollments, setEnrollments] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  useEffect(() => {
    api(`/payments/enrollments?search=${encodeURIComponent(search)}`).then((data) => setEnrollments(data.enrollments))
      .catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, [search]);
  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Learner</p><h1 className="mt-1 text-3xl font-black">My enrollments</h1></div>
      <input className="field max-w-md" placeholder="Search enrolled courses" value={search} onChange={(event) => setSearch(event.target.value)} />
      <Notice>{error}</Notice>
      {loading ? <div className="panel text-slate-500">Loading enrollments…</div> : !enrollments.length ? <div className="panel text-slate-600">No enrollments yet.</div> : <div className="grid gap-4 md:grid-cols-2">{enrollments.map((entry) => <article key={entry._id} className="panel">
        {entry.course?.thumbnailUrl && <img src={entry.course.thumbnailUrl} alt="" className="mb-4 h-40 w-full rounded-xl object-cover" />}
        <h2 className="font-bold">{entry.course?.title || "Course unavailable"}</h2><p className="mt-1 text-sm text-slate-600">{entry.course?.description}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm"><span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold capitalize text-emerald-700">{entry.status}</span><span className="rounded-full bg-indigo-50 px-3 py-1 font-semibold text-indigo-700">Source: {entry.source || "purchase"}</span></div>
        <p className="mt-2 text-xs text-slate-500">Enrolled {new Date(entry.enrolledAt).toLocaleDateString()}{entry.track ? ` · ${entry.track.title}` : ""}</p>
        {entry.course?.status === "published" ? <a className="btn-primary mt-4 inline-block" href={`/learn/${entry.course._id}`}>Continue learning</a> : <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">This course is archived or no longer published. Continue learning is unavailable.</p>}
      </article>)}</div>}
    </div>
  );
}
