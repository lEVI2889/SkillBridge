import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  FileText,
  Filter,
  MapPin,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { LocalDevAuthBar } from '../components/LocalDevAuthBar';
import { ReviewSection } from '../components/reviews/ReviewSection';
import {
  formatJobDeadline,
  formatJobSalary,
  formatJobType,
  getJobEmployerName,
  getMatchBadgeTone,
  getProviderMarketLabel,
  getSafeExternalApplyUrl,
  isJobRemote,
} from '../utils/jobDisplayHelpers';

const DEFAULT_FILTERS = {
  q: '',
  location: '',
  workMode: 'all',
  jobType: 'all',
  minSalary: '',
  maxSalary: '',
  minMatch: 0,
  sort: 'match',
};

const MATCH_BADGE_CLASSES = {
  high: 'bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container border-electric-teal/40',
  medium:
    'bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container border-coral-accent/30',
  low: 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline-variant dark:border-dark-outline-variant',
  none: 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline-variant dark:border-dark-outline-variant',
};

function SaveJobButton({
  isSaved,
  isSaving,
  onClick,
  savedLabel = 'Saved',
  unsavedLabel = 'Save',
}) {
  return (
    <button
      type="button"
      disabled={isSaving}
      onClick={onClick}
      aria-pressed={Boolean(isSaved)}
      aria-label={isSaved ? 'Remove saved job' : 'Save job'}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded border font-label text-label-md transition-colors disabled:opacity-60 ${
        isSaved
          ? 'bg-light-secondary-container dark:bg-dark-secondary-container border-electric-teal text-light-on-secondary-container dark:text-dark-on-secondary-container'
          : 'bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent'
      }`}
    >
      {isSaved ? (
        <BookmarkCheck className="w-4 h-4" aria-hidden="true" />
      ) : (
        <Bookmark className="w-4 h-4" aria-hidden="true" />
      )}
      <span>{isSaved ? savedLabel : unsavedLabel}</span>
    </button>
  );
}

function ApplyReadinessModal({ job, isLearner, isSaving, onToggleSave, onClose }) {
  if (!job) return null;

  const match = job.match;
  const badge = match ? getMatchBadgeTone(match.percentage, match.hasSkillTags) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-readiness-title"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-label text-label-sm uppercase tracking-wide text-coral-accent dark:text-dark-primary">
              Apply Now Readiness
            </p>
            <h2
              id="apply-readiness-title"
              className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface mt-0.5"
            >
              {job.title}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {getJobEmployerName(job)} • {job.location || 'Location not specified'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-light-on-surface"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-mono-md text-coral-accent dark:text-dark-primary tabular-nums">
              {formatJobSalary(job)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {formatJobType(job.jobType)} • {formatJobDeadline(job.deadline)}
            </p>
          </div>
          {badge && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-label-md tabular-nums ${MATCH_BADGE_CLASSES[badge.tone]}`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{badge.label}</span>
            </span>
          )}
        </div>

        {isLearner && match ? (
          <div className="flex flex-col gap-3">
            <div>
              <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface mb-1.5">
                Skills you have ({match.matchedSkills.length})
              </p>
              {match.matchedSkills.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  None of your active CV or verified skills match this role yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {match.matchedSkills.map((skill) => (
                    <span
                      key={String(skill._id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary-container/70 dark:bg-dark-secondary-container/70 font-label text-label-sm text-light-on-secondary-container dark:text-dark-on-secondary-container"
                    >
                      {skill.verified ? (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{skill.name}</span>
                      {skill.verified && <span className="opacity-80">• Verified</span>}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface mb-1.5">
                Missing skills ({match.missingSkills.length})
              </p>
              {match.missingSkills.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-secondary-container dark:text-dark-on-secondary-container">
                  You meet every listed skill requirement for this job!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {match.missingSkills.map((skill) => (
                    <Link
                      key={String(skill._id)}
                      to={`/skills/${skill.slug}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent"
                    >
                      <XCircle className="w-3.5 h-3.5 shrink-0 text-coral-accent" aria-hidden="true" />
                      <span>{skill.name}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Sign in as a Learner and upload your CV to see your personalized skill match breakdown before applying.
          </p>
        )}

        <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/cv"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>Open CV Manager</span>
            </Link>
            {isLearner && (
              <SaveJobButton
                isSaved={Boolean(job.isSaved)}
                isSaving={isSaving}
                onClick={() => onToggleSave(job)}
                savedLabel="Saved"
                unsavedLabel="Save Job"
              />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function JobsBoardPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const isLearner = auth?.user?.role === 'learner' && Boolean(auth?.token);

  const [activeTab, setActiveTab] = useState('all');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [jobs, setJobs] = useState([]);
  const [learnerSkillSummary, setLearnerSkillSummary] = useState(null);
  const [savedCount, setSavedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingIds, setSavingIds] = useState(() => new Set());
  const [selectedReviewJob, setSelectedReviewJob] = useState(null);
  const [applyModalJob, setApplyModalJob] = useState(null);

  const effectiveSort = useMemo(() => {
    if (!isLearner && filters.sort === 'match') {
      return 'newest';
    }
    return filters.sort;
  }, [isLearner, filters.sort]);

  useEffect(() => {
    if (!isLearner && activeTab === 'saved') {
      setActiveTab('all');
    }
  }, [isLearner, activeTab]);

  const fetchBoard = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        if (activeTab === 'saved') {
          if (!isLearner) {
            setJobs([]);
            setSavedCount(0);
            setLoading(false);
            return;
          }
          const res = await api.getSavedJobs({ signal });
          if (signal?.aborted) return;
          setJobs(res.jobs || []);
          setLearnerSkillSummary(res.learnerSkillSummary || null);
          setSavedCount(res.savedCount ?? (res.jobs || []).length);
        } else {
          const res = await api.searchJobs(
            {
              ...filters,
              sort: effectiveSort,
            },
            { signal }
          );
          if (signal?.aborted) return;
          setJobs(res.jobs || []);
          setLearnerSkillSummary(res.learnerSkillSummary || null);
          setSavedCount(res.savedCount ?? 0);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Unable to load jobs right now.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [activeTab, filters, effectiveSort, isLearner]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchBoard(controller.signal);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [fetchBoard, auth?.token, auth?.user?.id]);

  function updateFilter(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }

  function resetFilters() {
    setFilters(DEFAULT_FILTERS);
  }

  async function handleToggleSave(job) {
    if (!isLearner) return;
    const jobId = String(job._id);
    if (savingIds.has(jobId)) return;

    const currentlySaved = Boolean(job.isSaved);
    setSavingIds((prev) => new Set(prev).add(jobId));

    // Optimistic update
    setJobs((prev) => {
      if (activeTab === 'saved' && currentlySaved) {
        return prev.filter((item) => String(item._id) !== jobId);
      }
      return prev.map((item) =>
        String(item._id) === jobId ? { ...item, isSaved: !currentlySaved } : item
      );
    });
    setApplyModalJob((prev) =>
      prev && String(prev._id) === jobId ? { ...prev, isSaved: !currentlySaved } : prev
    );
    setSavedCount((prev) => Math.max(0, prev + (currentlySaved ? -1 : 1)));

    try {
      if (currentlySaved) {
        await api.unsaveJob(jobId);
      } else {
        await api.saveJob(jobId);
      }
    } catch (err) {
      // Rollback on failure
      setError(err.message || 'Could not update saved job.');
      setApplyModalJob((prev) =>
        prev && String(prev._id) === jobId ? { ...prev, isSaved: currentlySaved } : prev
      );
      const controller = new AbortController();
      fetchBoard(controller.signal);
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });
    }
  }

  const hasActiveFilters = Boolean(
    filters.q.trim() ||
      filters.location.trim() ||
      filters.workMode !== 'all' ||
      filters.jobType !== 'all' ||
      filters.minSalary !== '' ||
      filters.maxSalary !== '' ||
      Number(filters.minMatch) > 0
  );

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 md:py-10 flex flex-col gap-6">
      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
        description="Switch to a Learner persona to see personalized job match %, verified skill weighting, and Saved Jobs."
      />

      {/* Page Header & Tabs */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
              Module 3 • Apply Now Board
            </span>
          </div>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Job Matches &amp; Opportunities
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl">
            Compare open SkillBridge and Adzuna roles against your CV and verified skills, spot missing skills, and bookmark roles to apply later.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md transition-colors ${
              activeTab === 'all'
                ? 'bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary'
                : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
            }`}
          >
            <Briefcase className="w-4 h-4" aria-hidden="true" />
            <span>Apply Now</span>
          </button>

          {isLearner && (
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded font-label text-label-md transition-colors ${
                activeTab === 'saved'
                  ? 'bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary'
                  : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <Bookmark className="w-4 h-4" aria-hidden="true" />
              <span>Saved Jobs ({savedCount})</span>
            </button>
          )}
        </div>
      </header>

      {/* Learner Skill Context Banner */}
      {isLearner ? (
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-body-sm font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              <Sparkles className="w-4 h-4 text-coral-accent" aria-hidden="true" />
              <span>Active CV:</span>
              <strong>{learnerSkillSummary?.activeCvName || 'None uploaded yet'}</strong>
            </span>
            <span aria-hidden="true">•</span>
            <span>
              Mapped CV skills:{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {learnerSkillSummary?.cvSkillCount ?? 0}
              </strong>
            </span>
            <span aria-hidden="true">•</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-4 h-4 text-electric-teal" aria-hidden="true" />
              Verified skills:{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {learnerSkillSummary?.verifiedSkillCount ?? 0}
              </strong>
              <span className="opacity-75">(weighted 100% vs 70% CV)</span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              to="/skill-gap"
              className="inline-flex items-center gap-1.5 font-label text-label-md text-electric-teal hover:underline"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>View Skill Gap</span>
            </Link>
            <Link
              to="/cv"
              className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>
                {(learnerSkillSummary?.totalMappedSkillCount ?? 0) === 0
                  ? 'Add CV skills to unlock Match %'
                  : 'Manage CV & skills'}
              </span>
            </Link>
          </div>
        </section>
      ) : (
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Viewing public jobs without learner match scores. Select a <strong>Learner</strong> persona above to see your personalized Match %, matched/missing skill chips, and Saved Jobs.
          </p>
        </section>
      )}

      {/* Search & Filters (Apply Now tab) */}
      {activeTab === 'all' && (
        <section
          aria-label="Job search and filters"
          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 md:p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-coral-accent" aria-hidden="true" />
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Search &amp; Filters
              </h2>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Keyword or Skill
              </span>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={filters.q}
                  onChange={(e) => updateFilter('q', e.target.value)}
                  placeholder="React, Backend, Dhaka..."
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm pl-9 pr-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Location
              </span>
              <div className="relative">
                <MapPin
                  className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={filters.location}
                  onChange={(e) => updateFilter('location', e.target.value)}
                  placeholder="Dhaka, London..."
                  className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm pl-9 pr-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Work Mode
              </span>
              <select
                value={filters.workMode}
                onChange={(e) => updateFilter('workMode', e.target.value)}
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              >
                <option value="all">All (Remote &amp; Onsite)</option>
                <option value="remote">Remote only</option>
                <option value="onsite">Onsite only</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Job Type
              </span>
              <select
                value={filters.jobType}
                onChange={(e) => updateFilter('jobType', e.target.value)}
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              >
                <option value="all">All types</option>
                <option value="full-time">Full-time</option>
                <option value="part-time">Part-time</option>
                <option value="internship">Internship</option>
                <option value="contract">Contract</option>
                <option value="remote">Remote</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Min Salary
              </span>
              <input
                type="number"
                min="0"
                value={filters.minSalary}
                onChange={(e) => updateFilter('minSalary', e.target.value)}
                placeholder="e.g. 30000"
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Max Salary
              </span>
              <input
                type="number"
                min="0"
                value={filters.maxSalary}
                onChange={(e) => updateFilter('maxSalary', e.target.value)}
                placeholder="e.g. 120000"
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Min Match %:{' '}
                <strong className="tabular-nums">
                  {isLearner ? `${filters.minMatch}%` : 'Learner only'}
                </strong>
              </span>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                disabled={!isLearner}
                value={isLearner ? filters.minMatch : 0}
                onChange={(e) => updateFilter('minMatch', Number(e.target.value))}
                className="w-full accent-coral-accent disabled:opacity-40 mt-2"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Sort By
              </span>
              <select
                value={effectiveSort}
                onChange={(e) => updateFilter('sort', e.target.value)}
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              >
                {isLearner && <option value="match">Best Match %</option>}
                <option value="newest">Newest first</option>
                <option value="salary">Highest salary</option>
              </select>
            </label>
          </div>
        </section>
      )}

      {/* Results Count */}
      {!loading && !error && (
        <div className="flex items-center justify-between text-body-sm font-body text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span>
            Showing <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{jobs.length}</strong>{' '}
            {activeTab === 'saved' ? 'saved job(s)' : 'open job(s)'}
          </span>
        </div>
      )}

      {/* Main List */}
      {loading ? (
        <div
          role="status"
          aria-label="Loading jobs"
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-64 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 animate-pulse flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="h-5 w-28 rounded-full bg-light-surface-container-high" />
                <div className="h-6 w-3/4 rounded bg-light-surface-container-high" />
                <div className="h-4 w-1/2 rounded bg-light-surface-container-high" />
              </div>
              <div className="h-9 w-full rounded bg-light-surface-container-high" />
            </div>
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
              <p className="font-title text-title-md">Could not load jobs</p>
              <p className="font-body text-body-sm opacity-90 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const controller = new AbortController();
              fetchBoard(controller.signal);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0 hover:opacity-90"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-10 text-center flex flex-col items-center gap-3">
          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {activeTab === 'saved' ? 'No saved jobs yet' : 'No matching jobs found'}
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            {activeTab === 'saved'
              ? 'Bookmark jobs from the Apply Now tab to keep track of roles you want to revisit.'
              : 'Try broadening your keyword, salary, or minimum match % filters.'}
          </p>
          {activeTab === 'saved' ? (
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              Browse Apply Now Jobs
            </button>
          ) : (
            hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
              >
                Reset Filters
              </button>
            )
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          {jobs.map((job) => {
            const isAdzuna = job.source === 'adzuna';
            const remote = isJobRemote(job);
            const providerMarketLabel = getProviderMarketLabel(job);
            const applyUrl = isAdzuna ? getSafeExternalApplyUrl(job.externalUrl) : null;
            const match = job.match;
            const matchBadge = match
              ? getMatchBadgeTone(match.percentage, match.hasSkillTags)
              : null;
            const reqSkills = job.requiredSkills || [];
            const niceSkills = job.niceToHaveSkills || [];
            const isSaving = savingIds.has(String(job._id));

            return (
              <article
                key={job._id}
                className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-3">
                  {/* Top Badges + Match % */}
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-sm">
                        {formatJobType(job.jobType)}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                        {remote ? 'Remote' : 'Onsite'}
                      </span>
                      {providerMarketLabel && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                          {providerMarketLabel}
                        </span>
                      )}
                    </div>

                    {matchBadge && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-label-sm tabular-nums ${MATCH_BADGE_CLASSES[matchBadge.tone]}`}
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{matchBadge.label}</span>
                      </span>
                    )}
                  </div>

                  {/* Title & Employer */}
                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {job.title}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {getJobEmployerName(job)} •{' '}
                      {(typeof job.location === 'string' && job.location.trim()) ||
                        'Location not specified'}
                    </p>
                  </div>

                  {/* Salary & Verified Boost */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-mono-md text-coral-accent dark:text-dark-primary tabular-nums">
                      {formatJobSalary(job)}
                    </p>
                    {match && match.verifiedMatchCount > 0 && (
                      <span className="inline-flex items-center gap-1 font-label text-label-sm text-electric-teal">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {match.verifiedMatchCount} verified boost
                        </span>
                      </span>
                    )}
                  </div>

                  {job.description ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                      {job.description}
                    </p>
                  ) : (
                    <p className="font-body text-body-sm text-light-on-surface-variant/75 italic">
                      No description provided.
                    </p>
                  )}

                  {/* Skill Breakdown */}
                  {isLearner && match ? (
                    match.hasSkillTags ? (
                      <div className="flex flex-col gap-2 pt-1">
                        {match.matchedSkills.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                              Have:
                            </span>
                            {match.matchedSkills.map((skill) => (
                              <span
                                key={String(skill._id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-light-secondary-container/70 dark:bg-dark-secondary-container/70 font-label text-label-sm text-light-on-secondary-container dark:text-dark-on-secondary-container"
                              >
                                {skill.verified ? (
                                  <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                <span>{skill.name}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {match.missingSkills.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                              Missing:
                            </span>
                            {match.missingSkills.map((skill) => (
                              <Link
                                key={String(skill._id)}
                                to={`/skills/${skill.slug}`}
                                title={`Learn ${skill.name}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent hover:text-coral-accent"
                              >
                                <XCircle className="w-3 h-3 shrink-0 text-coral-accent" aria-hidden="true" />
                                <span>{skill.name}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant italic">
                        No skill tags listed on this posting yet.
                      </p>
                    )
                  ) : (
                    (reqSkills.length > 0 || niceSkills.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {reqSkills.map((skill) => (
                          <span
                            key={skill._id || skill}
                            className="px-2.5 py-0.5 rounded bg-light-secondary-container/70 dark:bg-dark-secondary-container/70 font-label text-label-sm text-light-on-secondary-container dark:text-dark-on-secondary-container"
                          >
                            {skill.name || skill}
                          </span>
                        ))}
                        {niceSkills.map((skill) => (
                          <span
                            key={skill._id || skill}
                            className="px-2.5 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          >
                            +{skill.name || skill}
                          </span>
                        ))}
                      </div>
                    )
                  )}
                </div>

                {/* Footer Actions */}
                <footer className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {formatJobDeadline(job.deadline)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedReviewJob((prev) => (prev?._id === job._id ? null : job))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-coral-accent"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {selectedReviewJob?._id === job._id ? 'Hide Reviews' : 'Reviews & Report'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {isLearner && (
                      <SaveJobButton
                        isSaved={Boolean(job.isSaved)}
                        isSaving={isSaving}
                        onClick={() => handleToggleSave(job)}
                      />
                    )}
                    {isAdzuna ? (
                      applyUrl ? (
                        <a
                          href={applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                        >
                          <span>Apply on Adzuna</span>
                          <ExternalLink className="w-4 h-4" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="font-label text-label-md text-light-on-surface-variant">
                          Apply link unavailable
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => setApplyModalJob(job)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                      >
                        <span>Apply Now</span>
                      </button>
                    )}
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {selectedReviewJob && (
        <div className="mt-2">
          <ReviewSection
            targetType="job"
            targetId={selectedReviewJob._id}
            targetTitle={selectedReviewJob.title}
            auth={auth}
          />
        </div>
      )}

      <ApplyReadinessModal
        job={applyModalJob}
        isLearner={isLearner}
        isSaving={applyModalJob ? savingIds.has(String(applyModalJob._id)) : false}
        onToggleSave={handleToggleSave}
        onClose={() => setApplyModalJob(null)}
      />
    </main>
  );
}
