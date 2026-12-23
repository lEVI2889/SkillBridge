import { ReviewSection } from '../../components/reviews/ReviewSection';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Lock,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';
import { api, getStoredAuth } from '../../api/client';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function CourseDetailPage({ auth: authProp }) {
  const auth = authProp || getStoredAuth();
  const { id } = useParams();
  const [loadedCourseState, setLoadedCourseState] = useState({ courseId: '', course: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const course = loadedCourseState.courseId === id ? loadedCourseState.course : null;

  const loadCourse = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadedCourseState({ courseId: '', course: null });
    setLoading(true);
    setError('');
    try {
      const res = await api.getCatalogCourse(id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const detailCourse = res.course
        ? {
            ...res.course,
            sections: (res.curriculum || []).map((section) => ({
              ...section,
              lessons: (section.lessons || []).filter(
                (lesson) => lesson.isPreview || res.course.enrolled
              ),
            })),
            curriculum: res.curriculum || [],
            previewOnly: res.previewOnly,
          }
        : null;
      setLoadedCourseState({ courseId: id, course: detailCourse });
    } catch (err) {
      if (err.name === 'AbortError' || controller.signal.aborted) return;
      setError(err.message || 'Could not load course details.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    loadCourse();
    return () => abortRef.current?.abort();
  }, [loadCourse]);

  const previewLessons = (course?.sections || []).flatMap((sec) => sec.lessons || []);

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div>
        <Link
          to="/courses"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Course Catalog</span>
        </Link>
      </div>

      {loading ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading course overview...
        </div>
      ) : error || !course ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-light-on-error-container"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-title text-title-md">Course unavailable</p>
              <p className="font-body text-body-sm mt-0.5">
                {error || 'This course is not published or could not be found.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadCourse}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-8 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5">
            {course.thumbnailUrl && (
              <img
                src={course.thumbnailUrl}
                alt={`${course.title} cover`}
                className="w-full max-h-80 object-cover rounded border border-light-outline-variant dark:border-dark-outline-variant"
              />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm capitalize">
                {course.level}
              </span>
              <span className="font-mono text-title-sm text-coral-accent dark:text-dark-primary">
                {formatBdtPrice(course.price, course.isFree)}
              </span>
              {course.rating?.count > 0 && (
                <>
                  <span className="font-label text-label-sm">
                    ★ {course.rating.averageRating} · {course.rating.count} reviews
                  </span>
                  {course.rating.isDemo && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 font-label text-[10px] text-amber-900">
                      Sample data
                    </span>
                  )}
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                {course.title}
              </h1>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Taught by{' '}
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  {course.instructor?.name || 'SkillBridge Instructor'}
                </strong>
              </p>
            </div>

            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
              {course.description}
            </p>

            {Array.isArray(course.skills) && course.skills.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                  Skills Covered
                </h2>
                <div className="flex flex-wrap gap-2">
                  {course.skills.map((skill) => (
                    <span
                      key={skill._id || skill}
                      className="px-2.5 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      {skill.name || skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Preview Lessons Only */}
            <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  Free Preview Lessons ({previewLessons.length})
                </h2>
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Full curriculum requires enrollment</span>
                </span>
              </div>

              {(course.sections || []).length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No free preview lessons are marked on this course. Enrolled learners receive full lesson access in the Course Player.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {course.sections.map((section, sIdx) => (
                    <div
                      key={section._id || sIdx}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4 flex flex-col gap-2"
                    >
                      <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                        {section.title}
                      </h3>
                      <ul className="space-y-1.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {(section.lessons || []).map((lesson, lIdx) => (
                          <li
                            key={lesson._id || lIdx}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="inline-flex items-center gap-2">
                              <PlayCircle className="w-4 h-4 text-coral-accent shrink-0" aria-hidden="true" />
                              <span>{lesson.title}</span>
                            </span>
                            <span className="font-mono text-[11px] uppercase">
                              {lesson.type} · {lesson.durationMinutes || 0}m
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <aside className="lg:col-span-4 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4 lg:sticky lg:top-24">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Access Pricing
              </span>
              <span className="font-mono text-headline-sm text-coral-accent dark:text-dark-primary tabular-nums">
                {formatBdtPrice(course.price, course.isFree)}
              </span>
            </div>

            <Link
              to={`/checkout?type=course&id=${course._id}`}
              hidden={course.enrolled}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
            >
              <span>{course.enrolled ? 'Continue Course' : course.isFree ? 'Enroll for Free' : `Buy Course · ${formatBdtPrice(course.price, course.isFree)}`}</span>
            </Link>

            <Link
              to={`/courses/${course._id}/learn`}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              <span>{course.enrolled ? 'Continue Course' : 'Open Free Preview'}</span>
            </Link>

            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Signed-in learners can watch free preview lessons immediately. Enrolled learners automatically unlock all sections and downloads via the backend content gate.
            </p>
          </aside>
        </div>
      )}
      {course && (
  <div className="mt-8 flex flex-col gap-6">
    <ReviewSection
      targetType="course"
      targetId={course._id}
      targetTitle={course.title}
      auth={auth}
    />
    {course.instructor && (
      <ReviewSection
        targetType="instructor"
        targetId={course.instructor._id || course.instructor}
        targetTitle={course.instructorName || 'Course Instructor'}
        auth={auth}
      />
    )}
  </div>
)}
    </main>
  );
}
