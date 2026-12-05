import { useEffect, useState } from "react";
import { api } from "../../api";
import Notice from "../../components/Notice";

export default function EnrollmentsPage() {
  const [enrollments, setEnrollments] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api("/payments/enrollments").then((data) => setEnrollments(data.enrollments))
      .catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, []);
  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Learner</p><h1 className="mt-1 text-3xl font-black">My enrollments</h1></div>
      <Notice>{error}</Notice>
      {loading ? <div className="panel text-slate-500">Loading enrollments…</div> : !enrollments.length ? <div className="panel text-slate-600">No enrollments yet.</div> : <div className="grid gap-4 md:grid-cols-2">{enrollments.map((entry) => <article key={entry._id} className="panel">
        {entry.course?.thumbnailUrl && <img src={entry.course.thumbnailUrl} alt="" className="mb-4 h-40 w-full rounded-xl object-cover" />}
        <h2 className="font-bold">{entry.course?.title || "Course unavailable"}</h2><p className="mt-1 text-sm text-slate-600">{entry.course?.description}</p>
        <div className="mt-4 flex items-center justify-between text-sm"><span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold capitalize text-emerald-700">{entry.status}</span><span>{entry.progressPercent}% complete</span></div>
        <p className="mt-2 text-xs text-slate-500">Enrolled {new Date(entry.enrolledAt).toLocaleDateString()}{entry.careerTrack ? ` · ${entry.careerTrack.title}` : ""}</p>
      </article>)}</div>}
    </div>
  );
}
