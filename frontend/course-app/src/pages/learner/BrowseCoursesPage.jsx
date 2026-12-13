import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api";

export default function BrowseCoursesPage() {
  const [courses, setCourses] = useState([]);
  const [enrolledIds, setEnrolledIds] = useState(() => new Set());
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([api("/courses"), api("/payments/enrollments")]).then(([courseResult, enrollmentResult]) => {
      if (courseResult.status === "fulfilled") {
        setCourses(courseResult.value.courses || []);
      } else {
        setError(courseResult.reason.message);
      }
      if (enrollmentResult.status === "fulfilled") {
        setEnrolledIds(new Set((enrollmentResult.value.enrollments || [])
          .filter((entry) => ["active", "completed"].includes(entry.status))
          .map((entry) => String(entry.course?._id || entry.course))));
      }
      setLoading(false);
    });
  }, []);

  const visibleCourses = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return courses;
    return courses.filter((course) => [course.title, course.instructor?.name, course.level]
      .some((value) => String(value || "").toLowerCase().includes(query)));
  }, [courses, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Learner catalog</p>
          <h1 className="mt-1 text-3xl font-black">Browse courses</h1>
          <p className="mt-2 text-slate-600">Explore every published course, including courses you already own.</p>
        </div>
        <label className="w-full sm:max-w-sm">
          <span className="sr-only">Search published courses</span>
          <input className="field" type="search" placeholder="Search courses, instructors, or level" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>

      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {loading ? <div className="panel text-slate-500">Loading published courses…</div> : !visibleCourses.length ? (
        <div className="panel border-dashed py-12 text-center">
          <h2 className="text-lg font-bold">{courses.length ? "No matching courses" : "No published courses yet"}</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
            {courses.length
              ? "Try a different search."
              : "Only published courses appear here. Drafts and courses waiting for instructor or administrator review are not available to purchase yet."}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleCourses.map((course) => {
            const enrolled = enrolledIds.has(String(course._id));
            const thumbnail = course.thumbnail?.url || course.thumbnailUrl;
            return (
              <article key={course._id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                {thumbnail
                  ? <img src={thumbnail} alt={`${course.title} course thumbnail`} className="aspect-video w-full bg-slate-100 object-cover" />
                  : <div className="grid aspect-video place-items-center bg-slate-100 text-sm font-semibold text-slate-500">Course thumbnail unavailable</div>}
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-bold leading-6">{course.title}</h2>
                    {enrolled && <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">Enrolled</span>}
                  </div>
                  <p className="text-sm text-slate-600">Instructor: {course.instructor?.name || "SkillBridge instructor"}</p>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="capitalize text-slate-500">{String(course.level || "all-levels").replaceAll("-", " ")}</span>
                    <span className="font-bold">{course.isFree ? "Free" : `BDT ${Number(course.price || 0).toFixed(2)}`}</span>
                  </div>
                  {enrolled
                    ? <Link className="btn-secondary block w-full text-center" to={`/learn/${course._id}`}>Continue learning</Link>
                    : <Link className="btn-primary block w-full text-center" to={`/checkout?type=course&id=${course._id}`}>{course.isFree ? "Enroll" : "Buy course"}</Link>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}