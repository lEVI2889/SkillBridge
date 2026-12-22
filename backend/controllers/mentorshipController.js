const mongoose = require('mongoose');
const MentorProfile = require('../models/MentorProfile');
const MentorshipSession = require('../models/MentorshipSession');
const GoogleCalendarConnection = require('../models/GoogleCalendarConnection');
const {
  ALLOWED_SESSION_DURATIONS,
  ACTIVE_SESSION_STATUSES,
  MAX_SLOT_RANGE_DAYS,
  createHttpError,
  escapeRegExp,
  slugifyMentor,
  isValidTimeZone,
  isValidDateString,
  isSafeHttpUrl,
  normalizeExpertise,
  normalizeWeeklyAvailability,
  normalizeDateOverrides,
  zonedLocalToUtc,
  formatDateInTimeZone,
  addDaysToDateString,
  generateAvailableSlots,
  isWithinAvailabilityWindow,
  buildSessionIcs,
  getIcsFilename,
  serializeMentorProfile,
  serializeSession,
} = require('../utils/mentorshipHelpers');
const gcal = require('../services/googleCalendarService');

const MENTOR_ELIGIBLE_ROLES = ['instructor'];

const STATUS_TRANSITIONS = {
  pending: ['confirmed', 'declined', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  declined: [],
  cancelled: [],
  completed: [],
};

function getClientBaseUrl() {
  return (process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(
    /\/+$/,
    ''
  );
}

function assertObjectId(id, label = 'identifier') {
  if (!mongoose.isValidObjectId(id)) {
    throw createHttpError(400, `Invalid ${label}.`);
  }
}

async function hasConflictingSession({
  mentorUserId,
  learnerUserId,
  startAt,
  endAt,
  bufferMinutes = 0,
  excludeSessionId = null,
}) {
  const bufferMs = bufferMinutes * 60 * 1000;
  const excludeClause = excludeSessionId ? { _id: { $ne: excludeSessionId } } : {};

  const mentorConflict = await MentorshipSession.exists({
    ...excludeClause,
    mentorUser: mentorUserId,
    status: { $in: ACTIVE_SESSION_STATUSES },
    startAt: { $lt: new Date(endAt.getTime() + bufferMs) },
    endAt: { $gt: new Date(startAt.getTime() - bufferMs) },
  });
  if (mentorConflict) {
    throw createHttpError(409, 'This mentor already has a session (or buffer time) in that slot.');
  }

  const learnerConflict = await MentorshipSession.exists({
    ...excludeClause,
    learnerUser: learnerUserId,
    status: { $in: ACTIVE_SESSION_STATUSES },
    startAt: { $lt: endAt },
    endAt: { $gt: startAt },
  });
  if (learnerConflict) {
    throw createHttpError(409, 'You already have another mentorship session booked during this time.');
  }
}

async function listMentors(req, res) {
  const filter = { isActive: true };
  const q = String(req.query.q || '').trim();
  const skill = String(req.query.skill || '').trim().toLowerCase();
  const language = String(req.query.language || '').trim();
  const duration = Number(req.query.duration);

  if (q) {
    const rx = new RegExp(escapeRegExp(q), 'i');
    filter.$or = [{ displayName: rx }, { headline: rx }, { bio: rx }, { normalizedExpertise: rx }];
  }
  if (skill) filter.normalizedExpertise = skill;
  if (language) filter.languages = new RegExp(`^${escapeRegExp(language)}$`, 'i');
  if (Number.isInteger(duration) && ALLOWED_SESSION_DURATIONS.includes(duration)) {
    filter.sessionDurations = duration;
  }

  const mentors = await MentorProfile.find(filter).sort({ updatedAt: -1 }).lean();
  const connectedSet = new Set();
  if (mentors.length > 0) {
    const conns = await GoogleCalendarConnection.find({
      user: { $in: mentors.map((m) => m.user) },
      syncEnabled: true,
    })
      .select('user')
      .lean();
    for (const c of conns) connectedSet.add(String(c.user));
  }

  res.json({
    mentors: mentors.map((m) =>
      serializeMentorProfile(m, { googleCalendarConnected: connectedSet.has(String(m.user)) })
    ),
    total: mentors.length,
  });
}

async function getMentorBySlug(req, res) {
  const slug = String(req.params.slug || '').toLowerCase().trim();
  const mentor = await MentorProfile.findOne({ slug, isActive: true }).lean();
  if (!mentor) throw createHttpError(404, 'Mentor profile not found.');

  const conn = await GoogleCalendarConnection.exists({ user: mentor.user, syncEnabled: true });
  res.json({ mentor: serializeMentorProfile(mentor, { googleCalendarConnected: Boolean(conn) }) });
}

async function getMentorSlots(req, res) {
  const slug = String(req.params.slug || '').toLowerCase().trim();
  const mentor = await MentorProfile.findOne({ slug, isActive: true }).lean();
  if (!mentor) throw createHttpError(404, 'Mentor profile not found.');

  const tz = mentor.timezone || 'Asia/Dhaka';
  const defaultFrom = formatDateInTimeZone(new Date(), tz);
  const from = req.query.from ? String(req.query.from).trim() : defaultFrom;
  const to = req.query.to ? String(req.query.to).trim() : addDaysToDateString(from, 7);
  if (!isValidDateString(from) || !isValidDateString(to) || to < from) {
    throw createHttpError(400, 'Provide valid from and to dates in YYYY-MM-DD format (to >= from).');
  }
  const dayDiff = Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000
  );
  if (dayDiff >= MAX_SLOT_RANGE_DAYS) {
    throw createHttpError(400, `Date range cannot exceed ${MAX_SLOT_RANGE_DAYS} days.`);
  }

  const requestedDuration = req.query.duration ? Number(req.query.duration) : mentor.sessionDurations[0];
  if (!mentor.sessionDurations.includes(requestedDuration)) {
    throw createHttpError(
      400,
      `Duration must be one of the mentor's offered durations: ${mentor.sessionDurations.join(', ')} minutes.`
    );
  }

  const rangeStart = zonedLocalToUtc(from, '00:00', tz);
  const rangeEnd = zonedLocalToUtc(addDaysToDateString(to, 1), '00:00', tz);
  const bufferMs = (mentor.bufferMinutes || 0) * 60 * 1000;

  const existingSessions = await MentorshipSession.find({
    mentorUser: mentor.user,
    status: { $in: ACTIVE_SESSION_STATUSES },
    startAt: { $lt: new Date(rangeEnd.getTime() + bufferMs) },
    endAt: { $gt: new Date(rangeStart.getTime() - bufferMs) },
  })
    .select('startAt endAt')
    .lean();

  const freeBusy = await gcal.getFreeBusyIntervals(mentor.user, rangeStart, rangeEnd);
  const slots = generateAvailableSlots({
    mentorProfile: mentor,
    fromDate: from,
    toDate: to,
    durationMinutes: requestedDuration,
    existingSessions,
    busyIntervals: freeBusy.intervals,
  });

  res.json({
    mentor: serializeMentorProfile(mentor, {
      googleCalendarConnected: freeBusy.status === 'ok',
    }),
    timezone: tz,
    durationMinutes: requestedDuration,
    from,
    to,
    slots,
    calendarCheckStatus: freeBusy.status,
  });
}

async function getMyMentorProfile(req, res) {
  if (!MENTOR_ELIGIBLE_ROLES.includes(req.user.role)) {
    throw createHttpError(403, 'Only instructors can manage a mentor profile.');
  }
  const [profile, conn] = await Promise.all([
    MentorProfile.findOne({ user: req.user.id }).lean(),
    GoogleCalendarConnection.findOne({ user: req.user.id }).lean(),
  ]);
  res.json({
    profile: profile
      ? serializeMentorProfile(profile, { googleCalendarConnected: Boolean(conn?.syncEnabled) })
      : null,
    googleCalendar: {
      configured: gcal.getGoogleConfig().configured,
      connected: Boolean(conn),
      googleEmail: conn?.googleEmail || '',
      syncEnabled: Boolean(conn?.syncEnabled),
      checkFreeBusy: Boolean(conn?.checkFreeBusy),
      lastSyncError: conn?.lastSyncError || '',
    },
  });
}

async function upsertMyMentorProfile(req, res) {
  if (!MENTOR_ELIGIBLE_ROLES.includes(req.user.role)) {
    throw createHttpError(403, 'Only instructors can manage a mentor profile.');
  }
  const body = req.body || {};
  const existing = await MentorProfile.findOne({ user: req.user.id });

  const displayName = String(body.displayName ?? existing?.displayName ?? req.user.name ?? '').trim();
  if (!displayName || displayName.length > 100) {
    throw createHttpError(400, 'displayName is required (max 100 characters).');
  }

  const timezone = String(body.timezone ?? existing?.timezone ?? 'Asia/Dhaka').trim();
  if (!isValidTimeZone(timezone)) {
    throw createHttpError(400, 'Invalid IANA timezone identifier.');
  }

  const rawDurations = body.sessionDurations ?? existing?.sessionDurations ?? [30, 60];
  const sessionDurations = Array.from(
    new Set((Array.isArray(rawDurations) ? rawDurations : []).map(Number))
  )
    .filter((d) => ALLOWED_SESSION_DURATIONS.includes(d))
    .sort((a, b) => a - b);
  if (sessionDurations.length === 0) {
    throw createHttpError(
      400,
      `sessionDurations must include at least one of: ${ALLOWED_SESSION_DURATIONS.join(', ')}.`
    );
  }

  const bufferMinutes = Number(body.bufferMinutes ?? existing?.bufferMinutes ?? 10);
  const minNoticeHours = Number(body.minNoticeHours ?? existing?.minNoticeHours ?? 2);
  const maxDaysAhead = Number(body.maxDaysAhead ?? existing?.maxDaysAhead ?? 30);
  if (!Number.isInteger(bufferMinutes) || bufferMinutes < 0 || bufferMinutes > 120) {
    throw createHttpError(400, 'bufferMinutes must be an integer between 0 and 120.');
  }
  if (!Number.isInteger(minNoticeHours) || minNoticeHours < 0 || minNoticeHours > 168) {
    throw createHttpError(400, 'minNoticeHours must be an integer between 0 and 168.');
  }
  if (!Number.isInteger(maxDaysAhead) || maxDaysAhead < 1 || maxDaysAhead > 90) {
    throw createHttpError(400, 'maxDaysAhead must be an integer between 1 and 90.');
  }

  const meetingLink = String(body.meetingLink ?? existing?.meetingLink ?? '').trim();
  if (!isSafeHttpUrl(meetingLink)) {
    throw createHttpError(400, 'meetingLink must be a valid http:// or https:// URL.');
  }

  const { display: expertise, normalized: normalizedExpertise } = normalizeExpertise(
    body.expertise ?? existing?.expertise ?? []
  );

  const rawLanguages = body.languages ?? existing?.languages ?? ['English'];
  const languages = Array.from(
    new Set(
      (Array.isArray(rawLanguages) ? rawLanguages : [])
        .map((l) => String(l || '').trim().slice(0, 40))
        .filter(Boolean)
    )
  ).slice(0, 8);

  const weeklyAvailability =
    body.weeklyAvailability !== undefined
      ? normalizeWeeklyAvailability(body.weeklyAvailability)
      : existing?.weeklyAvailability || [];

  const dateOverrides =
    body.dateOverrides !== undefined
      ? normalizeDateOverrides(body.dateOverrides)
      : existing?.dateOverrides || [];

  let slug = slugifyMentor(body.slug ?? existing?.slug ?? displayName);
  if (!slug) slug = `mentor-${req.user.id.slice(-6)}`;
  const slugConflict = await MentorProfile.exists({
    slug,
    user: { $ne: req.user.id },
  });
  if (slugConflict) {
    slug = `${slug}-${req.user.id.slice(-4)}`.slice(0, 90);
  }

  const update = {
    displayName,
    email: (req.user.email || existing?.email || '').toLowerCase(),
    slug,
    headline: String(body.headline ?? existing?.headline ?? '').trim().slice(0, 160),
    bio: String(body.bio ?? existing?.bio ?? '').trim().slice(0, 1500),
    expertise,
    normalizedExpertise,
    languages: languages.length > 0 ? languages : ['English'],
    timezone,
    sessionDurations,
    bufferMinutes,
    minNoticeHours,
    maxDaysAhead,
    autoConfirm: Boolean(body.autoConfirm ?? existing?.autoConfirm ?? false),
    meetingLink,
    hourlyRateBdt: Math.max(0, Number(body.hourlyRateBdt ?? existing?.hourlyRateBdt ?? 0) || 0),
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : (existing?.isActive ?? true),
    weeklyAvailability,
    dateOverrides,
  };

  const saved = await MentorProfile.findOneAndUpdate(
    { user: req.user.id },
    { $set: update, $setOnInsert: { user: req.user.id } },
    { new: true, upsert: true, runValidators: true }
  );

  const conn = await GoogleCalendarConnection.exists({ user: req.user.id, syncEnabled: true });
  res.json({
    profile: serializeMentorProfile(saved, { googleCalendarConnected: Boolean(conn) }),
  });
}

async function createSession(req, res) {
  const { mentorProfileId, mentorSlug, startAt, durationMinutes, topic, learnerNotes, timezone } =
    req.body || {};

  let mentor;
  if (mentorProfileId) {
    assertObjectId(mentorProfileId, 'mentorProfileId');
    mentor = await MentorProfile.findOne({ _id: mentorProfileId, isActive: true });
  } else if (mentorSlug) {
    mentor = await MentorProfile.findOne({
      slug: String(mentorSlug).toLowerCase().trim(),
      isActive: true,
    });
  } else {
    throw createHttpError(400, 'Provide mentorProfileId or mentorSlug.');
  }
  if (!mentor) throw createHttpError(404, 'Active mentor profile not found.');

  if (String(mentor.user) === String(req.user.id)) {
    throw createHttpError(400, 'You cannot book a mentorship session with yourself.');
  }

  const duration = Number(durationMinutes);
  if (!mentor.sessionDurations.includes(duration)) {
    throw createHttpError(
      400,
      `Invalid duration. Allowed values: ${mentor.sessionDurations.join(', ')} minutes.`
    );
  }

  const cleanTopic = String(topic || '').trim();
  if (!cleanTopic || cleanTopic.length > 140) {
    throw createHttpError(400, 'topic is required (max 140 characters).');
  }

  const startDate = new Date(startAt);
  if (Number.isNaN(startDate.getTime())) {
    throw createHttpError(400, 'startAt must be a valid ISO date-time string.');
  }
  const endDate = new Date(startDate.getTime() + duration * 60 * 1000);

  const now = Date.now();
  if (startDate.getTime() < now + mentor.minNoticeHours * 3600 * 1000) {
    throw createHttpError(
      400,
      `Sessions require at least ${mentor.minNoticeHours} hour(s) advance notice.`
    );
  }
  if (startDate.getTime() > now + mentor.maxDaysAhead * 86400 * 1000) {
    throw createHttpError(
      400,
      `Sessions can only be booked up to ${mentor.maxDaysAhead} day(s) in advance.`
    );
  }
  if (!isWithinAvailabilityWindow(mentor, startDate, endDate)) {
    throw createHttpError(400, 'Selected time falls outside the mentor’s available hours.');
  }

  const learnerTimezone = timezone && isValidTimeZone(timezone) ? timezone.trim() : mentor.timezone;

  await hasConflictingSession({
    mentorUserId: mentor.user,
    learnerUserId: req.user.id,
    startAt: startDate,
    endAt: endDate,
    bufferMinutes: mentor.bufferMinutes,
  });

  const warnings = [];
  const freeBusy = await gcal.getFreeBusyIntervals(mentor.user, startDate, endDate);
  if (freeBusy.status === 'ok' && freeBusy.intervals.length > 0) {
    throw createHttpError(409, 'Mentor is busy on Google Calendar during that time slot.');
  }
  if (freeBusy.status === 'unavailable') {
    warnings.push('Google Calendar busy check was temporarily unavailable.');
  }

  const sessionId = new mongoose.Types.ObjectId();
  const initialStatus = mentor.autoConfirm ? 'confirmed' : 'pending';
  const session = await MentorshipSession.create({
    _id: sessionId,
    mentorProfile: mentor._id,
    mentorUser: mentor.user,
    mentorName: mentor.displayName,
    mentorEmail: mentor.email,
    learnerUser: req.user.id,
    learnerName: req.user.name || req.user.email || 'Learner',
    learnerEmail: (req.user.email || '').toLowerCase(),
    topic: cleanTopic,
    learnerNotes: String(learnerNotes || '').trim().slice(0, 1500),
    startAt: startDate,
    endAt: endDate,
    durationMinutes: duration,
    timezone: learnerTimezone,
    mentorTimezone: mentor.timezone,
    status: initialStatus,
    meetingUrl: mentor.meetingLink || '',
    confirmedAt: initialStatus === 'confirmed' ? new Date() : null,
    icsUid: `${sessionId}@skillbridge.local`,
  });

  if (initialStatus === 'confirmed') {
    try {
      await gcal.syncSessionToGoogle(session);
    } catch {
      warnings.push('Session booked, but Google Calendar sync failed. Use .ics or Retry Sync.');
    }
  }

  res.status(201).json({
    session: serializeSession(session),
    warnings,
  });
}

async function listSessions(req, res) {
  const scope = String(req.query.scope || 'all').toLowerCase();
  const filter = {};
  if (scope === 'mentor') {
    filter.mentorUser = req.user.id;
  } else if (scope === 'learner') {
    filter.learnerUser = req.user.id;
  } else {
    filter.$or = [{ mentorUser: req.user.id }, { learnerUser: req.user.id }];
  }

  if (req.query.status) {
    filter.status = String(req.query.status).trim().toLowerCase();
  }
  if (req.query.upcoming === 'true') {
    filter.endAt = { $gte: new Date() };
  } else if (req.query.upcoming === 'false') {
    filter.endAt = { $lt: new Date() };
  }

  const sessions = await MentorshipSession.find(filter).sort({ startAt: 1 }).lean();
  res.json({ sessions: sessions.map(serializeSession) });
}

async function loadAuthorizedSession(sessionId, user) {
  assertObjectId(sessionId, 'session ID');
  const session = await MentorshipSession.findById(sessionId);
  if (!session) throw createHttpError(404, 'Mentorship session not found.');
  const isMentor = String(session.mentorUser) === String(user.id);
  const isLearner = String(session.learnerUser) === String(user.id);
  const isAdmin = user.role === 'admin';
  if (!isMentor && !isLearner && !isAdmin) {
    throw createHttpError(403, 'You do not have access to this mentorship session.');
  }
  return { session, isMentor, isLearner, isAdmin };
}

async function getSessionById(req, res) {
  const { session } = await loadAuthorizedSession(req.params.id, req.user);
  res.json({ session: serializeSession(session) });
}

async function downloadSessionIcs(req, res) {
  const { session } = await loadAuthorizedSession(req.params.id, req.user);
  const ics = buildSessionIcs(session);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${getIcsFilename(session)}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(ics);
}

async function updateSessionStatus(req, res) {
  const { session, isMentor, isAdmin } = await loadAuthorizedSession(req.params.id, req.user);
  const nextStatus = String(req.body?.status || '').trim().toLowerCase();
  const allowed = STATUS_TRANSITIONS[session.status] || [];
  if (!allowed.includes(nextStatus)) {
    throw createHttpError(400, `Cannot change session status from "${session.status}" to "${nextStatus}".`);
  }

  if ((nextStatus === 'confirmed' || nextStatus === 'declined') && !isMentor && !isAdmin) {
    throw createHttpError(403, 'Only the mentor can confirm or decline a session.');
  }
  if (nextStatus === 'completed' && !isMentor && !isAdmin) {
    throw createHttpError(403, 'Only the mentor can mark a session completed.');
  }

  session.status = nextStatus;
  if (req.body?.mentorNotes !== undefined && (isMentor || isAdmin)) {
    session.mentorNotes = String(req.body.mentorNotes || '').trim().slice(0, 1500);
  }
  if (req.body?.meetingUrl !== undefined && (isMentor || isAdmin)) {
    const cleanUrl = String(req.body.meetingUrl || '').trim();
    if (!isSafeHttpUrl(cleanUrl)) {
      throw createHttpError(400, 'meetingUrl must be a valid http:// or https:// URL.');
    }
    session.meetingUrl = cleanUrl;
  }

  if (nextStatus === 'confirmed') {
    session.confirmedAt = new Date();
    await session.save();
    try {
      await gcal.syncSessionToGoogle(session);
    } catch {
      // Non-fatal; user still has .ics and Retry Sync.
    }
  } else if (nextStatus === 'completed') {
    session.completedAt = new Date();
    await session.save();
  } else if (nextStatus === 'cancelled' || nextStatus === 'declined') {
    session.cancellationReason = String(req.body?.reason || '').trim().slice(0, 500);
    session.cancelledBy = req.user.id;
    session.icsSequence += 1;
    await session.save();
    try {
      await gcal.deleteSessionFromGoogle(session);
    } catch {
      // Non-fatal best-effort cleanup.
    }
  }

  res.json({ session: serializeSession(session) });
}

async function rescheduleSession(req, res) {
  const { session, isLearner, isAdmin } = await loadAuthorizedSession(req.params.id, req.user);
  if (!ACTIVE_SESSION_STATUSES.includes(session.status)) {
    throw createHttpError(400, 'Only pending or confirmed sessions can be rescheduled.');
  }

  const mentor = await MentorProfile.findById(session.mentorProfile);
  if (!mentor) throw createHttpError(404, 'Mentor profile no longer exists.');

  const startDate = new Date(req.body?.startAt);
  if (Number.isNaN(startDate.getTime())) {
    throw createHttpError(400, 'startAt must be a valid ISO date-time string.');
  }
  const duration = Number(req.body?.durationMinutes ?? session.durationMinutes);
  if (!mentor.sessionDurations.includes(duration)) {
    throw createHttpError(
      400,
      `Duration must be one of: ${mentor.sessionDurations.join(', ')} minutes.`
    );
  }
  const endDate = new Date(startDate.getTime() + duration * 60 * 1000);

  if (startDate.getTime() < Date.now() + mentor.minNoticeHours * 3600 * 1000) {
    throw createHttpError(
      400,
      `Rescheduled time requires at least ${mentor.minNoticeHours} hour(s) notice.`
    );
  }
  if (!isWithinAvailabilityWindow(mentor, startDate, endDate)) {
    throw createHttpError(400, 'Selected time falls outside the mentor’s available hours.');
  }

  await hasConflictingSession({
    mentorUserId: session.mentorUser,
    learnerUserId: session.learnerUser,
    startAt: startDate,
    endAt: endDate,
    bufferMinutes: mentor.bufferMinutes,
    excludeSessionId: session._id,
  });

  const freeBusy = await gcal.getFreeBusyIntervals(session.mentorUser, startDate, endDate);
  if (freeBusy.status === 'ok' && freeBusy.intervals.length > 0) {
    throw createHttpError(409, 'Mentor is busy on Google Calendar during that new time slot.');
  }

  const wasConfirmed = session.status === 'confirmed';
  session.startAt = startDate;
  session.endAt = endDate;
  session.durationMinutes = duration;
  session.rescheduledCount += 1;
  session.icsSequence += 1;
  if (wasConfirmed && isLearner && !isAdmin && !mentor.autoConfirm) {
    session.status = 'pending';
    session.confirmedAt = null;
  }
  await session.save();

  try {
    if (session.status === 'confirmed') {
      await gcal.syncSessionToGoogle(session);
    } else if (wasConfirmed && session.status === 'pending') {
      await gcal.deleteSessionFromGoogle(session);
    }
  } catch {
    // Non-fatal; fallback .ics carries incremented SEQUENCE.
  }

  res.json({ session: serializeSession(session) });
}

async function syncSessionCalendar(req, res) {
  const { session } = await loadAuthorizedSession(req.params.id, req.user);
  if (!gcal.getGoogleConfig().configured) {
    throw createHttpError(
      503,
      'Google Calendar OAuth is not configured. Download the .ics file instead.'
    );
  }
  if (session.status !== 'confirmed') {
    throw createHttpError(400, 'Only confirmed sessions can be synced to Google Calendar.');
  }
  const result = await gcal.syncSessionToGoogle(session);
  if (result.reason === 'not_connected') {
    throw createHttpError(400, 'Neither participant has Google Calendar sync enabled.');
  }
  res.json({ session: serializeSession(session), sync: result });
}

async function getGoogleStatus(req, res) {
  const conn = await GoogleCalendarConnection.findOne({ user: req.user.id }).lean();
  res.json({
    configured: gcal.getGoogleConfig().configured,
    connected: Boolean(conn),
    googleEmail: conn?.googleEmail || '',
    calendarId: conn?.calendarId || 'primary',
    syncEnabled: Boolean(conn?.syncEnabled),
    checkFreeBusy: Boolean(conn?.checkFreeBusy),
    lastSyncError: conn?.lastSyncError || '',
    connectedAt: conn?.connectedAt || null,
  });
}

async function startGoogleConnect(req, res) {
  const returnTo = req.body?.returnTo || '/mentorship';
  const authUrl = gcal.buildAuthUrl({ userId: req.user.id, returnTo });
  res.json({ authUrl });
}

async function handleGoogleCallback(req, res) {
  const baseUrl = getClientBaseUrl();
  const { code, state, error } = req.query;

  let verified;
  try {
    verified = gcal.verifyOAuthState(String(state || ''));
  } catch (err) {
    return res.redirect(`${baseUrl}/mentorship?gcal=error&reason=${encodeURIComponent(err.message)}`);
  }

  if (error) {
    return res.redirect(
      `${baseUrl}${verified.returnTo}?gcal=error&reason=${encodeURIComponent(String(error))}`
    );
  }
  if (!code) {
    return res.redirect(`${baseUrl}${verified.returnTo}?gcal=error&reason=missing_code`);
  }

  try {
    await gcal.saveConnectionFromOAuth({ userId: verified.userId, code: String(code) });
    return res.redirect(`${baseUrl}${verified.returnTo}?gcal=connected`);
  } catch (err) {
    return res.redirect(
      `${baseUrl}${verified.returnTo}?gcal=error&reason=${encodeURIComponent(err.message || 'oauth_failed')}`
    );
  }
}

async function updateGoogleSettings(req, res) {
  const conn = await GoogleCalendarConnection.findOne({ user: req.user.id });
  if (!conn) throw createHttpError(404, 'Google Calendar is not connected.');
  if (req.body?.syncEnabled !== undefined) conn.syncEnabled = Boolean(req.body.syncEnabled);
  if (req.body?.checkFreeBusy !== undefined) conn.checkFreeBusy = Boolean(req.body.checkFreeBusy);
  if (req.body?.calendarId !== undefined) {
    const calId = String(req.body.calendarId || '').trim().slice(0, 200);
    if (!calId) throw createHttpError(400, 'calendarId cannot be empty.');
    conn.calendarId = calId;
  }
  await conn.save();
  res.json({
    googleEmail: conn.googleEmail,
    calendarId: conn.calendarId,
    syncEnabled: conn.syncEnabled,
    checkFreeBusy: conn.checkFreeBusy,
    lastSyncError: conn.lastSyncError,
  });
}

async function disconnectGoogleAccount(req, res) {
  await gcal.disconnectGoogle(req.user.id);
  res.json({ disconnected: true });
}

module.exports = {
  listMentors,
  getMentorBySlug,
  getMentorSlots,
  getMyMentorProfile,
  upsertMyMentorProfile,
  createSession,
  listSessions,
  getSessionById,
  downloadSessionIcs,
  updateSessionStatus,
  rescheduleSession,
  syncSessionCalendar,
  getGoogleStatus,
  startGoogleConnect,
  handleGoogleCallback,
  updateGoogleSettings,
  disconnectGoogleAccount,
};