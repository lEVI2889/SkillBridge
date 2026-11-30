import { useEffect, useState } from 'react';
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
    setErrors({});
    setFormError('');
  }, [initialJob]);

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
    } catch (err) {
      setFormError(err.message || 'Could not save job post.');
      if (err.errors) {
        setErrors(err.errors);
      }
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isEdit ? 'Edit Job Post' : 'Create New Job Post'}
          </h2>
          <p className="text-xs text-slate-500">
            All salaries are in Bangladeshi Taka (BDT). Skills come from the shared SkillBridge catalog.
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800"
        >
          {formError}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="job-title">
            Job Title
          </label>
          <input
            id="job-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Junior MERN Stack Developer"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {errors.title && <p className="mt-1 text-xs text-rose-600">{errors.title}</p>}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="job-location">
            Location
          </label>
          <input
            id="job-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g., Dhaka (Hybrid)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {errors.location && <p className="mt-1 text-xs text-rose-600">{errors.location}</p>}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="job-type">
            Job Type
          </label>
          <select
            id="job-type"
            value={jobType}
            onChange={(e) => setJobType(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            {JOB_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
          {errors.jobType && <p className="mt-1 text-xs text-rose-600">{errors.jobType}</p>}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="salary-min">
            Minimum Salary (BDT)
          </label>
          <input
            id="salary-min"
            type="number"
            min="0"
            value={salaryMin}
            onChange={(e) => setSalaryMin(e.target.value)}
            placeholder="45000"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {errors.salaryMin && <p className="mt-1 text-xs text-rose-600">{errors.salaryMin}</p>}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="salary-max">
            Maximum Salary (BDT)
          </label>
          <input
            id="salary-max"
            type="number"
            min="0"
            value={salaryMax}
            onChange={(e) => setSalaryMax(e.target.value)}
            placeholder="75000"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {errors.salaryMax && <p className="mt-1 text-xs text-rose-600">{errors.salaryMax}</p>}
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="job-deadline">
            Application Deadline
          </label>
          <input
            id="job-deadline"
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:max-w-xs"
          />
          {errors.deadline && <p className="mt-1 text-xs text-rose-600">{errors.deadline}</p>}
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium text-slate-800" htmlFor="job-description">
            Job Description
          </label>
          <textarea
            id="job-description"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe responsibilities, team context, and expectations..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {errors.description && <p className="mt-1 text-xs text-rose-600">{errors.description}</p>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SkillSelector
          label="Required Skills"
          helperText="Select at least one required skill."
          skills={skills}
          selectedIds={requiredSkills}
          disabledIds={niceToHaveSkills}
          onChange={setRequiredSkills}
          error={errors.requiredSkills || errors.skills}
          testIdPrefix="required-skills"
        />

        <SkillSelector
          label="Nice-to-Have Skills"
          helperText="Optional bonus skills (cannot overlap with required skills)."
          skills={skills}
          selectedIds={niceToHaveSkills}
          disabledIds={requiredSkills}
          onChange={setNiceToHaveSkills}
          error={errors.niceToHaveSkills}
          testIdPrefix="nice-skills"
        />
      </div>

      <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
        >
          {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Publish Job Post'}
        </button>
      </div>
    </form>
  );
}
