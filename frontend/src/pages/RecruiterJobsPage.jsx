import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, clearStoredAuth, getStoredAuth, setStoredAuth } from '../api/client';
import JobPostForm from '../components/JobPostForm';

function formatBDT(amount) {
  return new Intl.NumberFormat('en-BD').format(Number(amount || 0));
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function RecruiterJobsPage() {
  const [auth, setAuth] = useState(() => getStoredAuth());
  const [devPersonas, setDevPersonas] = useState([]);
  const [skills, setSkills] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingJob, setEditingJob] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    api
      .getSkills()
      .then((res) => setSkills(res.skills || []))
      .catch(() => {});

    api
      .getDevPersonas()
      .then((res) => setDevPersonas(res.personas || []))
      .catch(() => setDevPersonas([]));
  }, []);

  const loadJobs = useCallback(async () => {
    if (!auth.token || auth.user?.role !== 'recruiter') {
      setJobs([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.getMyJobs();
      setJobs(res.jobs || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [auth.token, auth.user?.role]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  async function handleDevSignIn(personaId) {
    try {
      const res = await api.devLogin(personaId);
      setStoredAuth(res.token, res.user);
      setAuth({ token: res.token, user: res.user });
      setBanner({ type: 'success', text: `Signed in as ${res.user.name} (${res.user.role}).` });
      setEditingJob(null);
      setShowCreateForm(false);
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  function handleSignOut() {
    clearStoredAuth();
    setAuth({ token: '', user: null });
    setJobs([]);
    setEditingJob(null);
    setShowCreateForm(false);
    setBanner({ type: 'info', text: 'Signed out.' });
  }

  async function handleCreate(payload) {
    setSubmitting(true);
    try {
      const res = await api.createJob(payload);
      setJobs((prev) => [res.job, ...prev]);
      setShowCreateForm(false);
      setBanner({ type: 'success', text: `Published "${res.job.title}".` });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdate(payload) {
    if (!editingJob) return;
    setSubmitting(true);
    try {
      const res = await api.updateJob(editingJob._id, payload);
      setJobs((prev) => prev.map((j) => (j._id === res.job._id ? res.job : j)));
      setEditingJob(null);
      setBanner({ type: 'success', text: `Updated "${res.job.title}".` });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClose(job) {
    try {
      const res = await api.closeJob(job._id);
      setJobs((prev) => prev.map((j) => (j._id === res.job._id ? res.job : j)));
      setBanner({ type: 'info', text: `Closed "${res.job.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleReopen(job) {
    try {
      const res = await api.reopenJob(job._id);
      setJobs((prev) => prev.map((j) => (j._id === res.job._id ? res.job : j)));
      setBanner({ type: 'success', text: `Reopened "${res.job.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleDelete(job) {
    try {
      await api.deleteJob(job._id);
      setJobs((prev) => prev.filter((j) => j._id !== job._id));
      setConfirmDeleteId(null);
      setBanner({ type: 'info', text: `Deleted "${job.title}".` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  const filteredJobs = useMemo(() => {
    if (statusFilter === 'all') return jobs;
    return jobs.filter((j) => j.status === statusFilter);
  }, [jobs, statusFilter]);

  const openCount = jobs.filter((j) => j.status === 'open').length;
  const closedCount = jobs.filter((j) => j.status === 'closed').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              SkillBridge · Module 1
            </span>
            <h1 className="text-xl font-bold text-slate-900">Recruiter Job Posts</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {auth.user ? (
              <>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  {auth.user.name} · <strong className="uppercase">{auth.user.role}</strong>
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <span className="text-xs text-slate-500">Not signed in</span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        {devPersonas.length > 0 && (
          <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Local Dev Auth (Disabled in Production)
                </p>
                <p className="text-xs text-amber-700">
                  Quickly switch personas to test recruiter creation, ownership checks, and non-recruiter access.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {devPersonas.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleDevSignIn(p.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      auth.user?.id === p.id
                        ? 'border-amber-700 bg-amber-700 text-white'
                        : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {banner && (
          <div
            role="status"
            className={`flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm ${
              banner.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : banner.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-semibold opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {!auth.token ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-base font-semibold text-slate-900">Sign in to manage job posts</h2>
            <p className="mt-1 text-sm text-slate-500">
              Use the Local Dev Auth buttons above to sign in as a recruiter.
            </p>
          </div>
        ) : auth.user?.role !== 'recruiter' ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
            <h2 className="text-base font-semibold text-rose-900">Recruiter Role Required</h2>
            <p className="mt-1 text-sm text-rose-700">
              You are signed in as <strong>{auth.user?.role}</strong>. Only recruiters can create or manage job posts.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                {['all', 'open', 'closed'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                      statusFilter === tab
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab} (
                    {tab === 'all' ? jobs.length : tab === 'open' ? openCount : closedCount})
                  </button>
                ))}
              </div>

              {!showCreateForm && !editingJob && (
                <button
                  type="button"
                  onClick={() => setShowCreateForm(true)}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                >
                  + Create Job Post
                </button>
              )}
            </div>

            {showCreateForm && (
              <JobPostForm
                skills={skills}
                onSubmit={handleCreate}
                onCancel={() => setShowCreateForm(false)}
                submitting={submitting}
              />
            )}

            {editingJob && (
              <JobPostForm
                skills={skills}
                initialJob={editingJob}
                onSubmit={handleUpdate}
                onCancel={() => setEditingJob(null)}
                submitting={submitting}
              />
            )}

            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading your job posts...
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="text-sm font-medium text-slate-700">No job posts in this view yet.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Click &ldquo;+ Create Job Post&rdquo; to publish your first opening.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredJobs.map((job) => (
                  <article
                    key={job._id}
                    className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-slate-900">{job.title}</h3>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                              job.status === 'open'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span>Location: {job.location}</span>
                          <span className="capitalize">Type: {job.jobType}</span>
                          <span>
                            Salary: BDT {formatBDT(job.salaryMin)} – {formatBDT(job.salaryMax)}
                          </span>
                          <span>Deadline: {formatDate(job.deadline)}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowCreateForm(false);
                            setEditingJob(job);
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>

                        {job.status === 'open' ? (
                          <button
                            type="button"
                            onClick={() => handleClose(job)}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            Close
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReopen(job)}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                          >
                            Reopen
                          </button>
                        )}

                        {confirmDeleteId === job._id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(job)}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(job._id)}
                            className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="mt-3 whitespace-pre-line text-sm text-slate-700">
                      {job.description}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-slate-600">Required:</span>
                        {(job.requiredSkills || []).map((skill) => (
                          <span
                            key={skill._id}
                            className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                          >
                            {skill.name}
                          </span>
                        ))}
                      </div>

                      {job.niceToHaveSkills && job.niceToHaveSkills.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-600">
                            Nice-to-Have:
                          </span>
                          {job.niceToHaveSkills.map((skill) => (
                            <span
                              key={skill._id}
                              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                            >
                              {skill.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
