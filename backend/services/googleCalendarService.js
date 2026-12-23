const crypto = require('crypto');
const axios = require('axios');
const GoogleCalendarConnection = require('../models/GoogleCalendarConnection');
const { getJwtSecret } = require('../middleware/auth');
const { createHttpError, sanitizeReturnTo } = require('../utils/mentorshipHelpers');

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
].join(' ');
const STATE_TTL_MS = 10 * 60 * 1000;
const HTTP_TIMEOUT_MS = 10000;

function getGoogleConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const apiBase = (process.env.API_BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
  const redirectUri = (
    process.env.GOOGLE_REDIRECT_URI || `${apiBase}/api/mentorship/google/callback`
  ).trim();

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: Boolean(clientId && clientSecret),
  };
}

function getEncryptionKey() {
  const raw = (process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || '').trim();
  if (raw) {
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
    return crypto.createHash('sha256').update(raw).digest();
  }
  if (process.env.NODE_ENV === 'production' && getGoogleConfig().configured) {
    throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY must be set in production.');
  }
  return crypto.createHash('sha256').update(`skillbridge-gcal:${getJwtSecret()}`).digest();
}

function encryptSecret(plaintext) {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptSecret(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 3) {
    throw createHttpError(500, 'Stored Google Calendar token format is invalid.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getEncryptionKey(),
    Buffer.from(ivB64, 'base64')
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

function getStateSecret() {
  return crypto.createHash('sha256').update(`skillbridge-gcal-state:${getJwtSecret()}`).digest();
}

function signOAuthState({ userId, returnTo }) {
  const payload = {
    userId: String(userId),
    returnTo: sanitizeReturnTo(returnTo, '/mentorship'),
    exp: Date.now() + STATE_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getStateSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyOAuthState(stateToken) {
  if (typeof stateToken !== 'string' || !stateToken.includes('.')) {
    throw createHttpError(400, 'Invalid Google OAuth state.');
  }
  const [encoded, sig] = stateToken.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getStateSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig || '', 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw createHttpError(400, 'Google OAuth state verification failed.');
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw createHttpError(400, 'Malformed Google OAuth state payload.');
  }
  if (!payload?.userId || !payload?.exp || Date.now() > payload.exp) {
    throw createHttpError(400, 'Google OAuth state has expired. Please try again.');
  }
  return {
    userId: String(payload.userId),
    returnTo: sanitizeReturnTo(payload.returnTo, '/mentorship'),
  };
}

function assertGoogleConfigured() {
  const cfg = getGoogleConfig();
  if (!cfg.configured) {
    throw createHttpError(
      503,
      'Google Calendar OAuth is not configured on this server. Download the .ics file or use the quick-add link instead.'
    );
  }
  return cfg;
}

function buildAuthUrl({ userId, returnTo }) {
  const cfg = assertGoogleConfigured();
  const state = signOAuthState({ userId, returnTo });
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

async function exchangeCodeForTokens(code) {
  const cfg = assertGoogleConfigured();
  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await axios.post(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: HTTP_TIMEOUT_MS,
  });
  return res.data;
}

async function refreshAccessToken(refreshToken) {
  const cfg = assertGoogleConfigured();
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token',
  });
  const res = await axios.post(GOOGLE_TOKEN_ENDPOINT, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: HTTP_TIMEOUT_MS,
  });
  return res.data;
}

async function fetchGoogleEmail(accessToken) {
  try {
    const res = await axios.get(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: HTTP_TIMEOUT_MS,
    });
    return String(res.data?.email || '').toLowerCase();
  } catch {
    return '';
  }
}

async function saveConnectionFromOAuth({ userId, code }) {
  const tokens = await exchangeCodeForTokens(code);
  const accessToken = tokens.access_token;
  if (!accessToken) {
    throw createHttpError(502, 'Google OAuth did not return an access token.');
  }
  const existing = await GoogleCalendarConnection.findOne({ user: userId }).select(
    '+encryptedRefreshToken'
  );
  const googleEmail = await fetchGoogleEmail(accessToken);
  const expiresInSec = Number(tokens.expires_in) || 3600;
  const update = {
    googleEmail: googleEmail || existing?.googleEmail || '',
    encryptedAccessToken: encryptSecret(accessToken),
    tokenExpiry: new Date(Date.now() + expiresInSec * 1000),
    scope: tokens.scope || GOOGLE_SCOPES,
    syncEnabled: true,
    lastSyncError: '',
    connectedAt: new Date(),
  };
  if (tokens.refresh_token) {
    update.encryptedRefreshToken = encryptSecret(tokens.refresh_token);
  }
  return GoogleCalendarConnection.findOneAndUpdate(
    { user: userId },
    { $set: update, $setOnInsert: { user: userId, calendarId: 'primary', checkFreeBusy: true } },
    { new: true, upsert: true }
  );
}

async function getConnectionWithTokens(userId) {
  return GoogleCalendarConnection.findOne({ user: userId }).select(
    '+encryptedAccessToken +encryptedRefreshToken'
  );
}

