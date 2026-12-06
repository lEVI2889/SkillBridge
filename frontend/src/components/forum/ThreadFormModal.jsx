import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  buildThreadEditPayload,
  getCourseCatalogStatus,
  getForumCourseDisplay,
} from '../../utils/forumCourseHelpers';

export function ThreadFormModal({
  isOpen,
  mode = 'create',
  initialThread = null,
  skills = [],
  courses = [],
  metaLoading = false,
  metaError = '',
  submitting = false,
  error = '',
  onClose,
  onSubmit,
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('general');
  const [courseId, setCourseId] = useState('');
  const [editNextCourseId, setEditNextCourseId] = useState('');
  const [skillId, setSkillId] = useState('');
  const [skillTags, setSkillTags] = useState([]);
  const [validationError, setValidationError] = useState('');

  const catalogStatus = getCourseCatalogStatus({
    loading: metaLoading,
    error: metaError,
    courses,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit' && initialThread) {
      setTitle(initialThread.title || '');
      setBody(initialThread.body || '');
      setCategory(initialThread.category || 'general');
      setCourseId(initialThread.courseId || '');
      setEditNextCourseId('');
      setSkillId(initialThread.skillId || '');
      setSkillTags(Array.isArray(initialThread.skillTags) ? initialThread.skillTags : []);
    } else {
      setTitle('');
      setBody('');
      setCategory('general');
      setCourseId(courses[0]?._id || '');
      setEditNextCourseId('');
      setSkillId(skills[0]?._id || '');
      setSkillTags([]);
    }
    setValidationError('');
  }, [isOpen, mode, initialThread, courses, skills]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  function toggleTag(id) {
    setSkillTags((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 6 ? [...prev, id] : prev
    );
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 180) {
      setValidationError('Title must be between 3 and 180 characters.');
      return;
    }
    if (trimmedBody.length < 5) {
      setValidationError('Details must be at least 5 characters.');
      return;
    }
    if (mode === 'create' && category === 'course') {
      if (catalogStatus === 'error') {
        setValidationError('Cannot publish a Course Q&A thread while the course catalog failed to load.');
        return;
      }
      if (catalogStatus === 'empty' || !courseId) {
        setValidationError('An approved published course is required for a Course Q&A thread.');
        return;
      }
    }
    if (mode === 'create' && category === 'skill' && !skillId) {
      setValidationError('Please choose a skill from the catalog for a Skill Q&A thread.');
      return;
    }

    setValidationError('');
    if (mode === 'edit') {
      onSubmit(
        buildThreadEditPayload({
          title: trimmedTitle,
          body: trimmedBody,
          skillTags,
          category,
          currentCourseId: initialThread?.courseId,
          nextCourseId: editNextCourseId,
        })
      );
      return;
    }

    onSubmit({
      title: trimmedTitle,
      body: trimmedBody,
      category,
      courseId: category === 'course' ? courseId : null,
      skillId: category === 'skill' ? skillId : null,
      skillTags,
    });
  }

  const existingCourseDisplay = getForumCourseDisplay(initialThread?.course);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="thread-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-midnight-navy/75 backdrop-blur-xs"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
              Community Discussion
            </span>
            <h2
              id="thread-modal-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              {mode === 'edit' ? 'Edit Thread' : 'Start a New Thread'}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close thread dialog"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {(validationError || error) && (
          <div
            role="alert"
            className="rounded border border-error/50 bg-light-error-container text-light-on-error-container px-3.5 py-2.5 text-body-sm"
          >
            {validationError || error}
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="thread-title-input"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Title <span className="text-coral-accent">*</span>
            </label>
            <input
              id="thread-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              placeholder="e.g., How should I showcase Node.js projects for Dhaka internships?"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
            />
          </div>

          {mode === 'create' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="thread-category-select"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Category
                </label>
                <select
                  id="thread-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                >
                  <option value="general">General Discussion</option>
                  <option value="skill">Skill Q&amp;A</option>
                  <option value="course">Course Q&amp;A</option>
                </select>
              </div>

              {category === 'course' && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="thread-course-select"
                    className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    Published Course <span className="text-coral-accent">*</span>
                  </label>

                  {catalogStatus === 'error' ? (
                    <p
                      role="alert"
                      className="rounded border border-error/50 bg-light-error-container px-3 py-2 text-body-sm text-light-on-error-container"
                    >
                      Could not load published courses ({metaError}). Close this modal and retry.
                    </p>
                  ) : catalogStatus === 'loading' ? (
                    <p className="rounded border border-light-outline-variant px-3 py-2 text-body-sm text-light-on-surface-variant">
                      Loading published courses...
                    </p>
                  ) : catalogStatus === 'empty' ? (
                    <p
                      role="status"
                      className="rounded border border-warning/40 bg-warning/10 px-3 py-2 text-body-sm text-light-on-surface dark:text-dark-on-surface"
                    >
                      No published courses are available yet. Select General or Skill Q&amp;A, or try again after a course is approved.
                    </p>
                  ) : (
                    <select
                      id="thread-course-select"
                      value={courseId}
                      onChange={(e) => setCourseId(e.target.value)}
                      className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                    >
                      {courses.map((course) => (
                        <option key={course._id} value={course._id}>
                          {course.title}
                          {course.level ? ` (${course.level})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {category === 'skill' && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="thread-skill-select"
                    className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    Primary Skill <span className="text-coral-accent">*</span>
                  </label>
                  <select
                    id="thread-skill-select"
                    value={skillId}
                    onChange={(e) => setSkillId(e.target.value)}
                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                  >
                    {skills.map((skill) => (
                      <option key={skill._id} value={skill._id}>
                        {skill.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <div>
                Category:{' '}
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  {category === 'course'
                    ? 'Course Q&A'
                    : category === 'skill'
                    ? 'Skill Q&A'
                    : 'General'}
                </strong>
                {existingCourseDisplay && (
                  <span> · {existingCourseDisplay.label}</span>
                )}
              </div>

              {category === 'course' && courses.length > 0 && (
                <div className="flex flex-col gap-1 pt-1">
                  <label
                    htmlFor="thread-edit-course-select"
                    className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                  >
                    Optional: reassign to an active published course (leave unchanged to keep existing link)
                  </label>
                  <select
                    id="thread-edit-course-select"
                    value={editNextCourseId}
                    onChange={(e) => setEditNextCourseId(e.target.value)}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 font-body text-body-sm"
                  >
                    <option value="">
                      Keep current course ({initialThread?.course?.title || 'existing link'})
                    </option>
                    {courses.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="thread-body-input"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Details <span className="text-coral-accent">*</span>
            </label>
            <textarea
              id="thread-body-input"
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Share context, what you have tried, or your question for peers and instructors..."
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
            />
          </div>

          {skills.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Skill Tags (up to 6 from shared SkillBridge catalog)
              </span>
              <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40">
                {skills.map((skill) => {
                  const selected = skillTags.includes(skill._id);
                  return (
                    <button
                      key={skill._id}
                      type="button"
                      onClick={() => toggleTag(skill._id)}
                      aria-pressed={selected}
                      className={`px-2.5 py-1 rounded-full font-label text-label-sm transition-colors ${
                        selected
                          ? 'bg-light-secondary text-light-on-secondary'
                          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60'
                      }`}
                    >
                      {skill.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                (mode === 'create' && category === 'course' && catalogStatus !== 'ready')
              }
              className="px-5 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Publish Thread'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
