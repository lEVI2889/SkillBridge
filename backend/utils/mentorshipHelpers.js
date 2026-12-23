const ALLOWED_SESSION_DURATIONS = [15, 30, 45, 60, 90];
const ACTIVE_SESSION_STATUSES = ['pending', 'confirmed'];
const MAX_SLOT_RANGE_DAYS = 31;

function createHttpError(status, message, expose = false) {
  const err = new Error(message);
  err.status = status;
  err.expose = expose;
  return err;
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function slugifyMentor(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function isValidTimeString(value) {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function timeToMinutes(value) {
  const [hh, mm] = value.split(':').map(Number);
  return hh * 60 + mm;
}

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isSafeHttpUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeReturnTo(value, fallback = '/mentorship') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /[\\\r\n]/.test(trimmed)) {
    return fallback;
  }
  return trimmed.slice(0, 200);
}

function normalizeExpertise(input) {
  const list = Array.isArray(input) ? input : [];
  const seen = new Set();
  const display = [];
  const normalized = [];

  for (const raw of list) {
    const label = String(raw || '').trim().slice(0, 60);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    display.push(label);
    normalized.push(key);
    if (display.length >= 12) break;
  }
  return { display, normalized };
}

function normalizeWindows(rawWindows, contextLabel) {
  if (!Array.isArray(rawWindows)) {
    throw createHttpError(400, `${contextLabel} must be an array.`);
  }
  const normalized = rawWindows.map((w) => {
    const startTime = String(w?.startTime || '').trim();
    const endTime = String(w?.endTime || '').trim();
    if (!isValidTimeString(startTime) || !isValidTimeString(endTime)) {
      throw createHttpError(400, `${contextLabel} times must use HH:mm format.`);
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      throw createHttpError(400, `${contextLabel} endTime must be after startTime.`);
    }
    return { startTime, endTime };
  });

  normalized.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  for (let i = 1; i < normalized.length; i += 1) {
    if (timeToMinutes(normalized[i].startTime) < timeToMinutes(normalized[i - 1].endTime)) {
      throw createHttpError(400, `${contextLabel} contains overlapping time windows.`);
    }
  }
  return normalized;
}

function normalizeWeeklyAvailability(input) {
  if (!Array.isArray(input)) {
    throw createHttpError(400, 'weeklyAvailability must be an array.');
  }
  const byDay = new Map();
  for (const item of input) {
    const dayOfWeek = Number(item?.dayOfWeek);
    if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
      throw createHttpError(400, 'dayOfWeek must be an integer between 0 (Sun) and 6 (Sat).');
    }
    const list = byDay.get(dayOfWeek) || [];
    list.push({ startTime: item?.startTime, endTime: item?.endTime });
    byDay.set(dayOfWeek, list);
  }

  const result = [];
  for (const [dayOfWeek, windows] of Array.from(byDay.entries()).sort((a, b) => a[0] - b[0])) {
    const clean = normalizeWindows(windows, `Availability for day ${dayOfWeek}`);
    for (const w of clean) {
      result.push({ dayOfWeek, startTime: w.startTime, endTime: w.endTime });
    }
  }
  return result;
}

function normalizeDateOverrides(input) {
  if (!Array.isArray(input)) {
    throw createHttpError(400, 'dateOverrides must be an array.');
  }
  const seen = new Set();
  const result = [];
  for (const item of input) {
    const date = String(item?.date || '').trim();
    if (!isValidDateString(date)) {
      throw createHttpError(400, 'Override date must be a valid YYYY-MM-DD date.');
    }
    if (seen.has(date)) {
      throw createHttpError(400, `Duplicate date override for ${date}.`);
    }
    seen.add(date);
    const isUnavailable = Boolean(item?.isUnavailable);
    const reason = String(item?.reason || '').trim().slice(0, 120);
    const windows = isUnavailable
      ? []
      : normalizeWindows(item?.windows || [], `Override windows for ${date}`);
    result.push({ date, isUnavailable, reason, windows });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}

function getTimeZoneOffsetMs(utcMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(utcMs));

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const asUtcMs = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  return asUtcMs - utcMs;
}

function zonedLocalToUtc(dateStr, timeStr, timeZone) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const naiveUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const offset1 = getTimeZoneOffsetMs(naiveUtcMs, timeZone);
  const candidate = naiveUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate, timeZone);
  return new Date(naiveUtcMs - offset2);
}

function formatDateInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

