import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import SkillSelector from './SkillSelector';

const JOB_TYPES = [
  { value: 'full-time', label: 'Full-time' },
  { value: 'part-time', label: 'Part-time' },
  { value: 'internship', label: 'Internship' },
  { value: 'contract', label: 'Contract' },
  { value: 'remote', label: 'Remote' },
];

function toDateInputValue(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function defaultFutureDate() {
  const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export default function JobPostForm({
  skills,
  initialJob,
  onSubmit,
  onCancel,
  submitting,
}) {
  const isEdit = Boolean(initialJob);

  const [title, setTitle] = useState(initialJob?.title || '');
  const [description, setDescription] = useState(initialJob?.description || '');
  const [salaryMin, setSalaryMin] = useState(
    initialJob?.salaryMin !== undefined ? String(initialJob.salaryMin) : ''
  );
  const [salaryMax, setSalaryMax] = useState(
    initialJob?.salaryMax !== undefined ? String(initialJob.salaryMax) : ''
  );
  const [location, setLocation] = useState(initialJob?.location || '');
  const [jobType, setJobType] = useState(initialJob?.jobType || 'full-time');
  const [deadline, setDeadline] = useState(
    initialJob?.deadline ? toDateInputValue(initialJob.deadline) : defaultFutureDate()
  );
  const [requiredSkills, setRequiredSkills] = useState(
    (initialJob?.requiredSkills || []).map((s) => s._id || s)
  );
  const [niceToHaveSkills, setNiceToHaveSkills] = useState(
    (initialJob?.niceToHaveSkills || []).map((s) => s._id || s)
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setTitle(initialJob?.title || '');
    setDescription(initialJob?.description || '');
    setSalaryMin(initialJob?.salaryMin !== undefined ? String(initialJob.salaryMin) : '');
    setSalaryMax(initialJob?.salaryMax !== undefined ? String(initialJob.salaryMax) : '');
    setLocation(initialJob?.location || '');
    setJobType(initialJob?.jobType || 'full-time');
    setDeadline(initialJob?.deadline ? toDateInputValue(initialJob.deadline) : defaultFutureDate());
    setRequiredSkills((initialJob?.requiredSkills || []).map((s) => s._id || s));
    setNiceToHaveSkills((initialJob?.niceToHaveSkills || []).map((s) => s._id || s));
    setErrors({});
    setFormError('');
  }, [initialJob]);

  function resetDraft() {
    if (onCancel) {
      onCancel();
      return;
    }
    setTitle('');
    setDescription('');
    setSalaryMin('');
    setSalaryMax('');
    setLocation('');
    setJobType('full-time');
    setDeadline(defaultFutureDate());
    setRequiredSkills([]);
    setNiceToHaveSkills([]);
    setErrors({});
    setFormError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setFormError('');

    const payload = {
      title: title.trim(),
      description: description.trim(),
      salaryMin: salaryMin === '' ? undefined : Number(salaryMin),
      salaryMax: salaryMax === '' ? undefined : Number(salaryMax),
      location: location.trim(),
      jobType,
      deadline: deadline ? new Date(`${deadline}T23:59:59.000Z`).toISOString() : '',
      requiredSkills,
      niceToHaveSkills,
    };

    try {
      await onSubmit(payload);
      if (!isEdit) {
        setTitle('');
        setDescription('');
        setSalaryMin('');
        setSalaryMax('');
        setLocation('');
        setJobType('full-time');
        setDeadline(defaultFutureDate());
        setRequiredSkills([]);
        setNiceToHaveSkills([]);
      }
    } catch (err) {
      setFormError(err.message || 'Could not save job post.');
      if (err.errors) {
        setErrors(err.errors);
      }
    }
  }

  return (
    <aside className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-5">
      <header className="flex items-center justify-between gap-2 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            {isEdit ? 'Edit Job Post' : 'Create Job Post'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            BDT compensation &amp; shared Skill catalog
          </p>
        </div>
        <span className="font-label text-label-md text-coral-accent dark:text-dark-primary">
          {isEdit ? 'Editing' : 'Draft ready'}
        </span>
      </header>

      {formError && (
        <div
          role="alert"
          className="rounded border border-error/50 bg-light-error-container px-4 py-2.5 font-body text-body-sm text-light-on-error-container"
        >
          {formError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5" htmlFor="job-title">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Role title
          </span>
          <input
            id="job-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Junior MERN Stack Developer"
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
          />
          {errors.title && <span className="font-body text-body-sm text-coral-accent">{errors.title}</span>}
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5" htmlFor="job-location">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Location
            </span>
            <input
              id="job-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Dhaka (Hybrid)"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
            />
            {errors.location && <span className="font-body text-body-sm text-coral-accent">{errors.location}</span>}
          </label>

          <label className="flex flex-col gap-1.5" htmlFor="job-type">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Job type
            </span>
            <select
              id="job-type"
              value={jobType}
              onChange={(e) => setJobType(e.target.value)}
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
            >
              {JOB_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            {errors.jobType && <span className="font-body text-body-sm text-coral-accent">{errors.jobType}</span>}
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5" htmlFor="salary-min">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Minimum Salary (BDT)
            </span>
            <input
              id="salary-min"
              type="number"
              min="0"
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              placeholder="45000"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-mono text-mono-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
            />
            {errors.salaryMin && <span className="font-body text-body-sm text-coral-accent">{errors.salaryMin}</span>}
          </label>

          <label className="flex flex-col gap-1.5" htmlFor="salary-max">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Maximum Salary (BDT)
            </span>
            <input
              id="salary-max"
              type="number"
              min="0"
              value={salaryMax}
              onChange={(e) => setSalaryMax(e.target.value)}
              placeholder="75000"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-mono text-mono-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
            />
            {errors.salaryMax && <span className="font-body text-body-sm text-coral-accent">{errors.salaryMax}</span>}
          </label>
        </div>

        <label className="flex flex-col gap-1.5" htmlFor="job-deadline">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Application Deadline
          </span>
          <input
            id="job-deadline"
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-mono text-mono-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
          />
          {errors.deadline && <span className="font-body text-body-sm text-coral-accent">{errors.deadline}</span>}
        </label>

        <label className="flex flex-col gap-1.5" htmlFor="job-description">
          <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            Job Description
          </span>
          <textarea
            id="job-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe responsibilities, stack, and expectations..."
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
          />
          {errors.description && <span className="font-body text-body-sm text-coral-accent">{errors.description}</span>}
        </label>

        <SkillSelector
          label="Required skills (must-have)"
          helperText="Select at least one required skill."
          skills={skills}
          selectedIds={requiredSkills}
          disabledIds={niceToHaveSkills}
          onChange={setRequiredSkills}
          error={errors.requiredSkills || errors.skills}
          testIdPrefix="required-skills"
          variant="required"
        />

        <SkillSelector
          label="Nice-to-have skills (bonus)"
          helperText="Optional bonus skills (cannot overlap with required)."
          skills={skills}
          selectedIds={niceToHaveSkills}
          disabledIds={requiredSkills}
          onChange={setNiceToHaveSkills}
          error={errors.niceToHaveSkills}
          testIdPrefix="nice-skills"
          variant="nice"
        />

        <div className="pt-2 flex items-center justify-end gap-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={resetDraft}
            className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
          >
            {isEdit ? 'Cancel' : 'Clear'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90 disabled:opacity-60"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Publish Job Post'}</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
