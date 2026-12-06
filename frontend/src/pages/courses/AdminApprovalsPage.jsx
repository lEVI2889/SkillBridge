import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function AdminApprovalsPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState(null);
  const [submittingId, setSubmittingId] = useState('');
  const [rejectingId, setRejectingId] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const inFlightRef = useRef(false);
  const isAdmin = Boolean(auth.token && auth.user?.role === 'admin');

  const loadPending = useCallback(async () => {
    abortRef.current?.abort();
    if (!isAdmin) {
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
      const res = await api.listPendingCourses({
        signal: controller.signal,
        token: auth.token,
      });
      if (epoch !== epochRef.current) return;
      setCourses(Array.isArray(res.courses) ? res.courses : []);
    } catch (err) {
      if (err.name === 'AbortError' || epoch !== epochRef.current) return;
      setError(err.message || 'Could not load pending course submissions.');
    } finally {
      if (epoch === epochRef.current) {
        setLoading(false);
      }
    }
  }, [isAdmin, auth.token]);

  useEffect(() => {
    epochRef.current += 1;
    setRejectingId('');
    setRejectReason('');
    loadPending();
    return () => abortRef.current?.abort();
  }, [loadPending, auth.user?.id]);

  async function handleReview(course, decision, reason = '') {
    if (inFlightRef.current) return;
    if (decision === 'reject' && !String(reason).trim()) {
      setBanner({ type: 'error', text: 'Enter a clear rejection reason before rejecting.' });
      return;
    }

    inFlightRef.current = true;
    setSubmittingId(course._id);
    setBanner(null);
    try {
      await api.reviewCourse(
        course._id,
        { decision, reason: decision === 'reject' ? String(reason).trim() : '' },
        { token: auth.token }
      );
      setRejectingId('');
      setRejectReason('');
      setBanner({
        type: 'success',
        text:
          decision === 'approve'
            ? `"${course.title}" approved and published to the catalog.`
            : `"${course.title}" rejected with feedback.`,
      });
      await loadPending();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Review submission failed.' });
      await loadPending();
    } finally {
      inFlightRef.current = false;
      setSubmittingId('');
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Admin Console
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Course Approvals
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Review submitted instructor courses before publishing them to the SkillBridge catalog. Drafts stay hidden from this queue until submitted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Public Catalog
          </Link>
          {isAdmin && (
            <button
              type="button"
              disabled={loading}
              onClick={loadPending}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60 disabled:opacity-60"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? 'Refreshing...' : `Refresh Queue (${courses.length})`}</span>
            </button>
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

      {!isAdmin ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="admin"
          title="Administrator sign-in required"
          signInPrompt="Select Samira Tasnim (Admin) in Local Dev Auth above to inspect submitted courses and approve or reject them."
          wrongRoleMessage="Only administrator accounts can review pending course submissions (enforced by server middleware)."
        />
      ) : loading ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading pending course submissions...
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
            onClick={loadPending}
            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
          >
            Retry
          </button>
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
          <ClipboardCheck
            className="w-8 h-8 text-light-on-surface-variant opacity-70"
            aria-hidden="true"
          />
          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            No pending course submissions
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            Saved drafts remain in Instructor Course Studio until submitted for review.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {courses.map((course) => {
            const isBusy = submittingId === course._id;
            const isRejectOpen = rejectingId === course._id;

            return (
              <article
                key={course._id}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    {course.thumbnailUrl && (
                      <img
                        src={course.thumbnailUrl}
                        alt=""
                        className="w-28 h-20 rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                        {course.title}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Instructor:{' '}
                        <strong className="text-light-on-surface dark:text-dark-on-surface">
                          {course.instructor?.name || 'Instructor'}
                        </strong>
                        {course.instructor?.email ? ` (${course.instructor.email})` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="capitalize">{course.level}</span>
                        <span>·</span>
                        <span className="text-coral-accent dark:text-dark-primary">
                          {formatBdtPrice(course.price, course.isFree)}
                        </span>
                        {course.submittedAt && (
                          <>
                            <span>·</span>
                            <span>
                              Submitted {new Date(course.submittedAt).toLocaleString()}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="self-start shrink-0 px-3 py-1 rounded-full bg-warning/20 text-warning dark:text-amber-300 font-label text-label-sm uppercase tracking-wide">
                    Pending Approval
                  </span>
                </div>

                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
                  {course.description}
                </p>

                {Array.isArray(course.skills) && course.skills.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                      Skills:
                    </span>
                    {course.skills.map((skill) => (
                      <span
                        key={skill._id || skill}
                        className="px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm"
                      >
                        {skill.name || skill}
                      </span>
                    ))}
                  </div>
                )}

                {/* Curriculum Preview */}
                <div className="flex flex-col gap-2.5">
                  <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                    Sections &amp; Lessons ({(course.sections || []).length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(course.sections || []).map((section, sIdx) => (
                      <div
                        key={section._id || sIdx}
                        className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-3.5 flex flex-col gap-2"
                      >
                        <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                          {sIdx + 1}. {section.title}
                        </p>
                        <ul className="space-y-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {(section.lessons || []).map((lesson, lIdx) => (
                            <li key={lesson._id || lIdx} className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                • {lesson.title} ({lesson.type})
                              </span>
                              {lesson.isPreview && (
                                <span className="shrink-0 px-2 py-0.5 rounded bg-coral-accent/15 text-coral-accent font-label text-[10px] uppercase">
                                  Preview
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Review Controls */}
                {isRejectOpen ? (
                  <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
                    <label
                      htmlFor={`reject-reason-${course._id}`}
                      className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                    >
                      Rejection Reason (sent to instructor) <span className="text-coral-accent">*</span>
                    </label>
                    <textarea
                      id={`reject-reason-${course._id}`}
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Explain what needs improvement before publishing..."
                      className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReview(course, 'reject', rejectReason)}
                        className="px-4 py-2 rounded bg-error text-white font-label text-label-md disabled:opacity-50"
                      >
                        {isBusy ? 'Submitting...' : 'Confirm Reject'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId('');
                          setRejectReason('');
                        }}
                        className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface-variant"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleReview(course, 'approve')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>{isBusy ? 'Processing...' : 'Approve & Publish'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRejectingId(course._id);
                        setRejectReason('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-error/50 text-error font-label text-label-md hover:bg-error/10 disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Reject with Reason</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
