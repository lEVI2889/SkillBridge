import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Lock,
  Paperclip,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { isValidHttpUrl } from '../../utils/courseValidation';
import {
  EMPTY_SCOPED_PLAYER_STATE,
  buildPlayerScopeKey,
  fetchScopedCourseContent,
  getScopedPlayerView,
} from '../../utils/coursePlayerScope';

export default function CoursePlayerPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const { id } = useParams();
  const [loadedState, setLoadedState] = useState(EMPTY_SCOPED_PLAYER_STATE);
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState({ scopeKey: '', message: '' });
  const [completionBusy, setCompletionBusy] = useState(false);
  const [completionError, setCompletionError] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const isLearner = Boolean(auth.token && auth.user?.role === 'learner');
  const scopeKey = useMemo(
    () =>
      buildPlayerScopeKey({
        courseId: id,
        userId: auth.user?.id,
        token: auth.token,
        role: auth.user?.role,
      }),
    [id, auth.user?.id, auth.token, auth.user?.role]
  );
  const activeScopeRef = useRef(scopeKey);
  activeScopeRef.current = scopeKey;

  // Synchronous view derivation ensures stale course/learner lessons never render for a new scope.
  const { course, previewOnly, activeLessonKey } = useMemo(
    () => getScopedPlayerView(loadedState, scopeKey),
    [loadedState, scopeKey]
  );
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';
  const isPendingLoad =
    loading ||
    (isLearner && Boolean(scopeKey) && loadedState.scopeKey !== scopeKey && !error);

  const selectLesson = useCallback(
    (lessonKey) => {
      setLoadedState((prev) =>
        prev.scopeKey === activeScopeRef.current
          ? { ...prev, activeLessonKey: lessonKey }
          : prev
      );

      const markCourseComplete = useCallback(async () => {
        setCompletionBusy(true);
        setCompletionError('');
        try {
          await api.completeMyCourse(id, { token: auth.token });
          setLoadedState((current) => current.scopeKey === scopeKey
            ? { ...current, course: { ...current.course, isCompleted: true } }
            : current);
        } catch (err) {
          setCompletionError(err.message || 'Could not update course completion.');
        } finally {
          setCompletionBusy(false);
        }
      }, [id, auth.token, scopeKey]);
    },
    []
  );

  const loadContent = useCallback(async () => {
    abortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState(EMPTY_SCOPED_PLAYER_STATE);
    setErrorState({ scopeKey: requestScopeKey, message: '' });

    if (!isLearner || !requestScopeKey) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const epoch = epochRef.current;

    setLoading(true);
    try {
      const outcome = await fetchScopedCourseContent({
        courseId: id,
        token: auth.token,
        scopeKey: requestScopeKey,
        signal: controller.signal,
        fetcher: api.getCourseContent,
        isCurrent: (targetScope) =>
          epoch === epochRef.current && activeScopeRef.current === targetScope,
      });
      if (outcome.stale) return;
      setLoadedState(outcome.state);
    } catch (err) {
      if (
        err.name === 'AbortError' ||
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setLoadedState(EMPTY_SCOPED_PLAYER_STATE);
      setErrorState({
        scopeKey: requestScopeKey,
        message: err.message || 'Could not load course lessons.',
      });
    } finally {
      if (epoch === epochRef.current && activeScopeRef.current === requestScopeKey) {
        setLoading(false);
      }
    }
  }, [id, isLearner, auth.token, scopeKey]);

  useEffect(() => {
    epochRef.current += 1;
    loadContent();
    return () => abortRef.current?.abort();
  }, [loadContent]);

  const flatLessons = useMemo(() => {
    const list = [];
    for (const [sIdx, section] of (course?.sections || []).entries()) {
      for (const [lIdx, lesson] of (section.lessons || []).entries()) {
        const key = `${section._id || sIdx}:${lesson._id || lIdx}`;
        list.push({
          key,
          sectionTitle: section.title,
          lesson,
        });
      }
    }
    return list;
  }, [course]);

  const currentIdx = useMemo(
    () => flatLessons.findIndex((item) => item.key === activeLessonKey),
    [flatLessons, activeLessonKey]
  );

  const activeEntry = currentIdx >= 0 ? flatLessons[currentIdx] : flatLessons[0] || null;
  const prevEntry = currentIdx > 0 ? flatLessons[currentIdx - 1] : null;
  const nextEntry =
    currentIdx >= 0 && currentIdx < flatLessons.length - 1 ? flatLessons[currentIdx + 1] : null;

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <div className="flex flex-col gap-1">
          <Link
            to={`/courses/${id}`}
            className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Course Details</span>
          </Link>
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mt-1">
            {course?.title || 'Course Player'}
          </h1>
        </div>

        {course && (
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-label text-label-sm uppercase tracking-wide ${
              previewOnly
                ? 'bg-warning/20 text-warning dark:text-amber-300'
                : 'bg-success/20 text-success dark:text-emerald-300'
            }`}
          >
            {previewOnly ? (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Preview Mode (Not Enrolled)</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enrolled · Full Access</span>
              </>
            )}
          </span>
        )}
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to open lessons"
          signInPrompt="Select Arif Hasan (Learner) or Nusrat Jahan (Learner) in Local Dev Auth above to preview lessons or access enrolled courses."
          wrongRoleMessage="Only learner accounts can access the learner course player endpoint (/api/courses/:id/content)."
        />
      ) : isPendingLoad ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading course lessons...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-light-on-error-container"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-title text-title-md">Cannot open course player</p>
              <p className="font-body text-body-sm mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadContent}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : course ? (
        <>
          {previewOnly && (
            <div
              role="status"
              className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-[220px]">
                <Lock className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Enrollment required for protected lessons:</strong> You are currently viewing free preview lessons returned by the server. Complete enrollment to unlock the remaining lessons.
                </span>
              </div>
              <Link
                to={`/checkout?type=course&id=${id}`}
                className="px-3.5 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 shrink-0"
              >
                {course.isFree ? 'Enroll Free' : 'Buy Full Course'}
              </Link>
            </div>
          )}

          {flatLessons.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
              <Lock className="w-8 h-8 text-warning opacity-80" aria-hidden="true" />
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                No preview lessons unlocked
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                This course does not contain free preview lessons. Active learner enrollment is required before accessing its lessons.
              </p>
              <Link
                to="/courses"
                className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
              >
                Browse Other Courses
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Sidebar: Sections & Lessons */}
              <aside
                aria-label="Course sections navigation"
                className="lg:col-span-4 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col gap-3"
              >
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Lessons ({flatLessons.length})
                </h2>
                <div className="flex flex-col gap-3">
                  {(course.sections || []).map((section, sIdx) => (
                    <div key={section._id || sIdx} className="flex flex-col gap-1.5">
                      <h3 className="font-label text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant px-1">
                        {section.title}
                      </h3>
                      {(section.lessons || []).map((lesson, lIdx) => {
                        const key = `${section._id || sIdx}:${lesson._id || lIdx}`;
                        const active = activeEntry?.key === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => selectLesson(key)}
                            className={`text-left px-3 py-2.5 rounded border transition-colors flex items-center justify-between gap-2 ${
                              active
                                ? 'border-coral-accent bg-light-secondary-container/40 dark:bg-dark-secondary-container/40 text-light-on-surface dark:text-dark-on-surface'
                                : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/30 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {lesson.type === 'video' ? (
                                <PlayCircle className="w-4 h-4 shrink-0 text-coral-accent" aria-hidden="true" />
                              ) : lesson.type === 'attachments' ? (
                                <Paperclip className="w-4 h-4 shrink-0 text-coral-accent" aria-hidden="true" />
                              ) : (
                                <FileText className="w-4 h-4 shrink-0 text-coral-accent" aria-hidden="true" />
                              )}
                              <span className="truncate font-body text-body-sm">
                                {lesson.title}
                              </span>
                            </span>
                            {lesson.isPreview && (
                              <span className="shrink-0 px-1.5 py-0.5 rounded bg-coral-accent/15 text-coral-accent font-label text-[10px] uppercase">
                                Free
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </aside>

              {/* Main Lesson Content Stage */}
              <section className="lg:col-span-8 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5">
                {activeEntry && (
                  <>
                    <header className="flex flex-col gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
                      <span className="font-label text-label-sm uppercase tracking-wider text-coral-accent dark:text-dark-primary">
                        {activeEntry.sectionTitle}
                      </span>
                      <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                        {activeEntry.lesson.title}
                      </h2>
                      <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                        {activeEntry.lesson.type} · {activeEntry.lesson.durationMinutes || 0} min
                      </span>
                    </header>

                    {activeEntry.lesson.type === 'video' && (
                      <div className="flex flex-col gap-3">
                        {isValidHttpUrl(activeEntry.lesson.videoUrl) ? (
                          <>
                            {/\.(mp4|webm|ogg)(\?|$)/i.test(activeEntry.lesson.videoUrl) && (
                              <video
                                controls
                                src={activeEntry.lesson.videoUrl}
                                className="w-full rounded border border-light-outline-variant bg-black max-h-96"
                              />
                            )}
                            <a
                              href={activeEntry.lesson.videoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 self-start px-4 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                            >
                              <ExternalLink className="w-4 h-4" aria-hidden="true" />
                              <span>Open Video Resource</span>
                            </a>
                            <p className="font-mono text-body-sm text-light-on-surface-variant break-all">
                              {activeEntry.lesson.videoUrl}
                            </p>
                          </>
                        ) : (
                          <p className="font-body text-body-sm text-error">
                            Video URL is missing or uses an unsupported protocol.
                          </p>
                        )}
                      </div>
                    )}

                    {activeEntry.lesson.type === 'text' && (
                      <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/30 p-5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap leading-relaxed">
                        {activeEntry.lesson.textContent}
                      </div>
                    )}

                    {activeEntry.lesson.type === 'attachments' && (
                      <div className="flex flex-col gap-2.5">
                        <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                          Lesson Attachments
                        </h3>
                        {(activeEntry.lesson.attachments || []).map((att, idx) => (
                          <div
                            key={idx}
                            className="flex flex-wrap items-center justify-between gap-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 px-4 py-3"
                          >
                            <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                              {att.name}
                            </span>
                            {isValidHttpUrl(att.url) ? (
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
                              >
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Open Link</span>
                              </a>
                            ) : (
                              <span className="font-body text-body-sm text-error">
                                Invalid attachment URL
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Previous / Next Controls */}
                    <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3">
                      <button
                        type="button"
                        disabled={!prevEntry}
                        onClick={() => prevEntry && selectLesson(prevEntry.key)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        <span>Previous</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextEntry}
                        onClick={() => nextEntry && selectLesson(nextEntry.key)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface disabled:opacity-40"
                      >
                        <span>Next Lesson</span>
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                    {!previewOnly && (
                      <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3">
                        {completionError && (
                          <p role="alert" className="font-body text-body-sm text-error">{completionError}</p>
                        )}
                        {course.isCompleted ? (
                          <span className="inline-flex items-center gap-2 font-label text-label-md text-success">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            Course completed
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={markCourseComplete}
                            disabled={completionBusy}
                            className="inline-flex items-center gap-2 rounded bg-light-secondary dark:bg-dark-primary px-4 py-2 font-label text-label-md text-light-on-secondary dark:text-dark-on-primary disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            {completionBusy ? 'Saving progress…' : 'Mark course complete'}
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}
