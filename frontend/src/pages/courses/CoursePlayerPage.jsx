import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Lock,
  Paperclip,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  StickyNote,
  Trash2,
  X,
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

function formatTimestamp(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseTimestampToSeconds(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 0;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
    if (parts.length === 2) return Math.floor(parts[0] * 60 + parts[1]);
    if (parts.length === 3) return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
    return 0;
  }
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) && numeric >= 0 ? Math.floor(numeric) : 0;
}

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

  // Scoped learning progress & notes state (never leaks across persona/course switches)
  const [learningState, setLearningState] = useState({ scopeKey: '', data: null });
  const [learningError, setLearningError] = useState('');
  const [togglingLessonId, setTogglingLessonId] = useState('');

  // Note composer & inline edit state
  const [noteText, setNoteText] = useState('');
  const [noteTimeInput, setNoteTimeInput] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState('');
  const [editNoteText, setEditNoteText] = useState('');
  const [editNoteTimeInput, setEditNoteTimeInput] = useState('');
  const [noteError, setNoteError] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const videoRef = useRef(null);
  const resumedLessonIdRef = useRef('');
  const lastSavedPosRef = useRef({ lessonId: '', atMs: 0, seconds: 0 });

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

  const { course, previewOnly, activeLessonKey } = useMemo(
    () => getScopedPlayerView(loadedState, scopeKey),
    [loadedState, scopeKey]
  );
  const learning = learningState.scopeKey === scopeKey ? learningState.data : null;
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';
  const isPendingLoad =
    loading ||
    (isLearner && Boolean(scopeKey) && loadedState.scopeKey !== scopeKey && !error);

  const selectLesson = useCallback((lessonKey) => {
    setLoadedState((prev) =>
      prev.scopeKey === activeScopeRef.current
        ? { ...prev, activeLessonKey: lessonKey }
        : prev
    );
    setNoteError('');
    setEditingNoteId('');
    setEditNoteText('');
    setEditNoteTimeInput('');
    setNoteText('');
    setNoteTimeInput('');
    resumedLessonIdRef.current = '';
  }, []);

  const loadLearning = useCallback(
    async (requestScopeKey, signal, epoch) => {
      try {
        const data = await api.getCourseLearningState(id, { signal, token: auth.token });
        if (
          signal?.aborted ||
          epoch !== epochRef.current ||
          activeScopeRef.current !== requestScopeKey
        ) {
          return;
        }
        setLearningState({ scopeKey: requestScopeKey, data });
        setLearningError('');
      } catch (err) {
        if (
          err.name === 'AbortError' ||
          signal?.aborted ||
          epoch !== epochRef.current ||
          activeScopeRef.current !== requestScopeKey
        ) {
          return;
        }
        setLearningError(err.message || 'Could not load course progress.');
      }
    },
    [id, auth.token]
  );

  const loadContent = useCallback(async () => {
    abortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState(EMPTY_SCOPED_PLAYER_STATE);
    setLearningState({ scopeKey: '', data: null });
    setLearningError('');
    setNoteError('');
    setEditingNoteId('');
    setNoteText('');
    setNoteTimeInput('');
    setErrorState({ scopeKey: requestScopeKey, message: '' });
    resumedLessonIdRef.current = '';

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

      if (!outcome.state.previewOnly) {
        await loadLearning(requestScopeKey, controller.signal, epoch);
      }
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
  }, [id, isLearner, auth.token, scopeKey, loadLearning]);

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
  const activeLessonId = activeEntry?.lesson?._id ? String(activeEntry.lesson._id) : '';
  const prevEntry = currentIdx > 0 ? flatLessons[currentIdx - 1] : null;
  const nextEntry =
    currentIdx >= 0 && currentIdx < flatLessons.length - 1 ? flatLessons[currentIdx + 1] : null;

  const completedSet = useMemo(
    () => new Set(learning?.completedLessonIds || []),
    [learning?.completedLessonIds]
  );
  const activeProgress = activeLessonId ? learning?.progressByLessonId?.[activeLessonId] : null;
  const activeCompleted = Boolean(activeLessonId && completedSet.has(activeLessonId));
  const activeNotes = activeProgress?.notes || [];
  const isDirectVideoFile =
    activeEntry?.lesson?.type === 'video' &&
    isValidHttpUrl(activeEntry.lesson.videoUrl) &&
    /\.(mp4|webm|ogg)(\?|$)/i.test(activeEntry.lesson.videoUrl);

  async function handleToggleComplete(lessonId, nextCompleted) {
    if (!lessonId || previewOnly || togglingLessonId) return;
    const requestScopeKey = scopeKey;
    setTogglingLessonId(lessonId);
    setLearningError('');
    try {
      const res = await api.updateLessonProgress(
        id,
        lessonId,
        { completed: nextCompleted },
        { token: auth.token }
      );
      if (activeScopeRef.current !== requestScopeKey) return;
      setLearningState((prev) => {
        if (prev.scopeKey !== requestScopeKey || !prev.data) return prev;
        const prevLesson = prev.data.progressByLessonId?.[lessonId] || {
          completed: false,
          completedAt: null,
          lastPositionSeconds: 0,
          notes: [],
        };
        return {
          scopeKey: requestScopeKey,
          data: {
            ...prev.data,
            totalLessons: res.totalLessons,
            completedCount: res.completedCount,
            completedLessonIds: res.completedLessonIds,
            progressPercent: res.progressPercent,
            progressByLessonId: {
              ...prev.data.progressByLessonId,
              [lessonId]: {
                ...prevLesson,
                completed: res.completed,
                completedAt: res.completedAt,
                lastPositionSeconds: res.lastPositionSeconds,
              },
            },
            assessment: prev.data.assessment
              ? { ...prev.data.assessment, unlocked: res.assessmentUnlocked }
              : null,
          },
        };
      });
    } catch (err) {
      setLearningError(err.message || 'Could not update lesson completion.');
    } finally {
      setTogglingLessonId('');
    }
  }

  function persistVideoPosition(force = false) {
    if (previewOnly || !activeLessonId || !videoRef.current) return;
    const currentSeconds = Math.floor(videoRef.current.currentTime || 0);
    const nowMs = Date.now();
    const prev = lastSavedPosRef.current;
    if (
      !force &&
      prev.lessonId === activeLessonId &&
      (nowMs - prev.atMs < 15000 || Math.abs(currentSeconds - prev.seconds) < 5)
    ) {
      return;
    }
    lastSavedPosRef.current = { lessonId: activeLessonId, atMs: nowMs, seconds: currentSeconds };
    const requestScopeKey = scopeKey;
    api
      .updateLessonProgress(
        id,
        activeLessonId,
        { lastPositionSeconds: currentSeconds },
        { token: auth.token }
      )
      .then(() => {
        if (activeScopeRef.current !== requestScopeKey) return;
        setLearningState((state) => {
          if (state.scopeKey !== requestScopeKey || !state.data) return state;
          const prevLesson = state.data.progressByLessonId?.[activeLessonId] || {
            completed: false,
            completedAt: null,
            lastPositionSeconds: 0,
            notes: [],
          };
          return {
            scopeKey: requestScopeKey,
            data: {
              ...state.data,
              progressByLessonId: {
                ...state.data.progressByLessonId,
                [activeLessonId]: {
                  ...prevLesson,
                  lastPositionSeconds: currentSeconds,
                },
              },
            },
          };
        });
      })
      .catch(() => {
        // Ignore background playback save errors
      });
  }

  function handleVideoMetadataLoaded() {
    if (!videoRef.current || !activeLessonId) return;
    if (resumedLessonIdRef.current === activeLessonId) return;
    const saved = activeProgress?.lastPositionSeconds || 0;
    if (saved > 0) {
      const duration = videoRef.current.duration;
      videoRef.current.currentTime =
        Number.isFinite(duration) && duration > 2 ? Math.min(saved, duration - 1) : saved;
    }
    resumedLessonIdRef.current = activeLessonId;
  }

  function updateNotesForActiveLesson(nextNotes, lessonId) {
    setLearningState((prev) => {
      if (prev.scopeKey !== scopeKey || !prev.data) return prev;
      const prevLesson = prev.data.progressByLessonId?.[lessonId] || {
        completed: false,
        completedAt: null,
        lastPositionSeconds: 0,
        notes: [],
      };
      return {
        scopeKey,
        data: {
          ...prev.data,
          progressByLessonId: {
            ...prev.data.progressByLessonId,
            [lessonId]: {
              ...prevLesson,
              notes: nextNotes,
            },
          },
        },
      };
    });
  }

  async function handleAddNote(e) {
    e.preventDefault();
    if (!activeLessonId || previewOnly || savingNote) return;
    const trimmed = noteText.trim();
    if (!trimmed) {
      setNoteError('Write a note before saving.');
      return;
    }
    const timestampSeconds = parseTimestampToSeconds(noteTimeInput);
    setSavingNote(true);
    setNoteError('');
    try {
      const res = await api.addLessonNote(
        id,
        activeLessonId,
        { text: trimmed, timestampSeconds },
        { token: auth.token }
      );
      updateNotesForActiveLesson(res.notes || [], activeLessonId);
      setNoteText('');
      setNoteTimeInput('');
    } catch (err) {
      setNoteError(err.message || 'Could not save note.');
    } finally {
      setSavingNote(false);
    }
  }

  function startEditNote(note) {
    setEditingNoteId(String(note._id));
    setEditNoteText(note.text || '');
    setEditNoteTimeInput(note.timestampSeconds > 0 ? formatTimestamp(note.timestampSeconds) : '');
    setNoteError('');
  }

  async function handleSaveEditNote(noteId) {
    if (!activeLessonId || savingNote) return;
    const trimmed = editNoteText.trim();
    if (!trimmed) {
      setNoteError('Note text cannot be empty.');
      return;
    }
    setSavingNote(true);
    setNoteError('');
    try {
      const res = await api.updateLessonNote(
        id,
        activeLessonId,
        noteId,
        { text: trimmed, timestampSeconds: parseTimestampToSeconds(editNoteTimeInput) },
        { token: auth.token }
      );
      updateNotesForActiveLesson(res.notes || [], activeLessonId);
      setEditingNoteId('');
      setEditNoteText('');
      setEditNoteTimeInput('');
    } catch (err) {
      setNoteError(err.message || 'Could not update note.');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleDeleteNote(noteId) {
    if (!activeLessonId || savingNote) return;
    setSavingNote(true);
    setNoteError('');
    try {
      const res = await api.deleteLessonNote(id, activeLessonId, noteId, { token: auth.token });
      updateNotesForActiveLesson(res.notes || [], activeLessonId);
      if (editingNoteId === noteId) {
        setEditingNoteId('');
      }
    } catch (err) {
      setNoteError(err.message || 'Could not delete note.');
    } finally {
      setSavingNote(false);
    }
  }

  function handleSeekToTimestamp(seconds) {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, Number(seconds) || 0);
    videoRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    videoRef.current.play?.().catch(() => {});
  }

  const progressPercent = learning?.progressPercent ?? 0;
  const completedCount = learning?.completedCount ?? 0;
  const totalLessons = learning?.totalLessons ?? flatLessons.length;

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
          <div className="flex flex-wrap items-center gap-2.5">
            {!previewOnly && learning?.certificate && (
              <Link
                to={`/verify/${learning.certificate.certificateCode}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-success/20 text-success dark:text-emerald-300 font-label text-label-sm uppercase tracking-wide hover:opacity-90"
              >
                <Award className="w-3.5 h-3.5" aria-hidden="true" />
                <span>View Certificate</span>
              </Link>
            )}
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
          </div>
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
                  <strong>Enrollment required for protected lessons:</strong> You are currently
                  viewing free preview lessons returned by the server. Complete enrollment to unlock
                  the remaining lessons, progress tracking, notes, and final assessment.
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

          {/* Enrolled Course Progress Bar & Assessment Gate */}
          {!previewOnly && (
            <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex-1 min-w-[220px] space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                    Course Progress
                  </span>
                  <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {completedCount}/{totalLessons} lessons · {progressPercent}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={progressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="w-full h-2.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                {learningError && (
                  <p className="text-xs text-error" role="alert">
                    {learningError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {learning?.certificate ? (
                  <Link
                    to={`/verify/${learning.certificate.certificateCode}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-emerald-600 text-white font-label text-label-md hover:bg-emerald-700"
                  >
                    <Award className="w-4 h-4" aria-hidden="true" />
                    <span>Certificate ({learning.certificate.scorePercent}%)</span>
                  </Link>
                ) : null}

                {learning?.assessment ? (
                  <Link
                    to={`/courses/${id}/assessment`}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md transition ${
                      progressPercent === 100
                        ? 'bg-teal-600 text-white hover:bg-teal-700'
                        : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent'
                    }`}
                  >
                    <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {learning.certificate
                        ? 'Review / Retake Quiz'
                        : progressPercent === 100
                          ? 'Take Final Assessment'
                          : 'Assessment (Finish 100%)'}
                    </span>
                  </Link>
                ) : (
                  <span className="text-xs font-label text-light-on-surface-variant dark:text-dark-on-surface-variant px-2">
                    No final quiz published yet
                  </span>
                )}
              </div>
            </section>
          )}

          {flatLessons.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
              <Lock className="w-8 h-8 text-warning opacity-80" aria-hidden="true" />
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                No preview lessons unlocked
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                This course does not contain free preview lessons. Active learner enrollment is
                required before accessing its lessons.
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
                        const lessonIdStr = lesson._id ? String(lesson._id) : '';
                        const isDone = !previewOnly && lessonIdStr && completedSet.has(lessonIdStr);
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
                              {isDone ? (
                                <CheckCircle2
                                  className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                  aria-label="Completed"
                                />
                              ) : lesson.type === 'video' ? (
                                <PlayCircle
                                  className="w-4 h-4 shrink-0 text-coral-accent"
                                  aria-hidden="true"
                                />
                              ) : lesson.type === 'attachments' ? (
                                <Paperclip
                                  className="w-4 h-4 shrink-0 text-coral-accent"
                                  aria-hidden="true"
                                />
                              ) : (
                                <FileText
                                  className="w-4 h-4 shrink-0 text-coral-accent"
                                  aria-hidden="true"
                                />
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

              {/* Main Lesson Content Stage + Private Notes */}
              <div className="lg:col-span-8 flex flex-col gap-5">
                <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5">
                  {activeEntry && (
                    <>
                      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
                        <div className="flex flex-col gap-1 min-w-[200px]">
                          <span className="font-label text-label-sm uppercase tracking-wider text-coral-accent dark:text-dark-primary">
                            {activeEntry.sectionTitle}
                          </span>
                          <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                            {activeEntry.lesson.title}
                          </h2>
                          <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant uppercase">
                            {activeEntry.lesson.type} · {activeEntry.lesson.durationMinutes || 0} min
                          </span>
                        </div>

                        {!previewOnly && activeLessonId && (
                          <button
                            type="button"
                            disabled={togglingLessonId === activeLessonId}
                            onClick={() => handleToggleComplete(activeLessonId, !activeCompleted)}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-md transition shrink-0 disabled:opacity-60 ${
                              activeCompleted
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'border border-teal-600 text-teal-700 dark:text-teal-300 dark:border-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                            }`}
                          >
                            {activeCompleted ? (
                              <>
                                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                <span>Completed</span>
                              </>
                            ) : (
                              <>
                                <Circle className="w-4 h-4" aria-hidden="true" />
                                <span>
                                  {togglingLessonId === activeLessonId
                                    ? 'Saving...'
                                    : 'Mark Complete'}
                                </span>
                              </>
                            )}
                          </button>
                        )}
                      </header>

                      {activeEntry.lesson.type === 'video' && (
                        <div className="flex flex-col gap-3">
                          {isValidHttpUrl(activeEntry.lesson.videoUrl) ? (
                            <>
                              {isDirectVideoFile && (
                                <video
                                  ref={videoRef}
                                  controls
                                  src={activeEntry.lesson.videoUrl}
                                  onLoadedMetadata={handleVideoMetadataLoaded}
                                  onTimeUpdate={() => persistVideoPosition(false)}
                                  onPause={() => persistVideoPosition(true)}
                                  className="w-full rounded border border-light-outline-variant bg-black max-h-96"
                                />
                              )}
                              <div className="flex flex-wrap items-center gap-3">
                                <a
                                  href={activeEntry.lesson.videoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 self-start px-4 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                                >
                                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                  <span>Open Video Resource</span>
                                </a>
                                {!previewOnly &&
                                  isDirectVideoFile &&
                                  activeProgress?.lastPositionSeconds > 0 && (
                                    <span className="inline-flex items-center gap-1 text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>
                                        Saved position:{' '}
                                        {formatTimestamp(activeProgress.lastPositionSeconds)}
                                      </span>
                                    </span>
                                  )}
                              </div>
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
                    </>
                  )}
                </section>

                {/* Private Timestamped Lesson Notes (Enrolled Learners Only) */}
                {!previewOnly && activeLessonId && (
                  <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <StickyNote className="w-5 h-5 text-coral-accent" aria-hidden="true" />
                        <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          Private Lesson Notes ({activeNotes.length})
                        </h3>
                      </div>
                      <span className="text-xs font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Visible only to you
                      </span>
                    </div>

                    {noteError && (
                      <p role="alert" className="text-xs text-error">
                        {noteError}
                      </p>
                    )}

                    <form onSubmit={handleAddNote} className="flex flex-col gap-3">
                      <textarea
                        rows={2}
                        value={noteText}
                        onChange={(e) => setNoteText(e.target.value)}
                        placeholder="Jot down key takeaways from this lesson..."
                        maxLength={5000}
                        className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={noteTimeInput}
                            onChange={(e) => setNoteTimeInput(e.target.value)}
                            placeholder="Timestamp (e.g. 01:45)"
                            className="w-40 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 px-2.5 py-1.5 font-mono text-xs text-light-on-surface dark:text-dark-on-surface"
                          />
                          {isDirectVideoFile && (
                            <button
                              type="button"
                              onClick={() =>
                                setNoteTimeInput(
                                  formatTimestamp(videoRef.current?.currentTime || 0)
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent"
                            >
                              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Use Video Time</span>
                            </button>
                          )}
                        </div>
                        <button
                          type="submit"
                          disabled={savingNote}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-teal-600 text-white font-label text-label-sm hover:bg-teal-700 disabled:opacity-60"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{savingNote ? 'Saving...' : 'Save Note'}</span>
                        </button>
                      </div>
                    </form>

                    {activeNotes.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        No notes saved for this lesson yet.
                      </p>
                    ) : (
                      <ul className="flex flex-col gap-2.5">
                        {activeNotes.map((note) => {
                          const isEditing = editingNoteId === String(note._id);
                          return (
                            <li
                              key={note._id}
                              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/30 p-3 flex flex-col gap-2"
                            >
                              {isEditing ? (
                                <div className="flex flex-col gap-2">
                                  <textarea
                                    rows={2}
                                    value={editNoteText}
                                    onChange={(e) => setEditNoteText(e.target.value)}
                                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-slate-900 px-2.5 py-1.5 font-body text-body-sm"
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <input
                                      type="text"
                                      value={editNoteTimeInput}
                                      onChange={(e) => setEditNoteTimeInput(e.target.value)}
                                      placeholder="Timestamp (mm:ss)"
                                      className="w-36 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-slate-900 px-2 py-1 font-mono text-xs"
                                    />
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={savingNote}
                                        onClick={() => handleSaveEditNote(String(note._id))}
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded bg-teal-600 text-white text-xs font-label"
                                      >
                                        <Save className="w-3 h-3" aria-hidden="true" />
                                        <span>Save</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingNoteId('')}
                                        className="inline-flex items-center gap-1 px-3 py-1 rounded border border-light-outline-variant text-xs font-label"
                                      >
                                        <X className="w-3 h-3" aria-hidden="true" />
                                        <span>Cancel</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-start justify-between gap-3">
                                  <div className="space-y-1 min-w-0 flex-1">
                                    {note.timestampSeconds > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          isDirectVideoFile &&
                                          handleSeekToTimestamp(note.timestampSeconds)
                                        }
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] bg-teal-500/15 text-teal-700 dark:text-teal-300 ${
                                          isDirectVideoFile ? 'hover:underline cursor-pointer' : 'cursor-default'
                                        }`}
                                      >
                                        <Clock className="w-3 h-3" aria-hidden="true" />
                                        <span>{formatTimestamp(note.timestampSeconds)}</span>
                                      </button>
                                    )}
                                    <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap break-words">
                                      {note.text}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      aria-label="Edit note"
                                      onClick={() => startEditNote(note)}
                                      className="p-1.5 rounded hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high text-light-on-surface-variant"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Delete note"
                                      disabled={savingNote}
                                      onClick={() => handleDeleteNote(String(note._id))}
                                      className="p-1.5 rounded hover:bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </main>
  );
}