function addDaysToDateString(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getDayOfWeekForDateString(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function getWindowsForDate(mentorProfile, dateStr) {
  const override = (mentorProfile.dateOverrides || []).find((item) => item.date === dateStr);
  if (override) {
    if (override.isUnavailable) return [];
    return override.windows || [];
  }
  const dayOfWeek = getDayOfWeekForDateString(dateStr);
  return (mentorProfile.weeklyAvailability || []).filter((item) => item.dayOfWeek === dayOfWeek);
}

function hasIntervalOverlap(startMsA, endMsA, startMsB, endMsB) {
  return startMsA < endMsB && endMsA > startMsB;
}

function generateAvailableSlots({
  mentorProfile,
  fromDate,
  toDate,
  durationMinutes,
  existingSessions = [],
  busyIntervals = [],
  now = new Date(),
}) {
  const tz = mentorProfile.timezone || 'Asia/Dhaka';
  const bufferMs = (mentorProfile.bufferMinutes || 0) * 60 * 1000;
  const durationMs = durationMinutes * 60 * 1000;
  const stepMs = durationMs + bufferMs;
  const minAllowedMs = now.getTime() + (mentorProfile.minNoticeHours || 0) * 3600 * 1000;
  const maxAllowedMs = now.getTime() + (mentorProfile.maxDaysAhead || 30) * 86400 * 1000;

  const blocked = [
    ...existingSessions.map((s) => ({
      start: new Date(s.startAt).getTime() - bufferMs,
      end: new Date(s.endAt).getTime() + bufferMs,
    })),
    ...busyIntervals.map((b) => ({
      start: new Date(b.start).getTime(),
      end: new Date(b.end).getTime(),
    })),
  ];

  const slots = [];
  let cursor = fromDate;
  let guard = 0;
  while (cursor <= toDate && guard < MAX_SLOT_RANGE_DAYS) {
    const windows = getWindowsForDate(mentorProfile, cursor);
    for (const win of windows) {
      const winStartMs = zonedLocalToUtc(cursor, win.startTime, tz).getTime();
      const winEndMs = zonedLocalToUtc(cursor, win.endTime, tz).getTime();

      for (let slotStartMs = winStartMs; slotStartMs + durationMs <= winEndMs; slotStartMs += stepMs) {
        const slotEndMs = slotStartMs + durationMs;
        if (slotStartMs < minAllowedMs || slotStartMs > maxAllowedMs) continue;
        if (blocked.some((b) => hasIntervalOverlap(slotStartMs, slotEndMs, b.start, b.end))) {
          continue;
        }
        slots.push({
          startAt: new Date(slotStartMs).toISOString(),
          endAt: new Date(slotEndMs).toISOString(),
          durationMinutes,
          localDate: cursor,
        });
      }
    }
    cursor = addDaysToDateString(cursor, 1);
    guard += 1;
  }
  return slots;
}

function isWithinAvailabilityWindow(mentorProfile, startDate, endDate) {
  const tz = mentorProfile.timezone || 'Asia/Dhaka';
  const startMs = startDate.getTime();
  const endMs = endDate.getTime();
  const localDate = formatDateInTimeZone(startDate, tz);
  const windows = getWindowsForDate(mentorProfile, localDate);

  return windows.some((win) => {
    const winStartMs = zonedLocalToUtc(localDate, win.startTime, tz).getTime();
    const winEndMs = zonedLocalToUtc(localDate, win.endTime, tz).getTime();
    return startMs >= winStartMs && endMs <= winEndMs;
  });
}

function formatUtcIcsDate(date) {
  return new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line) {
  const maxBytes = 75;
  if (Buffer.byteLength(line, 'utf8') <= maxBytes) return line;
  const parts = [];
  let current = '';
  for (const ch of line) {
    const next = current + ch;
    if (Buffer.byteLength(next, 'utf8') > (parts.length === 0 ? maxBytes : maxBytes - 1)) {
      parts.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) parts.push(current);
  return parts.join('\r\n ');
}

function buildGoogleCalendarUrl(session) {
  const title = `SkillBridge Mentorship: ${session.topic}`;
  const detailsLines = [
    `Mentor: ${session.mentorName} (${session.mentorEmail})`,
    `Learner: ${session.learnerName} (${session.learnerEmail})`,
    `Status: ${session.status}`,
  ];
  if (session.learnerNotes) detailsLines.push('', `Notes: ${session.learnerNotes}`);
  if (session.meetingUrl) detailsLines.push('', `Meeting link: ${session.meetingUrl}`);

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${formatUtcIcsDate(session.startAt)}/${formatUtcIcsDate(session.endAt)}`,
    details: detailsLines.join('\n'),
  });
  if (session.meetingUrl) params.set('location', session.meetingUrl);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function buildSessionIcs(session) {
  const isCancelled = session.status === 'cancelled' || session.status === 'declined';
  const status = isCancelled ? 'CANCELLED' : session.status === 'pending' ? 'TENTATIVE' : 'CONFIRMED';
  const method = isCancelled ? 'CANCEL' : 'PUBLISH';

  const descParts = [
    `SkillBridge Mentorship Session (${session.status})`,
    `Mentor: ${session.mentorName} <${session.mentorEmail}>`,
    `Learner: ${session.learnerName} <${session.learnerEmail}>`,
  ];
  if (session.learnerNotes) descParts.push(`Notes: ${session.learnerNotes}`);
  if (session.meetingUrl) descParts.push(`Meeting URL: ${session.meetingUrl}`);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SkillBridge//Mentorship//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${session.icsUid}`,
    `SEQUENCE:${Number(session.icsSequence) || 0}`,
    `DTSTAMP:${formatUtcIcsDate(new Date())}`,
    `DTSTART:${formatUtcIcsDate(session.startAt)}`,
    `DTEND:${formatUtcIcsDate(session.endAt)}`,
    `SUMMARY:${escapeIcsText(`SkillBridge Mentorship: ${session.topic}`)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
    `STATUS:${status}`,
  ];
  if (session.meetingUrl) lines.push(`LOCATION:${escapeIcsText(session.meetingUrl)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

function getIcsFilename(session) {
  const slug = slugifyMentor(session.topic || 'mentorship') || 'mentorship';
  return `skillbridge-${slug}-${String(session._id).slice(-6)}.ics`;
}

function serializeMentorProfile(doc, { googleCalendarConnected = false } = {}) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    userId: String(obj.user),
    displayName: obj.displayName,
    slug: obj.slug,
    headline: obj.headline || '',
    bio: obj.bio || '',
    expertise: obj.expertise || [],
    languages: obj.languages || ['English'],
    timezone: obj.timezone || 'Asia/Dhaka',
    sessionDurations: obj.sessionDurations || [30, 60],
    bufferMinutes: obj.bufferMinutes ?? 10,
    minNoticeHours: obj.minNoticeHours ?? 2,
    maxDaysAhead: obj.maxDaysAhead ?? 30,
    autoConfirm: Boolean(obj.autoConfirm),
    meetingLink: obj.meetingLink || '',
    hourlyRateBdt: obj.hourlyRateBdt ?? 0,
    isActive: Boolean(obj.isActive),
    weeklyAvailability: obj.weeklyAvailability || [],
    dateOverrides: obj.dateOverrides || [],
    googleCalendarConnected: Boolean(googleCalendarConnected),
    updatedAt: obj.updatedAt,
  };
}

function serializeSession(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    mentorProfileId: String(obj.mentorProfile),
    mentorUserId: String(obj.mentorUser),
    mentorName: obj.mentorName,
    mentorEmail: obj.mentorEmail,
    learnerUserId: String(obj.learnerUser),
    learnerName: obj.learnerName,
    learnerEmail: obj.learnerEmail,
    topic: obj.topic,
    learnerNotes: obj.learnerNotes || '',
    mentorNotes: obj.mentorNotes || '',
    startAt: obj.startAt,
    endAt: obj.endAt,
    durationMinutes: obj.durationMinutes,
    timezone: obj.timezone,
    mentorTimezone: obj.mentorTimezone,
    status: obj.status,
    meetingUrl: obj.meetingUrl || '',
    cancellationReason: obj.cancellationReason || '',
    confirmedAt: obj.confirmedAt || null,
    completedAt: obj.completedAt || null,
    rescheduledCount: obj.rescheduledCount || 0,
    googleCalendar: {
      syncStatus: obj.googleCalendar?.syncStatus || 'none',
      mentorHtmlLink: obj.googleCalendar?.mentorHtmlLink || '',
      learnerHtmlLink: obj.googleCalendar?.learnerHtmlLink || '',
      conferenceLink: obj.googleCalendar?.conferenceLink || '',
      lastSyncError: obj.googleCalendar?.lastSyncError || '',
      lastSyncedAt: obj.googleCalendar?.lastSyncedAt || null,
    },
    icsPath: `/api/mentorship/sessions/${obj._id}/ics`,
    googleQuickAddUrl: buildGoogleCalendarUrl(obj),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

module.exports = {
  ALLOWED_SESSION_DURATIONS,
  ACTIVE_SESSION_STATUSES,
  MAX_SLOT_RANGE_DAYS,
  createHttpError,
  escapeRegExp,
  slugifyMentor,
  isValidTimeZone,
  isValidTimeString,
  isValidDateString,
  isSafeHttpUrl,
  sanitizeReturnTo,
  normalizeExpertise,
  normalizeWeeklyAvailability,
  normalizeDateOverrides,
  zonedLocalToUtc,
  formatDateInTimeZone,
  addDaysToDateString,
  getDayOfWeekForDateString,
  getWindowsForDate,
  hasIntervalOverlap,
  generateAvailableSlots,
  isWithinAvailabilityWindow,
  formatUtcIcsDate,
  buildGoogleCalendarUrl,
  buildSessionIcs,
  getIcsFilename,
  serializeMentorProfile,
  serializeSession,
};