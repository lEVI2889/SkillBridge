import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  GraduationCap,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function CoursesCatalogPage({ auth }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [skillFilter, setSkillFilter] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [minRating, setMinRating] = useState('');
  const [availableSkills, setAvailableSkills] = useState([]);
  const [skillError, setSkillError] = useState('');
  const [resultTotal, setResultTotal] = useState(0);
  const [recommendations, setRecommendations] = useState(null);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState('');
  const abortRef = useRef(null);

  const loadCatalog = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const res = await api.listCatalogCourses({
        q: searchQuery,
        level: levelFilter === 'all' ? '' : levelFilter,
        skills: skillFilter,
        minPrice,
        maxPrice,
        free: freeOnly ? 'true' : '',
        minRating,
        limit: 50,
      }, auth?.token
        ? { signal: controller.signal, token: auth.token }
        : { signal: controller.signal });
      if (controller.signal.aborted) return;
      setCourses(Array.isArray(res.courses) ? res.courses : []);
      setResultTotal(Number(res.pagination?.total || 0));
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) return;
      setError(err.message || 'Could not load published courses.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [auth?.token, searchQuery, levelFilter, skillFilter, minPrice, maxPrice, freeOnly, minRating]);

  useEffect(() => {
    const timer = setTimeout(loadCatalog, 250);
    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [loadCatalog]);

  useEffect(() => {
    const controller = new AbortController();
    api.getSkills()
      .then((res) => {
        if (!controller.signal.aborted) setAvailableSkills(Array.isArray(res.skills) ? res.skills : []);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setSkillError(err.message || 'Could not load the skill list.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (auth?.token && auth?.user?.role === 'learner') {
      const controller = new AbortController();
      setRecommendationsLoading(true);
      setRecommendationError('');
      api.getCatalogRecommendations({ signal: controller.signal, token: auth.token })
        .then((result) => {
          if (!controller.signal.aborted) setRecommendations(result);
        })
        .catch((err) => {
          if (controller.signal.aborted || err.name === 'AbortError') return;
          setRecommendations(null);
          setRecommendationError(err.message || 'Could not load course recommendations.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setRecommendationsLoading(false);
        });
      return () => controller.abort();
    } else {
      setRecommendations(null);
      setRecommendationError('');
      setRecommendationsLoading(false);
    }
  }, [auth?.token, auth?.user?.role]);

  const hasActiveFilters = Boolean(
    searchQuery || levelFilter !== 'all' || skillFilter || minPrice || maxPrice || freeOnly || minRating
  );
  const clearAllFilters = () => {
    setSearchQuery('');
    setLevelFilter('all');
    setSkillFilter('');
    setMinPrice('');
    setMaxPrice('');
    setFreeOnly(false);
    setMinRating('');
  };
  const recommendedCourses = useMemo(
    () => recommendations?.recommendedCourses || [],
    [recommendations]
  );

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Course Catalog
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Explore Published Courses
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Admin-approved courses mapped to real Bangladesh tech skills and transparent BDT pricing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/tracks"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Career Tracks
          </Link>
          {auth?.user?.role === 'instructor' ? (
            <Link
              to="/instructor/courses"
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              Instructor Studio
            </Link>
          ) : auth?.user?.role === 'admin' ? (
            <Link
              to="/admin/courses/approvals"
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              Admin Approvals
            </Link>
          ) : (
            <Link
              to="/my-learning"
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
            >
              My Learning
            </Link>
          )}
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <section
        aria-label="Filter published courses"
        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col gap-4"
      >
        <div className="inline-flex items-center gap-2 self-start shrink-0">
          <span
            aria-current="page"
            className="px-3.5 py-1.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-md"
          >
            Courses
          </span>
          <Link
            to="/tracks"
            className="px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
          >
            Career Tracks
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <label className="xl:col-span-2 flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Search courses or skills
            <span className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Title, skill, instructor..."
                aria-label="Search published courses"
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high pl-9 pr-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
              />
            </span>
          </label>
          <label className="flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Skill
            <select
              aria-label="Filter by skill"
              value={skillFilter}
              onChange={(event) => setSkillFilter(event.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="">All skills</option>
              {availableSkills.map((skill) => (
                <option key={skill._id} value={skill._id}>{skill.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Level
            <select
              aria-label="Filter by difficulty level"
              value={levelFilter}
              onChange={(event) => setLevelFilter(event.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="all">All levels</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
              <option value="all-levels">All levels tag</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Minimum price (BDT)
            <input
              type="number"
              min="0"
              step="1"
              value={minPrice}
              onChange={(event) => setMinPrice(event.target.value)}
              aria-label="Minimum course price"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Maximum price (BDT)
            <input
              type="number"
              min="0"
              step="1"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              aria-label="Maximum course price"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5 font-label text-label-sm text-light-on-surface-variant">
            Minimum rating
            <select
              value={minRating}
              onChange={(event) => setMinRating(event.target.value)}
              aria-label="Filter by minimum rating"
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="">Any rating</option>
              <option value="3">3+ stars</option>
              <option value="4">4+ stars</option>
              <option value="4.5">4.5+ stars</option>
              <option value="4.7">4.7+ stars</option>
            </select>
          </label>
        </div>
        {skillError && <p role="alert" className="font-body text-body-sm text-error">{skillError}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
            <input
              type="checkbox"
              checked={freeOnly}
              onChange={(event) => setFreeOnly(event.target.checked)}
              aria-label="Show free courses only"
              className="h-4 w-4 accent-coral-accent"
            />
            Free courses only
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={clearAllFilters}
              disabled={!hasActiveFilters}
              className="px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant disabled:opacity-40"
            >
              Clear all filters
            </button>
            <button
              type="button"
              onClick={loadCatalog}
              disabled={loading}
              aria-label="Refresh course catalog"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </section>

      {auth?.user?.role === 'learner' && (
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="font-label text-label-sm uppercase tracking-wide text-coral-accent">Personalized learning</span>
              <h2 className="font-title text-title-lg">Recommended for You</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Based on missing skills, AI CV suggestions, your career track, and courses you have not completed.
              </p>
            </div>
            <Link to="/tracks" className="font-label text-label-md text-coral-accent hover:underline">Explore career tracks</Link>
          </div>
          {recommendationsLoading ? (
            <p role="status" className="font-body text-body-sm text-light-on-surface-variant">Finding courses for your learning goals…</p>
          ) : recommendationError ? (
            <p role="alert" className="font-body text-body-sm text-error">{recommendationError}</p>
          ) : recommendedCourses.length ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {recommendedCourses.slice(0, 6).map((course) => (
                <Link
                  key={course._id}
                  to={`/courses/${course._id}`}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-4 hover:border-coral-accent/60"
                >
                  <span className="inline-flex rounded-full bg-light-secondary-container dark:bg-dark-secondary-container px-2 py-0.5 font-label text-label-sm text-light-on-secondary-container dark:text-dark-on-secondary-container">
                    Recommended for You
                  </span>
                  <h3 className="font-title text-title-sm mt-2">{course.title}</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                    {(course.recommendationReasons || []).join(' · ') || 'Continue your selected career track'}
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No uncompleted skill matches yet. Add learning goals, analyze a CV, or enroll in a career track to personalize your recommendations.
            </p>
          )}
          {recommendations?.recommendedTracks?.length > 0 && (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Related tracks: {recommendations.recommendedTracks.slice(0, 3).map((track, index) => (
                <span key={track._id}>
                  {index > 0 ? ', ' : ''}
                  <Link to={`/tracks/${track._id}`} className="text-coral-accent hover:underline">{track.title}</Link>
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      <p aria-live="polite" className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        {loading ? 'Updating results…' : `Showing ${courses.length} of ${resultTotal} courses`}
      </p>

      {/* Catalog Content States */}
      {loading ? (
        <div
          role="status"
          aria-label="Loading published courses"
          className="grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-80 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between animate-pulse"
            >
              <div className="space-y-3">
                <div className="h-32 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                <div className="h-5 w-3/4 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
                <div className="h-4 w-full rounded bg-light-surface-container-low dark:bg-dark-surface-container-high/60" />
              </div>
              <div className="h-8 w-28 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high" />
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
              <p className="font-title text-title-md">Could not load course catalog</p>
              <p className="font-body text-body-sm mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadCatalog}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
          <BookOpen className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {resultTotal === 0 && !hasActiveFilters ? 'No approved courses published yet' : 'No matching courses found'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            {resultTotal === 0 && !hasActiveFilters
              ? 'Submitted courses appear here after an administrator approves them in the review queue.'
              : 'Try adjusting your search or filters to see more courses.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-coral-accent"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {courses.map((course) => (
            <article
              key={course._id}
              className="h-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden flex flex-col justify-between transition-transform duration-state-change hover:-translate-y-0.5 hover:border-coral-accent/60"
            >
              <div>
                {course.thumbnailUrl ? (
                  <img
                    src={course.thumbnailUrl}
                    alt={`${course.title} thumbnail`}
                    className="h-44 w-full object-cover border-b border-light-outline-variant dark:border-dark-outline-variant"
                  />
                ) : (
                  <div className="h-36 w-full bg-light-surface-container-low dark:bg-dark-surface-container-high flex items-center justify-center border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <GraduationCap
                      className="w-10 h-10 text-coral-accent/60 dark:text-dark-primary/60"
                      aria-hidden="true"
                    />
                  </div>
                )}

                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm capitalize">
                      {course.level}
                    </span>
                    {course.enrolled && (
                      <span className="px-2 py-0.5 rounded-full bg-success/10 text-success font-label text-label-sm">
                        Enrolled
                      </span>
                    )}
                    <span className="font-mono text-title-sm text-coral-accent dark:text-dark-primary tabular-nums">
                      {formatBdtPrice(course.price, course.isFree)}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
                      {course.title}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                      By {course.instructor?.name || 'SkillBridge Instructor'}
                    </p>
                  </div>

                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                    {course.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant">
                    {course.averageRating != null ? (
                      <>
                        <span className="inline-flex items-center gap-0.5" aria-label={`${course.averageRating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              aria-hidden="true"
                              className={`h-3.5 w-3.5 ${star <= Math.round(course.averageRating)
                                ? 'fill-amber-400 text-amber-500'
                                : 'text-light-outline-variant'}`}
                            />
                          ))}
                        </span>
                        <strong className="text-light-on-surface dark:text-dark-on-surface">{Number(course.averageRating).toFixed(1)}</strong>
                        <span>({course.reviewCount} {course.reviewCount === 1 ? 'review' : 'reviews'})</span>
                        {course.ratingIsDemo && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-label text-[10px] text-amber-900">
                            Sample data
                          </span>
                        )}
                      </>
                    ) : <span>No ratings yet</span>}
                    <span>· {course.enrollmentCount || 0} enrolled</span>
                  </div>

                  {Array.isArray(course.skills) && course.skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {course.skills.map((skill) => (
                        <span
                          key={skill._id || skill}
                          className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          {skill.name || skill}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <footer className="px-5 py-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
                <Link
                  to={`/courses/${course._id}`}
                  className="inline-flex items-center gap-1 font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline"
                >
                  <span>Details</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>

                <div className="flex items-center gap-2">
                  {course.enrolled ? (
                    <Link
                      to={`/courses/${course._id}/learn`}
                      className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                    >
                      Continue
                    </Link>
                  ) : (
                    <Link
                      to={`/courses/${course._id}/learn`}
                      className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                    >
                      Preview
                    </Link>
                  )}
                  <Link
                    to={`/checkout?type=course&id=${course._id}`}
                    hidden={course.enrolled}
                    className="px-3 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90"
                  >
                    {course.isFree ? 'Enroll Free' : 'Buy'}
                  </Link>
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
