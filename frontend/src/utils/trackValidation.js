import { COURSE_STATUS_META, isValidHttpUrl } from './courseValidation.js';

export const EMPTY_TRACK_LIST_STATE = Object.freeze({
  scopeKey: '',
  tracks: [],
  courses: [],
});

export function buildInstructorScopeKey({ userId, token, role }) {
  if (!token || role !== 'instructor' || !userId) {
    return '';
  }
  return `${userId}:${role}:${token}`;
}

export function getScopedTrackListState(loadedState, currentScopeKey) {
  if (!currentScopeKey || !loadedState || loadedState.scopeKey !== currentScopeKey) {
    return { tracks: [], courses: [] };
  }
  return {
    tracks: Array.isArray(loadedState.tracks) ? loadedState.tracks : [],
    courses: Array.isArray(loadedState.courses) ? loadedState.courses : [],
  };
}

export function addTrackCourse(selectedIds = [], courseId) {
  const id = String(courseId || '').trim();
  if (!id || selectedIds.includes(id)) return selectedIds;
  return [...selectedIds, id];
}

export function removeTrackCourse(selectedIds = [], courseId) {
  const id = String(courseId || '').trim();
  return selectedIds.filter((item) => item !== id);
}

export function moveTrackCourse(selectedIds = [], index, direction) {
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (
    index < 0 ||
    index >= selectedIds.length ||
    targetIndex < 0 ||
    targetIndex >= selectedIds.length
  ) {
    return selectedIds;
  }
  const next = [...selectedIds];
  [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
  return next;
}

export function validateTrackForm(form) {
  const issues = [];
  const title = String(form?.title || '').trim();
  const description = String(form?.description || '').trim();
  const courses = Array.isArray(form?.courses) ? form.courses.map((c) => String(c || '').trim()).filter(Boolean) : [];

  if (title.length < 3 || title.length > 180) {
    issues.push('Track title must be between 3 and 180 characters.');
  }
  if (description.length < 20 || description.length > 10000) {
    issues.push('Track description must be between 20 and 10000 characters.');
  }
  if (courses.length === 0) {
    issues.push('Select at least one of your courses for this career track.');
  }
  if (new Set(courses).size !== courses.length) {
    issues.push('A career track cannot contain duplicate courses.');
  }
  if (form?.thumbnailUrl && String(form.thumbnailUrl).trim() && !isValidHttpUrl(form.thumbnailUrl)) {
    issues.push('Thumbnail URL must start with http:// or https://.');
  }
  if (!form?.isFree) {
    const numPrice = Number(form?.price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      issues.push('Paid tracks require a BDT price greater than 0.');
    } else if (Math.abs(numPrice * 100 - Math.round(numPrice * 100)) > 1e-8) {
      issues.push('Track price must have at most two decimal places.');
    }
  }
  return issues;
}

/**
 * Computes human-readable reasons why a career track cannot currently publish.
 * Returns { eligible: boolean, reasons: string[] }.
 */
export function getTrackPublishBlockers(track) {
  const reasons = [];
  if (!track) {
    return { eligible: false, reasons: ['Track data is unavailable.'] };
  }

  if (track.status === 'archived') {
    reasons.push('Archived tracks cannot be published.');
  } else if (track.status === 'approved') {
    reasons.push('This track is already published.');
  } else if (track.status === 'pending') {
    reasons.push('Tracks awaiting review cannot be published directly.');
  }

  const courses = Array.isArray(track.courses) ? track.courses : [];
  if (courses.length === 0) {
    reasons.push('Add at least one of your approved courses before publishing.');
  } else {
    courses.forEach((course, idx) => {
      if (!course || typeof course !== 'object') {
        reasons.push(`Course #${idx + 1} details could not be verified.`);
        return;
      }
      if (course.status !== 'approved') {
        const statusLabel = COURSE_STATUS_META[course.status]?.label || course.status || 'Unapproved';
        reasons.push(
          `"${course.title || `Course #${idx + 1}`}" is ${statusLabel} — admin approval is required before publishing.`
        );
      }
    });
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}
