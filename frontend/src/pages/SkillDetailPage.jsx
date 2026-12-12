// ============================================================
// FILE: pages/SkillDetailPage.jsx
// PURPOSE: Skill Page linked from Module 2 AI Suggested Skills & Module 3 Skill Gap
// ============================================================

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  MessageSquare,
  Plus,
  Star,
  Tag,
  ThumbsUp,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { LocalDevAuthBar } from '../components/LocalDevAuthBar';
import { formatJobSalary, getJobEmployerName } from '../utils/jobDisplayHelpers';
import { formatBangladeshSalaryRange } from '../utils/skillGapHelpers';

export default function SkillDetailPage({
  auth = null,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const { slug } = useParams();
  const isLearner = auth?.user?.role === 'learner' && Boolean(auth?.token);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [goalBusy, setGoalBusy] = useState(false);
  const [goalError, setGoalError] = useState('');

  const loadSkill = useCallback(
    async (signal) => {
      setLoading(true);
      setNotFound(false);
      setGoalError('');
      try {
        const res = await api.getSkillBySlug(slug, { signal });
        if (!signal?.aborted) {
          setData(res);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setNotFound(true);
        setData(null);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [slug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSkill(controller.signal);
    return () => controller.abort();
  }, [loadSkill, auth?.token, auth?.user?.id]);

  async function handleGoalAction(action) {
    if (!isLearner || !data?.skill?._id || goalBusy) return;
    setGoalBusy(true);
    setGoalError('');
    const skillId = data.skill._id;
    try {
      if (action === 'add') {
        const res = await api.addLearningGoal({ skillId, status: 'learning' });
        setData((prev) => (prev ? { ...prev, learningGoal: res.goal } : prev));
      } else if (action === 'learned' || action === 'learning') {
        const res = await api.updateLearningGoal(skillId, { status: action });
        setData((prev) => (prev ? { ...prev, learningGoal: res.goal } : prev));
      } else if (action === 'remove') {
        await api.removeLearningGoal(skillId);
        setData((prev) => (prev ? { ...prev, learningGoal: null } : prev));
      }
    } catch (err) {
      setGoalError(err.message || 'Could not update learning goal.');
    } finally {
      setGoalBusy(false);
    }
  }

  const jobsList = data?.unlockedJobs?.length ? data.unlockedJobs : data?.relatedJobs || [];
  const demand = data?.demand || {
    openJobCount: jobsList.length,
    totalOpenJobs: jobsList.length,
    demandPercent: 0,
    requiredCount: 0,
    niceToHaveCount: 0,
  };
  const bangladeshSalary = data?.bangladeshSalary || null;
  const relatedCourses = data?.relatedCourses || [];
  const relatedDiscussions = data?.relatedDiscussions || [];
  const learningGoal = data?.learningGoal || null;

  return (
    <main className="max-w-[1150px] mx-auto px-4 md:px-6 py-8 md:py-10 flex flex-col gap-6">
      {devPersonas?.length > 0 && (
        <LocalDevAuthBar
          devPersonas={devPersonas}
          authUser={auth?.user}
          onSelectPersona={onSelectPersona}
          onSignOut={onSignOut}
          description="Switch to a Learner persona to track this skill as a learning goal and preview job Match % gains."
        />
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Link
          to="/skill-gap"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Skill Gap Analyzer</span>
        </Link>
        <Link
          to="/jobs"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-electric-teal hover:underline"
        >
          <Briefcase className="w-4 h-4" aria-hidden="true" />
          <span>Apply Now Jobs</span>
        </Link>
        <Link
          to="/cv"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:underline"
        >
          <span>CV Manager</span>
        </Link>
      </div>

      {loading ? (
        <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Loading skill details...
        </div>
      ) : notFound || !data?.skill ? (
        <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-8 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Tag className="w-5 h-5 text-coral-accent" aria-hidden="true" />
            <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface capitalize">
              {String(slug || '').replace(/-/g, ' ')}
            </h1>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            This suggested skill is not in the seeded SkillBridge catalog yet, so job/course links are not populated yet. You can still add it manually on your CV or browse courses below.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/courses"
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              Browse Courses
            </Link>
            <Link
              to="/cv"
              className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              Return to My CVs
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Hero Card + Learning Goal Controls */}
          <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm uppercase">
                  {data.skill.category || 'General'}
                </span>
                <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  /{data.skill.slug}
                </span>
              </div>
              <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                {data.skill.name}
              </h1>
              {data.skill.description && (
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl">
                  {data.skill.description}
                </p>
              )}
              {data.skill.aliases?.length > 0 && (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Also known as: {data.skill.aliases.join(', ')}
                </p>
              )}
            </div>

            {isLearner && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!learningGoal ? (
                  <button
                    type="button"
                    disabled={goalBusy}
                    onClick={() => handleGoalAction('add')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add to Learning Goals</span>
                  </button>
                ) : learningGoal.status === 'learning' ? (
                  <>
                    <button
                      type="button"
                      disabled={goalBusy}
                      onClick={() => handleGoalAction('learned')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-electric-teal bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md hover:opacity-90 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Learning • Mark Learned</span>
                    </button>
                    <button
                      type="button"
                      disabled={goalBusy}
                      aria-label="Remove learning goal"
                      onClick={() => handleGoalAction('remove')}
                      className="p-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={goalBusy}
                      onClick={() => handleGoalAction('learning')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-electric-teal bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md hover:opacity-90 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Learned ✓ (Move to Learning)</span>
                    </button>
                    <button
                      type="button"
                      disabled={goalBusy}
                      aria-label="Remove learning goal"
                      onClick={() => handleGoalAction('remove')}
                      className="p-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {goalError && (
            <div
              role="alert"
              className="rounded-md bg-light-error-container/80 border border-error/50 px-4 py-3 text-body-sm font-body text-light-on-error-container"
            >
              {goalError}
            </div>
          )}

          {/* Demand & Bangladesh Salary Strip */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-coral-accent">
                <TrendingUp className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase tracking-wide">
                  Market Demand
                </span>
              </div>
              <p className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {demand.openJobCount} open {demand.openJobCount === 1 ? 'job' : 'jobs'}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {demand.totalOpenJobs > 0
                  ? `${demand.demandPercent}% of open roles (${demand.requiredCount} required)`
                  : 'No open roles listed yet'}
              </p>
            </div>

            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-electric-teal">
                <Briefcase className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase tracking-wide">
                  Avg Salary in Bangladesh
                </span>
              </div>
              <p className="font-mono text-title-md text-coral-accent dark:text-dark-primary tabular-nums">
                {formatBangladeshSalaryRange(bangladeshSalary)}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {bangladeshSalary?.sampleCount > 0
                  ? `Based on ${bangladeshSalary.sampleCount} BDT job posting(s)`
                  : 'Calculated from BDT job postings'}
              </p>
            </div>

            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-coral-accent">
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-sm uppercase tracking-wide">
                  Learning Ecosystem
                </span>
              </div>
              <p className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {relatedCourses.length} course(s) • {relatedDiscussions.length} thread(s)
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Approved courses and community Q&amp;A
              </p>
            </div>
          </section>

          {/* Jobs Unlocked + Courses + Discussions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Jobs Unlocked */}
            <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                  <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    Jobs Unlocked by {data.skill.name}
                  </h2>
                </div>
                <Link
                  to="/jobs"
                  className="inline-flex items-center gap-1 font-label text-label-sm text-coral-accent hover:underline"
                >
                  <span>All jobs</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
              {jobsList.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No open jobs tagged with {data.skill.name} right now.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {jobsList.map((job) => (
                    <li
                      key={String(job._id)}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div>
                          <p className="font-body text-body-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                            {job.title}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {getJobEmployerName(job)} • {job.location || 'Location not specified'}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {job.isRequired ? 'Required' : 'Nice-to-have'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-mono text-label-sm text-coral-accent dark:text-dark-primary tabular-nums">
                          {formatJobSalary(job)}
                        </span>
                        {isLearner &&
                          job.currentMatchPercentage !== undefined &&
                          !job.learnerAlreadyHasSkill && (
                            <span className="font-mono text-label-sm text-electric-teal tabular-nums">
                              Match: {job.currentMatchPercentage}% → {job.projectedMatchPercentage}%
                            </span>
                          )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recommended Approved Courses */}
            <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                  <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    Recommended Courses Teaching {data.skill.name}
                  </h2>
                </div>
                <Link
                  to="/courses"
                  className="inline-flex items-center gap-1 font-label text-label-sm text-coral-accent hover:underline"
                >
                  <span>Catalog</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
              {relatedCourses.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No approved courses tagged with {data.skill.name} yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {relatedCourses.map((course) => (
                    <li
                      key={String(course._id)}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-body text-body-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                          {course.title}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant flex flex-wrap items-center gap-2">
                          <span className="capitalize">{course.level}</span>
                          <span>•</span>
                          <span>{course.isFree ? 'Free' : `BDT ${course.price}`}</span>
                          {course.reviewCount > 0 && course.averageRating !== null && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1 text-coral-accent">
                                <Star className="w-3.5 h-3.5 fill-coral-accent" aria-hidden="true" />
                                {course.averageRating} ({course.reviewCount})
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <Link
                        to={`/courses/${course._id}`}
                        className="font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline shrink-0"
                      >
                        View
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Related Forum Discussions */}
          <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-electric-teal" aria-hidden="true" />
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Related Discussions on {data.skill.name}
                </h2>
              </div>
              <Link
                to="/forum"
                className="inline-flex items-center gap-1 font-label text-label-sm text-coral-accent hover:underline"
              >
                <span>Open Forum</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
            {relatedDiscussions.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No forum threads tagged with {data.skill.name} yet. Start a thread in the community forum!
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {relatedDiscussions.map((thread) => (
                  <Link
                    key={String(thread._id)}
                    to={`/forum/${thread._id}`}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col justify-between gap-2 hover:border-coral-accent"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-body text-body-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                        {thread.title}
                      </p>
                      {thread.hasAcceptedAnswer && (
                        <span className="px-2 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-[11px] shrink-0">
                          Solved
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span>{thread.authorName}</span>
                      <span className="inline-flex items-center gap-3 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                          {thread.upvoteCount}
                        </span>
                        <span>{thread.replyCount} replies</span>
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
