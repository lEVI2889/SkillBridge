import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function answerStorageKey(attemptId) {
  return `skillbridge_quiz_answers_${attemptId}`;
}

export default function CourseAssessmentPage({ auth }) {
  const { id: courseId } = useParams();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeAttempt, setActiveAttempt] = useState(null);
  const [quizData, setQuizData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState(null);
  const [pdfError, setPdfError] = useState('');

  const serverOffsetRef = useRef(0);
  const autoSubmittedRef = useRef(false);
  const answersRef = useRef({});
  const attemptRef = useRef(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    attemptRef.current = activeAttempt;
  }, [activeAttempt]);

  const loadSummary = useCallback(async () => {
    if (!auth?.token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await api.getAssessmentSummary(courseId, { token: auth.token });
      setSummary(data);
    } catch (err) {
      setError(err.message || 'Could not load assessment details.');
    } finally {
      setLoading(false);
    }
  }, [courseId, auth?.token]);

  useEffect(() => {
    setActiveAttempt(null);
    setQuizData(null);
    setAnswers({});
    setResult(null);
    autoSubmittedRef.current = false;
    loadSummary();
  }, [loadSummary]);

  const handleSubmit = useCallback(
    async (isAuto = false) => {
      const currentAttempt = attemptRef.current;
      if (!currentAttempt || submitting) return;

      setSubmitting(true);
      setError('');
      try {
        const formattedAnswers = Object.entries(answersRef.current).map(
          ([questionId, selectedIndex]) => ({
            questionId,
            selectedIndex,
          })
        );
        const res = await api.submitAssessmentAttempt(
          currentAttempt._id,
          formattedAnswers,
          { token: auth.token }
        );
        try {
          sessionStorage.removeItem(answerStorageKey(currentAttempt._id));
        } catch {
          // ignore storage errors
        }
        setResult({ ...res, autoSubmitted: isAuto });
        setActiveAttempt(null);
        setQuizData(null);
        await loadSummary();
      } catch (err) {
        setError(err.message || 'Failed to submit assessment.');
        if (err.status === 409) {
          setActiveAttempt(null);
          setQuizData(null);
          await loadSummary();
        }
      } finally {
        setSubmitting(false);
      }
    },
    [auth?.token, loadSummary, submitting]
  );

  // Server-synced countdown timer
  useEffect(() => {
    if (!activeAttempt || result) return undefined;

    const tick = () => {
      const expiresMs = new Date(activeAttempt.expiresAt).getTime();
      const approxServerNow = Date.now() + serverOffsetRef.current;
      const left = Math.max(0, Math.ceil((expiresMs - approxServerNow) / 1000));
      setRemainingSeconds(left);

      if (left <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleSubmit(true);
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeAttempt, result, handleSubmit]);

  async function handleStartOrResume() {
    setStarting(true);
    setError('');
    setResult(null);
    autoSubmittedRef.current = false;
    try {
      const res = await api.startAssessmentAttempt(courseId, { token: auth.token });
      const offset = res.serverNow ? new Date(res.serverNow).getTime() - Date.now() : 0;
      serverOffsetRef.current = offset;

      let restored = {};
      try {
        const raw = sessionStorage.getItem(answerStorageKey(res.attempt._id));
        restored = raw ? JSON.parse(raw) : {};
      } catch {
        restored = {};
      }

      setAnswers(restored);
      setQuizData(res.assessment);
      setActiveAttempt(res.attempt);
    } catch (err) {
      setError(err.message || 'Could not start assessment.');
    } finally {
      setStarting(false);
    }
  }

  function handleSelectOption(questionId, optionIndex) {
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: optionIndex };
      if (activeAttempt?._id) {
        try {
          sessionStorage.setItem(answerStorageKey(activeAttempt._id), JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
  }

  async function handleDownloadPdf(code) {
    setPdfError('');
    try {
      const blob = await api.getCertificatePdfBlob(code, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SkillBridge-Certificate-${code}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError(err.message || 'Could not download certificate PDF.');
    }
  }

  if (!auth?.token) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
          <h1 className="text-2xl font-bold mb-2">Sign in to take this assessment</h1>
          <p className="text-slate-600 dark:text-slate-300">
            Use the role switcher in the top bar to sign in as a learner.
          </p>
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 text-center text-slate-500">
        Loading assessment...
      </main>
    );
  }

  const assessment = summary?.assessment;
  const answeredCount = Object.keys(answers).length;
  const totalQuestions = quizData?.questions?.length || 0;

  return (
    <main className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/courses/${courseId}/learn`}
            className="text-sm font-medium text-teal-600 dark:text-teal-400 hover:underline"
          >
            ← Back to Course Player
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold mt-1">
            {summary?.course?.title || 'Course Assessment'}
          </h1>
        </div>
        {summary?.certificate && (
          <Link
            to={`/verify/${summary.certificate.certificateCode}`}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            View Certificate
          </Link>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}
      {pdfError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {pdfError}
        </div>
      )}

      {/* Active Timed Quiz View */}
      {activeAttempt && quizData && (
        <section className="space-y-5">
          <div className="sticky top-16 z-10 rounded-xl border border-teal-200 dark:border-teal-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-5 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <p className="font-semibold text-sm">{quizData.title}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Answered {answeredCount} of {totalQuestions} • Pass score: {quizData.passScorePercent}%
              </p>
            </div>
            <div
              className={`px-4 py-1.5 rounded-full font-mono text-sm font-bold ${
                remainingSeconds <= 60
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  : 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
              }`}
            >
              Time Left: {formatCountdown(remainingSeconds)}
            </div>
          </div>

          <div className="space-y-4">
            {quizData.questions.map((question, idx) => (
              <div
                key={question._id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <p className="font-semibold">
                  {idx + 1}. {question.prompt}
                </p>
                <div className="space-y-2">
                  {question.options.map((opt, optIdx) => {
                    const checked = answers[question._id] === optIdx;
                    return (
                      <label
                        key={`${question._id}-${optIdx}`}
                        className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 cursor-pointer transition ${
                          checked
                            ? 'border-teal-500 bg-teal-50 dark:bg-teal-950/40 dark:border-teal-500'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${question._id}`}
                          checked={checked}
                          onChange={() => handleSelectOption(question._id, optIdx)}
                          className="accent-teal-600"
                        />
                        <span className="text-sm">{opt}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit(false)}
              className="px-6 py-2.5 rounded-xl bg-teal-600 text-white font-semibold hover:bg-teal-700 disabled:opacity-60"
            >
              {submitting ? 'Grading...' : 'Submit Assessment'}
            </button>
          </div>
        </section>
      )}

      {/* Submission Result View */}
      {!activeAttempt && result && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${
                  result.passed
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                }`}
              >
                {result.passed ? 'Passed' : 'Did Not Pass'}
              </span>
              <h2 className="text-2xl font-bold mt-2">
                Score: {result.scorePercent}% ({result.correctCount}/{result.totalQuestions})
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Required pass score: {result.passScorePercent}%
                {result.autoSubmitted ? ' • Auto-submitted when timer ended' : ''}
              </p>
            </div>
            {result.certificate && (
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/verify/${result.certificate.certificateCode}`}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700"
                >
                  Open Verification Page
                </Link>
                <button
                  type="button"
                  onClick={() => handleDownloadPdf(result.certificate.certificateCode)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Download PDF
                </button>
              </div>
            )}
          </div>

          {result.certificate?.skillsAwarded?.length > 0 && (
            <div className="rounded-xl bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-teal-700 dark:text-teal-300 mb-2">
                Verified Skills Added to Your Profile
              </p>
              <div className="flex flex-wrap gap-2">
                {result.certificate.skillsAwarded.map((s) => (
                  <span
                    key={s.slug}
                    className="px-3 py-1 rounded-full bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 text-xs font-semibold"
                  >
                    ✓ {s.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.feedback?.length > 0 && (
            <div className="space-y-3 pt-2">
              <h3 className="font-semibold">Question Breakdown</h3>
              {result.feedback.map((item, idx) => (
                <div
                  key={item.questionId}
                  className={`rounded-lg border p-4 text-sm ${
                    item.isCorrect
                      ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20'
                      : 'border-rose-200 bg-rose-50/50 dark:border-rose-900 dark:bg-rose-950/20'
                  }`}
                >
                  <p className="font-medium">
                    {idx + 1}. {item.prompt}
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    Your answer:{' '}
                    {item.selectedIndex !== null && item.options[item.selectedIndex]
                      ? item.options[item.selectedIndex]
                      : 'Unanswered'}{' '}
                    ({item.isCorrect ? 'Correct' : 'Incorrect'})
                  </p>
                  {item.correctIndex !== undefined && (
                    <p className="mt-1 font-medium text-emerald-700 dark:text-emerald-300">
                      Correct answer: {item.options[item.correctIndex]}
                    </p>
                  )}
                  {item.explanation && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      {item.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Pre-Quiz Overview */}
      {!activeAttempt && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-5">
          {!assessment ? (
            <div className="text-center py-6 space-y-2">
              <h2 className="text-lg font-semibold">No assessment published yet</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                The instructor has not published a final skill assessment for this course yet.
              </p>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-bold">{assessment.title}</h2>
                {assessment.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {assessment.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                  <p className="text-xs text-slate-500">Questions</p>
                  <p className="text-lg font-bold">{assessment.questionCount}</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                  <p className="text-xs text-slate-500">Time Limit</p>
                  <p className="text-lg font-bold">{assessment.durationMinutes} min</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                  <p className="text-xs text-slate-500">Pass Score</p>
                  <p className="text-lg font-bold">{assessment.passScorePercent}%</p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800 p-3">
                  <p className="text-xs text-slate-500">Your Progress</p>
                  <p className="text-lg font-bold">{summary.progressPercent}%</p>
                </div>
              </div>

              {!summary.eligible ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    Complete all course lessons (100%) to unlock this timed assessment. You are at{' '}
                    <strong>{summary.progressPercent}%</strong>.
                  </p>
                  <Link
                    to={`/courses/${courseId}/learn`}
                    className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
                  >
                    Continue Learning
                  </Link>
                </div>
              ) : summary.maxAttemptsReached ? (
                <p className="text-sm font-medium text-rose-600 dark:text-rose-400">
                  You have reached the maximum number of attempts ({assessment.maxAttempts}).
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={starting}
                    onClick={handleStartOrResume}
                    className="px-6 py-2.5 rounded-xl bg-teal-600 text-white font-semibold hover:bg-teal-700 disabled:opacity-60"
                  >
                    {starting
                      ? 'Preparing...'
                      : summary.activeAttempt
                        ? 'Resume Active Attempt'
                        : summary.certificate
                          ? 'Retake to Improve Score'
                          : 'Start Timed Assessment'}
                  </button>
                  {summary.attemptsRemaining !== null && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Attempts remaining: {summary.attemptsRemaining}
                    </span>
                  )}
                </div>
              )}

              {summary.attempts?.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-700">
                  <h3 className="text-sm font-semibold mb-2">Previous Attempts</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2 pr-3">#</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 pr-3">Score</th>
                          <th className="py-2 pr-3">Result</th>
                          <th className="py-2">Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.attempts.map((att) => (
                          <tr
                            key={att._id}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="py-2 pr-3">{att.attemptNumber}</td>
                            <td className="py-2 pr-3 capitalize">{att.status.replace('_', ' ')}</td>
                            <td className="py-2 pr-3 font-medium">
                              {att.status === 'submitted' ? `${att.scorePercent}%` : '—'}
                            </td>
                            <td className="py-2 pr-3">
                              {att.status === 'submitted' ? (
                                <span
                                  className={
                                    att.passed
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                                  }
                                >
                                  {att.passed ? 'Passed' : 'Failed'}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2 text-slate-500">
                              {new Date(att.startedAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </main>
  );
}