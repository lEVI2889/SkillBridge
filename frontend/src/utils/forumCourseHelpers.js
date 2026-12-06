export function getForumCategoryLabel(thread) {
  if (thread?.category === 'course') return 'Course Q&A';
  if (thread?.category === 'skill') return 'Skill Q&A';
  return 'General';
}

export function getForumCourseDisplay(course) {
  if (!course) return null;
  if (course.isDemo) {
    return {
      isLinkable: false,
      label: `${course.code ? `${course.code} · ` : ''}${course.title || 'Demo Course'} (Legacy Demo)`,
    };
  }
  if (course.isAvailable) {
    return {
      isLinkable: true,
      to: `/courses/${course._id}`,
      label: course.title || 'Published Course',
    };
  }
  const statusTag = course.unavailableReason || course.status || 'unavailable';
  return {
    isLinkable: false,
    label: `${course.title || 'Course'} (Unavailable: ${statusTag})`,
  };
}

/**
 * Distinguishes database/network metadata errors from a healthy empty published-course catalog.
 */
export function getCourseCatalogStatus({ loading = false, error = '', courses = [] }) {
  if (loading) return 'loading';
  if (error) return 'error';
  if (!Array.isArray(courses) || courses.length === 0) return 'empty';
  return 'ready';
}

export function buildThreadEditPayload({ title, body, skillTags, category, currentCourseId, nextCourseId }) {
  const payload = {
    title: String(title || '').trim(),
    body: String(body || '').trim(),
    skillTags: Array.isArray(skillTags) ? skillTags : [],
  };
  if (
    category === 'course' &&
    nextCourseId &&
    String(nextCourseId) !== String(currentCourseId || '')
  ) {
    payload.courseId = String(nextCourseId);
  }
  return payload;
}
