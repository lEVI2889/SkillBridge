import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { LocalDevAuthBar } from '../components/LocalDevAuthBar';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const COMMON_TIMEZONES = [
  'Asia/Dhaka',
  'UTC',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Los_Angeles',
];
const DURATION_OPTIONS = [15, 30, 45, 60, 90];

export default function MentorSetupPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [expertiseText, setExpertiseText] = useState('');
  const [languagesText, setLanguagesText] = useState('English');
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [sessionDurations, setSessionDurations] = useState([30, 60]);
  const [bufferMinutes, setBufferMinutes] = useState(10);
  const [minNoticeHours, setMinNoticeHours] = useState(2);
  const [maxDaysAhead, setMaxDaysAhead] = useState(30);
  const [meetingLink, setMeetingLink] = useState('');
  const [autoConfirm, setAutoConfirm] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [weeklyAvailability, setWeeklyAvailability] = useState([
    { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
  ]);
  const [dateOverrides, setDateOverrides] = useState([]);
  const [gcal, setGcal] = useState(null);

  useEffect(() => {
    const gcalParam = searchParams.get('gcal');
    if (!gcalParam) return;
    if (gcalParam === 'connected') setMessage('Google Calendar connected.');
    if (gcalParam === 'error') {
      setError(`Google Calendar error: ${searchParams.get('reason') || 'failed'}`);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('gcal');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const loadProfile = useCallback(async () => {
    if (!auth?.token || auth.user?.role !== 'instructor') return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getMyMentorProfile({ token: auth.token });
      const p = res.profile;
      setGcal(res.googleCalendar || null);
      if (p) {
        setDisplayName(p.displayName || auth.user.name || '');
        setHeadline(p.headline || '');
        setBio(p.bio || '');
        setExpertiseText((p.expertise || []).join(', '));
        setLanguagesText((p.languages || ['English']).join(', '));
        setTimezone(p.timezone || 'Asia/Dhaka');
        setSessionDurations(p.sessionDurations || [30, 60]);
        setBufferMinutes(p.bufferMinutes ?? 10);
        setMinNoticeHours(p.minNoticeHours ?? 2);
        setMaxDaysAhead(p.maxDaysAhead ?? 30);
        setMeetingLink(p.meetingLink || '');
        setAutoConfirm(Boolean(p.autoConfirm));
        setIsActive(Boolean(p.isActive));
        setWeeklyAvailability(p.weeklyAvailability || []);
        setDateOverrides(p.dateOverrides || []);
      } else {
        setDisplayName(auth.user.name || '');
      }
    } catch (err) {
      setError(err.message || 'Could not load mentor profile.');
    } finally {
      setLoading(false);
    }
  }, [auth?.token, auth?.user?.role, auth?.user?.name]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  function toggleDuration(dur) {
    setSessionDurations((prev) =>
      prev.includes(dur) ? prev.filter((x) => x !== dur) : [...prev, dur].sort((a, b) => a - b)
    );
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await api.saveMyMentorProfile(
        {
          displayName: displayName.trim(),
          headline: headline.trim(),
          bio: bio.trim(),
          expertise: expertiseText.split(',').map((s) => s.trim()).filter(Boolean),
          languages: languagesText.split(',').map((s) => s.trim()).filter(Boolean),
          timezone: timezone.trim(),
          sessionDurations,
          bufferMinutes: Number(bufferMinutes),
          minNoticeHours: Number(minNoticeHours),
          maxDaysAhead: Number(maxDaysAhead),
          meetingLink: meetingLink.trim(),
          autoConfirm,
          isActive,
          weeklyAvailability,
          dateOverrides,
        },
        { token: auth.token }
      );
      setMessage('Mentor profile & availability saved.');
    } catch (err) {
      setError(err.message || 'Could not save mentor profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleGcalSetting(field) {
    try {
      const updated = await api.updateGoogleCalendarSettings(
        { [field]: !gcal[field] },
        { token: auth.token }
      );
      setGcal((prev) => ({ ...prev, ...updated }));
    } catch (err) {
      setError(err.message || 'Could not update Google Calendar setting.');
    }
  }

  async function handleConnectGcal() {
    try {
      const res = await api.startGoogleCalendarConnect('/mentorship/setup', { token: auth.token });
      window.location.assign(res.authUrl);
    } catch (err) {
      setError(err.message || 'Google Calendar OAuth is not configured.');
    }
  }

  async function handleDisconnectGcal() {
    try {
      await api.disconnectGoogleCalendar({ token: auth.token });
      setMessage('Google Calendar disconnected.');
      await loadProfile();
    } catch (err) {
      setError(err.message || 'Could not disconnect Google Calendar.');
    }
  }

  return (
    <main className="max-w-[960px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <div>
          <Link
            to="/mentorship"
            className="inline-flex items-center gap-1 text-xs font-label text-teal-700 dark:text-teal-300 hover:underline mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Mentorship
          </Link>
          <h1 className="font-headline text-headline-md">Mentor Availability Setup</h1>
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!auth?.token || auth.user?.role !== 'instructor' ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center">
          <h2 className="font-title text-title-md">Instructor access required</h2>
          <p className="text-sm text-light-on-surface-variant mt-1">
            Switch to an instructor persona in Local Dev Auth above to configure mentor hours.
          </p>
        </div>
      ) : loading ? (
        <p className="text-center text-sm text-light-on-surface-variant py-8">Loading setup...</p>
      ) : (
        <>
          {error && (
            <div role="alert" className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 text-sm text-light-on-error-container">
              {error}
            </div>
          )}
          {message && (
            <div className="rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">
              {message}
            </div>
          )}

          {/* Google Calendar Card */}
          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-teal-600" />
                <h2 className="font-title text-title-md">Google Calendar Integration</h2>
              </div>
              {gcal?.configured && (
                gcal.connected ? (
                  <button
                    type="button"
                    onClick={handleDisconnectGcal}
                    className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectGcal}
                    className="px-4 py-1.5 rounded bg-teal-600 text-white text-xs font-label"
                  >
                    Connect Google Calendar
                  </button>
                )
              )}
            </div>
            {!gcal?.configured ? (
              <p className="text-xs text-light-on-surface-variant">
                OAuth credentials are not set on the backend yet. Sessions still support .ics
                downloads and Google Quick-Add links automatically.
              </p>
            ) : gcal.connected ? (
              <div className="flex flex-wrap gap-6 text-sm">
                <span className="text-emerald-700 dark:text-emerald-300">
                  Connected: {gcal.googleEmail || 'Google account'}
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gcal.syncEnabled)}
                    onChange={() => handleToggleGcalSetting('syncEnabled')}
                  />
                  Auto-sync confirmed sessions
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(gcal.checkFreeBusy)}
                    onChange={() => handleToggleGcalSetting('checkFreeBusy')}
                  />
                  Block busy times (FreeBusy)
                </label>
              </div>
            ) : (
              <p className="text-xs text-light-on-surface-variant">
                Connect your Google account to auto-create Meet links and prevent double-bookings.
              </p>
            )}
          </section>

          <form
            onSubmit={handleSave}
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5"
          >
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Display Name *</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Headline</span>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g. Senior Backend Mentor"
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-label text-label-sm">Bio</span>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Expertise (comma-separated)</span>
                <input
                  type="text"
                  value={expertiseText}
                  onChange={(e) => setExpertiseText(e.target.value)}
                  placeholder="Node.js, MongoDB, System Design"
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Languages (comma-separated)</span>
                <input
                  type="text"
                  value={languagesText}
                  onChange={(e) => setLanguagesText(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Timezone (IANA)</span>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 text-sm"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Default Meeting URL (optional)</span>
                <input
                  type="url"
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-6 items-center">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Session Durations (min)</span>
                <div className="flex gap-2">
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDuration(d)}
                      className={`px-3 py-1 rounded border text-xs font-label ${
                        sessionDurations.includes(d)
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'border-light-outline-variant dark:border-dark-outline-variant'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex flex-col gap-1 w-28">
                <span className="font-label text-label-sm">Buffer (min)</span>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={bufferMinutes}
                  onChange={(e) => setBufferMinutes(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1 w-28">
                <span className="font-label text-label-sm">Notice (hrs)</span>
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={minNoticeHours}
                  onChange={(e) => setMinNoticeHours(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1 w-28">
                <span className="font-label text-label-sm">Max days</span>
                <input
                  type="number"
                  min={1}
                  max={90}
                  value={maxDaysAhead}
                  onChange={(e) => setMaxDaysAhead(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-6 text-sm">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Listed in mentor directory
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoConfirm}
                  onChange={(e) => setAutoConfirm(e.target.checked)}
                />
                Auto-confirm new bookings
              </label>
            </div>

            {/* Weekly Availability */}
            <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-sm">Weekly Availability ({timezone})</h3>
                <button
                  type="button"
                  onClick={() =>
                    setWeeklyAvailability((prev) => [
                      ...prev,
                      { dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1 rounded border border-teal-500 text-teal-700 dark:text-teal-300 text-xs font-label"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Window
                </button>
              </div>
              {weeklyAvailability.map((w, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <select
                    value={w.dayOfWeek}
                    onChange={(e) =>
                      setWeeklyAvailability((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, dayOfWeek: Number(e.target.value) } : row
                        )
                      )
                    }
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-2.5 py-1.5 text-sm"
                  >
                    {DAY_LABELS.map((lbl, d) => (
                      <option key={lbl} value={d}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={w.startTime}
                    onChange={(e) =>
                      setWeeklyAvailability((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, startTime: e.target.value } : row))
                      )
                    }
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                  />
                  <span>to</span>
                  <input
                    type="time"
                    value={w.endTime}
                    onChange={(e) =>
                      setWeeklyAvailability((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, endTime: e.target.value } : row))
                      )
                    }
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setWeeklyAvailability((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove availability window"
                    className="p-1.5 text-light-on-surface-variant hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Date Overrides (Blocked Dates) */}
            <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex items-center justify-between">
                <h3 className="font-title text-title-sm">Blocked Dates (Overrides)</h3>
                <button
                  type="button"
                  onClick={() =>
                    setDateOverrides((prev) => [
                      ...prev,
                      { date: '', isUnavailable: true, reason: '', windows: [] },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                >
                  <Plus className="w-3.5 h-3.5" /> Block Date
                </button>
              </div>
              {dateOverrides.map((ov, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    required
                    value={ov.date}
                    onChange={(e) =>
                      setDateOverrides((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, date: e.target.value } : row))
                      )
                    }
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Reason (optional)"
                    value={ov.reason || ''}
                    onChange={(e) =>
                      setDateOverrides((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, reason: e.target.value } : row))
                      )
                    }
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-2.5 py-1.5 text-sm flex-1 min-w-[160px]"
                  />
                  <button
                    type="button"
                    onClick={() => setDateOverrides((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Remove blocked date"
                    className="p-1.5 text-light-on-surface-variant hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={saving || sessionDurations.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded bg-teal-600 text-white font-label text-label-md hover:bg-teal-700 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Saving...' : 'Save Mentor Profile'}</span>
              </button>
            </div>
          </form>
        </>
      )}
    </main>
  );
}