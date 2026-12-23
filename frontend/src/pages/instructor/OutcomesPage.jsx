import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { RoleGateNotice } from '../../components/LocalDevAuthBar';

const money = (value) => `৳${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT`;
const percent = (value) => (value == null ? '—' : `${Number(value).toFixed(1)}%`);

function MetricChart({ title, points, valueKey, color }) {
  const values = points.map((point) => Number(point[valueKey] || 0));
  const max = Math.max(...values, 1);
  const coordinates = values.map((value, index) => {
    const x = values.length < 2 ? 50 : 8 + (index / (values.length - 1)) * 84;
    const y = 88 - (value / max) * 76;
    return `${x},${y}`;
  });
  return (
    <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
      <h2 className="font-label text-label-lg mb-3">{title}</h2>
      {points.length ? (
        <>
          <svg viewBox="0 0 100 100" role="img" aria-label={title} className="w-full h-40">
            <polyline points={coordinates.join(' ')} fill="none" stroke={color} strokeWidth="2.5" />
            {coordinates.map((point, index) => {
              const [cx, cy] = point.split(',');
              return <circle key={`${point}-${index}`} cx={cx} cy={cy} r="1.8" fill={color} />;
            })}
          </svg>
          <div className="flex justify-between text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span>{points[0].month}</span><span>{points.at(-1).month}</span>
          </div>
        </>
      ) : <p className="py-12 text-sm text-light-on-surface-variant">No chart data for this range.</p>}
    </section>
  );
}

function CourseBarChart({ rows }) {
  const courses = [...rows].sort((a, b) => b.revenue - a.revenue).slice(0, 6);
  const max = Math.max(...courses.map((row) => Number(row.revenue || 0)), 1);
  return (
    <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
      <h2 className="font-label text-label-lg mb-3">Course revenue comparison</h2>
      {courses.length ? <div className="flex flex-col gap-3">
        {courses.map((course) => <div key={course.courseId}>
          <div className="flex justify-between gap-3 text-xs"><span className="truncate">{course.title}</span><span>{money(course.revenue)}</span></div>
          <div className="mt-1 h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container">
            <div className="h-full rounded-full bg-coral-accent" style={{ width: `${Math.max(2, (Number(course.revenue || 0) / max) * 100)}%` }} />
          </div>
        </div>)}
      </div> : <p className="py-12 text-sm text-light-on-surface-variant">No course data for this range.</p>}
    </section>
  );
}