async function getValidAccessToken(connection) {
  const skewMs = 60 * 1000;
  if (
    connection.encryptedAccessToken &&
    connection.tokenExpiry &&
    connection.tokenExpiry.getTime() - skewMs > Date.now()
  ) {
    return decryptSecret(connection.encryptedAccessToken);
  }

  if (!connection.encryptedRefreshToken) {
    throw createHttpError(401, 'Google Calendar refresh token missing. Please reconnect.');
  }

  try {
    const refreshToken = decryptSecret(connection.encryptedRefreshToken);
    const data = await refreshAccessToken(refreshToken);
    const expiresInSec = Number(data.expires_in) || 3600;
    connection.encryptedAccessToken = encryptSecret(data.access_token);
    connection.tokenExpiry = new Date(Date.now() + expiresInSec * 1000);
    if (data.refresh_token) {
      connection.encryptedRefreshToken = encryptSecret(data.refresh_token);
    }
    connection.lastSyncError = '';
    await connection.save();
    return data.access_token;
  } catch (err) {
    connection.lastSyncError = err.response?.data?.error_description || err.message || 'Refresh failed';
    await connection.save();
    throw createHttpError(502, 'Failed to refresh Google Calendar access token.');
  }
}

async function getFreeBusyIntervals(userId, timeMinDate, timeMaxDate) {
  if (!getGoogleConfig().configured) return { status: 'not_configured', intervals: [] };
  const conn = await getConnectionWithTokens(userId);
  if (!conn || !conn.checkFreeBusy) return { status: 'not_connected', intervals: [] };

  try {
    const accessToken = await getValidAccessToken(conn);
    const calId = conn.calendarId || 'primary';
    const res = await axios.post(
      `${GOOGLE_CALENDAR_API}/freeBusy`,
      {
        timeMin: new Date(timeMinDate).toISOString(),
        timeMax: new Date(timeMaxDate).toISOString(),
        items: [{ id: calId }],
      },
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: HTTP_TIMEOUT_MS,
      }
    );
    const busy = res.data?.calendars?.[calId]?.busy || [];
    return { status: 'ok', intervals: busy.map((b) => ({ start: b.start, end: b.end })) };
  } catch (err) {
    conn.lastSyncError = err.response?.data?.error?.message || err.message || 'FreeBusy failed';
    await conn.save();
    return { status: 'unavailable', intervals: [] };
  }
}

function buildGoogleEventPayload(session, roleLabel, includeMeetRequest) {
  const description = [
    `SkillBridge Mentorship (${roleLabel})`,
    `Mentor: ${session.mentorName} (${session.mentorEmail})`,
    `Learner: ${session.learnerName} (${session.learnerEmail})`,
    session.learnerNotes ? `\nNotes: ${session.learnerNotes}` : '',
    session.meetingUrl ? `\nMeeting URL: ${session.meetingUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const payload = {
    summary: `SkillBridge Mentorship: ${session.topic}`,
    description,
    start: { dateTime: new Date(session.startAt).toISOString() },
    end: { dateTime: new Date(session.endAt).toISOString() },
    ...(session.meetingUrl ? { location: session.meetingUrl } : {}),
  };

  if (includeMeetRequest) {
    payload.conferenceData = {
      createRequest: {
        requestId: `skillbridge-${session._id}-${Date.now()}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }
  return payload;
}

async function upsertCalendarEvent({ conn, existingEventId, session, roleLabel, wantMeet }) {
  const accessToken = await getValidAccessToken(conn);
  const calId = encodeURIComponent(conn.calendarId || 'primary');
  const headers = { Authorization: `Bearer ${accessToken}` };

  if (existingEventId) {
    const payload = buildGoogleEventPayload(session, roleLabel, false);
    const res = await axios.patch(
      `${GOOGLE_CALENDAR_API}/calendars/${calId}/events/${encodeURIComponent(existingEventId)}?sendUpdates=none`,
      payload,
      { headers, timeout: HTTP_TIMEOUT_MS }
    );
    return res.data;
  }

  try {
    const payload = buildGoogleEventPayload(session, roleLabel, wantMeet);
    const query = wantMeet ? 'conferenceDataVersion=1&sendUpdates=none' : 'sendUpdates=none';
    const res = await axios.post(`${GOOGLE_CALENDAR_API}/calendars/${calId}/events?${query}`, payload, {
      headers,
      timeout: HTTP_TIMEOUT_MS,
    });
    return res.data;
  } catch (err) {
    if (wantMeet && err.response?.status === 400) {
      const fallback = buildGoogleEventPayload(session, roleLabel, false);
      const res = await axios.post(
        `${GOOGLE_CALENDAR_API}/calendars/${calId}/events?sendUpdates=none`,
        fallback,
        { headers, timeout: HTTP_TIMEOUT_MS }
      );
      return res.data;
    }
    throw err;
  }
}

