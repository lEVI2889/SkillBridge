import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';

export default function PublicProfilePage() {
  const { slug } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .getPublicProfile(slug)
      .then((res) => {
        if (!cancelled) setProfile(res.profile || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setProfile(null);
          setError(err.message || 'This public profile is unavailable or private.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  async function handleCopyUrl() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // silent fallback
    }
  }

  async function handleDownloadPdf(code) {
    try {
      const blob = await api.getCertificatePdfBlob(code, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SkillBridge-Certificate-${code}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Could not download PDF.');
    }
  }

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 text-center text-slate-500">
        Loading profile...
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-14 text-center space-y-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-8">
          <h1 className="text-2xl font-bold mb-2">Profile Unavailable</h1>
          <p className="text-slate-600 dark:text-slate-300 text-sm">
            {error || 'This profile does not exist or is set to private.'}
          </p>
          <Link
            to="/courses"
            className="inline-block mt-5 px-5 py-2 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-700"
          >
            Browse Courses
          </Link>
        </div>
      </main>
    );
  }

  const initials = (profile.name || 'S')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <main className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 shrink-0 rounded-2xl bg-teal-600 text-white flex items-center justify-center text-xl font-bold">
            {initials || 'SB'}
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold">{profile.name || 'SkillBridge Learner'}</h1>
            {profile.headline && (
              <p className="text-teal-700 dark:text-teal-400 font-medium">{profile.headline}</p>
            )}
            {profile.bio && (
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">{profile.bio}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyUrl}
          className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
        >
          {copied ? 'Copied!' : 'Copy Profile Link'}
        </button>
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Verified Skills</h2>
          <span className="text-xs font-semibold text-slate-500">
            {profile.verifiedSkills?.length || 0} verified
          </span>
        </div>
        {!profile.verifiedSkills?.length ? (
          <p className="text-sm text-slate-500">No verified skills earned yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {profile.verifiedSkills.map((skill) => (
              <div
                key={skill.normalizedName}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800"
              >
                <span className="text-teal-700 dark:text-teal-300 font-bold text-xs">✓</span>
                <span className="text-sm font-semibold">{skill.name}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {skill.scorePercent}%
                </span>
                {skill.certificateCode && (
                  <Link
                    to={`/verify/${skill.certificateCode}`}
                    className="text-xs text-teal-600 dark:text-teal-400 hover:underline ml-1"
                  >
                    Verify
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="text-lg font-bold">Earned Certificates</h2>
        {!profile.certificates?.length ? (
          <p className="text-sm text-slate-500">No certificates earned yet.</p>
        ) : (
          <div className="space-y-3">
            {profile.certificates.map((cert) => (
              <div
                key={cert.certificateCode}
                className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <h3 className="font-semibold text-base">{cert.courseTitle}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Instructor: {cert.instructorName} • Score: {cert.scorePercent}% • Issued:{' '}
                    {new Date(cert.issuedAt).toLocaleDateString()} • ID:{' '}
                    <span className="font-mono">{cert.certificateCode}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Link
                    to={`/verify/${cert.certificateCode}`}
                    className="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                  >
                    Verify Link
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(cert.certificateCode)}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}