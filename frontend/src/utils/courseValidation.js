export const COURSE_LEVELS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'all-levels', label: 'All Levels' },
];

export const COURSE_STATUS_META = {
  draft: {
    label: 'Draft',
    badgeClass:
      'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant',
  },
  pending: {
    label: 'Pending Approval',
    badgeClass: 'bg-warning/20 text-warning dark:text-amber-300',
  },
  approved: {
    label: 'Published',
    badgeClass: 'bg-success/20 text-success dark:text-emerald-300',
  },
  rejected: {
    label: 'Needs Changes',
    badgeClass: 'bg-light-error-container text-light-on-error-container',
  },
  archived: {
    label: 'Archived',
    badgeClass:
      'bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-on-surface-variant dark:text-dark-on-surface-variant',
  },
};

export function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatBdtPrice(price, isFree) {
  if (isFree || Number(price) === 0) return 'Free';
  const num = Number(price || 0);
  if (!Number.isFinite(num)) return 'BDT 0';
  return `BDT ${num.toLocaleString('en-BD', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function validateCourseForm(form, submitForApproval = false) {
  const issues = [];
  const title = String(form?.title || '').trim();
  const description = String(form?.description || '').trim();
  const skills = Array.isArray(form?.skills) ? form.skills : [];
  const sections = Array.isArray(form?.sections) ? form.sections : [];

  if (title.length < 3 || title.length > 180) {
    issues.push('Course title must be between 3 and 180 characters.');
  }
  if (description.length < 20 || description.length > 10000) {
    issues.push('Course description must be between 20 and 10000 characters.');
  }
  if (!['beginner', 'intermediate', 'advanced', 'all-levels'].includes(form?.level)) {
    issues.push('Choose a valid course level.');
  }
  if (skills.length === 0) {
    issues.push('Select at least one skill taught by this course.');
  }
  if (form?.thumbnailUrl && String(form.thumbnailUrl).trim() && !isValidHttpUrl(form.thumbnailUrl)) {
    issues.push('Thumbnail URL must start with http:// or https://.');
  }
  if (!form?.isFree) {
    const numPrice = Number(form?.price);
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      issues.push('Paid courses require a BDT price greater than 0.');
    } else if (Math.abs(numPrice * 100 - Math.round(numPrice * 100)) > 1e-8) {
      issues.push('Course price must have at most two decimal places.');
    }
  }

  sections.forEach((section, sIdx) => {
    const lessons = Array.isArray(section?.lessons) ? section.lessons : [];
    lessons.forEach((lesson, lIdx) => {
      const loc = `Section ${sIdx + 1}, lesson ${lIdx + 1}`;
      if (lesson?.videoUrl && String(lesson.videoUrl).trim() && !isValidHttpUrl(lesson.videoUrl)) {
        issues.push(`${loc} video URL must use http:// or https://.`);
      }
      const attachments = Array.isArray(lesson?.attachments) ? lesson.attachments : [];
      attachments.forEach((att, aIdx) => {
        if (att?.url && String(att.url).trim() && !isValidHttpUrl(att.url)) {
          issues.push(`${loc}, attachment ${aIdx + 1} URL must use http:// or https://.`);
        }
      });
    });
  });

  if (submitForApproval) {
    if (sections.length === 0) {
      issues.push('Add at least one section before submitting for approval.');
    }
    sections.forEach((section, sIdx) => {
      const loc = `Section ${sIdx + 1}`;
      if (!String(section?.title || '').trim()) {
        issues.push(`${loc} needs a title.`);
      }
      const lessons = Array.isArray(section?.lessons) ? section.lessons : [];
      if (lessons.length === 0) {
        issues.push(`${loc} needs at least one lesson.`);
      }
      lessons.forEach((lesson, lIdx) => {
        const lLoc = `${loc}, lesson ${lIdx + 1}`;
        if (!String(lesson?.title || '').trim()) {
          issues.push(`${lLoc} needs a title.`);
        }
        if (lesson?.type === 'video' && !isValidHttpUrl(lesson.videoUrl)) {
          issues.push(`${lLoc} needs a valid http:// or https:// video URL.`);
        } else if (lesson?.type === 'text' && !String(lesson.textContent || '').trim()) {
          issues.push(`${lLoc} needs lesson text content.`);
        } else if (lesson?.type === 'attachments') {
          const attachments = Array.isArray(lesson.attachments) ? lesson.attachments : [];
          if (
            attachments.length === 0 ||
            attachments.some((a) => !String(a?.name || '').trim() || !isValidHttpUrl(a?.url))
          ) {
            issues.push(`${lLoc} needs at least one attachment with a name and valid http(s) URL.`);
          }
        }
      });
    });
  }

  return issues;
}
