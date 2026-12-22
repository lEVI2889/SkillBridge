process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-mentorship';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const axios = require('axios');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const MentorProfile = require('../models/MentorProfile');
const MentorshipSession = require('../models/MentorshipSession');
const GoogleCalendarConnection = require('../models/GoogleCalendarConnection');
const {
  zonedLocalToUtc,
  addDaysToDateString,
  formatDateInTimeZone,
  getDayOfWeekForDateString,
  sanitizeReturnTo,
} = require('../utils/mentorshipHelpers');
const gcal = require('../services/googleCalendarService');

const PERSONA = {
  recruiter: '640000000000000000000001',
  learner1: '640000000000000000000003',
  learner2: '640000000000000000000004',
  instructor: '640000000000000000000005',
};

let mongoServer;
let server;
let baseUrl;
let tokens = {};

async function apiJson(path, { method = 'GET', token, body, redirect } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    redirect,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json };
}

async function login(personaId) {
  const res = await apiJson('/api/auth/dev-login', {
    method: 'POST',
    body: { personaId },
  });
  assert.equal(res.status, 200);
  return res.json.token;
}

function getFutureDateInDhaka(daysAhead = 5) {
  const today = formatDateInTimeZone(new Date(), 'Asia/Dhaka');
  return addDaysToDateString(today, daysAhead);
}

async function createSampleMentor(overrides = {}) {
  const targetDate = overrides.targetDate || getFutureDateInDhaka(5);
  const blockedDate = addDaysToDateString(targetDate, 7);
  const dayOfWeek = getDayOfWeekForDateString(targetDate);

  const payload = {
    displayName: 'Farhan Chowdhury',
    headline: 'Backend & System Design Mentor',
    bio: 'Helping learners prepare for Node.js and system design interviews.',
    expertise: ['Node.js', 'System Design', 'MongoDB'],
    languages: ['English', 'Bangla'],
    timezone: 'Asia/Dhaka',
    sessionDurations: [30, 60],
    bufferMinutes: 15,
    minNoticeHours: 2,
    maxDaysAhead: 30,
    autoConfirm: false,
    meetingLink: 'https://meet.example.com/farhan',
    isActive: true,
    weeklyAvailability: [{ dayOfWeek, startTime: '09:00', endTime: '12:00' }],
    dateOverrides: [{ date: blockedDate, isUnavailable: true, reason: 'Conference' }],
    ...overrides.payload,
  };

  const res = await apiJson('/api/mentorship/mentor/profile', {
    method: 'PUT',
    token: tokens.instructor,
    body: payload,
  });
  assert.equal(res.status, 200, res.text);
  return { profile: res.json.profile, targetDate, blockedDate, dayOfWeek };
}

before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  tokens = {
    recruiter: await login(PERSONA.recruiter),
    learner1: await login(PERSONA.learner1),
    learner2: await login(PERSONA.learner2),
    instructor: await login(PERSONA.instructor),
  };
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    MentorProfile.deleteMany({}),
    MentorshipSession.deleteMany({}),
    GoogleCalendarConnection.deleteMany({}),
  ]);
});

