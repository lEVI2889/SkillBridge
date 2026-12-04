import { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import JobPostForm from '../components/JobPostForm';

function formatBDT(amount) {
  return new Intl.NumberFormat('en-BD').format(Number(amount || 0));
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function RecruiterJobsPage({
  auth,
  devPersonas,
  onSelectPersona,
  onSignOut,
}) {
  const [skills, setSkills] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [editingJob, setEditingJob] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    api
      .getSkills()
      .then((res) => setSkills(res.skills || []))
      .catch(() => {});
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
    setEditingJob(null);
    setConfirmDeleteId(null);
  }, [loadJobs, auth.user?.id]);

  async function handleDevSignIn(personaId) {
    try {
      const user = await onSelectPersona(personaId);
      setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  function handleSignOutClick() {
    onSignOut();
    setJobs([]);
    setEditingJob(null);
    setConfirmDeleteId(null);
    setBanner({ type: 'info', text: 'Signed out.' });
  }

  async function handleCreate(payload) {
    setSubmitting(true);
    try {
      const res = await api.createJob(payload);
      setJobs((prev) => [res.job, ...prev]);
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
      if (editingJob?._id === job._id) {
        setEditingJob(null);
      }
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

  const openCount = useMemo(() => jobs.filter((j) => j.status === 'open').length, [jobs]);
  const closedCount = useMemo(() => jobs.filter((j) => j.status === 'closed').length, [jobs]);

  return (
    <main
      id="top"
      className="max-w-[1200px] mx-auto px-4 md:px-6 py-6 md:py-10 flex flex-col gap-6 md:gap-8"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase text-coral-accent dark:text-dark-primary">
            Recruiter Workspace
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Recruiter Job Posts
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Publish transparent BDT roles, tag required &amp; nice-to-have skills, and manage active listings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {auth.user && (
            <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2.5">
              <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                {auth.user.name}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                {auth.user.role}
              </span>
            </div>
          )}
          <div className="px-4 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-3">
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Open Roles
            </span>
            <span className="font-mono text-title-md tabular-nums text-coral-accent dark:text-dark-primary">
              {openCount}
            </span>
          </div>
        </div>
      </div>

      {/* Local Dev Auth Bar (hidden when backend dev auth is unavailable) */}
      {devPersonas.length > 0 && (
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label text-label-md uppercase tracking-wide text-coral-accent dark:text-dark-primary">
                Local Dev Auth (Disabled in Production)
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Switch personas via <code className="font-mono text-xs">/api/auth/dev-login</code> to test role enforcement and post ownership.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {devPersonas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleDevSignIn(p.id)}
                  className={`rounded border px-3 py-1.5 font-label text-label-md transition-colors duration-state-change ${
                    auth.user?.id === p.id
                      ? 'border-light-secondary bg-light-secondary text-light-on-secondary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-coral-accent/60'
                  }`}
                >
                  {p.name}
                </button>
              ))}
              {auth.user && (
                <button
                  type="button"
                  onClick={handleSignOutClick}
                  className="inline-flex items-center gap-1.5 rounded border border-light-outline-variant px-3 py-1.5 font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded border px-4 py-3 font-body text-body-sm ${
            banner.type === 'error'
              ? 'border-error/50 bg-light-error-container text-light-on-error-container'
              : 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-label text-label-md opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {!auth.token ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-2">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Sign in to manage job posts
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            Use the Local Dev Auth buttons above (or the navbar switcher) to sign in as a recruiter.
          </p>
        </div>
      ) : auth.user?.role !== 'recruiter' ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex items-start gap-3 text-light-on-error-container"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-title text-title-md">Recruiter Role Required</h2>
            <p className="font-body text-body-sm mt-1">
              You are signed in as <strong className="uppercase">{auth.user?.role}</strong>. Only recruiters can create or manage job posts (enforced by server middleware).
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Posted Jobs Table + Mobile Cards */}
          <section className="lg:col-span-8 flex flex-col gap-4" aria-label="Posted jobs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex items-center gap-2"
                role="tablist"
                aria-label="Filter jobs by status"
              >
                {[
                  { key: 'all', label: `All (${jobs.length})` },
                  { key: 'open', label: `Open (${openCount})` },
                  { key: 'closed', label: `Closed (${closedCount})` },
                ].map((tab) => {
                  const isActive = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setStatusFilter(tab.key)}
                      className={
                        isActive
                          ? 'px-3.5 py-1.5 rounded-full bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md'
                          : 'px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md hover:bg-light-surface-container-high/60'
                      }
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Owner-scoped API
              </span>
            </div>

            {loading ? (
              <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-8 text-center font-body text-body-md text-light-on-surface-variant">
                Loading your job posts...
              </div>
            ) : (
              <>
                {/* Desktop Interactive Table */}
                <div className="hidden md:block rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-high border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <tr>
                        <th
                          scope="col"
                          className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          Role &amp; Skills
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          BDT &amp; Deadline
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          Status
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 text-right font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {filteredJobs.map((job) => {
                        const isOpen = job.status === 'open';
                        return (
                          <tr
                            key={job._id}
                            className="transition-colors duration-state-change hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container-high/40"
                          >
                            <td className="px-4 py-4 align-top">
                              <div className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                                {job.title}
                              </div>
                              <div className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {job.location} • <span className="capitalize">{job.jobType}</span>
                              </div>
                              <p className="font-body text-body-sm text-light-on-surface-variant/90 mt-1 line-clamp-2">
                                {job.description}
                              </p>
                              <div className="flex flex-wrap gap-1.5 pt-2">
                                {(job.requiredSkills || []).map((skill) => (
                                  <span
                                    key={skill._id || skill}
                                    className="px-2 py-0.5 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm"
                                  >
                                    Req: {skill.name || skill}
                                  </span>
                                ))}
                                {(job.niceToHaveSkills || []).map((skill) => (
                                  <span
                                    key={skill._id || skill}
                                    className="px-2 py-0.5 rounded bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm"
                                  >
                                    Nice: {skill.name || skill}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-4 align-top whitespace-nowrap">
                              <div className="font-mono text-mono-md tabular-nums text-light-on-surface dark:text-dark-on-surface">
                                BDT {formatBDT(job.salaryMin)} – {formatBDT(job.salaryMax)}
                              </div>
                              <div className="font-mono text-body-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                                {formatDate(job.deadline)}
                              </div>
                            </td>
                            <td className="px-4 py-4 align-top">
                              <span
                                className={
                                  isOpen
                                    ? 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-success/20 text-emerald-300 border border-success/40 font-label text-label-md uppercase'
                                    : 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-md uppercase'
                                }
                              >
                                {job.status}
                              </span>
                            </td>
                            <td className="px-4 py-4 align-top text-right">
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingJob(job)}
                                  className="px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high"
                                >
                                  Edit
                                </button>
                                {isOpen ? (
                                  <button
                                    type="button"
                                    onClick={() => handleClose(job)}
                                    className="px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high"
                                  >
                                    Close
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleReopen(job)}
                                    className="px-2.5 py-1 rounded border border-success/40 bg-success/15 font-label text-label-md text-emerald-300 hover:bg-success/25"
                                  >
                                    Reopen
                                  </button>
                                )}

                                {confirmDeleteId === job._id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(job)}
                                      className="px-2.5 py-1 rounded bg-error text-on-error font-label text-label-md hover:opacity-90"
                                    >
                                      Confirm Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(job._id)}
                                    className="px-2.5 py-1 rounded bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container font-label text-label-md hover:opacity-90"
                                  >
                                    Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredJobs.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-8 text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          >
                            No job posts in this view yet. Use the form on the right to publish one.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Job Card Stack */}
                <div className="md:hidden flex flex-col gap-3">
                  {filteredJobs.length === 0 ? (
                    <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 text-center font-body text-body-sm text-light-on-surface-variant">
                      No job posts in this view yet.
                    </div>
                  ) : (
                    filteredJobs.map((job) => {
                      const isOpen = job.status === 'open';
                      return (
                        <article
                          key={job._id}
                          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                                {job.title}
                              </h3>
                              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {job.location} • <span className="capitalize">{job.jobType}</span>
                              </p>
                            </div>
                            <span
                              className={
                                isOpen
                                  ? 'px-2.5 py-0.5 rounded-full bg-success/20 text-emerald-300 border border-success/40 font-label text-label-sm uppercase'
                                  : 'px-2.5 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm uppercase'
                              }
                            >
                              {job.status}
                            </span>
                          </div>

                          <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                            {job.description}
                          </p>

                          <div className="flex flex-wrap gap-1.5">
                            {(job.requiredSkills || []).map((skill) => (
                              <span
                                key={skill._id || skill}
                                className="px-2 py-0.5 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm"
                              >
                                Req: {skill.name || skill}
                              </span>
                            ))}
                            {(job.niceToHaveSkills || []).map((skill) => (
                              <span
                                key={skill._id || skill}
                                className="px-2 py-0.5 rounded bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm"
                              >
                                Nice: {skill.name || skill}
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                            <div className="font-mono text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
                              BDT {formatBDT(job.salaryMin)}–{formatBDT(job.salaryMax)} •{' '}
                              {formatDate(job.deadline)}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingJob(job)}
                                className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-md"
                              >
                                Edit
                              </button>
                              {isOpen ? (
                                <button
                                  type="button"
                                  onClick={() => handleClose(job)}
                                  className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-md"
                                >
                                  Close
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleReopen(job)}
                                  className="px-2.5 py-1 rounded border border-success/40 bg-success/15 text-emerald-300 font-label text-label-md"
                                >
                                  Reopen
                                </button>
                              )}

                              {confirmDeleteId === job._id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(job)}
                                    className="px-2.5 py-1 rounded bg-error text-on-error font-label text-label-md"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(job._id)}
                                  className="px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container font-label text-label-md"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </section>

          {/* Right: Create / Edit Job Post Form */}
          <div className="lg:col-span-4">
            <JobPostForm
              skills={skills}
              initialJob={editingJob}
              onSubmit={editingJob ? handleUpdate : handleCreate}
              onCancel={editingJob ? () => setEditingJob(null) : undefined}
              submitting={submitting}
            />
          </div>
        </div>
      )}
    </main>
  );
}
