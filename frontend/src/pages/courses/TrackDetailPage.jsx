import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client';

export default function TrackDetailPage({ auth }) {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!auth?.token) return;
    api.getTrackReadiness(id, { token: auth.token })
      .then(setData)
      .catch((err) => setError(err.message || 'Could not load track readiness.'));
  }, [id, auth?.token]);

  return (
    <main className="max-w-[900px] mx-auto px-4 py-8 flex flex-col gap-5">
      <Link to="/tracks" className="inline-flex items-center gap-2 text-coral-accent">
        <ArrowLeft className="w-4 h-4" /> Back to career tracks
      </Link>
      {error ? (
        <div className="rounded border border-error/50 p-5 flex gap-2">
          <AlertCircle className="w-5 h-5 text-error" />
          <span>{error}</span>
        </div>
      ) : data ? (
        <section className="rounded border border-light-outline-variant p-6 flex flex-col gap-5">
          <div>
            <h1 className="font-headline text-headline-md">{data.track.title}</h1>
            <p className="font-body text-body-md text-light-on-surface-variant">{data.track.description}</p>
          </div>
          <div>
            <div className="flex justify-between font-label">
              <span>{data.readiness.label || 'Beginner-ready'} · Job readiness</span>
              <strong>{data.readiness.score}%</strong>
            </div>
            <div className="h-3 rounded-full bg-light-surface-container-high overflow-hidden mt-2">
              <div className="h-full bg-coral-accent" style={{ width: `${data.readiness.score}%` }} />
            </div>
            <p className="font-body text-body-sm mt-2">
              {data.readiness.completedCourses || 0} of {data.readiness.totalCourses || 0} courses completed
              {data.readiness.nextCourse
                ? ` · Next: ${(data.track.courses || []).find((course) => String(course._id) === String(data.readiness.nextCourse))?.title || 'Continue the next course'}`
                : ' · Track complete'}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {(data.track.courses || []).map((course, index) => {
              const progress = data.readiness.courses?.find(
                (item) => String(item.course) === String(course._id)
              )?.progressPercent || 0;
              return (
                <div key={course._id || index} className="flex items-center justify-between rounded border p-3">
                  <span>{course.title}</span>
                  <span className="inline-flex items-center gap-1">
                    {progress >= 100 && <CheckCircle2 className="w-4 h-4 text-success" />}
                    {progress}%
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <p>Loading track readiness...</p>
      )}
    </main>
  );
}