describe('Mentorship & Google Calendar (Tier B)', () => {
  it('enforces auth and instructor role on mentor profile management', async () => {
    const unauth = await apiJson('/api/mentorship/mentor/profile');
    assert.equal(unauth.status, 401);

    const asLearner = await apiJson('/api/mentorship/mentor/profile', {
      method: 'PUT',
      token: tokens.learner1,
      body: { displayName: 'Nope' },
    });
    assert.equal(asLearner.status, 403);

    const asRecruiter = await apiJson('/api/mentorship/mentor/profile', {
      token: tokens.recruiter,
    });
    assert.equal(asRecruiter.status, 403);
  });

  it('validates profile fields and filters public mentor directory', async () => {
    const badTz = await apiJson('/api/mentorship/mentor/profile', {
      method: 'PUT',
      token: tokens.instructor,
      body: { displayName: 'Farhan', timezone: 'Invalid/Zone' },
    });
    assert.equal(badTz.status, 400);

    const badUrl = await apiJson('/api/mentorship/mentor/profile', {
      method: 'PUT',
      token: tokens.instructor,
      body: { displayName: 'Farhan', meetingLink: 'javascript:alert(1)' },
    });
    assert.equal(badUrl.status, 400);

    const overlap = await apiJson('/api/mentorship/mentor/profile', {
      method: 'PUT',
      token: tokens.instructor,
      body: {
        displayName: 'Farhan',
        weeklyAvailability: [
          { dayOfWeek: 1, startTime: '09:00', endTime: '11:00' },
          { dayOfWeek: 1, startTime: '10:30', endTime: '12:00' },
        ],
      },
    });
    assert.equal(overlap.status, 400);

    const { profile } = await createSampleMentor();
    const listAll = await apiJson('/api/mentorship/mentors');
    assert.equal(listAll.status, 200);
    assert.equal(listAll.json.total, 1);
    assert.equal(listAll.json.mentors[0].slug, profile.slug);

    const bySkill = await apiJson('/api/mentorship/mentors?skill=mongodb&duration=30');
    assert.equal(bySkill.json.total, 1);

    const miss = await apiJson('/api/mentorship/mentors?skill=rust');
    assert.equal(miss.json.total, 0);
  });

  it('generates timezone-correct UTC slots with buffer and respects date overrides', async () => {
    const { profile, targetDate, blockedDate } = await createSampleMentor();

    // Asia/Dhaka is UTC+6 (no DST): 09:00-12:00 => 03:00Z-06:00Z
    const res = await apiJson(
      `/api/mentorship/mentors/${profile.slug}/slots?from=${targetDate}&to=${targetDate}&duration=30`
    );
    assert.equal(res.status, 200);
    const starts = res.json.slots.map((s) => s.startAt);
    assert.equal(starts.length, 4);
    assert.equal(starts[0], `${targetDate}T03:00:00.000Z`);
    assert.equal(starts[1], `${targetDate}T03:45:00.000Z`);
    assert.equal(starts[2], `${targetDate}T04:30:00.000Z`);
    assert.equal(starts[3], `${targetDate}T05:15:00.000Z`);

    const blockedRes = await apiJson(
      `/api/mentorship/mentors/${profile.slug}/slots?from=${blockedDate}&to=${blockedDate}&duration=30`
    );
    assert.equal(blockedRes.status, 200);
    assert.equal(blockedRes.json.slots.length, 0);
  });

  it('prevents self-booking, overlaps, buffer violations, and out-of-window bookings', async () => {
    const { profile, targetDate } = await createSampleMentor();
    const firstStart = zonedLocalToUtc(targetDate, '09:00', 'Asia/Dhaka').toISOString();

    const selfBook = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.instructor,
      body: { mentorProfileId: profile.id, startAt: firstStart, durationMinutes: 30, topic: 'Self' },
    });
    assert.equal(selfBook.status, 400);

    const outOfWindow = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner1,
      body: {
        mentorProfileId: profile.id,
        startAt: zonedLocalToUtc(targetDate, '20:00', 'Asia/Dhaka').toISOString(),
        durationMinutes: 30,
        topic: 'Late night',
      },
    });
    assert.equal(outOfWindow.status, 400);

    const tooSoon = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner1,
      body: {
        mentorProfileId: profile.id,
        startAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        durationMinutes: 30,
        topic: 'Too soon',
      },
    });
    assert.equal(tooSoon.status, 400);

    const booked1 = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner1,
      body: {
        mentorProfileId: profile.id,
        startAt: firstStart,
        durationMinutes: 30,
        topic: 'API Architecture Review',
        learnerNotes: 'Please review REST pagination.',
      },
    });
    assert.equal(booked1.status, 201);
    assert.equal(booked1.json.session.status, 'pending');
    assert.ok(booked1.json.session.googleQuickAddUrl.startsWith('https://calendar.google.com/'));

    // Exact overlap rejected
    const overlap = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner2,
      body: {
        mentorProfileId: profile.id,
        startAt: firstStart,
        durationMinutes: 30,
        topic: 'Overlap attempt',
      },
    });
    assert.equal(overlap.status, 409);

    // Inside 15-minute buffer rejected (09:35 is only 5 min after 09:30)
    const inBuffer = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner2,
      body: {
        mentorProfileId: profile.id,
        startAt: zonedLocalToUtc(targetDate, '09:35', 'Asia/Dhaka').toISOString(),
        durationMinutes: 30,
        topic: 'Buffer attempt',
      },
    });
    assert.equal(inBuffer.status, 409);

    // Right after buffer succeeds (09:45)
    const afterBuffer = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner2,
      body: {
        mentorProfileId: profile.id,
        startAt: zonedLocalToUtc(targetDate, '09:45', 'Asia/Dhaka').toISOString(),
        durationMinutes: 30,
        topic: 'Resume Critique',
      },
    });
    assert.equal(afterBuffer.status, 201);
  });

  it('enforces lifecycle permissions, reschedule rules, and RFC 5545 .ics export', async () => {
    const { profile, targetDate } = await createSampleMentor();
    const start1 = zonedLocalToUtc(targetDate, '09:00', 'Asia/Dhaka').toISOString();
    const start2 = zonedLocalToUtc(targetDate, '10:30', 'Asia/Dhaka').toISOString();

    const created = await apiJson('/api/mentorship/sessions', {
      method: 'POST',
      token: tokens.learner1,
      body: {
        mentorProfileId: profile.id,
        startAt: start1,
        durationMinutes: 30,
        topic: 'MongoDB Indexing',
      },
    });
    const sessionId = created.json.session.id;

    // Learner cannot confirm
    const learnerConfirm = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
      method: 'PATCH',
      token: tokens.learner1,
      body: { status: 'confirmed' },
    });
    assert.equal(learnerConfirm.status, 403);

    // Third-party learner cannot read session or download .ics
    const outsiderRead = await apiJson(`/api/mentorship/sessions/${sessionId}`, {
      token: tokens.learner2,
    });
    assert.equal(outsiderRead.status, 403);
    const outsiderIcs = await apiJson(`/api/mentorship/sessions/${sessionId}/ics`, {
      token: tokens.learner2,
    });
    assert.equal(outsiderIcs.status, 403);

    // Mentor confirms
    const confirmed = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
      method: 'PATCH',
      token: tokens.instructor,
      body: { status: 'confirmed', mentorNotes: 'Bring your explain output.' },
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.json.session.status, 'confirmed');

    // Download confirmed .ics
    const icsRes = await apiJson(`/api/mentorship/sessions/${sessionId}/ics`, {
      token: tokens.learner1,
    });
    assert.equal(icsRes.status, 200);
    assert.match(icsRes.headers.get('content-type') || '', /text\/calendar/);
    assert.equal(icsRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(icsRes.text, /BEGIN:VCALENDAR/);
    assert.match(icsRes.text, /STATUS:CONFIRMED/);
    assert.match(icsRes.text, /SUMMARY:SkillBridge Mentorship: MongoDB Indexing/);
    assert.match(icsRes.text, /SEQUENCE:0/);

    // Learner rescheduling a confirmed session moves it back to pending and bumps SEQUENCE
    const resched = await apiJson(`/api/mentorship/sessions/${sessionId}/reschedule`, {
      method: 'PATCH',
      token: tokens.learner1,
      body: { startAt: start2, durationMinutes: 30 },
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.json.session.status, 'pending');
    assert.equal(resched.json.session.rescheduledCount, 1);

    // Cancel and verify CANCEL .ics
    const cancelled = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
      method: 'PATCH',
      token: tokens.learner1,
      body: { status: 'cancelled', reason: 'Schedule conflict' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.session.status, 'cancelled');

    const badTransition = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
      method: 'PATCH',
      token: tokens.instructor,
      body: { status: 'confirmed' },
    });
    assert.equal(badTransition.status, 400);

    const cancelIcs = await apiJson(`/api/mentorship/sessions/${sessionId}/ics`, {
      token: tokens.instructor,
    });
    assert.match(cancelIcs.text, /METHOD:CANCEL/);
    assert.match(cancelIcs.text, /STATUS:CANCELLED/);
    assert.match(cancelIcs.text, /SEQUENCE:2/);
  });

  it('degrades gracefully when Google OAuth credentials are absent', async () => {
    const savedId = process.env.GOOGLE_CLIENT_ID;
    const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;

    try {
      const status = await apiJson('/api/mentorship/google/status', { token: tokens.learner1 });
      assert.equal(status.status, 200);
      assert.equal(status.json.configured, false);
      assert.equal(status.json.connected, false);

      const connect = await apiJson('/api/mentorship/google/connect', {
        method: 'POST',
        token: tokens.learner1,
        body: { returnTo: '/mentorship' },
      });
      assert.equal(connect.status, 503);

      // sanitizeReturnTo blocks open redirects
      assert.equal(sanitizeReturnTo('//evil.example/path'), '/mentorship');
      assert.equal(sanitizeReturnTo('https://evil.example'), '/mentorship');
      assert.equal(sanitizeReturnTo('/mentorship/setup'), '/mentorship/setup');
    } finally {
      if (savedId !== undefined) process.env.GOOGLE_CLIENT_ID = savedId;
      if (savedSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = savedSecret;
    }
  });

  it('handles full Google OAuth, encrypted token storage, FreeBusy, event sync, delete, and disconnect', async () => {
    const prevEnv = {
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
      GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
      GOOGLE_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY,
    };
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.GOOGLE_REDIRECT_URI = `${baseUrl}/api/mentorship/google/callback`;
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    const origPost = axios.post;
    const origGet = axios.get;
    const origDelete = axios.delete;

    const { profile, targetDate } = await createSampleMentor({ payload: { meetingLink: '' } });
    const busyStart = zonedLocalToUtc(targetDate, '09:00', 'Asia/Dhaka').toISOString();
    const busyEnd = zonedLocalToUtc(targetDate, '09:30', 'Asia/Dhaka').toISOString();
    const openStart = zonedLocalToUtc(targetDate, '09:45', 'Asia/Dhaka').toISOString();

    const deletedUrls = [];
    let createdEventCount = 0;

    axios.post = async (url, data) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return {
          data: {
            access_token: 'mock-access-token',
            refresh_token: 'mock-refresh-token',
            expires_in: 3600,
            scope: 'openid email calendar.events calendar.readonly',
          },
        };
      }
      if (url.endsWith('/freeBusy')) {
        const minMs = new Date(data.timeMin).getTime();
        const maxMs = new Date(data.timeMax).getTime();
        const busy = [{ start: busyStart, end: busyEnd }].filter(
          (b) => new Date(b.start).getTime() < maxMs && new Date(b.end).getTime() > minMs
        );
        return {
          data: {
            calendars: {
              primary: { busy },
            },
          },
        };
      }
      if (url.includes('/events?')) {
        createdEventCount += 1;
        return {
          data: {
            id: `gcal-evt-${createdEventCount}`,
            htmlLink: `https://calendar.google.com/event?eid=${createdEventCount}`,
            hangoutLink: 'https://meet.google.com/abc-defg-hij',
          },
        };
      }
      if (url === 'https://oauth2.googleapis.com/revoke') {
        return { data: {} };
      }
      throw new Error(`Unexpected axios.post URL in test: ${url}`);
    };
    axios.get = async (url) => {
      if (url === 'https://www.googleapis.com/oauth2/v3/userinfo') {
        return { data: { email: 'farhan.mentor@gmail.com' } };
      }
      throw new Error(`Unexpected axios.get URL in test: ${url}`);
    };
axios.delete = async (url) => {
      deletedUrls.push(url);
      return { data: {} };
    };

    try {
      // Encryption round-trip check
      const encrypted = gcal.encryptSecret('top-secret-refresh');
      assert.notEqual(encrypted, 'top-secret-refresh');
      assert.equal(gcal.decryptSecret(encrypted), 'top-secret-refresh');

      // 1) Connect URL
      const connect = await apiJson('/api/mentorship/google/connect', {
        method: 'POST',
        token: tokens.instructor,
        body: { returnTo: '/mentorship/setup' },
      });
      assert.equal(connect.status, 200);
      const authUrl = new URL(connect.json.authUrl);
      const state = authUrl.searchParams.get('state');
      assert.ok(state);

      // 2) Tampered state fails safely
      const badCb = await apiJson('/api/mentorship/google/callback?code=abc&state=tampered.sig', {
        redirect: 'manual',
      });
      assert.equal(badCb.status, 302);
      assert.match(badCb.headers.get('location') || '', /gcal=error/);

      // 3) Valid callback stores encrypted tokens & hides them from JSON
      const okCb = await apiJson(
        `/api/mentorship/google/callback?code=valid-code&state=${encodeURIComponent(state)}`,
        { redirect: 'manual' }
      );
      assert.equal(okCb.status, 302);
      assert.match(okCb.headers.get('location') || '', /\/mentorship\/setup\?gcal=connected$/);

      const rawConn = await GoogleCalendarConnection.findOne({ user: PERSONA.instructor }).select(
        '+encryptedRefreshToken +encryptedAccessToken'
      );
      assert.ok(rawConn.encryptedRefreshToken);
      assert.notEqual(rawConn.encryptedRefreshToken, 'mock-refresh-token');
      assert.equal(rawConn.toJSON().encryptedRefreshToken, undefined);
      assert.equal(rawConn.toJSON().encryptedAccessToken, undefined);

      const status = await apiJson('/api/mentorship/google/status', { token: tokens.instructor });
      assert.equal(status.json.connected, true);
      assert.equal(status.json.googleEmail, 'farhan.mentor@gmail.com');
      assert.equal(status.json.encryptedRefreshToken, undefined);

      // 4) FreeBusy hides 09:00 slot and blocks booking it
      const slots = await apiJson(
        `/api/mentorship/mentors/${profile.slug}/slots?from=${targetDate}&to=${targetDate}&duration=30`
      );
      assert.equal(slots.json.calendarCheckStatus, 'ok');
      assert.equal(slots.json.slots.some((s) => s.startAt === busyStart), false);

      const blockedBook = await apiJson('/api/mentorship/sessions', {
        method: 'POST',
        token: tokens.learner1,
        body: {
          mentorProfileId: profile.id,
          startAt: busyStart,
          durationMinutes: 30,
          topic: 'Busy conflict test',
        },
      });
      assert.equal(blockedBook.status, 409);

      // 5) Booking open slot & confirming creates Google event with Meet link
      const booked = await apiJson('/api/mentorship/sessions', {
        method: 'POST',
        token: tokens.learner1,
        body: {
          mentorProfileId: profile.id,
          startAt: openStart,
          durationMinutes: 30,
          topic: 'Live Sync Test',
        },
      });
      assert.equal(booked.status, 201);
      const sessionId = booked.json.session.id;

      const confirmed = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
        method: 'PATCH',
        token: tokens.instructor,
        body: { status: 'confirmed' },
      });
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.json.session.googleCalendar.syncStatus, 'synced');
      assert.equal(confirmed.json.session.meetingUrl, 'https://meet.google.com/abc-defg-hij');

      // 6) Cancelling removes the event from Google Calendar
      const cancelled = await apiJson(`/api/mentorship/sessions/${sessionId}/status`, {
        method: 'PATCH',
        token: tokens.instructor,
        body: { status: 'cancelled', reason: 'Emergency' },
      });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.json.session.googleCalendar.syncStatus, 'deleted');
      assert.equal(deletedUrls.length, 1);

      // 7) Disconnect revokes and deletes local connection
      const disc = await apiJson('/api/mentorship/google/disconnect', {
        method: 'DELETE',
        token: tokens.instructor,
      });
      assert.equal(disc.status, 200);
      assert.equal(disc.json.disconnected, true);
      assert.equal(await GoogleCalendarConnection.countDocuments({ user: PERSONA.instructor }), 0);
    } finally {
      axios.post = origPost;
      axios.get = origGet;
      axios.delete = origDelete;
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});