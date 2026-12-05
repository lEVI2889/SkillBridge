import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Info,
  Plus,
  Send,
  Save,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import SkillSelector from '../SkillSelector';
import ThumbnailUpload from './ThumbnailUpload';
import { COURSE_LEVELS, validateCourseForm } from '../../utils/courseValidation';

const EMPTY_COURSE = {
  title: '',
  description: '',
  level: 'beginner',
  skills: [],
  thumbnailUrl: '',
  price: 0,
  isFree: true,
  sections: [],
};

function normalizeInitialCourse(course) {
  if (!course) return EMPTY_COURSE;
  return {
    title: course.title || '',
    description: course.description || '',
    level: course.level || 'beginner',
    skills: (course.skills || []).map((s) => String(s._id || s)),
    thumbnailUrl: course.thumbnailUrl || '',
    price: course.isFree ? 0 : Number(course.price ?? 0),
    isFree: Boolean(course.isFree),
    sections: (course.sections || []).map((section, sIdx) => ({
      title: section.title || '',
      order: Number.isFinite(section.order) ? section.order : sIdx,
      lessons: (section.lessons || []).map((lesson, lIdx) => ({
        title: lesson.title || '',
        type: lesson.type || 'video',
        videoUrl: lesson.videoUrl || '',
        textContent: lesson.textContent || '',
        attachments: (lesson.attachments || []).map((att) => ({
          name: att.name || '',
          url: att.url || '',
        })),
        durationMinutes: Number(lesson.durationMinutes || 0),
        order: Number.isFinite(lesson.order) ? lesson.order : lIdx,
        isPreview: Boolean(lesson.isPreview),
      })),
    })),
  };
}

