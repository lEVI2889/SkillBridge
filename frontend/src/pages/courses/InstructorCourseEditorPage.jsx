import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import CourseEditorForm from '../../components/courses/CourseEditorForm';

export default function InstructorCourseEditorPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const isInstructor = Boolean(auth.token && auth.user?.role === 'instructor');

  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!isEdit) {
      setCourse(null);
      setLoading(false);
      setLoadError('');
      return undefined;
    }
    if (!isInstructor) {
      setCourse(null);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api
      .getMyCourses({ signal: controller.signal, token: auth.token })
      .then((res) => {
        const match = (res.courses || []).find((c) => c._id === id);
        if (!match) {
          setLoadError('Course not found in your instructor catalog.');
          setCourse(null);
        } else {
          setCourse(match);
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setLoadError(err.message || 'Could not load course for editing.');
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [isEdit, id, isInstructor, auth.token]);

  async function handleSave(payload) {
    setSubmitting(true);
    setServerError('');
    try {
      const res = isEdit
        ? await api.updateCourse(id, payload, { token: auth.token })
        : await api.createCourse(payload, { token: auth.token });

      const saved = res.course;
      navigate('/instructor/courses', {
        state: {
          banner: {
            type: 'success',
            text:
              saved?.status === 'pending'
                ? `"${saved.title}" submitted for admin approval.`
                : `Draft "${saved?.title || payload.title}" saved.`,
          },
        },
      });
    } catch (err) {
      setServerError(err.message || 'Could not save course.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <Link
            to="/instructor/courses"
            className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Your Courses</span>
          </Link>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface mt-1">
            {isEdit ? 'Edit Course' : 'Create New Course'}
          </h1>
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isInstructor ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="instructor"
          title="Instructor sign-in required"
          signInPrompt="Select Farhan Chowdhury (Instructor) in Local Dev Auth above to author or edit courses."
          wrongRoleMessage="Only instructors can create or edit courses (enforced by server middleware)."
        />
      ) : loading ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading course details...
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-5 flex items-center gap-2.5 text-light-on-error-container"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span className="font-body text-body-sm">{loadError}</span>
        </div>
      ) : course?.status === 'pending' ? (
        <div
          role="alert"
          className="rounded-md border border-warning/50 bg-warning/10 p-6 flex flex-col gap-3 text-light-on-surface dark:text-dark-on-surface"
        >
          <h2 className="font-title text-title-md">Course is currently pending admin review</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Pending submissions are locked from editing until an administrator approves or requests changes.
          </p>
          <Link
            to="/instructor/courses"
            className="self-start px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
          >
            Return to Your Courses
          </Link>
        </div>
      ) : (
        <CourseEditorForm
          initialCourse={course}
          token={auth.token}
          submitting={submitting}
          serverError={serverError}
          onCancel={() => navigate('/instructor/courses')}
          onSave={handleSave}
        />
      )}
    </main>
  );
}
