import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FileText,
  GraduationCap,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../components/LocalDevAuthBar';
import { getJobEmployerName } from '../utils/jobDisplayHelpers';
import {
  formatBangladeshSalaryRange,
  formatUnlockHeadline,
  splitLearningGoals,
} from '../utils/skillGapHelpers';

export default function SkillGapPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const isLearner = auth?.user?.role === 'learner' && Boolean(auth?.token);

  const [activeTab, setActiveTab] = useState('gap');
  const [report, setReport] = useState(null);
  const [catalogSkills, setCatalogSkills] = useState([]);
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busySkillIds, setBusySkillIds] = useState(() => new Set());

  const loadGapReport = useCallback(
    async (signal) => {
      if (!isLearner) {
        setReport(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await api.getSkillGap({ signal });
        if (!signal?.aborted) {
          setReport(res);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Unable to load skill gap analysis.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [isLearner]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadGapReport(controller.signal);
    return () => controller.abort();
  }, [loadGapReport, auth?.token, auth?.user?.id]);

  useEffect(() => {
    api
      .getSkills()
      .then((res) => setCatalogSkills(res.skills || []))
      .catch(() => setCatalogSkills([]));
  }, []);

  function setSkillBusy(skillId, busy) {
    setBusySkillIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(String(skillId));
      else next.delete(String(skillId));
      return next;
    });
  }

  async function refreshReport() {
    const controller = new AbortController();
    await loadGapReport(controller.signal);
  }

  async function handleAddGoal(skillId, status = 'learning') {
    if (!skillId || busySkillIds.has(String(skillId))) return;
    setActionError('');
    setSkillBusy(skillId, true);
    try {
      await api.addLearningGoal({ skillId, status });
      await refreshReport();
      if (selectedSkillId === String(skillId)) {
        setSelectedSkillId('');
      }
    } catch (err) {
      setActionError(err.message || 'Could not update learning goal.');
    } finally {
      setSkillBusy(skillId, false);
    }
  }

  async function handleUpdateGoalStatus(skillId, nextStatus) {
    if (!skillId || busySkillIds.has(String(skillId))) return;
    setActionError('');
    setSkillBusy(skillId, true);
    try {
      await api.updateLearningGoal(skillId, { status: nextStatus });
      await refreshReport();
    } catch (err) {
      setActionError(err.message || 'Could not update learning goal status.');
    } finally {
      setSkillBusy(skillId, false);
    }
  }

  async function handleRemoveGoal(skillId) {
    if (!skillId || busySkillIds.has(String(skillId))) return;
    setActionError('');
    setSkillBusy(skillId, true);
    try {
      await api.removeLearningGoal(skillId);
      await refreshReport();
    } catch (err) {
      setActionError(err.message || 'Could not remove learning goal.');
    } finally {
      setSkillBusy(skillId, false);
    }
  }

  const gaps = report?.gaps || [];
  const goals = report?.goals || [];
  const summary = report?.summary || null;
  const { learning, learned } = useMemo(() => splitLearningGoals(goals), [goals]);

  const goalSkillIdSet = useMemo(
    () => new Set(goals.map((g) => String(g.skill?._id || g.skill))),
    [goals]
  );

  const addableSkills = useMemo(
    () => catalogSkills.filter((s) => !goalSkillIdSet.has(String(s._id))),
    [catalogSkills, goalSkillIdSet]
  );

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 md:py-10 flex flex-col gap-6">
      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
        description="Switch to a Learner persona to inspect your ranked Skill Gap and Learning Goals."
      />

      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
              Module 3 • Skill Gap &amp; Goals
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Skill Gap Analyzer &amp; Learning Goals
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl">
            See which missing skills unlock the most open jobs, explore Bangladesh BDT salary averages, and track what you are learning or have learned.
          </p>
        </div>

        {isLearner && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('gap')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md transition-colors ${
                activeTab === 'gap'
                  ? 'bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary'
                  : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <Target className="w-4 h-4" aria-hidden="true" />
              <span>Skill Gap ({gaps.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('goals')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md transition-colors ${
                activeTab === 'goals'
                  ? 'bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary'
                  : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <GraduationCap className="w-4 h-4" aria-hidden="true" />
              <span>Learning Goals ({goals.length})</span>
            </button>
          </div>
        )}
      </header>

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to view your Skill Gap"
          signInPrompt="Select a Learner persona in the Dev Auth bar above to compare your CV and verified skills against open jobs."
          wrongRoleMessage="Skill Gap analysis and Learning Goals are tailored for learners."
        />
      ) : loading ? (
        <div role="status" aria-label="Loading skill gap analysis" className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-52 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-md bg-light-error-container/80 border border-error/50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3 text-light-on-error-container">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-title text-title-md">Could not load skill gap analysis</p>
              <p className="font-body text-body-sm opacity-90 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={refreshReport}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0 hover:opacity-90"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* Summary Strip */}
          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-body-sm font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span className="inline-flex items-center gap-1.5 text-light-on-surface dark:text-dark-on-surface font-label text-label-md">
                <Sparkles className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                <span>Active CV:</span>
                <strong>{summary?.activeCvName || 'None uploaded'}</strong>
              </span>
              <span aria-hidden="true">•</span>
              <span>
                Owned skills: <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{summary?.ownedSkillCount ?? 0}</strong>{' '}
                <span className="opacity-75">
                  ({summary?.cvSkillCount ?? 0} CV, {summary?.verifiedSkillCount ?? 0} verified, {summary?.learnedGoalCount ?? 0} learned)
                </span>
              </span>
              <span aria-hidden="true">•</span>
              <span>
                Open jobs scanned: <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{summary?.totalOpenJobs ?? 0}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <Link
                to="/cv"
                className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>Manage CV</span>
              </Link>
              <Link
                to="/jobs"
                className="inline-flex items-center gap-1.5 font-label text-label-md text-electric-teal hover:underline"
              >
                <Briefcase className="w-4 h-4" aria-hidden="true" />
                <span>Apply Now Board</span>
              </Link>
            </div>
          </section>

          {actionError && (
            <div
              role="alert"
              className="rounded-md bg-light-error-container/80 border border-error/50 px-4 py-3 text-body-sm font-body text-light-on-error-container"
            >
              {actionError}
            </div>
          )}

          {activeTab === 'gap' ? (
            gaps.length === 0 ? (
              <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
                <CheckCircle2 className="w-8 h-8 text-electric-teal" aria-hidden="true" />
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  No missing skills found across open jobs!
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                  {summary?.totalOpenJobs === 0
                    ? 'There are no open jobs posted yet. Once recruiters or Adzuna listings are available, missing skills will appear here ranked by impact.'
                    : 'Your CV, verified skills, and learned goals already cover every skill listed on open jobs.'}
                </p>
                <Link
                  to="/jobs"
                  className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                >
                  Browse Job Matches
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                {gaps.map((gap, index) => {
                  const skillId = String(gap.skill._id);
                  const isBusy = busySkillIds.has(skillId);
                  const isLearning = gap.goalStatus === 'learning';
                  const headline =
                    gap.headline || formatUnlockHeadline(gap.skill.name, gap.unlockedJobCount);

                  return (
                    <article
                      key={skillId}
                      className="h-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 md:p-6 flex flex-col justify-between gap-4"
                    >
                      <div className="flex flex-col gap-3">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-mono text-label-sm tabular-nums">
                              #{index + 1} Impact
                            </span>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                              {gap.skill.category || 'General'}
                            </span>
                          </div>

                          {gap.directQualifyCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-sm">
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Completes {gap.directQualifyCount} role(s)</span>
                            </span>
                          )}
                        </div>

                        <div>
                          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                            {headline}
                          </h2>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                            Required in <strong>{gap.requiredByCount}</strong> open job(s) • Nice-to-have in{' '}
                            <strong>{gap.niceToHaveByCount}</strong> •{' '}
                            <strong className="text-light-on-surface dark:text-dark-on-surface">
                              {gap.recommendedCourseCount}
                            </strong>{' '}
                            course(s)
                          </p>
                        </div>

                        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-3.5 py-2.5">
                          <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Bangladesh Avg Salary Range (BDT)
                          </p>
                          <p className="font-mono text-mono-md text-coral-accent dark:text-dark-primary tabular-nums mt-0.5">
                            {formatBangladeshSalaryRange(gap.bangladeshSalary)}
                          </p>
                        </div>

                        {gap.sampleJobs?.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Sample jobs unlocked:
                            </p>
                            <ul className="space-y-1">
                              {gap.sampleJobs.map((job) => (
                                <li
                                  key={String(job._id)}
                                  className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate"
                                >
                                  • {job.title}{' '}
                                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                    ({getJobEmployerName(job)})
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <footer className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 flex-wrap">
                        <Link
                          to={`/skills/${gap.skill.slug}`}
                          className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline"
                        >
                          <span>Explore Skill Page</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </Link>

                        {isLearning ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleUpdateGoalStatus(skillId, 'learned')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-electric-teal bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md hover:opacity-90 disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            <span>Learning • Mark Learned</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAddGoal(skillId, 'learning')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-60"
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                            <span>Add to Learning Goals</span>
                          </button>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>
            )
          ) : (
            <div className="flex flex-col gap-6">
              {/* Quick Add Any Skill */}
              <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 md:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <label className="flex flex-col gap-1 flex-1">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Add a skill from catalog to your learning goal list
                  </span>
                  <select
                    value={selectedSkillId}
                    onChange={(e) => setSelectedSkillId(e.target.value)}
                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
                  >
                    <option value="">Select a skill...</option>
                    {addableSkills.map((skill) => (
                      <option key={String(skill._id)} value={String(skill._id)}>
                        {skill.name} ({skill.category || 'General'})
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={!selectedSkillId || busySkillIds.has(selectedSkillId)}
                  onClick={() => handleAddGoal(selectedSkillId, 'learning')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50 shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Goal</span>
                </button>
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Currently Learning */}
                <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                      <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        Currently Learning ({learning.length})
                      </h2>
                    </div>
                  </div>
                  {learning.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      No skills currently in progress. Add skills from your Skill Gap tab or the dropdown above.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {learning.map((goal) => {
                        const skillId = String(goal.skill._id);
                        const isBusy = busySkillIds.has(skillId);
                        return (
                          <li
                            key={skillId}
                            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <Link
                                to={`/skills/${goal.skill.slug}`}
                                className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface hover:text-coral-accent hover:underline"
                              >
                                {goal.skill.name}
                              </Link>
                              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {goal.skill.category || 'General'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUpdateGoalStatus(skillId, 'learned')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 disabled:opacity-60"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Mark Learned</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Remove ${goal.skill.name}`}
                                onClick={() => handleRemoveGoal(skillId)}
                                className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-error"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Learned */}
                <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-electric-teal" aria-hidden="true" />
                    <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                      Learned ({learned.length})
                    </h2>
                  </div>
                  {learned.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Skills you mark as learned appear here and are automatically cleared from your missing Skill Gap list.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {learned.map((goal) => {
                        const skillId = String(goal.skill._id);
                        const isBusy = busySkillIds.has(skillId);
                        return (
                          <li
                            key={skillId}
                            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div>
                              <Link
                                to={`/skills/${goal.skill.slug}`}
                                className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface hover:text-coral-accent hover:underline"
                              >
                                {goal.skill.name}
                              </Link>
                              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {goal.skill.category || 'General'}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUpdateGoalStatus(skillId, 'learning')}
                                className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent disabled:opacity-60"
                              >
                                Move to Learning
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                aria-label={`Remove ${goal.skill.name}`}
                                onClick={() => handleRemoveGoal(skillId)}
                                className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-error"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
