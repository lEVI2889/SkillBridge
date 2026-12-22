import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  BookOpen,
  ClipboardCheck,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { COURSE_STATUS_META, formatBdtPrice } from '../../utils/courseValidation';

const STATUS_TABS = [
  { key: 'all', label: 'All Courses' },
  { key: 'draft', label: 'Drafts' },
  { key: 'pending', label: 'Pending Review' },
  { key: 'rejected', label: 'Needs Changes' },
  { key: 'approved', label: 'Published' },
  { key: 'archived', label: 'Archived' },
];

export default function InstructorCoursesPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const location = useLocation();
  const [courses, setCourses] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState(() => location.state?.banner || null);
  const [busyId, setBusyId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const isInstructor = Boolean(auth.token && auth.user?.role === 'instructor');

  const loadCourses = useCallback(async () => {
    abortRef.current?.abort();
    if (!isInstructor) {
      setCourses([]);
      setError('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const epoch = epochRef.current;

    setLoading(true);
    setError('');
    try {
      const res = await api.getMyCourses({ signal: controller.signal, token: auth.token });
      if (epoch !== epochRef.current) return;
      setCourses(Array.isArray(res.courses) ? res.courses : []);
    } catch (err) {
      if (err.name === 'AbortError' || epoch !== epochRef.current) return;
      setError(err.message || 'Could not load your courses.');
    } finally {
      if (epoch === epochRef.current) {
        setLoading(false);
      }
    }
  }, [isInstructor, auth.token]);

  useEffect(() => {
    epochRef.current += 1;
    setConfirmDeleteId('');
    loadCourses();
    return () => abortRef.current?.abort();
  }, [loadCourses, auth.user?.id]);

  const counts = useMemo(() => {
    const map = {};
    for (const c of courses) {
      map[c.status] = (map[c.status] || 0) + 1;
    }
    return map;
  }, [courses]);

  const visibleCourses = useMemo(
    () => (statusFilter === 'all' ? courses : courses.filter((c) => c.status === statusFilter)),
    [courses, statusFilter]
  );

  async function handleSubmitCourse(course) {
    setBusyId(course._id);
    setBanner(null);
    try {
      await api.submitCourse(course._id, { token: auth.token });
      setBanner({
        type: 'success',
        text: `"${course.title}" submitted for admin approval.`,
      });
      await loadCourses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not submit course.' });
    } finally {
      setBusyId('');
    }
  }

  async function handleDeleteOrArchive(course) {
    setBusyId(course._id);
    setBanner(null);
    try {
      const res = await api.deleteCourse(course._id, { token: auth.token });
      setConfirmDeleteId('');
      setBanner({
        type: 'success',
        text: res.message || `"${course.title}" updated.`,
      });
      await loadCourses();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not remove course.' });
    } finally {
      setBusyId('');
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Instructor Studio
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Your Courses
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Author curriculum sections, save drafts, upload thumbnails, and submit courses for administrator approval.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Public Catalog
          </Link>
          {isInstructor && (
            <>
              <Link
                to="/instructor/tracks"
                className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
              >
                Career Tracks
              </Link>
              <Link
                to="/instructor/coupons"
                className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
              >
                Coupons
              </Link>
              <Link
                to="/instructor/courses/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Create Course</span>
              </Link>
            </>
          )}
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={async (id) => {
          const user = await onSelectPersona(id);
          if (user) {
            setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
          }
        }}
        onSignOut={() => {
          onSignOut();
          setBanner({ type: 'success', text: 'Signed out.' });
        }}
      />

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

      {!isInstructor ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="instructor"
          title="Sign in as an Instructor to build courses"
          signInPrompt="Select Farhan Chowdhury (Instructor) in Local Dev Auth above to create drafts, upload thumbnails, and submit courses."
          wrongRoleMessage="Only instructor accounts can author or manage courses (enforced on the server)."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Course status filter">
              {STATUS_TABS.map((tab) => {
                const count = tab.key === 'all' ? courses.length : counts[tab.key] || 0;
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.key)}
                    className={
                      active
                        ? 'px-3.5 py-1.5 rounded-full bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md'
                        : 'px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md hover:border-coral-accent/60'
                    }
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={loadCourses}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {loading ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
              Loading instructor courses...
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container p-5 flex items-center justify-between gap-4 text-light-on-error-container"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="font-body text-body-sm">{error}</span>
              </div>
              <button
                type="button"
                onClick={loadCourses}
                className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
              >
                Retry
              </button>
            </div>
          ) : visibleCourses.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
              <BookOpen className="w-8 h-8 text-light-on-surface-variant opacity-70" aria-hidden="true" />
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                {courses.length === 0 ? 'No courses authored yet' : 'No courses in this status'}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                {courses.length === 0
                  ? 'Start by creating a draft course with sections, lessons, and skills from the SkillBridge catalog.'
                  : 'Switch filter tabs or create a new draft.'}
              </p>
              <Link
                to="/instructor/courses/new"
                className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md"
              >
                Create First Course
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleCourses.map((course) => {
                const statusMeta = COURSE_STATUS_META[course.status] || COURSE_STATUS_META.draft;
                const canEdit = ['draft', 'rejected', 'approved'].includes(course.status);
                const canSubmit = ['draft', 'rejected'].includes(course.status);
                const canDeleteOrArchive = course.status !== 'pending';
                const isBusy = busyId === course._id;

                return (
                  <article
                    key={course._id}
                    className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start gap-4">
                        {course.thumbnailUrl && (
                          <img
                            src={course.thumbnailUrl}
                            alt=""
                            className="w-24 h-20 rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface leading-snug">
                              {course.title}
                            </h2>
                            <span
                              className={`shrink-0 px-2.5 py-0.5 rounded-full font-label text-[11px] uppercase tracking-wide ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                            {course.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <span className="capitalize">{course.level}</span>
                            <span>·</span>
                            <span className="text-coral-accent dark:text-dark-primary">
                              {formatBdtPrice(course.price, course.isFree)}
                            </span>
                            <span>·</span>
                            <span>{(course.sections || []).length} sections</span>
                          </div>
                        </div>
                      </div>

                      {Array.isArray(course.skills) && course.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {course.skills.map((sk) => (
                            <span
                              key={sk._id || sk}
                              className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            >
                              {sk.name || sk}
                            </span>
                          ))}
                        </div>
                      )}

                      {course.rejectionReason && (
                        <div className="rounded border border-error/40 bg-light-error-container/70 text-light-on-error-container px-3 py-2 font-body text-body-sm">
                          <strong>Review feedback:</strong> {course.rejectionReason}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-2">
                      {canEdit && (
                        <Link
                          to={`/instructor/courses/${course._id}/edit`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{course.status === 'draft' ? 'Resume Draft' : 'Edit'}</span>
                        </Link>
                      )}

                      {course.status !== 'archived' && (
                        <Link
                          to={`/instructor/courses/${course._id}/assessment`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-teal-500/70 font-label text-label-sm text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Assessment</span>
                        </Link>
                      )}

                      {canSubmit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSubmitCourse(course)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Submit for Review</span>
                        </button>
                      )}

                      {course.status === 'approved' && (
                        <Link
                          to={`/courses/${course._id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-coral-accent hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View Live</span>
                        </Link>
                      )}

                      {canDeleteOrArchive &&
                        (confirmDeleteId === course._id ? (
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteOrArchive(course)}
                              className="px-3 py-1.5 rounded bg-error text-white font-label text-label-sm"
                            >
                              {course.status === 'approved' ? 'Confirm Archive' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId('')}
                              className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(course._id)}
                            className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-error hover:border-error/60"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{course.status === 'approved' ? 'Archive' : 'Delete'}</span>
                          </button>
                        ))}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}