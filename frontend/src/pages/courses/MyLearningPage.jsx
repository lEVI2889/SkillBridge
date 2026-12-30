import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Globe,
  PlayCircle,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { COURSE_STATUS_META, formatBdtPrice } from '../../utils/courseValidation';
import { buildRoleScopeKey, getScopedSlice } from '../../utils/paymentSessionScope';

const EMPTY_MY_LEARNING = Object.freeze({
  enrollments: [],
  subscription: { status: 'inactive', expiresAt: null },
  learningByCourseId: {},
});

export default function MyLearningPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const location = useLocation();
  const notice = typeof location.state?.notice === 'string' ? location.state.notice : '';
  const [loadedState, setLoadedState] = useState({
    scopeKey: '',
    data: EMPTY_MY_LEARNING,
  });
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState({ scopeKey: '', message: '' });
  const [pdfError, setPdfError] = useState('');
  const [downloadingCode, setDownloadingCode] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const isLearner = Boolean(auth.token && auth.user?.role === 'learner');
  const scopeKey = useMemo(
    () =>
      buildRoleScopeKey(
        { userId: auth.user?.id, role: auth.user?.role, token: auth.token },
        'learner'
      ),
    [auth.user?.id, auth.user?.role, auth.token]
  );
  const activeScopeRef = useRef(scopeKey);
  activeScopeRef.current = scopeKey;

  const { enrollments, subscription, learningByCourseId } = useMemo(
    () => getScopedSlice(loadedState, scopeKey, EMPTY_MY_LEARNING),
    [loadedState, scopeKey]
  );
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';

  const loadEnrollments = useCallback(async () => {
    abortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState({ scopeKey: '', data: EMPTY_MY_LEARNING });
    setErrorState({ scopeKey: requestScopeKey, message: '' });
    setPdfError('');
    setDownloadingCode('');

    if (!isLearner || !requestScopeKey) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const epoch = epochRef.current;

    setLoading(true);
    try {
      const [res, learningRes] = await Promise.all([
        api.getMyEnrollments({
          signal: controller.signal,
          token: auth.token,
        }),
        api
          .getMyLearning({
            signal: controller.signal,
            token: auth.token,
          })
          .catch((learningErr) => {
            if (learningErr?.name === 'AbortError') throw learningErr;
            return { items: [] };
          }),
      ]);

      if (
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }

      const nextLearningByCourseId = {};
      for (const item of Array.isArray(learningRes?.items) ? learningRes.items : []) {
        if (item?.course?._id) {
          nextLearningByCourseId[String(item.course._id)] = item;
        }
      }

      setLoadedState({
        scopeKey: requestScopeKey,
        data: {
          enrollments: Array.isArray(res.enrollments) ? res.enrollments : [],
          subscription: res.subscription || { status: 'inactive', expiresAt: null },
          learningByCourseId: nextLearningByCourseId,
        },
      });
    } catch (err) {
      if (
        err.name === 'AbortError' ||
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setErrorState({
        scopeKey: requestScopeKey,
        message: err.message || 'Could not load your enrollments.',
      });
    } finally {
      if (epoch === epochRef.current && activeScopeRef.current === requestScopeKey) {
        setLoading(false);
      }
    }
  }, [isLearner, auth.token, scopeKey]);

  useEffect(() => {
    epochRef.current += 1;
    loadEnrollments();
    return () => abortRef.current?.abort();
  }, [loadEnrollments]);

  async function handleDownloadPdf(code) {
    if (!code || downloadingCode) return;
    setPdfError('');
    setDownloadingCode(code);
    try {
      const blob = await api.getCertificatePdfBlob(code, false, { token: auth.token });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SkillBridge-Certificate-${code}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError(err.message || 'Could not download certificate PDF.');
    } finally {
      setDownloadingCode('');
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Learner Workspace
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            My Learning
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Resume your enrolled courses, track progress, take timed assessments, and access your
            verified certificates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Browse Catalog
          </Link>
          {isLearner && (
            <>
              <Link
                to="/profile"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-teal-500/70 font-label text-label-md text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30"
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
                <span>My Profile & Certificates</span>
              </Link>
              <Link
                to="/payments"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
              >
                <Receipt className="w-4 h-4" aria-hidden="true" />
                <span>Payments & Receipts</span>
              </Link>
            </>
          )}
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {notice && (
        <p
          role="status"
          className="rounded-md border border-success/40 bg-success/10 px-4 py-3 font-body text-body-sm text-success"
        >
          {notice}
        </p>
      )}

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to view your enrollments"
          signInPrompt="Select Arif Hasan (Learner) or Nusrat Jahan (Learner) in Local Dev Auth above to view enrolled courses and payment receipts."
          wrongRoleMessage="Only learner accounts can access personal course enrollments."
        />
      ) : (
        <>
          {/* Subscription Status Card */}
          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Crown className="w-5 h-5 text-coral-accent shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                  {subscription.status === 'active' && subscription.expiresAt
                    ? 'SkillBridge Premium Active'
                    : 'SkillBridge Membership'}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {subscription.status === 'active' && subscription.expiresAt
                    ? `Active through ${new Date(subscription.expiresAt).toLocaleDateString()}.`
                    : 'Upgrade for 1-month SkillBridge Premium membership with secure card checkout.'}
                </p>
              </div>
            </div>

            <Link
              to="/checkout?type=premium"
              className="self-start sm:self-auto px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 shrink-0"
            >
              {subscription.status === 'active' ? 'Extend Premium' : 'Upgrade to Premium'}
            </Link>
          </section>

          {pdfError && (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 text-sm text-light-on-error-container"
            >
              {pdfError}
            </div>
          )}

          {loading ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
              Loading your enrollments...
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
                onClick={loadEnrollments}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : enrollments.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
              <BookOpen className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                You are not enrolled in any courses yet
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                Enroll in a free or paid course or Career Track bundle to unlock full lessons here.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  to="/courses"
                  className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md"
                >
                  Explore Courses
                </Link>
                <Link
                  to="/tracks"
                  className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
                >
                  Explore Career Tracks
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {enrollments.map((entry) => {
                const course = entry.course;
                const courseIdStr = course?._id ? String(course._id) : '';
                const learningItem = courseIdStr ? learningByCourseId[courseIdStr] : null;
                const progressPercent =
                  learningItem?.progressPercent ?? entry.progressPercent ?? 0;
                const completedCount = learningItem?.completedCount ?? null;
                const totalLessons = learningItem?.totalLessons ?? null;
                const certificate = learningItem?.certificate || null;
                const assessment = learningItem?.assessment || null;
                const bestScore = learningItem?.bestScorePercent;

                const isActiveAccess = ['active', 'completed'].includes(entry.status);
                const preservedNonApproved =
                  isActiveAccess && course && course.status !== 'approved';
                const statusMeta =
                  COURSE_STATUS_META[course?.status] || COURSE_STATUS_META.approved;

                return (
                  <article
                    key={entry._id}
                    className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      {course?.thumbnailUrl && (
                        <img
                          src={course.thumbnailUrl}
                          alt=""
                          className="h-40 w-full rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant"
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm capitalize ${
                              isActiveAccess
                                ? 'bg-success/20 text-success dark:text-emerald-300'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {isActiveAccess && (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{entry.status}</span>
                          </span>

                          {certificate && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 font-label text-[11px]">
                              <Award className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Certified · {certificate.scorePercent}%</span>
                            </span>
                          )}
                        </div>

                        {preservedNonApproved && (
                          <span
                            className={`px-2 py-0.5 rounded-full font-label text-[10px] uppercase ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label} · Access Preserved
                          </span>
                        )}
                      </div>

                      <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                        {course?.title || 'Enrolled Course'}
                      </h2>

                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                        {course?.description || 'Course details preserved for your enrollment.'}
                      </p>

                      {isActiveAccess && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between gap-2 font-mono text-label-sm text-light-on-surface-variant">
                            <span>
                              {totalLessons !== null && completedCount !== null
                                ? `${completedCount}/${totalLessons} lessons`
                                : 'Progress'}
                            </span>
                            <span>{progressPercent}%</span>
                          </div>
                          <div
                            role="progressbar"
                            aria-valuenow={progressPercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden"
                          >
                            <div
                              className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <p className="font-mono text-label-sm text-light-on-surface-variant">
                        Enrolled {new Date(entry.enrolledAt).toLocaleDateString()}
                        {entry.careerTrack ? ` · Track: ${entry.careerTrack.title}` : ''}
                        {bestScore !== null && bestScore !== undefined
                          ? ` · Best quiz: ${bestScore}%`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                      {course?._id && isActiveAccess ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-label-sm text-coral-accent dark:text-dark-primary">
                              {formatBdtPrice(course.price, course.isFree)}
                            </span>
                            <Link
                              to={`/courses/${course._id}/learn`}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                            >
                              <PlayCircle className="w-4 h-4" aria-hidden="true" />
                              <span>Open Course Player</span>
                            </Link>
                          </div>

                          {(assessment || certificate) && (
                            <div className="flex flex-wrap items-center gap-2">
                              {assessment && (
                                <Link
                                  to={`/courses/${course._id}/assessment`}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-label transition ${
                                    !certificate && progressPercent === 100
                                      ? 'bg-teal-600 text-white hover:bg-teal-700'
                                      : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent'
                                  }`}
                                >
                                  <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>
                                    {certificate
                                      ? 'Retake Assessment'
                                      : progressPercent === 100
                                        ? 'Take Assessment'
                                        : 'Assessment (Finish 100%)'}
                                  </span>
                                </Link>
                              )}

                              {certificate && (
                                <>
                                  <Link
                                    to={`/verify/${certificate.certificateCode}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-label hover:bg-emerald-700"
                                  >
                                    <Award className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>View Certificate</span>
                                  </Link>
                                  <button
                                    type="button"
                                    disabled={downloadingCode === certificate.certificateCode}
                                    onClick={() => handleDownloadPdf(certificate.certificateCode)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label hover:border-teal-500 disabled:opacity-60"
                                  >
                                    <span>
                                      {downloadingCode === certificate.certificateCode
                                        ? 'Downloading...'
                                        : 'PDF'}
                                    </span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </>
                      ) : course?._id ? (
                        <Link
                          to={`/checkout?type=course&id=${course._id}`}
                          className="ml-auto px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md"
                        >
                          Re-enroll
                        </Link>
                      ) : null}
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