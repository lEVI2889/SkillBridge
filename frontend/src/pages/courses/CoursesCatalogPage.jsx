import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  GraduationCap,
  RefreshCw,
  Search,
} from 'lucide-react';
import { api } from '../../api/client';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function CoursesCatalogPage({ auth }) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listPublishedCourses();
      setCourses(Array.isArray(res.courses) ? res.courses : []);
    } catch (err) {
      setError(err.message || 'Could not load published courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return courses.filter((course) => {
      if (levelFilter !== 'all' && course.level !== levelFilter) return false;
      if (!q) return true;
      const inTitle = String(course.title || '').toLowerCase().includes(q);
      const inDesc = String(course.description || '').toLowerCase().includes(q);
      const inInstructor = String(course.instructor?.name || '').toLowerCase().includes(q);
      const inSkills = (course.skills || []).some((s) =>
        String(s.name || s).toLowerCase().includes(q)
      );
      return inTitle || inDesc || inInstructor || inSkills;
    });
  }, [courses, searchQuery, levelFilter]);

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
        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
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

        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search courses by title, skill, or instructor..."
            aria-label="Search published courses"
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high pl-9 pr-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by difficulty level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            <option value="all">All Levels</option>
            <option value="beginner">Beginner</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
            <option value="all-levels">All Levels Tag</option>
          </select>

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
      </section>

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
      ) : filteredCourses.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
          <BookOpen className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            {courses.length === 0 ? 'No approved courses published yet' : 'No matching courses found'}
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            {courses.length === 0
              ? 'Submitted courses appear here after an administrator approves them in the review queue.'
              : 'Try clearing your search or level filter.'}
          </p>
          {(searchQuery || levelFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setLevelFilter('all');
              }}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-coral-accent"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {filteredCourses.map((course) => (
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
                  <Link
                    to={`/courses/${course._id}/learn`}
                    className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                  >
                    Preview
                  </Link>
                  <Link
                    to={`/checkout?type=course&id=${course._id}`}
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
