// ============================================================
// FILE: components/cv/MockInterviewPanel.jsx
// PURPOSE: Module 3 — AI Mock Interview Coach
//          Pick a job/role + active CV, answer 5 tailored AI
//          questions (EN/BN), save drafts, get /10 & /100 AI
//          grading with model answers, and track score history
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Languages,
  Lightbulb,
  Loader2,
  MessageSquare,
  Save,
  Send,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../api/client';

const DIFFICULTY_OPTIONS = [
  { value: 'junior', label: 'Junior' },
  { value: 'mid', label: 'Mid-Level' },
  { value: 'senior', label: 'Senior' },
];

const CATEGORY_BADGE = {
  technical: 'bg-light-secondary-container text-light-on-secondary-container border-electric-teal/30',
  behavioral: 'bg-light-tertiary-container text-light-on-tertiary-container border-coral-accent/30',
  'skill-gap': 'bg-warning/20 text-amber-300 border-warning/40',
  project: 'bg-light-surface-container-high text-light-on-surface border-light-outline-variant',
};

const READINESS_META = {
  interview_ready: {
    label: 'Interview Ready',
    cls: 'bg-success/20 text-emerald-300 border-success/40',
  },
  almost_ready: {
    label: 'Almost Ready',
    cls: 'bg-warning/20 text-amber-300 border-warning/40',
  },
  needs_practice: {
    label: 'Needs Practice',
    cls: 'bg-light-error-container text-light-on-error-container border-error/40',
  },
};

function scoreColorClass(scoreOutOf10) {
  if (scoreOutOf10 >= 8) return 'text-emerald-400';
  if (scoreOutOf10 >= 5) return 'text-amber-300';
  return 'text-coral-accent';
}

