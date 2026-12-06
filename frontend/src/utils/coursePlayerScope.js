export const EMPTY_SCOPED_PLAYER_STATE = Object.freeze({
  scopeKey: '',
  course: null,
  previewOnly: true,
  activeLessonKey: '',
});

/**
 * Builds a deterministic scope key binding course player state to both
 * the requested course ID and the active authenticated learner session.
 */
export function buildPlayerScopeKey({ courseId, userId, token, role }) {
  if (!courseId || !token || role !== 'learner') {
    return '';
  }
  return `${courseId}:${userId || ''}:${role}:${token}`;
}

/**
 * Returns course player data only when it belongs to the active scopeKey;
 * otherwise returns clean empty state immediately while the next fetch loads.
 */
export function getScopedPlayerView(loadedState, currentScopeKey) {
  if (!currentScopeKey || !loadedState || loadedState.scopeKey !== currentScopeKey) {
    return {
      course: null,
      previewOnly: true,
      activeLessonKey: '',
    };
  }
  return {
    course: loadedState.course || null,
    previewOnly: Boolean(loadedState.previewOnly),
    activeLessonKey: loadedState.activeLessonKey || '',
  };
}

export function pickInitialLessonKey(course) {
  const firstSec = course?.sections?.[0];
  const firstLesson = firstSec?.lessons?.[0];
  if (firstSec && firstLesson) {
    return `${firstSec._id || 0}:${firstLesson._id || 0}`;
  }
  return '';
}

/**
 * Fetches learner course content and discards delayed responses if aborted
 * or if the active session/course scope changed while the request was in flight.
 */
export async function fetchScopedCourseContent({
  courseId,
  token,
  scopeKey,
  signal,
  isCurrent,
  fetcher,
}) {
  const res = await fetcher(courseId, { signal, token });
  if (signal?.aborted || (typeof isCurrent === 'function' && !isCurrent(scopeKey))) {
    return { stale: true };
  }
  const loadedCourse = res?.course || null;
  return {
    stale: false,
    state: {
      scopeKey,
      course: loadedCourse,
      previewOnly: Boolean(res?.previewOnly),
      activeLessonKey: pickInitialLessonKey(loadedCourse),
    },
  };
}