async function syncSessionToGoogle(session) {
  if (!getGoogleConfig().configured) return { synced: false, reason: 'not_configured' };

  const [mentorConn, learnerConn] = await Promise.all([
    getConnectionWithTokens(session.mentorUser),
    getConnectionWithTokens(session.learnerUser),
  ]);

  let anyConnected = false;
  let anySucceeded = false;
  const errors = [];

  if (mentorConn && mentorConn.syncEnabled) {
    anyConnected = true;
    try {
      const event = await upsertCalendarEvent({
        conn: mentorConn,
        existingEventId: session.googleCalendar?.mentorEventId || '',
        session,
        roleLabel: 'Mentor',
        wantMeet: !session.meetingUrl && !session.googleCalendar?.mentorEventId,
      });
      session.googleCalendar.mentorEventId = event.id || session.googleCalendar.mentorEventId;
      session.googleCalendar.mentorHtmlLink = event.htmlLink || '';
      const meetUrl =
        event.hangoutLink ||
        event.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video')?.uri ||
        '';
      if (meetUrl) {
        session.googleCalendar.conferenceLink = meetUrl;
        if (!session.meetingUrl) session.meetingUrl = meetUrl;
      }
      mentorConn.lastSyncError = '';
      await mentorConn.save();
      anySucceeded = true;
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.message || 'Mentor calendar sync failed';
      errors.push(msg);
      mentorConn.lastSyncError = msg;
      await mentorConn.save();
    }
  }

  if (learnerConn && learnerConn.syncEnabled) {
    anyConnected = true;
    try {
      const event = await upsertCalendarEvent({
        conn: learnerConn,
        existingEventId: session.googleCalendar?.learnerEventId || '',
        session,
        roleLabel: 'Learner',
        wantMeet: false,
      });
      session.googleCalendar.learnerEventId = event.id || session.googleCalendar.learnerEventId;
      session.googleCalendar.learnerHtmlLink = event.htmlLink || '';
      learnerConn.lastSyncError = '';
      await learnerConn.save();
      anySucceeded = true;
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.message || 'Learner calendar sync failed';
      errors.push(msg);
      learnerConn.lastSyncError = msg;
      await learnerConn.save();
    }
  }

  if (!anyConnected) {
    session.googleCalendar.syncStatus = 'none';
    session.googleCalendar.lastSyncError = '';
    await session.save();
    return { synced: false, reason: 'not_connected' };
  }

  session.googleCalendar.syncStatus = anySucceeded ? 'synced' : 'failed';
  session.googleCalendar.lastSyncError = errors.join('; ');
  session.googleCalendar.lastSyncedAt = new Date();
  await session.save();
  return { synced: anySucceeded, errors };
}

async function deleteSessionFromGoogle(session) {
  if (!getGoogleConfig().configured) return;

  const targets = [
    { userId: session.mentorUser, eventId: session.googleCalendar?.mentorEventId },
    { userId: session.learnerUser, eventId: session.googleCalendar?.learnerEventId },
  ].filter((t) => t.eventId);

  if (targets.length === 0) return;

  for (const target of targets) {
    const conn = await getConnectionWithTokens(target.userId);
    if (!conn) continue;
    try {
      const accessToken = await getValidAccessToken(conn);
      const calId = encodeURIComponent(conn.calendarId || 'primary');
      await axios.delete(
        `${GOOGLE_CALENDAR_API}/calendars/${calId}/events/${encodeURIComponent(target.eventId)}?sendUpdates=none`,
        { headers: { Authorization: `Bearer ${accessToken}` }, timeout: HTTP_TIMEOUT_MS }
      );
    } catch (err) {
      const code = err.response?.status;
      if (code !== 404 && code !== 410) {
        conn.lastSyncError = err.response?.data?.error?.message || err.message || 'Delete failed';
        await conn.save();
      }
    }
  }

  session.googleCalendar.mentorEventId = '';
  session.googleCalendar.learnerEventId = '';
  session.googleCalendar.mentorHtmlLink = '';
  session.googleCalendar.learnerHtmlLink = '';
  session.googleCalendar.syncStatus = 'deleted';
  session.googleCalendar.lastSyncedAt = new Date();
  await session.save();
}

async function disconnectGoogle(userId) {
  const conn = await getConnectionWithTokens(userId);
  if (!conn) return { disconnected: true };
  const tokenToRevoke = conn.encryptedRefreshToken
    ? decryptSecret(conn.encryptedRefreshToken)
    : conn.encryptedAccessToken
      ? decryptSecret(conn.encryptedAccessToken)
      : '';
  if (tokenToRevoke) {
    try {
      await axios.post(
        GOOGLE_REVOKE_ENDPOINT,
        new URLSearchParams({ token: tokenToRevoke }).toString(),
        {
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          timeout: HTTP_TIMEOUT_MS,
        }
      );
    } catch {
      // Best-effort revocation; local deletion always succeeds.
    }
  }
  await GoogleCalendarConnection.deleteOne({ user: userId });
  return { disconnected: true };
}

module.exports = {
  getGoogleConfig,
  encryptSecret,
  decryptSecret,
  signOAuthState,
  verifyOAuthState,
  buildAuthUrl,
  saveConnectionFromOAuth,
  getValidAccessToken,
  getFreeBusyIntervals,
  syncSessionToGoogle,
  deleteSessionFromGoogle,
  disconnectGoogle,
};