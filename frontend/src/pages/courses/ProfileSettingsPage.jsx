import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Copy, ExternalLink, Globe, Lock, Save } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar } from '../../components/LocalDevAuthBar';

export default function ProfileSettingsPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const scopeKey = auth?.token ? `${auth.user?.id || ''}:${auth.token}` : '';
  const [loadedScope, setLoadedScope] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  const [name, setName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [publicSlug, setPublicSlug] = useState('');
  const [isProfilePublic, setIsProfilePublic] = useState(false);
  const [verifiedSkills, setVerifiedSkills] = useState([]);
  const [certificates, setCertificates] = useState([]);

  const loadProfile = useCallback(async () => {
    if (!auth?.token || !scopeKey) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await api.getMyProfile({ token: auth.token });
      const p = res.profile;
      setName(p?.name || '');
      setHeadline(p?.headline || '');
      setBio(p?.bio || '');
      setPublicSlug(p?.publicSlug || '');
      setIsProfilePublic(Boolean(p?.isProfilePublic));
      setVerifiedSkills(p?.verifiedSkills || []);
      setCertificates(p?.certificates || []);
      setLoadedScope(scopeKey);
    } catch (err) {
      setError(err.message || 'Could not load profile settings.');
    } finally {
      setLoading(false);
    }
  }, [auth?.token, scopeKey]);

  useEffect(() => {
    setLoadedScope('');
    loadProfile();
  }, [loadProfile]);

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await api.updateMyProfile(
        {
          name: name.trim(),
          headline: headline.trim(),
          bio: bio.trim(),
          publicSlug: publicSlug.trim().toLowerCase(),
          isProfilePublic,
        },
        { token: auth.token }
      );
      const p = res.profile;
      setName(p?.name || '');
      setHeadline(p?.headline || '');
      setBio(p?.bio || '');
      setPublicSlug(p?.publicSlug || '');
      setIsProfilePublic(Boolean(p?.isProfilePublic));
      setVerifiedSkills(p?.verifiedSkills || []);
      setCertificates(p?.certificates || []);
      setMessage('Profile settings saved.');
    } catch (err) {
      setError(err.message || 'Could not save profile settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyUrl() {
    const shareUrl = `${window.location.origin}/profile/${encodeURIComponent(publicSlug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically — copy the link from the button next to it.');
    }
  }

  async function handleDownloadPdf(code) {
    setError('');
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
      setError(err.message || 'Could not download certificate PDF.');
    }
  }

  const ready = Boolean(auth?.token && loadedScope === scopeKey);

  return (
    <main className="max-w-[1000px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
          SkillBridge · Credentials & Public Profile
        </span>
        <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          My Public Profile & Verified Skills
        </h1>
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Control whether employers and peers can view your shareable SkillBridge profile, verified
          skills, and certificates.
        </p>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!auth?.token ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center">
          <h2 className="font-title text-title-md mb-1">Sign in to manage your profile</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Select a persona in Local Dev Auth above to configure your shareable profile and view
            certificates.
          </p>
        </div>
      ) : loading || !ready ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading profile...
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 text-sm text-light-on-error-container"
            >
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">
              {message}
            </div>
          )}

          <form
            onSubmit={handleSave}
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4"
          >
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Display Name</span>
                <input
                  type="text"
                  maxLength={160}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Headline</span>
                <input
                  type="text"
                  maxLength={160}
                  placeholder="e.g. Junior Fullstack Developer"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-label text-label-sm">Bio</span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  placeholder="Tell recruiters or collaborators what you are building and learning..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-label text-label-sm">Custom Public URL Slug</span>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <span className="text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    {window.location.origin}/profile/
                  </span>
                  <input
                    type="text"
                    placeholder="leave blank to auto-generate when enabled"
                    value={publicSlug}
                    onChange={(e) => setPublicSlug(e.target.value.toLowerCase())}
                    className="flex-1 min-w-[180px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm font-mono"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isProfilePublic}
                  onChange={(e) => setIsProfilePublic(e.target.checked)}
                  className="w-4 h-4 accent-teal-600"
                />
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                  {isProfilePublic ? (
                    <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Lock className="w-4 h-4 text-light-on-surface-variant" />
                  )}
                  <span>Make my public profile shareable</span>
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2.5">
                {isProfilePublic && publicSlug && (
                  <>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-label"
                    >
                      <Copy className="w-4 h-4" />
                      <span>{copied ? 'Copied!' : 'Copy Link'}</span>
                    </button>
                    <Link
                      to={`/profile/${publicSlug}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-teal-500 text-teal-700 dark:text-teal-300 text-sm font-label"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Preview</span>
                    </Link>
                  </>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded bg-teal-600 text-white text-sm font-label hover:bg-teal-700 disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Profile'}</span>
                </button>
              </div>
            </div>
          </form>

          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md">Verified Skills ({verifiedSkills.length})</h2>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Earned automatically by passing course assessments
              </span>
            </div>
            {verifiedSkills.length === 0 ? (
              <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No verified skills yet. Complete a course and pass its timed assessment to earn
                badges here.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {verifiedSkills.map((skill) => (
                  <div
                    key={skill.normalizedName}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span className="font-semibold">{skill.name}</span>
                    <span className="text-xs text-light-on-surface-variant">
                      {skill.scorePercent}%
                    </span>
                    {skill.certificateCode && (
                      <Link
                        to={`/verify/${skill.certificateCode}`}
                        className="text-xs text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        Verify
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-coral-accent" />
              <h2 className="font-title text-title-md">
                Earned Certificates ({certificates.length})
              </h2>
            </div>
            {certificates.length === 0 ? (
              <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No certificates earned yet.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {certificates.map((cert) => (
                  <div
                    key={cert.certificateCode}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <h3 className="font-title text-title-sm">{cert.courseTitle}</h3>
                      <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Score: {cert.scorePercent}% · Issued:{' '}
                        {new Date(cert.issuedAt).toLocaleDateString()} · ID:{' '}
                        <span className="font-mono">{cert.certificateCode}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Link
                        to={`/verify/${cert.certificateCode}`}
                        className="px-3.5 py-1.5 rounded bg-teal-600 text-white text-xs font-label hover:bg-teal-700"
                      >
                        Verify Link
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(cert.certificateCode)}
                        className="px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                      >
                        Download PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}