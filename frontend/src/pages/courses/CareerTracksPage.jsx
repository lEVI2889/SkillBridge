import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Layers,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function CareerTracksPage({ auth }) {
  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const abortRef = useRef(null);

  const loadTracks = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');
    try {
      const res = await api.listCatalogTracks({ q: searchQuery, targetRole, limit: 50 }, auth?.token
        ? { signal: controller.signal, token: auth.token }
        : { signal: controller.signal });
      if (controller.signal.aborted) return;
      setTracks(Array.isArray(res.tracks) ? res.tracks : []);
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) return;
      setError(err.message || 'Could not load published career tracks.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [auth?.token, searchQuery, targetRole]);

  useEffect(() => {
    loadTracks();
    return () => abortRef.current?.abort();
  }, [loadTracks]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter((track) => {
      const inTitle = String(track.title || '').toLowerCase().includes(q);
      const inDesc = String(track.description || '').toLowerCase().includes(q);
      const inInstructor = String(track.instructor?.name || '').toLowerCase().includes(q);
      const inCourses = (track.courses || []).some((c) =>
        String(c?.title || '').toLowerCase().includes(q)
      );
      return inTitle || inDesc || inInstructor || inCourses;
    });
  }, [tracks, searchQuery]);

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Learning Paths
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Published Career Tracks
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Curated multi-course bundles arranged in recommended learning order with unified BDT bundle pricing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Browse Individual Courses
          </Link>
          {auth?.user?.role === 'instructor' && (
            <Link
              to="/instructor/tracks"
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              Manage My Tracks
            </Link>
          )}
        </div>
      </div>

      {/* Sub-navigation Switcher + Search Toolbar */}
      <section
        aria-label="Filter career tracks"
        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div className="inline-flex items-center gap-2 self-start">
          <Link
            to="/courses"
            className="px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
          >
            Courses
          </Link>
          <span
            aria-current="page"
            className="px-3.5 py-1.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md"
          >
            Career Tracks
          </span>
        </div>

        <div className="flex flex-1 flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tracks by title, instructor, or course..."
              aria-label="Search published career tracks"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high pl-9 pr-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
            />
          </div>

          <input
            type="search"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="Target role"
            aria-label="Filter tracks by target role"
            className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
          />

          <button
            type="button"
            onClick={loadTracks}
            disabled={loading}
            aria-label="Refresh career tracks"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </section>

      {loading ? (
        <div
          role="status"
          aria-label="Loading published career tracks"
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-80 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between animate-pulse"
            >
              <div className="space-y-3">
                <div className="h-32 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                <div className="h-5 w-2/3 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                <div className="h-4 w-full rounded bg-light-surface-container-low dark:bg-dark-surface-container-high/60" />
              </div>
              <div className="h-9 w-36 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-light-on-error-container"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-title text-title-md">Could not load career tracks</p>
              <p className="font-body text-body-sm mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadTracks}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : filteredTracks.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
          <Layers className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {tracks.length === 0
              ? 'No career tracks published yet'
              : 'No matching career tracks found'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            {tracks.length === 0
              ? 'Instructors publish career tracks here once all component courses in a bundle are admin-approved.'
              : 'Try clearing your search query or explore individual courses.'}
          </p>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-coral-accent"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {filteredTracks.map((track) => {
            const courses = Array.isArray(track.courses) ? track.courses : [];
            const requiredSkills = [...new Map(
              courses.flatMap((course) => course.skills || [])
                .filter((skill) => skill && typeof skill === 'object')
                .map((skill) => [String(skill._id || skill.slug || skill.name), skill])
            ).values()];
            return (
              <article
                key={track._id}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {track.thumbnailUrl ? (
                    <img
                      src={track.thumbnailUrl}
                      alt={`${track.title} thumbnail`}
                      className="h-44 w-full object-cover border-b border-light-outline-variant dark:border-dark-outline-variant"
                    />
                  ) : (
                    <div className="h-32 w-full bg-light-surface-container-low dark:bg-dark-surface-container-high flex items-center justify-center border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <Layers
                        className="w-10 h-10 text-coral-accent/60 dark:text-dark-primary/60"
                        aria-hidden="true"
                      />
                    </div>
                  )}

                  <div className="p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm">
                        Career Track · {courses.length}{' '}
                        {courses.length === 1 ? 'Course' : 'Courses'}
                      </span>
                      <span className="font-mono text-title-sm text-coral-accent dark:text-dark-primary tabular-nums">
                        {formatBdtPrice(track.price, track.isFree)}
                      </span>
                    </div>

                    <div>
                      <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
                        {track.title}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                        Curated by {track.instructor?.name || 'SkillBridge Instructor'}
                      </p>
                    </div>

                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {track.description}
                    </p>
                    {track.targetRole && (
                      <p className="font-label text-label-sm text-coral-accent">Target role: {track.targetRole}</p>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <h3 className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Required skills
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {requiredSkills.length ? requiredSkills.map((skill) => (
                          <span
                            key={skill._id || skill.slug || skill.name}
                            className="rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high px-2.5 py-1 font-label text-label-sm"
                          >
                            {skill.name}
                          </span>
                        )) : (
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            Skills are listed on the included courses.
                          </span>
                        )}
                      </div>
                    </div>
                    {track.readiness && (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between font-label text-label-sm">
                          <span>{track.readiness.label || 'Beginner-ready'} · Job readiness</span>
                          <span>{track.readiness.score}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-light-surface-container-high overflow-hidden">
                          <div className="h-full bg-coral-accent" style={{ width: `${track.readiness.score}%` }} />
                        </div>
                        <p className="font-body text-body-sm">
                          {track.readiness.completedCourses || 0} of {track.readiness.totalCourses || 0} courses completed
                        </p>
                      </div>
                    )}
                    {auth?.user?.role === 'learner' && !track.readiness && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Readiness progress is not available yet.
                      </p>
                    )}
                    {auth?.user?.role !== 'learner' && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Sign in as a learner to view your course completion and job-readiness score.
                      </p>
                    )}

                    <div className="mt-1 flex flex-col gap-2">
                      <h3 className="font-label text-label-sm uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Included Courses (Recommended Order)
                      </h3>
                      <ol className="flex flex-col gap-2">
                        {courses.map((course, idx) => (
                          <li
                            key={course._id || idx}
                            className="flex flex-wrap items-center justify-between gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 px-3 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-mono text-label-sm shrink-0">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">
                                  {course.title}
                                </p>
                                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant capitalize">
                                  {course.level} · {formatBdtPrice(course.price, course.isFree)}
                                </p>
                              </div>
                            </div>
                            <Link
                              to={`/courses/${course._id}`}
                              className="inline-flex items-center gap-1 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline shrink-0"
                            >
                              <span>View Course</span>
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </Link>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>

                <footer className="px-5 py-3.5 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/50 dark:bg-dark-surface-container-high/20 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <BookOpen className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                    <span>{formatBdtPrice(track.price, track.isFree)}</span>
                  </span>
                  <Link
                    to={`/tracks/${track._id}`}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md"
                  >
                    Readiness
                  </Link>
                  <Link
                    to={`/checkout?type=careerTrack&id=${track._id}`}
                    className="px-4 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                  >
                    {track.isFree ? 'Enroll Free Bundle' : 'Buy Bundle'}
                  </Link>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
