import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Link2,
  RefreshCw,
  Search,
  Settings,
  Video,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { LocalDevAuthBar } from '../components/LocalDevAuthBar';

function todayDateInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function formatDateTime(iso, timeZone) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function formatTimeOnly(iso, timeZone) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

const STATUS_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800',
  confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800',
  completed: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-200 dark:border-teal-800',
  declined: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800',
  cancelled: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700',
};

export default function MentorshipPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('directory');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Directory & filters
  const [mentors, setMentors] = useState([]);
  const [loadingMentors, setLoadingMentors] = useState(true);
  const [q, setQ] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [durationFilter, setDurationFilter] = useState('');

  // Booking drawer/panel
  const [selectedMentor, setSelectedMentor] = useState(null);
  const [bookDuration, setBookDuration] = useState(30);
  const [slotFrom, setSlotFrom] = useState(todayDateInput);
  const [slots, setSlots] = useState([]);
  const [slotCheckStatus, setSlotCheckStatus] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [topic, setTopic] = useState('');
  const [learnerNotes, setLearnerNotes] = useState('');
  const [booking, setBooking] = useState(false);

  // Sessions & Google Calendar
  const [sessions, setSessions] = useState([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [gcalStatus, setGcalStatus] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleFrom, setRescheduleFrom] = useState(todayDateInput);
  const [rescheduleSlots, setRescheduleSlots] = useState([]);
  const [reschedulePick, setReschedulePick] = useState('');
  const [mentorMeetingDraft, setMentorMeetingDraft] = useState({});

  const localTz = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka',
    []
  );

  // Handle Google OAuth callback query params
  useEffect(() => {
    const gcalParam = searchParams.get('gcal');
    if (!gcalParam) return;
    if (gcalParam === 'connected') {
      setMessage('Google Calendar connected. Confirmed sessions will now sync automatically.');
      setActiveTab('sessions');
    } else if (gcalParam === 'error') {
      setError(`Google Calendar connection failed: ${searchParams.get('reason') || 'unknown error'}`);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('gcal');
    next.delete('reason');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const loadMentors = useCallback(async () => {
    setLoadingMentors(true);
    setError('');
    try {
      const res = await api.listMentors({
        q: q.trim(),
        skill: skillFilter.trim(),
        duration: durationFilter,
      });
      setMentors(res.mentors || []);
    } catch (err) {
      setError(err.message || 'Could not load mentors.');
    } finally {
      setLoadingMentors(false);
    }
  }, [q, skillFilter, durationFilter]);

  useEffect(() => {
    loadMentors();
  }, [loadMentors]);

  const loadSessionsAndGcal = useCallback(async () => {
    if (!auth?.token) {
      setSessions([]);
      setGcalStatus(null);
      return;
    }
    setLoadingSessions(true);
    try {
      const [sessRes, gcalRes] = await Promise.all([
        api.listMentorshipSessions({}, { token: auth.token }),
        api.getGoogleCalendarStatus({ token: auth.token }),
      ]);
      setSessions(sessRes.sessions || []);
      setGcalStatus(gcalRes);
    } catch (err) {
      setError(err.message || 'Could not load mentorship sessions.');
    } finally {
      setLoadingSessions(false);
    }
  }, [auth?.token]);

  useEffect(() => {
    loadSessionsAndGcal();
  }, [loadSessionsAndGcal]);

  const loadSlots = useCallback(async (mentor, fromDate, duration) => {
    if (!mentor) return;
    setLoadingSlots(true);
    setSelectedSlot(null);
    setError('');
    try {
      const res = await api.getMentorSlots(mentor.slug, {
        from: fromDate,
        to: addDays(fromDate, 6),
        duration,
      });
      setSlots(res.slots || []);
      setSlotCheckStatus(res.calendarCheckStatus || '');
    } catch (err) {
      setError(err.message || 'Could not load available slots.');
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  function handleOpenBooking(mentor) {
    const defaultDur = mentor.sessionDurations?.[0] || 30;
    const fromDate = todayDateInput();
    setSelectedMentor(mentor);
    setBookDuration(defaultDur);
    setSlotFrom(fromDate);
    setTopic('');
    setLearnerNotes('');
    setMessage('');
    loadSlots(mentor, fromDate, defaultDur);
  }

  async function handleBookSession(e) {
    e.preventDefault();
    if (!auth?.token) {
      setError('Sign in first using Local Dev Auth above to book a session.');
      return;
    }
    if (!selectedMentor || !selectedSlot) {
      setError('Choose an available time slot first.');
      return;
    }
    setBooking(true);
    setError('');
    setMessage('');
    try {
      const res = await api.createMentorshipSession(
        {
          mentorProfileId: selectedMentor.id,
          startAt: selectedSlot.startAt,
          durationMinutes: bookDuration,
          topic: topic.trim(),
          learnerNotes: learnerNotes.trim(),
          timezone: localTz,
        },
        { token: auth.token }
      );
      const warn = res.warnings?.length ? ` (${res.warnings.join(' ')})` : '';
      setMessage(
        `Session ${res.session.status === 'confirmed' ? 'confirmed' : 'requested'} with ${selectedMentor.displayName}${warn}.`
      );
      setSelectedMentor(null);
      setActiveTab('sessions');
      await loadSessionsAndGcal();
    } catch (err) {
      setError(err.message || 'Could not book mentorship session.');
    } finally {
      setBooking(false);
    }
  }

  async function handleStatusChange(session, nextStatus) {
    setError('');
    setMessage('');
    try {
      const payload = { status: nextStatus };
      if (nextStatus === 'confirmed' && mentorMeetingDraft[session.id] !== undefined) {
        payload.meetingUrl = mentorMeetingDraft[session.id].trim();
      }
      if (nextStatus === 'cancelled' || nextStatus === 'declined') {
        const reason = window.prompt('Optional reason (cancel prompt to leave blank):', '');
        if (reason) payload.reason = reason;
      }
      await api.updateMentorshipSessionStatus(session.id, payload, { token: auth.token });
      setMessage(`Session marked ${nextStatus}.`);
      await loadSessionsAndGcal();
    } catch (err) {
      setError(err.message || 'Could not update session status.');
    }
  }

  async function handleSyncSession(sessionId) {
    setError('');
    setMessage('');
    try {
      await api.syncMentorshipSessionCalendar(sessionId, { token: auth.token });
      setMessage('Session synced to Google Calendar.');
      await loadSessionsAndGcal();
    } catch (err) {
      setError(err.message || 'Could not sync session to Google Calendar.');
    }
  }

  async function handleDownloadIcs(session) {
    setError('');
    try {
      const blob = await api.getMentorshipSessionIcsBlob(session.id, { token: auth.token });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `skillbridge-mentorship-${session.id.slice(-6)}.ics`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Could not download .ics invite.');
    }
  }

  async function openReschedule(session) {
    const mentor = mentors.find((m) => m.id === session.mentorProfileId);
    if (!mentor) {
      setError('Could not locate mentor profile for rescheduling.');
      return;
    }
    const fromDate = todayDateInput();
    setRescheduleTarget({ session, mentor });
    setRescheduleFrom(fromDate);
    setReschedulePick('');
    try {
      const res = await api.getMentorSlots(mentor.slug, {
        from: fromDate,
        to: addDays(fromDate, 6),
        duration: session.durationMinutes,
      });
      setRescheduleSlots(res.slots || []);
    } catch (err) {
      setError(err.message || 'Could not load reschedule slots.');
    }
  }

  async function confirmReschedule() {
    if (!rescheduleTarget || !reschedulePick) return;
    setError('');
    try {
      await api.rescheduleMentorshipSession(
        rescheduleTarget.session.id,
        { startAt: reschedulePick, durationMinutes: rescheduleTarget.session.durationMinutes },
        { token: auth.token }
      );
      setMessage('Session rescheduled.');
      setRescheduleTarget(null);
      await loadSessionsAndGcal();
    } catch (err) {
      setError(err.message || 'Could not reschedule session.');
    }
  }

  async function handleConnectGoogle() {
    setError('');
    try {
      const res = await api.startGoogleCalendarConnect('/mentorship', { token: auth.token });
      window.location.assign(res.authUrl);
    } catch (err) {
      setError(err.message || 'Google Calendar OAuth is not available.');
    }
  }

  async function handleDisconnectGoogle() {
    setError('');
    try {
      await api.disconnectGoogleCalendar({ token: auth.token });
      setMessage('Google Calendar disconnected.');
      await loadSessionsAndGcal();
    } catch (err) {
      setError(err.message || 'Could not disconnect Google Calendar.');
    }
  }

  const groupedSlots = useMemo(() => {
    const map = new Map();
    for (const s of slots) {
      const list = map.get(s.localDate) || [];
      list.push(s);
      map.set(s.localDate, list);
    }
    return Array.from(map.entries());
  }, [slots]);

  return (
    <main className="max-w-[1100px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Mentorship & Calendar
          </span>
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            1:1 Mentorship Sessions
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Browse mentors, book timezone-safe sessions, and sync invites via Google Calendar or
            universal <span className="font-mono">.ics</span> files.
          </p>
        </div>

        {auth?.user?.role === 'instructor' && (
          <Link
            to="/mentorship/setup"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-teal-500 text-teal-700 dark:text-teal-300 font-label text-label-md hover:bg-teal-50 dark:hover:bg-teal-950/30"
          >
            <Settings className="w-4 h-4" />
            <span>Mentor Availability Setup</span>
          </Link>
        )}
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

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

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <button
          type="button"
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2.5 font-label text-label-lg border-b-2 transition-colors ${
            activeTab === 'directory'
              ? 'border-teal-600 text-teal-700 dark:text-teal-300'
              : 'border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          Find a Mentor ({mentors.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sessions')}
          className={`px-4 py-2.5 font-label text-label-lg border-b-2 transition-colors ${
            activeTab === 'sessions'
              ? 'border-teal-600 text-teal-700 dark:text-teal-300'
              : 'border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          My Sessions ({sessions.length})
        </button>
      </div>

      {activeTab === 'directory' && (
        <div className="flex flex-col gap-5">
          {/* Search & Filters */}
          <div className="grid sm:grid-cols-3 gap-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4">
            <label className="relative flex items-center">
              <Search className="w-4 h-4 absolute left-3 text-light-on-surface-variant" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search name, headline, bio..."
                className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent text-sm"
              />
            </label>
            <input
              type="text"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              placeholder="Exact skill (e.g. Node.js)"
              className="w-full px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent text-sm"
            />
            <select
              value={durationFilter}
              onChange={(e) => setDurationFilter(e.target.value)}
              className="w-full px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-sm"
            >
              <option value="">Any duration</option>
              {[15, 30, 45, 60, 90].map((d) => (
                <option key={d} value={d}>
                  {d} minutes
                </option>
              ))}
            </select>
          </div>

          {/* Mentor cards */}
          {loadingMentors ? (
            <div className="p-8 text-center text-sm text-light-on-surface-variant">
              Loading mentors...
            </div>
          ) : mentors.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-2">
              <p className="font-title text-title-md">No mentors found</p>
              <p className="text-sm text-light-on-surface-variant">
                Sign in as an instructor and configure your hours in Mentor Availability Setup to
                appear here.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {mentors.map((mentor) => (
                <article
                  key={mentor.id}
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-title text-title-md">{mentor.displayName}</h2>
                      <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {mentor.headline || 'SkillBridge Mentor'}
                      </p>
                    </div>
                    {mentor.googleCalendarConnected && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border border-emerald-300 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200">
                        <Calendar className="w-3 h-3" />
                        Calendar synced
                      </span>
                    )}
                  </div>

                  {mentor.bio && (
                    <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-3">
                      {mentor.bio}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {(mentor.expertise || []).map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-0.5 rounded-full text-xs bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 mt-auto border-t border-light-outline-variant dark:border-dark-outline-variant text-xs text-light-on-surface-variant">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {mentor.sessionDurations.join(' / ')} min · {mentor.timezone}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenBooking(mentor)}
                      className="px-4 py-1.5 rounded bg-teal-600 text-white font-label text-label-md hover:bg-teal-700"
                    >
                      View Slots & Book
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Inline Booking Panel */}
          {selectedMentor && (
            <section className="rounded-md border-2 border-teal-500/70 bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-title text-title-md">
                    Book a session with {selectedMentor.displayName}
                  </h3>
                  <p className="text-xs text-light-on-surface-variant">
                    Mentor TZ: {selectedMentor.timezone} · Your TZ: {localTz}
                    {slotCheckStatus === 'ok' ? ' · Live Google FreeBusy enabled' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMentor(null)}
                  className="text-sm text-light-on-surface-variant hover:underline"
                >
                  Close
                </button>
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm">Duration</span>
                  <select
                    value={bookDuration}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      setBookDuration(d);
                      loadSlots(selectedMentor, slotFrom, d);
                    }}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 text-sm"
                  >
                    {selectedMentor.sessionDurations.map((d) => (
                      <option key={d} value={d}>
                        {d} minutes
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm">Week starting</span>
                  <input
                    type="date"
                    value={slotFrom}
                    min={todayDateInput()}
                    onChange={(e) => {
                      setSlotFrom(e.target.value);
                      loadSlots(selectedMentor, e.target.value, bookDuration);
                    }}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => loadSlots(selectedMentor, slotFrom, bookDuration)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Slots</span>
                </button>
              </div>

              {loadingSlots ? (
                <p className="text-sm text-light-on-surface-variant">Checking available slots...</p>
              ) : groupedSlots.length === 0 ? (
                <p className="text-sm text-light-on-surface-variant">
                  No open slots in this 7-day window. Try another starting date.
                </p>
              ) : (
                <div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-1">
                  {groupedSlots.map(([dateStr, daySlots]) => (
                    <div key={dateStr} className="flex flex-col gap-1.5">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {dateStr} ({selectedMentor.timezone})
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {daySlots.map((slot) => {
                          const active = selectedSlot?.startAt === slot.startAt;
                          return (
                            <button
                              key={slot.startAt}
                              type="button"
                              onClick={() => setSelectedSlot(slot)}
                              className={`px-3 py-1.5 rounded border text-xs font-label ${
                                active
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'border-light-outline-variant dark:border-dark-outline-variant hover:border-teal-500'
                              }`}
                            >
                              {formatTimeOnly(slot.startAt, localTz)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handleBookSession} className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-label text-label-sm">Session Topic *</span>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    placeholder="e.g. Mock backend interview or portfolio review"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="font-label text-label-sm">Notes for Mentor (optional)</span>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    placeholder="Share links, questions, or goals for this call..."
                    value={learnerNotes}
                    onChange={(e) => setLearnerNotes(e.target.value)}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-2 text-sm"
                  />
                </label>
                <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-light-on-surface-variant">
                    {selectedSlot
                      ? `Selected: ${formatDateTime(selectedSlot.startAt, localTz)} (${bookDuration} min)`
                      : 'Select a slot above to continue.'}
                  </span>
                  <button
                    type="submit"
                    disabled={booking || !selectedSlot}
                    className="px-5 py-2 rounded bg-teal-600 text-white font-label text-label-md hover:bg-teal-700 disabled:opacity-60"
                  >
                    {booking
                      ? 'Booking...'
                      : selectedMentor.autoConfirm
                        ? 'Book & Confirm'
                        : 'Request Session'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      )}

      {activeTab === 'sessions' && (
        <div className="flex flex-col gap-5">
          {!auth?.token ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center">
              <p className="font-title text-title-md mb-1">Sign in to view your sessions</p>
              <p className="text-sm text-light-on-surface-variant">
                Pick a persona in Local Dev Auth above to manage bookings and calendar sync.
              </p>
            </div>
          ) : (
            <>
              {/* Google Calendar Connection Card */}
              <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <Calendar className="w-5 h-5 text-teal-600 mt-0.5" />
                  <div>
                    <h2 className="font-title text-title-sm">Google Calendar Sync</h2>
                    {!gcalStatus?.configured ? (
                      <p className="text-xs text-light-on-surface-variant">
                        Live Google OAuth is not configured on this server. You can still download
                        universal <span className="font-mono">.ics</span> invites or use Google
                        Quick-Add on any session below.
                      </p>
                    ) : gcalStatus.connected ? (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        Connected as {gcalStatus.googleEmail || 'your Google account'} · Auto-sync{' '}
                        {gcalStatus.syncEnabled ? 'on' : 'off'}
                      </p>
                    ) : (
                      <p className="text-xs text-light-on-surface-variant">
                        Connect your Google account to automatically sync confirmed sessions and
                        block busy times.
                      </p>
                    )}
                  </div>
                </div>
                {gcalStatus?.configured && (
                  gcalStatus.connected ? (
                    <button
                      type="button"
                      onClick={handleDisconnectGoogle}
                      className="px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-label"
                    >
                      Disconnect
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleConnectGoogle}
                      className="px-4 py-1.5 rounded bg-teal-600 text-white text-sm font-label hover:bg-teal-700"
                    >
                      Connect Google Calendar
                    </button>
                  )
                )}
              </section>

              {loadingSessions ? (
                <p className="text-sm text-light-on-surface-variant text-center py-6">
                  Loading sessions...
                </p>
              ) : sessions.length === 0 ? (
                <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center">
                  <p className="font-title text-title-md">No mentorship sessions yet</p>
                  <p className="text-sm text-light-on-surface-variant mt-1">
                    Switch to Find a Mentor to book your first session.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {sessions.map((session) => {
                    const isMentor = String(session.mentorUserId) === String(auth.user?.id);
                    const isActive = session.status === 'pending' || session.status === 'confirmed';
                    return (
                      <article
                        key={session.id}
                        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h3 className="font-title text-title-md">{session.topic}</h3>
                            <p className="text-sm text-light-on-surface-variant">
                              {isMentor
                                ? `Learner: ${session.learnerName}`
                                : `Mentor: ${session.mentorName}`}{' '}
                              · {formatDateTime(session.startAt, localTz)} ({session.durationMinutes}{' '}
                              min)
                            </p>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs border font-label capitalize ${
                              STATUS_BADGE[session.status] || ''
                            }`}
                          >
                            {session.status}
                          </span>
                        </div>

                        {session.learnerNotes && (
                          <p className="text-sm text-light-on-surface-variant">
                            <span className="font-semibold">Notes:</span> {session.learnerNotes}
                          </p>
                        )}
                        {session.meetingUrl && (
                          <a
                            href={session.meetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm text-teal-700 dark:text-teal-300 hover:underline w-fit"
                          >
                            <Video className="w-4 h-4" />
                            <span>Join meeting link</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {session.cancellationReason && (
                          <p className="text-xs text-light-on-surface-variant">
                            Reason: {session.cancellationReason}
                          </p>
                        )}

                        {isMentor && session.status === 'pending' && (
                          <label className="flex flex-col gap-1 max-w-md">
                            <span className="font-label text-label-sm flex items-center gap-1">
                              <Link2 className="w-3.5 h-3.5" />
                              Meeting URL (optional override on confirm)
                            </span>
                            <input
                              type="url"
                              placeholder={session.meetingUrl || 'https://meet.google.com/...'}
                              value={mentorMeetingDraft[session.id] ?? ''}
                              onChange={(e) =>
                                setMentorMeetingDraft((prev) => ({
                                  ...prev,
                                  [session.id]: e.target.value,
                                }))
                              }
                              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-1.5 text-sm"
                            />
                          </label>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                          {isMentor && session.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(session, 'confirmed')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-teal-600 text-white text-xs font-label"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(session, 'declined')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-rose-300 text-rose-700 dark:text-rose-300 text-xs font-label"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Decline
                              </button>
                            </>
                          )}
                          {isMentor && session.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(session, 'completed')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-emerald-600 text-white text-xs font-label"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Mark Completed
                            </button>
                          )}
                          {isActive && (
                            <>
                              <button
                                type="button"
                                onClick={() => openReschedule(session)}
                                className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusChange(session, 'cancelled')}
                                className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadIcs(session)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download .ics
                          </button>
                          <a
                            href={session.googleQuickAddUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-label"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            Google Quick-Add
                          </a>
                          {gcalStatus?.configured && session.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() => handleSyncSession(session.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-teal-500 text-teal-700 dark:text-teal-300 text-xs font-label"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              {session.googleCalendar?.syncStatus === 'synced'
                                ? 'Re-sync Google'
                                : 'Sync to Google'}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Reschedule inline box */}
              {rescheduleTarget && (
                <section className="rounded-md border-2 border-teal-500/70 bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-sm">
                      Reschedule: {rescheduleTarget.session.topic}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setRescheduleTarget(null)}
                      className="text-xs underline"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="date"
                      value={rescheduleFrom}
                      min={todayDateInput()}
                      onChange={async (e) => {
                        const d = e.target.value;
                        setRescheduleFrom(d);
                        const res = await api.getMentorSlots(rescheduleTarget.mentor.slug, {
                          from: d,
                          to: addDays(d, 6),
                          duration: rescheduleTarget.session.durationMinutes,
                        });
                        setRescheduleSlots(res.slots || []);
                      }}
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {rescheduleSlots.map((slot) => (
                      <button
                        key={slot.startAt}
                        type="button"
                        onClick={() => setReschedulePick(slot.startAt)}
                        className={`px-3 py-1.5 rounded border text-xs font-label ${
                          reschedulePick === slot.startAt
                            ? 'bg-teal-600 text-white border-teal-600'
                            : 'border-light-outline-variant dark:border-dark-outline-variant'
                        }`}
                      >
                        {formatDateTime(slot.startAt, localTz)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!reschedulePick}
                    onClick={confirmReschedule}
                    className="w-fit px-4 py-1.5 rounded bg-teal-600 text-white text-sm font-label disabled:opacity-60"
                  >
                    Save New Time
                  </button>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </main>
  );
}