export default function MockInterviewPanel({ activeCV, sessionKey, onNotify }) {
  const [jobs, setJobs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [draftAnswers, setDraftAnswers] = useState({});

  // New session controls
  const [selectedJobId, setSelectedJobId] = useState('');
  const [customRole, setCustomRole] = useState('');
  const [difficulty, setDifficulty] = useState('junior');
  const [language, setLanguage] = useState('en');

  // UI flags
  const [loadingInit, setLoadingInit] = useState(true);
  const [starting, setStarting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const abortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  const selectedSession = sessions.find((s) => s._id === selectedSessionId) || null;

  function hydrateDrafts(session) {
    if (!session || !Array.isArray(session.questions)) {
      setDraftAnswers({});
      return;
    }
    const next = {};
    for (const q of session.questions) {
      next[q.questionNumber] = q.userAnswer || '';
    }
    setDraftAnswers(next);
  }

  const loadData = useCallback(
    async (preferredId = null) => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const capturedSession = activeSessionRef.current;

      setLoadingInit(true);
      try {
        const [jobsRes, listRes] = await Promise.all([
          api.getPublicJobs('open'),
          api.listMockInterviews({ signal: controller.signal }),
        ]);
        if (controller.signal.aborted || activeSessionRef.current !== capturedSession) return;

        setJobs(jobsRes.jobs || []);
        const list = listRes.data || [];
        setSessions(list);
        setStats(listRes.stats || null);

        const targetId =
          preferredId && list.some((s) => s._id === preferredId)
            ? preferredId
            : list[0]?._id || null;
        setSelectedSessionId(targetId);
        hydrateDrafts(list.find((s) => s._id === targetId) || null);
      } catch (err) {
        if (err?.name === 'AbortError' || activeSessionRef.current !== capturedSession) return;
        if (onNotify) onNotify('error', err.message || 'Unable to load mock interview history.');
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        if (activeSessionRef.current === capturedSession) setLoadingInit(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    setSessions([]);
    setStats(null);
    setSelectedSessionId(null);
    setDraftAnswers({});
    setConfirmDeleteId(null);
    loadData();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [sessionKey, loadData]);

  useEffect(() => {
    if (!customRole && activeCV?.targetRole) {
      setCustomRole(activeCV.targetRole);
    }
  }, [activeCV?.targetRole, customRole]);

  function handleSelectSession(session) {
    setSelectedSessionId(session._id);
    setConfirmDeleteId(null);
    hydrateDrafts(session);
  }

  function buildAnswersPayload(session) {
    return (session?.questions || []).map((q) => ({
      questionNumber: q.questionNumber,
      userAnswer: String(draftAnswers[q.questionNumber] ?? q.userAnswer ?? ''),
    }));
  }

  async function handleStartInterview() {
    if (!activeCV) {
      if (onNotify) {
        onNotify('error', 'Upload a CV and set one version as Active before starting a mock interview.');
      }
      return;
    }

    const capturedSession = activeSessionRef.current;
    setStarting(true);
    try {
      const payload = {
        cvId: activeCV._id,
        difficulty,
        language,
        ...(selectedJobId ? { jobId: selectedJobId } : { targetRole: customRole.trim() }),
      };
      const res = await api.startMockInterview(payload);
      if (activeSessionRef.current !== capturedSession) return;

      const created = res.data;
      if (onNotify) onNotify('success', res.message || 'Mock interview ready!');
      await loadData(created?._id || null);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to generate mock interview questions.');
    } finally {
      if (activeSessionRef.current === capturedSession) setStarting(false);
    }
  }

  async function handleSaveDraft() {
    if (!selectedSession || selectedSession.status === 'completed') return;
    const capturedSession = activeSessionRef.current;
    setSavingDraft(true);
    try {
      const res = await api.saveMockInterviewDraft(
        selectedSession._id,
        buildAnswersPayload(selectedSession)
      );
      if (activeSessionRef.current !== capturedSession) return;
      const updated = res.data;
      setSessions((prev) => prev.map((s) => (s._id === updated._id ? updated : s)));
      hydrateDrafts(updated);
      if (onNotify) onNotify('success', res.message || 'Draft answers saved.');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Unable to save draft answers.');
    } finally {
      if (activeSessionRef.current === capturedSession) setSavingDraft(false);
    }
  }

  async function handleSubmitInterview() {
    if (!selectedSession || selectedSession.status === 'completed') return;
    const answers = buildAnswersPayload(selectedSession);
    const hasAnyAnswer = answers.some((a) => a.userAnswer.trim().length > 0);
    if (!hasAnyAnswer) {
      if (onNotify) onNotify('error', 'Please answer at least one question before submitting.');
      return;
    }

    const capturedSession = activeSessionRef.current;
    setSubmitting(true);
    try {
      const res = await api.submitMockInterview(selectedSession._id, answers);
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('success', res.message || 'Mock interview graded!');
      await loadData(selectedSession._id);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to grade mock interview.');
    } finally {
      if (activeSessionRef.current === capturedSession) setSubmitting(false);
    }
  }

  async function handleDeleteSession(id) {
    const capturedSession = activeSessionRef.current;
    setDeletingId(id);
    try {
      const res = await api.deleteMockInterview(id);
      if (activeSessionRef.current !== capturedSession) return;
      setConfirmDeleteId(null);
      if (onNotify) onNotify('success', res.message || 'Mock interview session deleted.');
      await loadData(selectedSessionId === id ? null : selectedSessionId);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to delete session.');
    } finally {
      if (activeSessionRef.current === capturedSession) setDeletingId(null);
    }
  }

  const answeredCount = selectedSession
    ? selectedSession.questions.filter(
        (q) => String(draftAnswers[q.questionNumber] ?? q.userAnswer ?? '').trim().length > 0
      ).length
    : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Setup & Launch Card */}
      <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-coral-accent" aria-hidden="true" />
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                AI Mock Interview Coach
              </h2>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Practice 5 tailored interview questions built from your Active CV and target job — including skill-gap questions — then get AI grading and model answers in English or Bangla.
            </p>
          </div>

          {activeCV ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Active CV: {activeCV.fileName} (v{activeCV.version || 1})
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>No Active CV set</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4 flex flex-col gap-1.5">
            <label
              htmlFor="mock-job-select"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Target Job (optional)
            </label>
            <select
              id="mock-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="">Use custom role / Active CV role</option>
              {jobs.map((job) => (
                <option key={job._id} value={job._id}>
                  {job.title}
                  {job.companyName ? ` — ${job.companyName}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label
              htmlFor="mock-custom-role"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Custom Target Role
            </label>
            <input
              id="mock-custom-role"
              type="text"
              disabled={Boolean(selectedJobId)}
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
              placeholder="e.g., Junior React Developer"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label
              htmlFor="mock-difficulty-select"
              className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Difficulty
            </label>
            <select
              id="mock-difficulty-select"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              {DIFFICULTY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5 text-coral-accent" aria-hidden="true" />
              <span>Language</span>
            </span>
            <div className="grid grid-cols-2 rounded border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-3 py-2 font-label text-label-md transition-colors ${
                  language === 'en'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`px-3 py-2 font-label text-label-md transition-colors ${
                  language === 'bn'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="font-body text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {selectedJobId
              ? 'Missing required skills from this job will be included automatically as skill-gap questions.'
              : 'Tip: Pick an open job from the dropdown to practice missing-skill questions specific to that role.'}
          </p>

          <button
            type="button"
            disabled={starting || !activeCV}
            onClick={handleStartInterview}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
          >
            {starting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Generating Questions...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Start 5-Question Mock Interview</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Progress Stats Strip */}
      {stats && stats.completedSessions > 0 && (
        <section
          aria-label="Mock interview performance summary"
          className="grid grid-cols-2 md:grid-cols-4 gap-3"
        >
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Completed
            </p>
            <p className="font-mono text-headline-sm tabular-nums text-light-on-surface dark:text-dark-on-surface mt-1">
              {stats.completedSessions}
            </p>
          </div>
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Average Score
            </p>
            <p className="font-mono text-headline-sm tabular-nums text-coral-accent mt-1">
              {stats.averageScore}/100
            </p>
          </div>
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Best Score
            </p>
            <p className="font-mono text-headline-sm tabular-nums text-emerald-400 mt-1">
              {stats.highestScore}/100
            </p>
          </div>
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Latest Trend
            </p>
            <p className="font-mono text-headline-sm tabular-nums mt-1 flex items-center gap-1.5">
              {stats.latestDelta === null ? (
                <span className="text-light-on-surface-variant">—</span>
              ) : stats.latestDelta >= 0 ? (
                <span className="text-emerald-400 inline-flex items-center gap-1">
                  <TrendingUp className="w-4 h-4" aria-hidden="true" />+{stats.latestDelta}
                </span>
              ) : (
                <span className="text-coral-accent inline-flex items-center gap-1">
                  <TrendingDown className="w-4 h-4" aria-hidden="true" />
                  {stats.latestDelta}
                </span>
              )}
            </p>
          </div>
        </section>
      )}

      {/* Main Split: History Sidebar + Active Session Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Practice History */}
        <aside className="lg:col-span-4 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
              Practice History ({sessions.length})
            </h3>
          </div>

          {loadingInit ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
              Loading sessions...
            </p>
          ) : sessions.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
              No mock interviews yet. Start your first session above!
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {sessions.map((s) => {
                const isSelected = s._id === selectedSessionId;
                const isCompleted = s.status === 'completed';
                return (
                  <article
                    key={s._id}
                    className={`rounded border p-3 transition-colors flex flex-col gap-2 ${
                      isSelected
                        ? 'border-coral-accent bg-light-surface-container-low dark:bg-dark-surface-container-high'
                        : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 hover:border-coral-accent/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSession(s)}
                      className="text-left w-full flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface truncate">
                          {s.jobTitle}
                        </p>
                        <p className="font-body text-xs text-light-on-surface-variant mt-0.5 uppercase">
                          {s.difficulty} • {s.language === 'bn' ? 'BN' : 'EN'} •{' '}
                          {new Date(s.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {isCompleted ? (
                        <span className="shrink-0 font-mono text-label-md tabular-nums text-coral-accent">
                          {s.overallScore}/100
                        </span>
                      ) : (
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-warning/20 text-amber-300 font-label text-[10px] uppercase">
                          In Progress
                        </span>
                      )}
                    </button>

                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-light-outline-variant/60">
                      {confirmDeleteId === s._id ? (
                        <>
                          <button
                            type="button"
                            disabled={deletingId === s._id}
                            onClick={() => handleDeleteSession(s._id)}
                            className="px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container font-label text-xs hover:opacity-90 disabled:opacity-50"
                          >
                            {deletingId === s._id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded border border-light-outline-variant font-label text-xs text-light-on-surface-variant"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s._id)}
                          aria-label={`Delete mock interview for ${s.jobTitle}`}
                          className="inline-flex items-center gap-1 font-label text-xs text-light-on-surface-variant hover:text-coral-accent"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Session Workspace */}
        <section className="lg:col-span-8 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-5">
          {!selectedSession ? (
            <div className="py-12 text-center flex flex-col items-center gap-2">
              <MessageSquare className="w-10 h-10 text-light-outline" aria-hidden="true" />
              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Ready to practice?
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                Choose a target job (or enter your dream role), pick difficulty and language, and click <strong>Start 5-Question Mock Interview</strong> above.
              </p>
            </div>
          ) : (
            <>
              {/* Session Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                      {selectedSession.jobTitle}
                    </h3>
                    {selectedSession.status === 'completed' && selectedSession.readinessLevel && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-label text-label-sm ${
                          READINESS_META[selectedSession.readinessLevel]?.cls || ''
                        }`}
                      >
                        {READINESS_META[selectedSession.readinessLevel]?.label}
                      </span>
                    )}
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                    {selectedSession.companyName ? `${selectedSession.companyName} • ` : ''}
                    <span className="uppercase">{selectedSession.difficulty}</span> •{' '}
                    {selectedSession.language === 'bn' ? 'Bangla' : 'English'} • CV:{' '}
                    {selectedSession.cvName} (v{selectedSession.cvVersion || 1})
                  </p>
                </div>

                {selectedSession.status === 'completed' ? (
                  <div className="flex items-center gap-2 rounded border border-light-outline-variant bg-light-surface-container-low px-4 py-2">
                    <Award className="w-5 h-5 text-coral-accent" aria-hidden="true" />
                    <div>
                      <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                        Readiness Score
                      </p>
                      <p className="font-mono text-title-lg tabular-nums text-coral-accent leading-tight">
                        {selectedSession.overallScore}/100
                      </p>
                    </div>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-warning/20 text-amber-300 font-label text-label-sm">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {answeredCount}/{selectedSession.questions.length} Answered
                    </span>
                  </span>
                )}
              </div>

              {/* Overall Coach Summary when Completed */}
              {selectedSession.status === 'completed' && selectedSession.overallSummary && (
                <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2">
                  <p className="font-label text-label-sm uppercase text-coral-accent">
                    Coach Summary
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                    {selectedSession.overallSummary}
                  </p>
                </div>
              )}

              {/* Missing Skills Tested */}
              {Array.isArray(selectedSession.missingSkillsTested) &&
                selectedSession.missingSkillsTested.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Skill Gaps Probed:
                    </span>
                    {selectedSession.missingSkillsTested.map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-0.5 rounded-full border border-warning/40 bg-warning/15 font-label text-xs text-amber-300"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

              {/* Questions List */}
              <div className="flex flex-col gap-4">
                {selectedSession.questions.map((q) => {
                  const isCompleted = selectedSession.status === 'completed';
                  const value = draftAnswers[q.questionNumber] ?? q.userAnswer ?? '';
                  return (
                    <article
                      key={q.questionNumber}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-label-md text-coral-accent">
                            Q{q.questionNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border font-label text-[10px] uppercase ${
                              CATEGORY_BADGE[q.category] || CATEGORY_BADGE.technical
                            }`}
                          >
                            {q.category}
                          </span>
                          {q.focusSkill && (
                            <span className="px-2 py-0.5 rounded bg-light-surface-container-highest font-label text-xs text-light-on-surface-variant">
                              {q.focusSkill}
                            </span>
                          )}
                        </div>

                        {isCompleted && typeof q.score === 'number' && (
                          <span
                            className={`font-mono text-title-md tabular-nums ${scoreColorClass(q.score)}`}
                          >
                            {q.score}/10
                          </span>
                        )}
                      </div>

                      <p className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {q.questionText}
                      </p>

                      {!isCompleted ? (
                        <div className="flex flex-col gap-1">
                          <textarea
                            rows={4}
                            maxLength={4000}
                            value={value}
                            onChange={(e) =>
                              setDraftAnswers((prev) => ({
                                ...prev,
                                [q.questionNumber]: e.target.value,
                              }))
                            }
                            placeholder={
                              selectedSession.language === 'bn'
                                ? 'এখানে আপনার উত্তর লিখুন...'
                                : 'Type your answer as if you are speaking to the interviewer...'
                            }
                            aria-label={`Answer for question ${q.questionNumber}`}
                            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                          />
                          <div className="flex justify-end">
                            <span className="font-mono text-[11px] text-light-on-surface-variant">
                              {value.length}/4000 chars
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          <div className="rounded border border-light-outline-variant bg-light-surface-container-lowest p-3">
                            <p className="font-label text-[10px] uppercase text-light-on-surface-variant mb-1">
                              Your Answer
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface whitespace-pre-wrap">
                              {q.userAnswer || '(No answer provided)'}
                            </p>
                          </div>

                          {q.feedback && (
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              <strong className="text-light-on-surface">Feedback:</strong>{' '}
                              {q.feedback}
                            </p>
                          )}

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {q.strengths?.length > 0 && (
                              <div className="rounded border border-success/30 bg-success/10 p-3">
                                <p className="font-label text-[10px] uppercase text-emerald-300 mb-1">
                                  Strengths
                                </p>
                                <ul className="list-disc list-inside space-y-1 font-body text-xs text-light-on-surface">
                                  {q.strengths.map((item, idx) => (
                                    <li key={idx}>{item}</li>
                                  ))}
                                </ul>
                              </div>
                            )}

                            {q.improvements?.length > 0 && (
                              <div className="rounded border border-warning/30 bg-warning/10 p-3">
                                <p className="font-label text-[10px] uppercase text-amber-300 mb-1">
                                  How to Improve
                                </p>
                                <ul className="list-disc list-inside space-y-1 font-body text-xs text-light-on-surface">
                                  {q.improvements.map((item, idx) => (
                                    <li key={idx}>{item}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>

                          {q.modelAnswer && (
                            <div className="rounded border border-electric-teal/40 bg-light-secondary-container/30 p-3">
                              <p className="font-label text-[10px] uppercase text-electric-teal mb-1 flex items-center gap-1">
                                <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Model Strong Answer</span>
                              </p>
                              <p className="font-body text-body-sm text-light-on-surface whitespace-pre-wrap">
                                {q.modelAnswer}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* Action Bar for In-Progress Sessions */}
              {selectedSession.status === 'in_progress' && (
                <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    disabled={savingDraft || submitting}
                    onClick={handleSaveDraft}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-on-surface hover:border-coral-accent disabled:opacity-50"
                  >
                    {savingDraft ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Save Draft</span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting || savingDraft || answeredCount === 0}
                    onClick={handleSubmitInterview}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Grading Answers...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" aria-hidden="true" />
                        <span>Submit &amp; Grade Answers</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
