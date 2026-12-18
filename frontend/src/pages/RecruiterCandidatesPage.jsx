// ============================================================
// FILE: pages/RecruiterCandidatesPage.jsx
// PURPOSE: Module 3 Tier B (Hiring Partner / Recruiter side) —
//          Search anonymized candidates ranked by match %, filter
//          by verified skills & assessment scores, shortlist, send
//          interview invites, view contact ONLY after accept, and
//          record hiring outcomes (interviewed, hired, rejected)
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Lock,
  LogOut,
  Mail,
  Search,
  Send,
  ShieldAlert,
  Unlock,
  UserCheck,
  Users,
} from 'lucide-react';
import { api } from '../api/client';

const STAGE_BADGE = {
  shortlisted: 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant',
  invited: 'bg-warning/20 text-amber-300 border-warning/40',
  interviewed: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40',
  hired: 'bg-success/20 text-emerald-300 border-success/40',
  rejected: 'bg-light-error-container text-light-on-error-container border-error/40',
};

export default function RecruiterCandidatesPage({
  auth,
  devPersonas,
  onSelectPersona,
  onSignOut,
}) {
  const [activeTab, setActiveTab] = useState('search');
  const [skills, setSkills] = useState([]);
  const [myJobs, setMyJobs] = useState([]);

  // Search filters
  const [jobId, setJobId] = useState('');
  const [selectedSkillIds, setSelectedSkillIds] = useState([]);
  const [minAssessmentScore, setMinAssessmentScore] = useState('');
  const [minMatch, setMinMatch] = useState('');
  const [keyword, setKeyword] = useState('');

  // Results & pipeline state
  const [candidates, setCandidates] = useState([]);
  const [pipeline, setPipeline] = useState([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [loadingPipeline, setLoadingPipeline] = useState(false);
  const [banner, setBanner] = useState(null);

  // Invite modal/inline form state
  const [invitingPipelineId, setInvitingPipelineId] = useState(null);
  const [inviteMessage, setInviteMessage] = useState('');
  const [interviewScheduledAt, setInterviewScheduledAt] = useState('');

  // Outcome inline notes state
  const [outcomeNotesById, setOutcomeNotesById] = useState({});
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);

  useEffect(() => {
    api
      .getSkills()
      .then((res) => setSkills(res.skills || []))
      .catch(() => {});
  }, []);

  const loadRecruiterMeta = useCallback(async () => {
    if (!auth.token || auth.user?.role !== 'recruiter') {
      setMyJobs([]);
      setCandidates([]);
      setPipeline([]);
      return;
    }
    try {
      const jobsRes = await api.getMyJobs();
      setMyJobs(jobsRes.jobs || []);
    } catch {
      setMyJobs([]);
    }
  }, [auth.token, auth.user?.role]);

  const runSearch = useCallback(async () => {
    if (!auth.token || auth.user?.role !== 'recruiter') return;
    setLoadingSearch(true);
    try {
      const res = await api.searchAnonymizedCandidates({
        jobId,
        verifiedSkillIds: selectedSkillIds.join(','),
        minAssessmentScore,
        minMatch,
        q: keyword,
      });
      setCandidates(res.candidates || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to search candidates.' });
    } finally {
      setLoadingSearch(false);
    }
  }, [auth.token, auth.user?.role, jobId, selectedSkillIds, minAssessmentScore, minMatch, keyword]);

  const loadPipeline = useCallback(async () => {
    if (!auth.token || auth.user?.role !== 'recruiter') return;
    setLoadingPipeline(true);
    try {
      const res = await api.getHiringPipeline(stageFilter === 'all' ? '' : stageFilter);
      setPipeline(res.pipeline || []);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to load hiring pipeline.' });
    } finally {
      setLoadingPipeline(false);
    }
  }, [auth.token, auth.user?.role, stageFilter]);

  useEffect(() => {
    loadRecruiterMeta();
    runSearch();
    loadPipeline();
  }, [loadRecruiterMeta, runSearch, loadPipeline, auth.user?.id]);

  function toggleVerifiedSkill(skillId) {
    setSelectedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  }

  async function handleShortlist(candidate) {
    try {
      const res = await api.shortlistCandidate({
        candidateId: candidate.candidateId,
        jobId: jobId || null,
        matchPercentage: candidate.matchPercentage,
      });
      setBanner({ type: 'success', text: res.message || 'Candidate shortlisted.' });
      await Promise.all([runSearch(), loadPipeline()]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not shortlist candidate.' });
    }
  }

  async function handleSendInvite(e) {
    e.preventDefault();
    if (!invitingPipelineId) return;
    try {
      const res = await api.sendInterviewInvite(invitingPipelineId, {
        inviteMessage,
        interviewScheduledAt: interviewScheduledAt || null,
      });
      setInvitingPipelineId(null);
      setInviteMessage('');
      setInterviewScheduledAt('');
      setBanner({ type: 'success', text: res.message || 'Interview invite sent!' });
      await Promise.all([loadPipeline(), runSearch()]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to send invite.' });
    }
  }

  async function handleRecordOutcome(pipelineId, outcome) {
    try {
      const res = await api.recordHiringOutcome(pipelineId, {
        outcome,
        outcomeNotes: outcomeNotesById[pipelineId] || '',
      });
      setBanner({ type: 'success', text: res.message || `Recorded outcome: ${outcome}` });
      await Promise.all([loadPipeline(), runSearch()]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not record hiring outcome.' });
    }
  }

  async function handleRemove(pipelineId) {
    try {
      await api.removeFromPipeline(pipelineId);
      setConfirmRemoveId(null);
      setBanner({ type: 'info', text: 'Removed from hiring pipeline.' });
      await Promise.all([loadPipeline(), runSearch()]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to remove candidate.' });
    }
  }

  async function handleDevSignIn(personaId) {
    try {
      const user = await onSelectPersona(personaId);
      setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-6 md:py-10 flex flex-col gap-6 md:gap-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase text-coral-accent">
            Hiring Partner Workspace • Module 3
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            Anonymized Talent Search &amp; Hiring Pipeline
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Discover candidates ranked by skill match and verified assessment scores. Contact details stay protected until the candidate accepts your invite.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="px-4 py-2 rounded bg-light-surface-container-lowest border border-light-outline-variant flex items-center gap-2">
            <Users className="w-4 h-4 text-coral-accent" aria-hidden="true" />
            <span className="font-body text-body-sm text-light-on-surface-variant">In Pipeline:</span>
            <span className="font-mono text-title-md text-coral-accent">{pipeline.length}</span>
          </div>
        </div>
      </div>

      {/* Local Dev Auth Bar */}
      {devPersonas.length > 0 && (
        <section className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label text-label-md uppercase tracking-wide text-coral-accent">
                Local Dev Auth (Disabled in Production)
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Sign in as a Recruiter (Hiring Partner) to search anonymized candidates, or switch to a Learner on <code className="font-mono text-xs">/cv</code> to accept invites.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {devPersonas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleDevSignIn(p.id)}
                  className={`rounded border px-3 py-1.5 font-label text-label-md transition-colors ${
                    auth.user?.id === p.id
                      ? 'border-light-secondary bg-light-secondary text-light-on-secondary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-coral-accent/60'
                  }`}
                >
                  {p.name}
                </button>
              ))}
              {auth.user && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 rounded border border-light-outline-variant px-3 py-1.5 font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded border px-4 py-3 font-body text-body-sm ${
            banner.type === 'error'
              ? 'border-error/50 bg-light-error-container text-light-on-error-container'
              : 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-label text-label-md opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {!auth.token ? (
        <div className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-8 text-center">
          <h2 className="font-title text-title-lg text-light-on-surface">
            Sign in as a Recruiter (Hiring Partner)
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant mt-1">
            Select a recruiter persona above to search anonymized talent and manage your hiring pipeline.
          </p>
        </div>
      ) : auth.user?.role !== 'recruiter' ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex items-start gap-3 text-light-on-error-container"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-title text-title-md">Recruiter Role Required</h2>
            <p className="font-body text-body-sm mt-1">
              You are signed in as <strong className="uppercase">{auth.user?.role}</strong>. Switch to a recruiter persona to access candidate search.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {/* Tabs */}
          <div className="flex flex-wrap gap-2 border-b border-light-outline-variant pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('search')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg ${
                activeTab === 'search'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant'
              }`}
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Search Anonymized Talent ({candidates.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pipeline')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg ${
                activeTab === 'pipeline'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant'
              }`}
            >
              <UserCheck className="w-4 h-4" aria-hidden="true" />
              <span>Hiring Pipeline ({pipeline.length})</span>
            </button>
          </div>

          {activeTab === 'search' ? (
            <div className="flex flex-col gap-6">
              {/* Filter Bar */}
              <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Rank Against Job
                    </label>
                    <select
                      value={jobId}
                      onChange={(e) => setJobId(e.target.value)}
                      className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2"
                    >
                      <option value="">All Candidates (Readiness Rank)</option>
                      {myJobs.map((j) => (
                        <option key={j._id} value={j._id}>
                          {j.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Min Assessment Score (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={minAssessmentScore}
                      onChange={(e) => setMinAssessmentScore(e.target.value)}
                      placeholder="e.g. 75"
                      className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Min Match %
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={minMatch}
                      onChange={(e) => setMinMatch(e.target.value)}
                      placeholder="e.g. 50"
                      className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="font-label text-label-sm text-light-on-surface-variant">
                      Keyword (Role or Skill)
                    </label>
                    <input
                      type="text"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      placeholder="e.g. Frontend, React"
                      className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2"
                    />
                  </div>
                </div>

                {/* Verified Skills Multi-Select Chips */}
                {skills.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Filter by Verified Skills:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {skills.slice(0, 18).map((skill) => {
                        const active = selectedSkillIds.includes(skill._id);
                        return (
                          <button
                            key={skill._id}
                            type="button"
                            onClick={() => toggleVerifiedSkill(skill._id)}
                            className={`px-2.5 py-1 rounded-full border font-label text-label-sm transition-colors ${
                              active
                                ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                                : 'border-light-outline-variant text-light-on-surface-variant hover:border-coral-accent/60'
                            }`}
                          >
                            {skill.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={runSearch}
                    disabled={loadingSearch}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>{loadingSearch ? 'Searching...' : 'Apply Filters'}</span>
                  </button>
                </div>
              </section>

              {/* Candidate Cards */}
              {loadingSearch ? (
                <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                  Searching anonymized candidates...
                </div>
              ) : candidates.length === 0 ? (
                <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                  No anonymized candidates matched your current filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {candidates.map((cand) => (
                    <article
                      key={cand.candidateId}
                      className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-title text-title-md text-light-on-surface">
                              {cand.anonymousLabel}
                            </h3>
                            {cand.pipeline?.contactRevealed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success/20 text-emerald-300 border border-success/40 font-label text-label-sm">
                                <Unlock className="w-3 h-3" aria-hidden="true" />
                                <span>Accepted</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm">
                                <Lock className="w-3 h-3" aria-hidden="true" />
                                <span>Contact Hidden</span>
                              </span>
                            )}
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                            Target Role: {cand.targetRole || 'Not specified'}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="font-mono text-2xl font-bold text-coral-accent">
                            {cand.matchPercentage}%
                          </span>
                          <p className="font-label text-label-sm text-light-on-surface-variant">
                            Match Score
                          </p>
                        </div>
                      </div>

                      {/* Assessment & Verified Skills */}
                      <div className="flex flex-wrap items-center gap-2 text-body-sm">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-xs text-light-on-surface">
                          <Award className="w-3.5 h-3.5 text-coral-accent" aria-hidden="true" />
                          Top Quiz Score:{' '}
                          {cand.highestAssessmentScore !== null
                            ? `${cand.highestAssessmentScore}%`
                            : 'N/A'}
                        </span>
                      </div>

                      {cand.verifiedSkills?.length > 0 && (
                        <div>
                          <p className="font-label text-label-sm text-emerald-300 mb-1">
                            Verified Skills:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {cand.verifiedSkills.map((vs) => (
                              <span
                                key={vs.skillId}
                                className="px-2 py-0.5 rounded bg-success/15 border border-success/40 text-emerald-200 font-label text-label-sm"
                              >
                                {vs.name}
                                {vs.assessmentScore !== null ? ` (${vs.assessmentScore}%)` : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {cand.cvSkills?.length > 0 && (
                        <div>
                          <p className="font-label text-label-sm text-light-on-surface-variant mb-1">
                            CV Skills:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {cand.cvSkills.map((s, idx) => (
                              <span
                                key={`${s.name}-${idx}`}
                                className="px-2 py-0.5 rounded bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm"
                              >
                                {s.name} ({s.level})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {cand.pipeline?.contactRevealed && cand.pipeline?.contactDetails && (
                        <div className="rounded border border-success/40 bg-success/10 p-3 text-body-sm text-emerald-200">
                          <p className="font-semibold">{cand.pipeline.contactDetails.name}</p>
                          <p className="font-mono text-xs">{cand.pipeline.contactDetails.email}</p>
                        </div>
                      )}

                      <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between gap-2 mt-auto">
                        {cand.pipeline ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('pipeline')}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-coral-accent hover:bg-light-surface-container-high"
                          >
                            Manage in Pipeline ({cand.pipeline.stage})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleShortlist(cand)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90"
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            <span>Shortlist Candidate</span>
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* ===== Hiring Pipeline Tab ===== */
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {['all', 'shortlisted', 'invited', 'interviewed', 'hired', 'rejected'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStageFilter(st)}
                    className={`px-3 py-1.5 rounded-full border font-label text-label-sm uppercase ${
                      stageFilter === st
                        ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                        : 'border-light-outline-variant text-light-on-surface-variant'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {loadingPipeline ? (
                <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                  Loading pipeline...
                </div>
              ) : pipeline.length === 0 ? (
                <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                  No shortlisted candidates yet. Search anonymized talent and shortlist candidates first.
                </div>
              ) : (
                <div className="flex flex-col gap-4">
                  {pipeline.map((item) => (
                    <article
                      key={item._id}
                      className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-title text-title-md text-light-on-surface">
                              {item.anonymousLabel}
                            </h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full border font-label text-label-sm uppercase ${
                                STAGE_BADGE[item.stage] || STAGE_BADGE.shortlisted
                              }`}
                            >
                              {item.stage}
                            </span>
                            <span className="font-mono text-xs text-coral-accent">
                              {item.matchPercentageAtShortlist}% Match
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                            Job: <strong>{item.jobTitle}</strong> • Candidate Response:{' '}
                            <span className="uppercase font-mono text-xs">
                              {item.candidateResponse}
                            </span>
                          </p>
                        </div>

                        {/* Contact Privacy Box */}
                        <div className="rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2 text-body-sm">
                          {item.contactRevealed && item.contactDetails ? (
                            <div className="flex items-center gap-2 text-emerald-300">
                              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <div>
                                <p className="font-semibold">{item.contactDetails.name}</p>
                                <p className="font-mono text-xs">{item.contactDetails.email}</p>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 text-light-on-surface-variant">
                              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Contact hidden until candidate accepts invite</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Send Invite Inline Form */}
                      {invitingPipelineId === item._id ? (
                        <form
                          onSubmit={handleSendInvite}
                          className="rounded border border-coral-accent/50 bg-light-surface-container-low p-4 flex flex-col gap-3"
                        >
                          <label className="font-label text-label-md text-light-on-surface">
                            Interview Invite Message
                          </label>
                          <textarea
                            rows={2}
                            required
                            value={inviteMessage}
                            onChange={(e) => setInviteMessage(e.target.value)}
                            placeholder="We liked your verified skills and would love to invite you for a 30-min technical interview..."
                            className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-2"
                          />
                          <div className="flex flex-wrap items-center gap-3">
                            <input
                              type="datetime-local"
                              value={interviewScheduledAt}
                              onChange={(e) => setInterviewScheduledAt(e.target.value)}
                              className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-3 py-1.5"
                            />
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Send Invite</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setInvitingPipelineId(null)}
                              className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : null}

                      {/* Outcome & Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setInvitingPipelineId(item._id);
                              setInviteMessage(item.inviteMessage || '');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md hover:border-coral-accent/70"
                          >
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              {item.candidateResponse === 'none' ? 'Send Interview Invite' : 'Resend / Update Invite'}
                            </span>
                          </button>

                          <input
                            type="text"
                            value={outcomeNotesById[item._id] ?? item.outcomeNotes ?? ''}
                            onChange={(e) =>
                              setOutcomeNotesById((prev) => ({ ...prev, [item._id]: e.target.value }))
                            }
                            placeholder="Outcome notes (optional)"
                            className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-xs px-2.5 py-1.5"
                          />

                          <button
                            type="button"
                            disabled={!item.contactRevealed}
                            title={
                              item.contactRevealed
                                ? 'Mark Interviewed'
                                : 'Candidate must accept invite first'
                            }
                            onClick={() => handleRecordOutcome(item._id, 'interviewed')}
                            className="px-3 py-1.5 rounded border border-indigo-400/50 bg-indigo-500/15 text-indigo-200 font-label text-label-sm disabled:opacity-40"
                          >
                            Mark Interviewed
                          </button>

                          <button
                            type="button"
                            disabled={!item.contactRevealed}
                            title={
                              item.contactRevealed
                                ? 'Mark Hired'
                                : 'Candidate must accept invite first'
                            }
                            onClick={() => handleRecordOutcome(item._id, 'hired')}
                            className="px-3 py-1.5 rounded border border-success/50 bg-success/20 text-emerald-200 font-label text-label-sm disabled:opacity-40"
                          >
                            Mark Hired
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRecordOutcome(item._id, 'rejected')}
                            className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm"
                          >
                            Reject
                          </button>
                        </div>

                        {confirmRemoveId === item._id ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRemove(item._id)}
                              className="px-3 py-1.5 rounded bg-error text-on-error font-label text-label-sm"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="px-2 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(item._id)}
                            className="px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