function exportCsv(rows) {
  const columns = ['Course', 'Instructor', 'Enrollments', 'Revenue BDT', 'Completion %', 'CV scans', 'CV conversions', 'Conversion %', 'Interviewed', 'Hired', 'Interview-to-hire %'];
  const csv = [columns, ...rows.map((row) => [
    row.title, row.instructor?.name, row.enrollments, row.revenue, row.completionRate ?? '',
    row.totalCvScans, row.courseConversions, row.conversion ?? '',
    row.interviewed ?? '', row.hired ?? '', row.interviewToHireRate ?? '',
  ])].map((line) => line.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'skillbridge-outcomes.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export default function OutcomesPage({ auth }) {
  const role = auth?.user?.role;
  const allowed = Boolean(auth?.token && ['instructor', 'admin'].includes(role));
  const [data, setData] = useState(null);
  const [scope, setScope] = useState(import.meta.env.DEV ? 'demo' : 'real');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [instructorId, setInstructorId] = useState('');
  const [search, setSearch] = useState('');
  const [outcomeForm, setOutcomeForm] = useState({ courseId: '', learnerId: '', status: 'interviewed' });
  const [message, setMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [sort, setSort] = useState({ key: 'revenue', direction: -1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.getOutcomes(
      {
        from, to, scope, search,
        ...(role === 'admin' && instructorId ? { instructorId } : {}),
      },
      { token: auth.token, signal: controller.signal }
    ).then(setData).catch((err) => {
      if (err.name !== 'AbortError') setError(err.message || 'Unable to load outcomes.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [allowed, auth?.token, from, to, instructorId, role, scope, search, reloadKey]);

  const rows = useMemo(() => {
    const list = (data?.perCourse || []).map((row) => ({
      ...row,
      instructorName: row.instructor?.name || '',
    }));
    return list.sort((a, b) => {
      const left = a[sort.key] ?? -1;
      const right = b[sort.key] ?? -1;
      return (typeof left === 'string' ? left.localeCompare(right) : left - right) * sort.direction;
    });
  }, [data?.perCourse, sort]);

  function toggleSort(key) {
    setSort((current) => ({
      key,
      direction: current.key === key ? -current.direction : 1,
    }));
  }

  const totals = data?.totals || {};
  const instructors = data?.instructors || [];
  const selectedCourse = rows.find((row) => String(row.courseId) === outcomeForm.courseId);
  const courseLearners = selectedCourse?.learners || [];

  async function submitOutcome(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.recordEmploymentOutcome({
        ...outcomeForm,
        scope,
      }, { token: auth.token });
      setMessage('Learner employment outcome saved.');
      setReloadKey((value) => value + 1);
    } catch (err) {
      setError(err.message || 'Unable to save learner outcome.');
    }
  }

  return (
    <main className="max-w-[1240px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div>
          <p className="text-xs uppercase tracking-wider text-coral-accent">Module 3 · {role === 'admin' ? 'Platform' : 'Instructor'}</p>
          <h1 className="text-3xl font-semibold mt-1">{role === 'admin' ? 'Admin Outcomes Dashboard' : 'Instructor Outcomes Dashboard'}</h1>
          <p className="mt-2 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            BDT course performance, CV-to-course conversions and learner employment outcomes.
          </p>
        </div>
        {allowed && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">Data source
              <select value={scope} onChange={(event) => setScope(event.target.value)} className="block rounded border px-2 py-2 bg-light-surface-container-lowest dark:bg-dark-surface-container">
                <option value="demo">Demo data</option><option value="real">Real records</option><option value="all">All records (demo identified)</option>
              </select>
            </label>
            <label className="text-xs">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="block rounded border px-2 py-2 bg-transparent" /></label>
            <label className="text-xs">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="block rounded border px-2 py-2 bg-transparent" /></label>
            {role === 'admin' && (
              <label className="text-xs">Instructor
                <select value={instructorId} onChange={(event) => setInstructorId(event.target.value)} className="block rounded border px-2 py-2 bg-light-surface-container-lowest dark:bg-dark-surface-container">
                  <option value="">All instructors</option>
                  {instructors.map((item) => <option key={item.instructorId} value={item.instructorId}>{item.name}</option>)}
                </select>
              </label>
            )}
            <label className="text-xs">Search courses / instructors
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Course, instructor, or email" className="block rounded border px-2 py-2 bg-transparent" />
            </label>
            <button type="button" onClick={() => exportCsv(rows)} disabled={!rows.length} className="rounded bg-light-primary text-light-on-primary px-3 py-2 text-sm disabled:opacity-50">Export CSV</button>
          </div>
        )}
      </header>

      {!allowed ? (
        <RoleGateNotice auth={auth} requiredRole={role === 'admin' ? 'admin' : 'instructor'} title="Sign in to view outcomes" signInPrompt="Choose an instructor or admin persona using the workspace menu." wrongRoleMessage="Only instructors and admins can access outcomes." />
      ) : error ? (
        <p role="alert" className="rounded border border-red-400 p-4 text-red-700">{error}</p>
      ) : (
        <>
          <p className={`rounded-lg border p-3 text-sm ${scope === 'demo' ? 'border-amber-400 bg-amber-50 text-amber-950' : 'border-light-outline-variant dark:border-dark-outline-variant'}`}>
            {scope === 'demo' ? 'DEMO DATA — seeded sample records, visibly separated from real learner and payment data.' : scope === 'all' ? 'Combined view — demo-origin records are labeled; choose Real records to exclude them.' : 'REAL RECORDS — sample/demo records are excluded from these figures.'}
          </p>
          {message && <p role="status" className="rounded border border-green-500 p-3 text-green-800">{message}</p>}
          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Loading outcomes">
              {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 rounded-xl bg-light-surface-container-high dark:bg-dark-surface-container animate-pulse" />)}
            </div>
          ) : (
            <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3" aria-label={role === 'admin' ? 'Platform outcomes' : 'Instructor outcomes'}>
              {[
                ['Revenue', money(totals.revenue)],
                ['Enrollments', totals.enrollments ?? 0],
                ['Completion rate', percent(totals.averageCompletionRate)],
                [role === 'admin' ? 'Total CV scans' : 'CV scans linked to course skills', totals.totalCvScans ?? 0],
                ['CV course conversions', totals.courseConversions ?? 0],
                ['CV conversion rate', percent(totals.conversion)],
                ['Interviewed learners', totals.interviewed ?? 0],
                ['Hired learners', totals.hired ?? 0],
                ['Interview-to-hire rate', percent(totals.interviewToHireRate)],
                ...(role === 'admin' ? [
                  ['Instructors', totals.totalInstructors ?? 0],
                  ['Courses', totals.totalCourses ?? 0],
                  ['Pending payout requests', totals.pendingPayoutRequests ?? 0],
                ] : []),
              ].map(([label, value]) => <article key={label} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-4"><p className="text-sm text-light-on-surface-variant">{label}</p><p className="mt-2 text-2xl font-semibold">{value}</p></article>)}
            </section>
          )}
          {role === 'admin' && !loading && (
            <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-4">
              <h2 className="font-semibold">Platform-wide analytics</h2>
              <p className="mt-1 text-sm">{totals.totalInstructors || 0} instructors · {totals.totalCourses || 0} courses · {totals.enrollments || 0} enrollments · {money(totals.revenue)} revenue</p>
              <h3 className="mt-4 font-medium">Top instructors by revenue</h3>
              <ol className="mt-2 grid sm:grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
                {[...instructors].sort((a, b) => b.revenue - a.revenue).slice(0, 5).map((item) => <li key={item.instructorId} className="rounded bg-light-surface-container-high dark:bg-dark-surface-container p-2">{item.name} — {money(item.revenue)}</li>)}
              </ol>
            </section>
          )}
          {!loading && <>
            <section className="grid lg:grid-cols-2 gap-4">
              <MetricChart title="Revenue by month (BDT)" points={data?.timeSeries?.revenue || []} valueKey="revenue" color="#e35d4f" />
              <MetricChart title="Enrollments by month" points={data?.timeSeries?.enrollments || []} valueKey="count" color="#358b78" />
            </section>
            <CourseBarChart rows={rows} />
            <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-5">
              <h2 className="text-xl font-semibold">Record learner employment outcome</h2>
              <p className="mt-1 text-sm text-light-on-surface-variant">Select an enrolled learner. Recording an interview or hire updates course and platform analytics.</p>
              {scope === 'all' ? <p className="mt-3 text-sm">Choose Demo data or Real records to record an outcome.</p> : (
                <form onSubmit={submitOutcome} className="mt-4 grid md:grid-cols-4 gap-3 items-end">
                  <label className="text-sm">Course
                    <select required value={outcomeForm.courseId} onChange={(event) => setOutcomeForm({ courseId: event.target.value, learnerId: '', status: outcomeForm.status })} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent">
                      <option value="">Choose course</option>{rows.map((row) => <option key={row.courseId} value={row.courseId}>{row.title}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">Enrolled learner
                    <select required value={outcomeForm.learnerId} onChange={(event) => setOutcomeForm((current) => ({ ...current, learnerId: event.target.value }))} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent">
                      <option value="">Choose learner</option>{courseLearners.map((learner) => <option key={learner.id} value={learner.id}>{learner.name}</option>)}
                    </select>
                  </label>
                  <label className="text-sm">Outcome
                    <select value={outcomeForm.status} onChange={(event) => setOutcomeForm((current) => ({ ...current, status: event.target.value }))} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent">
                      <option value="interviewed">Interviewed</option><option value="hired">Hired</option>
                    </select>
                  </label>
                  <button type="submit" disabled={!outcomeForm.courseId || !outcomeForm.learnerId} className="rounded bg-light-primary text-light-on-primary px-4 py-2 disabled:opacity-50">Save outcome</button>
                </form>
              )}
            </section>
            <section className="overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-light-surface-container-high dark:bg-dark-surface-container"><tr>
                  {[
                    ...(role === 'admin' ? [['instructorName', 'Instructor']] : []),
                    ['title', 'Course'], ['source', 'Data'], ['enrollments', 'Enrollments'], ['revenue', 'Revenue'],
                    ['completionRate', 'Completion %'], ['totalCvScans', 'CV scans'], ['courseConversions', 'CV conversions'],
                    ['conversion', 'Conversion %'], ['interviewed', 'Interviewed'], ['hired', 'Hired'], ['interviewToHireRate', 'Interview-to-hire %'],
                  ].map(([key, label]) => <th key={key} className="p-3"><button type="button" onClick={() => toggleSort(key)}>{label}{sort.key === key ? (sort.direction > 0 ? ' ↑' : ' ↓') : ''}</button></th>)}
                </tr></thead>
                <tbody>{rows.map((row) => <tr key={row.courseId} className="border-t border-light-outline-variant dark:border-dark-outline-variant">
                  {role === 'admin' && <td className="p-3">{row.instructor?.name || 'Instructor'}</td>}
                  <td className="p-3 font-medium">{row.title}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs capitalize ${row.source === 'demo' ? 'bg-amber-100 text-amber-900' : row.source === 'mixed' ? 'bg-purple-100 text-purple-900' : 'bg-green-100 text-green-800'}`}>{row.source}</span></td>
                  <td className="p-3">{row.enrollments}</td><td className="p-3">{money(row.revenue)}</td>
                  <td className="p-3"><span>{percent(row.completionRate)}</span><div className="mt-1 h-1.5 w-24 rounded-full bg-light-surface-container-high"><div className="h-full rounded-full bg-electric-teal" style={{ width: `${Math.max(0, Math.min(100, Number(row.completionRate || 0)))}%` }} /></div></td>
                  <td className="p-3">{row.totalCvScans}</td><td className="p-3">{row.courseConversions}</td><td className="p-3">{percent(row.conversion)}</td>
                  <td className="p-3">{row.interviewed}</td><td className="p-3">{row.hired}</td><td className="p-3">{percent(row.interviewToHireRate)}</td>
                </tr>)}</tbody>
              </table>
              {!rows.length && <p className="p-5 text-sm">No course outcomes found for this range.</p>}
            </section>
          </>}
        </>
      )}
    </main>
  );
}
