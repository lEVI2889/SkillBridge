import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';

function createEmptyQuestion() {
  return {
    prompt: '',
    options: ['', ''],
    correctIndex: 0,
    explanation: '',
  };
}

export default function InstructorAssessmentPage({ auth }) {
  const { id: courseId } = useParams();
  const [courseTitle, setCourseTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [title, setTitle] = useState('Final Skill Assessment');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [passScorePercent, setPassScorePercent] = useState(70);
  const [maxAttempts, setMaxAttempts] = useState('');
  const [isPublished, setIsPublished] = useState(false);
  const [questions, setQuestions] = useState([createEmptyQuestion()]);

  const canManage = auth?.user?.role === 'instructor' || auth?.user?.role === 'admin';

  useEffect(() => {
    if (!auth?.token || !canManage) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .getManagedAssessment(courseId, { token: auth.token })
      .then((res) => {
        if (cancelled) return;
        setCourseTitle(res.course?.title || '');
        if (res.assessment) {
          const a = res.assessment;
          setTitle(a.title || 'Final Skill Assessment');
          setDescription(a.description || '');
          setDurationMinutes(a.durationMinutes ?? 15);
          setPassScorePercent(a.passScorePercent ?? 70);
          setMaxAttempts(a.maxAttempts ?? '');
          setIsPublished(Boolean(a.isPublished));
          setQuestions(
            a.questions?.length
              ? a.questions.map((q) => ({
                  _id: q._id,
                  prompt: q.prompt || '',
                  options: q.options?.length ? [...q.options] : ['', ''],
                  correctIndex: q.correctIndex ?? 0,
                  explanation: q.explanation || '',
                }))
              : [createEmptyQuestion()]
          );
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load course assessment.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [courseId, auth?.token, canManage]);

  function updateQuestion(idx, patch) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function updateOption(qIdx, optIdx, value) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = [...q.options];
        nextOpts[optIdx] = value;
        return { ...q, options: nextOpts };
      })
    );
  }

  function addOption(qIdx) {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx && q.options.length < 6 ? { ...q, options: [...q.options, ''] } : q
      )
    );
  }

  function removeOption(qIdx, optIdx) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        const nextOpts = q.options.filter((_, idx) => idx !== optIdx);
        const nextCorrect =
          q.correctIndex >= nextOpts.length
            ? nextOpts.length - 1
            : q.correctIndex > optIdx
              ? q.correctIndex - 1
              : q.correctIndex;
        return { ...q, options: nextOpts, correctIndex: nextCorrect };
      })
    );
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');

    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        durationMinutes: Number(durationMinutes),
        passScorePercent: Number(passScorePercent),
        maxAttempts: maxAttempts === '' ? null : Number(maxAttempts),
        isPublished,
        questions: questions.map((q) => ({
          ...(q._id ? { _id: q._id } : {}),
          prompt: q.prompt.trim(),
          options: q.options.map((opt) => opt.trim()).filter(Boolean),
          correctIndex: Number(q.correctIndex),
          explanation: q.explanation.trim(),
        })),
      };
      const res = await api.upsertManagedAssessment(courseId, payload, { token: auth.token });
      if (res.assessment?.questions) {
        setQuestions(
          res.assessment.questions.map((q) => ({
            _id: q._id,
            prompt: q.prompt,
            options: [...q.options],
            correctIndex: q.correctIndex,
            explanation: q.explanation || '',
          }))
        );
      }
      setMessage(
        isPublished
          ? 'Assessment saved and published for enrolled learners.'
          : 'Assessment draft saved.'
      );
    } catch (err) {
      setError(err.message || 'Could not save assessment.');
    } finally {
      setSaving(false);
    }
  }

  if (!auth?.token || !canManage) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <h1 className="text-xl font-bold mb-2">Instructor access required</h1>
          <p className="text-sm text-slate-500">
            Switch to the owning instructor persona to build this course&apos;s skill assessment.
          </p>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 text-center text-slate-500">
        Loading assessment builder...
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/instructor/courses"
            className="text-sm font-medium text-teal-600 dark:text-teal-400 hover:underline"
          >
            ← Back to Instructor Courses
          </Link>
          <h1 className="text-2xl font-bold mt-1">
            Skill Assessment Builder{courseTitle ? ` — ${courseTitle}` : ''}
          </h1>
        </div>
        <Link
          to={`/instructor/courses/${courseId}/edit`}
          className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Edit Course Lessons
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">
          {message}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold">Assessment Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold">Instructions / Description</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold">Duration (minutes)</span>
              <input
                type="number"
                min={1}
                max={180}
                required
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold">Pass Score (%)</span>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={passScorePercent}
                onChange={(e) => setPassScorePercent(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-semibold">Max Attempts (blank = unlimited)</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="flex items-center gap-2.5 pt-6 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="w-4 h-4 accent-teal-600"
              />
              <span className="text-sm font-semibold">Published (visible to enrolled learners)</span>
            </label>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Questions ({questions.length})</h2>
            <button
              type="button"
              onClick={() => setQuestions((prev) => [...prev, createEmptyQuestion()])}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
            >
              + Add Question
            </button>
          </div>

          {questions.map((q, qIdx) => (
            <div
              key={q._id || `new-${qIdx}`}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-teal-600 dark:text-teal-400">
                  Question {qIdx + 1}
                </span>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((prev) => prev.filter((_, i) => i !== qIdx))
                    }
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>

              <input
                type="text"
                required
                placeholder="Enter question prompt..."
                value={q.prompt}
                onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />

              <div className="space-y-2">
                <p className="text-xs text-slate-500">
                  Select the radio button next to the correct answer (2–6 options):
                </p>
                {q.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name={`correct-${qIdx}`}
                      checked={q.correctIndex === optIdx}
                      onChange={() => updateQuestion(qIdx, { correctIndex: optIdx })}
                      className="accent-teal-600"
                    />
                    <input
                      type="text"
                      required
                      placeholder={`Option ${optIdx + 1}`}
                      value={opt}
                      onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5 text-sm"
                    />
                    {q.options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeOption(qIdx, optIdx)}
                        className="text-xs text-slate-500 hover:text-rose-600 px-2"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                {q.options.length < 6 && (
                  <button
                    type="button"
                    onClick={() => addOption(qIdx)}
                    className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline"
                  >
                    + Add Option
                  </button>
                )}
              </div>

              <input
                type="text"
                placeholder="Optional explanation shown after passing or final attempt"
                value={q.explanation}
                onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5 text-xs"
              />
            </div>
          ))}
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-teal-600 text-white font-semibold hover:bg-teal-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Assessment'}
          </button>
        </div>
      </form>
    </main>
  );
}