export default function CourseEditorForm({
  initialCourse = null,
  token = '',
  submitting = false,
  serverError = '',
  onCancel,
  onSave,
}) {
  const [form, setForm] = useState(() => normalizeInitialCourse(initialCourse));
  const [skills, setSkills] = useState([]);
  const [skillsError, setSkillsError] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setForm(normalizeInitialCourse(initialCourse));
    setValidationError('');
  }, [initialCourse]);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getSkills('')
      .then((res) => setSkills(Array.isArray(res.skills) ? res.skills : []))
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setSkillsError(err.message || 'Could not load skills catalog.');
        }
      });
    return () => controller.abort();
  }, []);

  function setField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function addSection() {
    setForm((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        { title: '', order: prev.sections.length, lessons: [] },
      ],
    }));
  }

  function updateSection(sIdx, patch) {
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, i) => (i === sIdx ? { ...sec, ...patch } : sec)),
    }));
  }

  function moveSection(sIdx, direction) {
    const target = sIdx + direction;
    if (target < 0 || target >= form.sections.length) return;
    setForm((prev) => {
      const next = [...prev.sections];
      [next[sIdx], next[target]] = [next[target], next[sIdx]];
      return { ...prev, sections: next };
    });
  }

  function removeSection(sIdx) {
    setForm((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== sIdx),
    }));
  }

  function addLesson(sIdx) {
    const currentLessons = form.sections[sIdx]?.lessons || [];
    updateSection(sIdx, {
      lessons: [
        ...currentLessons,
        {
          title: '',
          type: 'video',
          videoUrl: '',
          textContent: '',
          attachments: [],
          durationMinutes: 0,
          order: currentLessons.length,
          isPreview: false,
        },
      ],
    });
  }

  function updateLesson(sIdx, lIdx, patch) {
    const nextLessons = (form.sections[sIdx]?.lessons || []).map((lesson, i) =>
      i === lIdx ? { ...lesson, ...patch } : lesson
    );
    updateSection(sIdx, { lessons: nextLessons });
  }

  function moveLesson(sIdx, lIdx, direction) {
    const current = [...(form.sections[sIdx]?.lessons || [])];
    const target = lIdx + direction;
    if (target < 0 || target >= current.length) return;
    [current[lIdx], current[target]] = [current[target], current[lIdx]];
    updateSection(sIdx, { lessons: current });
  }

  function removeLesson(sIdx, lIdx) {
    updateSection(sIdx, {
      lessons: (form.sections[sIdx]?.lessons || []).filter((_, i) => i !== lIdx),
    });
  }

  function addAttachment(sIdx, lIdx) {
    const currentAtts = form.sections[sIdx]?.lessons?.[lIdx]?.attachments || [];
    updateLesson(sIdx, lIdx, {
      attachments: [...currentAtts, { name: '', url: '' }],
    });
  }

  function updateAttachment(sIdx, lIdx, aIdx, patch) {
    const currentAtts = form.sections[sIdx]?.lessons?.[lIdx]?.attachments || [];
    updateLesson(sIdx, lIdx, {
      attachments: currentAtts.map((att, i) => (i === aIdx ? { ...att, ...patch } : att)),
    });
  }

  function removeAttachment(sIdx, lIdx, aIdx) {
    const currentAtts = form.sections[sIdx]?.lessons?.[lIdx]?.attachments || [];
    updateLesson(sIdx, lIdx, {
      attachments: currentAtts.filter((_, i) => i !== aIdx),
    });
  }

  function handleSave(submitForApproval) {
    const issues = validateCourseForm(form, submitForApproval);
    if (issues.length > 0) {
      setValidationError(issues.join(' '));
      return;
    }
    setValidationError('');

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      level: form.level,
      skills: form.skills,
      thumbnailUrl: form.thumbnailUrl ? form.thumbnailUrl.trim() : '',
      price: form.isFree ? 0 : Number(form.price),
      isFree: Boolean(form.isFree),
      submitForApproval: Boolean(submitForApproval),
      sections: form.sections.map((section, sIdx) => ({
        title: String(section.title || '').trim(),
        order: sIdx,
        lessons: (section.lessons || []).map((lesson, lIdx) => ({
          title: String(lesson.title || '').trim(),
          type: lesson.type,
          videoUrl: String(lesson.videoUrl || '').trim(),
          textContent: String(lesson.textContent || ''),
          attachments: (lesson.attachments || []).map((att) => ({
            name: String(att.name || '').trim(),
            url: String(att.url || '').trim(),
          })),
          durationMinutes: Math.max(0, Number(lesson.durationMinutes || 0)),
          order: lIdx,
          isPreview: Boolean(lesson.isPreview),
        })),
      })),
    };

    onSave(payload);
  }

  const isEditingApproved = initialCourse?.status === 'approved';
  const combinedError = validationError || serverError || skillsError;

  return (
    <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-6">
      {isEditingApproved && (
        <div className="flex items-start gap-2.5 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-body-sm text-light-on-surface dark:text-dark-on-surface">
          <Info className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Editing a published course sends the updated revision to <strong>Pending Approval</strong>. Existing enrolled learners continue accessing the last approved snapshot until an administrator approves your update.
          </span>
        </div>
      )}

      {combinedError && (
        <div
          role="alert"
          className="rounded border border-error/50 bg-light-error-container text-light-on-error-container px-4 py-3 flex items-start gap-2.5 font-body text-body-sm"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{combinedError}</span>
        </div>
      )}

      {/* Basic Details */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 flex flex-col gap-1.5">
          <label
            htmlFor="course-title-input"
            className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Course Title <span className="text-coral-accent">*</span>
          </label>
          <input
            id="course-title-input"
            type="text"
            maxLength={180}
            value={form.title}
            onChange={(e) => setField('title', e.target.value)}
            placeholder="e.g., Full-Stack React & Node.js Engineering"
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="course-level-select"
            className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Difficulty Level <span className="text-coral-accent">*</span>
          </label>
          <select
            id="course-level-select"
            value={form.level}
            onChange={(e) => setField('level', e.target.value)}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
          >
            {COURSE_LEVELS.map((lvl) => (
              <option key={lvl.value} value={lvl.value}>
                {lvl.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="course-description-input"
          className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
        >
          Description (min 20 characters) <span className="text-coral-accent">*</span>
        </label>
        <textarea
          id="course-description-input"
          rows={4}
          maxLength={10000}
          value={form.description}
          onChange={(e) => setField('description', e.target.value)}
          placeholder="Describe what learners will build, prerequisites, and real career outcomes..."
          className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
        />
      </div>

      {/* Pricing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
        <label className="flex items-center gap-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 px-4 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={form.isFree}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                isFree: e.target.checked,
                price: e.target.checked ? 0 : prev.price > 0 ? prev.price : 500,
              }))
            }
            className="w-4 h-4 accent-coral-accent"
          />
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            This course is free (0 BDT)
          </span>
        </label>

        {!form.isFree && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="course-price-input"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Price (BDT) <span className="text-coral-accent">*</span>
            </label>
            <input
              id="course-price-input"
              type="number"
              min="0.01"
              step="0.01"
              value={form.price}
              onChange={(e) => setField('price', e.target.value)}
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3.5 py-2.5 font-mono text-body-md tabular-nums text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
            />
          </div>
        )}
      </div>

      {/* Shared Skill Selector */}
      <SkillSelector
        label="Skills Taught *"
        helperText="Select one or more skills from the shared SkillBridge catalog."
        skills={skills}
        selectedIds={form.skills}
        onChange={(nextIds) => setField('skills', nextIds)}
        testIdPrefix="course-skills"
        variant="required"
      />

      {/* Server-Proxied Thumbnail Upload */}
      <ThumbnailUpload
        value={form.thumbnailUrl}
        token={token}
        onChange={(url) => setField('thumbnailUrl', url)}
      />

      {/* Curriculum Sections & Lessons */}
      <div className="flex flex-col gap-4 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Curriculum Sections &amp; Lessons ({form.sections.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Drafts can preserve unfinished sections. Complete every lesson and mark free previews before submitting for admin approval.
            </p>
          </div>
          <button
            type="button"
            onClick={addSection}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add Section</span>
          </button>
        </div>

        {form.sections.length === 0 ? (
          <div className="rounded-md border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-6 text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No sections added yet. Click <strong>Add Section</strong> to structure your course modules.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {form.sections.map((section, sIdx) => (
              <section
                key={`sec-${sIdx}`}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container-high/30 p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-label-sm text-coral-accent px-2 py-1 rounded bg-coral-accent/10">
                    Section {sIdx + 1}
                  </span>
                  <input
                    type="text"
                    aria-label={`Section ${sIdx + 1} title`}
                    value={section.title}
                    onChange={(e) => updateSection(sIdx, { title: e.target.value })}
                    placeholder="Section title (e.g., Getting Started with Express)"
                    className="flex-1 min-w-[200px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={sIdx === 0}
                      onClick={() => moveSection(sIdx, -1)}
                      aria-label={`Move section ${sIdx + 1} up`}
                      className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant disabled:opacity-40"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === form.sections.length - 1}
                      onClick={() => moveSection(sIdx, 1)}
                      aria-label={`Move section ${sIdx + 1} down`}
                      className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant disabled:opacity-40"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSection(sIdx)}
                      aria-label={`Remove section ${sIdx + 1}`}
                      className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-error hover:border-error/60"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Lessons inside Section */}
                <div className="flex flex-col gap-3 pl-0 sm:pl-3 border-l-0 sm:border-l-2 border-light-outline-variant dark:border-dark-outline-variant">
                  {(section.lessons || []).map((lesson, lIdx) => (
                    <div
                      key={`sec-${sIdx}-les-${lIdx}`}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-3.5 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-label-sm text-light-on-surface-variant">
                          #{lIdx + 1}
                        </span>
                        <input
                          type="text"
                          aria-label={`Section ${sIdx + 1} lesson ${lIdx + 1} title`}
                          value={lesson.title}
                          onChange={(e) => updateLesson(sIdx, lIdx, { title: e.target.value })}
                          placeholder="Lesson title"
                          className="flex-1 min-w-[180px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                        />
                        <select
                          aria-label={`Section ${sIdx + 1} lesson ${lIdx + 1} type`}
                          value={lesson.type}
                          onChange={(e) => updateLesson(sIdx, lIdx, { type: e.target.value })}
                          className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-2.5 py-1.5 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                        >
                          <option value="video">Video</option>
                          <option value="text">Text</option>
                          <option value="attachments">Attachments</option>
                        </select>
                        <button
                          type="button"
                          disabled={lIdx === 0}
                          onClick={() => moveLesson(sIdx, lIdx, -1)}
                          aria-label={`Move lesson ${lIdx + 1} up`}
                          className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant disabled:opacity-40"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={lIdx === (section.lessons || []).length - 1}
                          onClick={() => moveLesson(sIdx, lIdx, 1)}
                          aria-label={`Move lesson ${lIdx + 1} down`}
                          className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant disabled:opacity-40"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLesson(sIdx, lIdx)}
                          aria-label={`Remove lesson ${lIdx + 1}`}
                          className="p-1.5 rounded border border-light-outline-variant text-error hover:border-error/60"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {lesson.type === 'video' && (
                        <input
                          type="url"
                          aria-label={`Section ${sIdx + 1} lesson ${lIdx + 1} video URL`}
                          value={lesson.videoUrl || ''}
                          onChange={(e) => updateLesson(sIdx, lIdx, { videoUrl: e.target.value })}
                          placeholder="https://... video URL"
                          className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                        />
                      )}

                      {lesson.type === 'text' && (
                        <textarea
                          rows={3}
                          aria-label={`Section ${sIdx + 1} lesson ${lIdx + 1} text content`}
                          value={lesson.textContent || ''}
                          onChange={(e) =>
                            updateLesson(sIdx, lIdx, { textContent: e.target.value })
                          }
                          placeholder="Write lesson reading material or walkthrough notes..."
                          className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                        />
                      )}

                      {lesson.type === 'attachments' && (
                        <div className="flex flex-col gap-2">
                          {(lesson.attachments || []).map((att, aIdx) => (
                            <div key={`att-${aIdx}`} className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                placeholder="Resource title"
                                value={att.name}
                                onChange={(e) =>
                                  updateAttachment(sIdx, lIdx, aIdx, { name: e.target.value })
                                }
                                className="w-44 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                              />
                              <input
                                type="url"
                                placeholder="https://... resource URL"
                                value={att.url}
                                onChange={(e) =>
                                  updateAttachment(sIdx, lIdx, aIdx, { url: e.target.value })
                                }
                                className="flex-1 min-w-[180px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-2.5 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                              />
                              <button
                                type="button"
                                onClick={() => removeAttachment(sIdx, lIdx, aIdx)}
                                aria-label="Remove attachment"
                                className="px-2 py-1.5 rounded border border-light-outline-variant text-error text-label-sm"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => addAttachment(sIdx, lIdx)}
                            className="self-start inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Add Attachment</span>
                          </button>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(lesson.isPreview)}
                            onChange={(e) =>
                              updateLesson(sIdx, lIdx, { isPreview: e.target.checked })
                            }
                            className="w-4 h-4 accent-coral-accent"
                          />
                          <span>Free preview lesson</span>
                        </label>
                        <label className="inline-flex items-center gap-2">
                          <span>Duration (min):</span>
                          <input
                            type="number"
                            min={0}
                            value={lesson.durationMinutes || 0}
                            onChange={(e) =>
                              updateLesson(sIdx, lIdx, {
                                durationMinutes: Math.max(0, Number(e.target.value || 0)),
                              })
                            }
                            className="w-20 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-2 py-1 font-mono text-body-sm tabular-nums text-light-on-surface dark:text-dark-on-surface"
                          />
                        </label>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={() => addLesson(sIdx)}
                    className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Lesson to Section {sIdx + 1}</span>
                  </button>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant">
        <button
          type="button"
          disabled={submitting}
          onClick={onCancel}
          className="px-4 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface"
        >
          Cancel
        </button>

        {!isEditingApproved && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60 disabled:opacity-60"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Saving...' : 'Save Draft'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={() => handleSave(true)}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-60"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>
            {submitting
              ? 'Submitting...'
              : isEditingApproved
              ? 'Save & Resubmit for Approval'
              : 'Submit for Approval'}
          </span>
        </button>
      </div>
    </div>
  );
}
