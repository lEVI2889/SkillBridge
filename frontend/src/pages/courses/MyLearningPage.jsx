import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BookOpen, Info, PlayCircle, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { formatBdtPrice } from '../../utils/courseValidation';

export default function MyLearningPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const isLearner = Boolean(auth.token && auth.user?.role === 'learner');

  const loadCourses = useCallback(async () => {
    if (!isLearner) {
      setCourses([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.listPublishedCourses();
      setCourses(Array.isArray(res.courses) ? res.courses : []);
    } catch (err) {
      setError(err.message || 'Could not load courses.');
    } finally {
      setLoading(false);
    }
  }, [isLearner]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Learner Workspace
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            My Learning
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Open published courses to watch free preview lessons or resume enrolled coursework.
          </p>
        </div>

        <Link
          to="/courses"
          className="self-start sm:self-auto px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
        >
          Browse Catalog
        </Link>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to view your learning workspace"
          signInPrompt="Select Arif Hasan (Learner) or Nusrat Jahan (Learner) in Local Dev Auth above to access the Course Player."
          wrongRoleMessage="Only learner accounts can access learner coursework endpoints."
        />
      ) : (
        <>
          <div className="flex items-start gap-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-4 py-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <Info className="w-4 h-4 text-coral-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Checkout and dedicated enrollment listing (<code className="font-mono text-xs">/api/payments/enrollments</code>) are scheduled for Phase 5. Select any published course below to open its Course Player with server-verified preview or active enrollment access.
            </span>
          </div>

          {loading ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
              Loading available courses...
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container p-5 flex items-center justify-between gap-4 text-light-on-error-container"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="font-body text-body-sm">{error}</span>
              </div>
              <button
                type="button"
                onClick={loadCourses}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : courses.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
              <BookOpen className="w-8 h-8 text-light-on-surface-variant opacity-70" aria-hidden="true" />
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                No published courses available yet
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Published courses appear here once approved by an administrator.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {courses.map((course) => (
                <article
                  key={course._id}
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm capitalize">
                        {course.level}
                      </span>
                      <span className="font-mono text-label-md text-coral-accent dark:text-dark-primary">
                        {formatBdtPrice(course.price, course.isFree)}
                      </span>
                    </div>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {course.title}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                      {course.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <Link
                      to={`/courses/${course._id}`}
                      className="font-label text-label-md text-coral-accent hover:underline"
                    >
                      Course Details
                    </Link>
                    <Link
                      to={`/courses/${course._id}/learn`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
                    >
                      <PlayCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Open Player</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
