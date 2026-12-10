import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, ExternalLink, MessageSquare, RefreshCw } from 'lucide-react';
import { ReviewSection } from '../components/reviews/ReviewSection';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { HOMEPAGE_TRACKS, PREVIEW_THREADS } from '../data/previewContent';
import { HeroIllustration, TrackCardArtwork } from '../components/Illustrations';
import {
  formatJobDeadline,
  formatJobSalary,
  formatJobType,
  getJobEmployerName,
  getProviderMarketLabel,
  getSafeExternalApplyUrl,
} from '../utils/jobDisplayHelpers';

export default function HomepagePage({ auth, onOpenRoleModal, onJumpToSection }) {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState('');
  const [selectedReviewJob, setSelectedReviewJob] = useState(null);

  const loadOpenJobs = useCallback(async () => {
    setJobsLoading(true);
    setJobsError('');
    try {
      const res = await api.getPublicJobs('open');
      setJobs(res.jobs || []);
    } catch (err) {
      setJobsError(err.message || 'Unable to load open jobs from the server.');
    } finally {
      setJobsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOpenJobs();
  }, [loadOpenJobs]);

  return (
    <main id="top">
      {/* Split Hero */}
      <section
        id="hero"
        className="hero-gradient text-light-on-primary pt-28 md:pt-36 pb-16 md:pb-24"
      >
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 flex flex-col gap-5 md:gap-6">
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-balance text-light-on-primary">
              Build skills. Find your next opportunity.
            </h1>
            <p className="font-body text-body-md md:text-body-lg text-pretty text-light-on-primary-container max-w-prose">
              Practical career tracks, verified internships and jobs in BDT, and peer mentorship built for students, job seekers, recruiters, and instructors across Bangladesh.
            </p>
            <div className="flex flex-wrap items-center gap-3 md:gap-4 pt-1 md:pt-2">
              <a
                href="#jobs"
                onClick={(e) => {
                  e.preventDefault();
                  onJumpToSection('jobs');
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal"
              >
                <span>Explore Careers</span>
              </a>

              <a
                href="#courses"
                onClick={(e) => {
                  e.preventDefault();
                  onJumpToSection('courses');
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded border border-light-on-primary-container/50 bg-transparent text-light-on-primary font-label text-label-lg transition-colors duration-state-change hover:bg-light-surface-container-lowest/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-on-primary"
              >
                <span>Browse Courses</span>
              </a>
            </div>

            <div className="grid grid-cols-3 gap-4 md:gap-6 pt-5 md:pt-6 border-t border-light-on-primary-container/20">
              <div>
                <div className="font-mono text-title-md md:text-title-lg tabular-nums text-light-on-primary">
                  4,200+
                </div>
                <div className="font-body text-body-sm text-light-on-primary-container">
                  Active learners in BD
                </div>
              </div>
              <div>
                <div className="font-mono text-title-md md:text-title-lg tabular-nums text-light-on-primary">
                  180+
                </div>
                <div className="font-body text-body-sm text-light-on-primary-container">
                  Hiring partners
                </div>
              </div>
              <div>
                <div className="font-mono text-title-md md:text-title-lg tabular-nums text-light-on-primary">
                  38
                </div>
                <div className="font-body text-body-sm text-light-on-primary-container">
                  Guided career tracks
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <HeroIllustration />
          </div>
        </div>
      </section>

      {/* Section 1: Career Tracks and Courses (Preview — integration pending) */}
      <section
        id="courses"
        className="bg-light-surface dark:bg-dark-surface py-16 md:py-24 transition-colors duration-theme-switch"
      >
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 flex flex-col gap-8 md:gap-12">
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-8">
            <div className="flex flex-col gap-2 md:gap-3 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm uppercase">
                  Preview • Integration Pending
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                Career Tracks and Courses
              </h2>
              <p className="font-body text-body-md md:text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                Structured curricula taught by Bangladeshi engineers and designers, built around real local hiring benchmarks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="inline-flex items-center gap-1.5 font-label text-label-lg text-coral-accent dark:text-dark-primary hover:underline self-start md:self-auto"
            >
              <span>View all tracks</span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </header>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {HOMEPAGE_TRACKS.map((track) => {
              const isTrack = track.badge === 'Career Track';
              return (
                <article
                  key={track.id}
                  onClick={() => navigate('/courses')}
                  className="cursor-pointer h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden flex flex-col justify-between transition-transform duration-state-change hover:-translate-y-0.5 hover:border-coral-accent/60"
                >
                  <div>
                    <TrackCardArtwork character={track.character} />
                    <div className="p-5 md:p-6 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={
                            isTrack
                              ? 'inline-flex items-center px-3 py-1 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-md'
                              : 'inline-flex items-center px-3 py-1 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md'
                          }
                        >
                          {track.badge}
                        </span>
                        <span className="font-mono text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {track.duration}
                        </span>
                      </div>
                      <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                        {track.title}
                      </h3>
                      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {track.description}
                      </p>
                    </div>
                  </div>
                  <footer className="px-5 md:px-6 py-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {track.footerMeta}
                    </span>
                    <span className="font-label text-label-lg text-coral-accent dark:text-dark-primary">
                      Explore
                    </span>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2: Job Opportunities (Wired to GET /api/jobs) */}
      <section
        id="jobs"
        className="bg-light-teal-tint dark:bg-dark-teal-tint py-16 md:py-24 transition-colors duration-theme-switch"
      >
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 flex flex-col gap-8 md:gap-12">
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-8">
            <div className="flex flex-col gap-2 md:gap-3 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                  Live API • /api/jobs
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                Job Opportunities
              </h2>
              <p className="font-body text-body-md md:text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                Live recruiter roles in BDT and curated market listings via Adzuna with shared skill matching.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 self-start md:self-auto">
              <button
                type="button"
                onClick={() => navigate('/jobs')}
                className="inline-flex items-center gap-1.5 font-label text-label-lg text-electric-teal hover:underline"
              >
                <span>Browse all jobs &amp; match %</span>
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/recruiter/jobs')}
                className="inline-flex items-center gap-1.5 font-label text-label-lg text-coral-accent dark:text-dark-primary hover:underline"
              >
                <span>Manage recruiter posts</span>
                <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            </div>
          </header>

          {jobsLoading ? (
            <div
              role="status"
              aria-label="Loading open jobs"
              className="grid grid-cols-1 md:grid-cols-3 gap-6"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-64 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col justify-between animate-pulse"
                >
                  <div className="space-y-3">
                    <div className="h-5 w-24 rounded-full bg-light-surface-container-high" />
                    <div className="h-6 w-3/4 rounded bg-light-surface-container-high" />
                    <div className="h-4 w-1/2 rounded bg-light-surface-container-high" />
                  </div>
                  <div className="h-9 w-full rounded bg-light-surface-container-high" />
                </div>
              ))}
            </div>
          ) : jobsError ? (
            <div
              role="alert"
              className="rounded-md bg-light-error-container/80 border border-error/50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3 text-light-on-error-container">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-title text-title-md">Could not load live job posts</p>
                  <p className="font-body text-body-sm opacity-90 mt-0.5">{jobsError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadOpenJobs}
                className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0 hover:opacity-90"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-8 text-center flex flex-col items-center gap-3">
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                No open roles published yet
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                Sign in as a recruiter in the workspace to publish a role in BDT with required and nice-to-have skills—new open posts appear here live.
              </p>
              <button
                type="button"
                onClick={() => navigate('/recruiter/jobs')}
                className="mt-1 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
              >
                Open Recruiter Job Posts
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {jobs.slice(0, 6).map((job) => {
                const isAdzuna = job.source === 'adzuna';
                const isInternship = job.jobType === 'internship';
                const hasJobType = typeof job.jobType === 'string' && job.jobType.trim() !== '';
                const reqSkills = job.requiredSkills || [];
                const niceSkills = job.niceToHaveSkills || [];
                const providerMarketLabel = getProviderMarketLabel(job);
                const applyUrl = isAdzuna ? getSafeExternalApplyUrl(job.externalUrl) : null;

                return (
                  <article
                    key={job._id}
                    className="h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col justify-between gap-5 transition-transform duration-state-change hover:-translate-y-0.5"
                  >
                    <div className="flex flex-col gap-3">
                      <header className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={
                                !hasJobType
                                  ? 'inline-flex items-center px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md'
                                  : isInternship
                                    ? 'inline-flex items-center px-3 py-1 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md'
                                    : 'inline-flex items-center px-3 py-1 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-md'
                              }
                            >
                              {formatJobType(job.jobType)}
                            </span>
                            {providerMarketLabel && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                                {providerMarketLabel}
                              </span>
                            )}
                          </div>
                          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {(typeof job.location === 'string' && job.location.trim()) || 'Location not specified'}
                          </span>
                        </div>
                        <div>
                          <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                            {job.title}
                          </h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {getJobEmployerName(job)}
                          </p>
                        </div>
                      </header>

                      <p className="font-mono text-mono-md text-coral-accent dark:text-dark-primary tabular-nums">
                        {formatJobSalary(job)}
                      </p>

                      {job.description ? (
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                          {job.description}
                        </p>
                      ) : (
                        <p className="font-body text-body-sm text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75 italic">
                          No description provided.
                        </p>
                      )}

                      {(reqSkills.length > 0 || niceSkills.length > 0) && (
                        <div className="flex flex-wrap gap-2">
                          {reqSkills.map((skill) => (
                            <span
                              key={skill._id || skill}
                              className="px-2.5 py-1 rounded bg-light-secondary-container/70 dark:bg-dark-secondary-container/70 font-label text-label-md text-light-on-secondary-container dark:text-dark-on-secondary-container"
                            >
                              {skill.name || skill}
                            </span>
                          ))}
                          {niceSkills.map((skill) => (
                            <span
                              key={skill._id || skill}
                              className="px-2.5 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            >
                              +{skill.name || skill}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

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
                      <span>{selectedReviewJob?._id === job._id ? 'Hide Reviews' : 'Reviews & Report'}</span>
                    </button>
                  </div>
                      {isAdzuna ? (
                        applyUrl ? (
                          <a
                            href={applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90"
                          >
                            <span>Apply on Adzuna</span>
                            <ExternalLink className="w-4 h-4" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Apply link unavailable
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate('/recruiter/jobs')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg transition-colors duration-state-change hover:opacity-90"
                        >
                          <span>View in Workspace</span>
                        </button>
                      )}
                    </footer>
              </article>
            );
          })}
        </div>
      )}

      {selectedReviewJob && (
        <div className="mt-4">
          <ReviewSection
            targetType="job"
            targetId={selectedReviewJob._id}
            targetTitle={selectedReviewJob.title}
            auth={auth}
          />
        </div>
      )}
    </div>
  </section>

      {/* Section 3: Community Discussions (Preview — integration pending) */}
      <section
        id="community"
        className="bg-light-surface-container-low dark:bg-dark-surface-container-low py-16 md:py-24 transition-colors duration-theme-switch"
      >
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 flex flex-col gap-8 md:gap-12">
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 md:gap-8">
            <div className="flex flex-col gap-2 md:gap-3 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-surface-container-high text-light-on-surface-variant font-label text-label-sm uppercase">
                  Preview • Integration Pending
                </span>
              </div>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                Community Discussions
              </h2>
              <p className="font-body text-body-md md:text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                Candid CV critiques, salary benchmarks, and interview prep from seniors and hiring managers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/forum')}
              className="inline-flex items-center gap-1.5 font-label text-label-lg text-coral-accent dark:text-dark-primary hover:underline self-start md:self-auto"
            >
              <span>Join the forum</span>
              <ArrowRight className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          </header>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {PREVIEW_THREADS.map((thread) => (
              <button
                key={thread.id}
                type="button"
                onClick={() => navigate('/forum')}
                className="text-left h-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col justify-between gap-4 transition-transform duration-state-change hover:-translate-y-0.5 hover:border-coral-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary dark:focus-visible:ring-dark-primary"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={
                        thread.hasAcceptedAnswer
                          ? 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md'
                          : 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-md'
                      }
                    >
                      {thread.hasAcceptedAnswer ? 'Accepted Answer' : thread.topic}
                    </span>
                    <span className="font-mono text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {thread.replyCount} replies
                    </span>
                  </div>
                  <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    {thread.title}
                  </h3>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {thread.body}
                  </p>
                </div>
                <div className="w-full pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {thread.authorMeta}
                  </span>
                  <span className="font-mono text-body-sm text-coral-accent dark:text-dark-primary tabular-nums">
                    {thread.votes} votes
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 4: Final Invitation to Join */}
      <section
        id="join"
        className="bg-light-primary dark:bg-dark-primary-container text-light-on-primary py-16 md:py-24"
      >
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6 md:gap-8 items-center">
          <div className="lg:col-span-8 flex flex-col gap-3 md:gap-4">
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-primary text-balance">
              Ready to learn, hire, or mentor on SkillBridge?
            </h2>
            <p className="font-body text-body-md md:text-body-lg text-light-on-primary-container max-w-prose text-pretty">
              Sign in with a local dev persona to publish roles in BDT or test role-protected recruiter endpoints.
            </p>
          </div>
          <div className="lg:col-span-4 flex flex-wrap items-center lg:justify-end gap-3 md:gap-4">
            <button
              type="button"
              onClick={onOpenRoleModal}
              className="inline-flex items-center justify-center px-6 py-3 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg transition-colors duration-state-change hover:opacity-90"
            >
              Get Started Free
            </button>
            <button
              type="button"
              onClick={() => navigate('/recruiter/jobs')}
              className="inline-flex items-center justify-center px-6 py-3 rounded border border-light-on-primary-container/50 text-light-on-primary font-label text-label-lg transition-colors duration-state-change hover:bg-light-surface-container-lowest/10"
            >
              Post a Job
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-light-surface-container-low dark:bg-dark-surface border-t border-light-outline-variant dark:border-dark-outline-variant py-10 md:py-12">
        <div className="max-w-[1200px] mx-auto px-4 md:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 md:gap-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              SkillBridge
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Bangladesh Career &amp; Learning Platform
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-6 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <button
              type="button"
              onClick={() => onJumpToSection('jobs')}
              className="hover:text-coral-accent dark:hover:text-dark-primary"
            >
              Jobs
            </button>
            <button
              type="button"
              onClick={() => onJumpToSection('courses')}
              className="hover:text-coral-accent dark:hover:text-dark-primary"
            >
              Courses
            </button>
            <button
              type="button"
              onClick={() => navigate('/forum')}
              className="hover:text-coral-accent dark:hover:text-dark-primary"
            >
              Community
            </button>
            <button
              type="button"
              onClick={() => navigate('/recruiter/jobs')}
              className="hover:text-coral-accent dark:hover:text-dark-primary"
            >
              Recruiters
            </button>
          </div>
        </div>
      </footer>
    </main>
  );
}
