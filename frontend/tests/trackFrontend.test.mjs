import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, clearStoredAuth, setStoredAuth } from '../src/api/client.js';
import {
  addTrackCourse,
  buildInstructorScopeKey,
  getScopedTrackListState,
  getTrackPublishBlockers,
  moveTrackCourse,
  removeTrackCourse,
  validateTrackForm,
} from '../src/utils/trackValidation.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Career Tracks Validation, Ordering & Eligibility Helpers', () => {
  it('validates track fields, unique courses, safe URLs, and BDT pricing', () => {
    const validForm = {
      title: 'Backend Engineering Path',
      description: 'Sequential backend engineering track covering APIs, databases, and security.',
      courses: ['c1', 'c2'],
      thumbnailUrl: 'https://cdn.example.com/track.png',
      price: '1800.5',
      isFree: false,
    };
    assert.deepEqual(validateTrackForm(validForm), []);

    assert.ok(validateTrackForm({ ...validForm, courses: [] }).length > 0);
    assert.ok(validateTrackForm({ ...validForm, courses: ['c1', 'c1'] }).length > 0);
    assert.ok(validateTrackForm({ ...validForm, thumbnailUrl: 'javascript:alert(1)' }).length > 0);
    assert.ok(validateTrackForm({ ...validForm, price: '99.999' }).length > 0);
    assert.ok(validateTrackForm({ ...validForm, price: '0', isFree: false }).length > 0);
    assert.deepEqual(validateTrackForm({ ...validForm, price: '0', isFree: true }), []);
  });

  it('reorders and updates course selection cleanly without duplicates', () => {
    let seq = addTrackCourse([], 'c1');
    seq = addTrackCourse(seq, 'c2');
    seq = addTrackCourse(seq, 'c2');
    seq = addTrackCourse(seq, 'c3');
    assert.deepEqual(seq, ['c1', 'c2', 'c3']);

    seq = moveTrackCourse(seq, 2, 'up');
    assert.deepEqual(seq, ['c1', 'c3', 'c2']);
    seq = moveTrackCourse(seq, 0, 'down');
    assert.deepEqual(seq, ['c3', 'c1', 'c2']);
    seq = removeTrackCourse(seq, 'c1');
    assert.deepEqual(seq, ['c3', 'c2']);
  });

  it('explains publish blockers accurately when any component course is unapproved', () => {
    const blocked = getTrackPublishBlockers({
      status: 'draft',
      courses: [
        { _id: 'c1', title: 'Node Basics', status: 'approved' },
        { _id: 'c2', title: 'MongoDB Internals', status: 'draft' },
      ],
    });
    assert.equal(blocked.eligible, false);
    assert.equal(blocked.reasons.length, 1);
    assert.match(blocked.reasons[0], /MongoDB Internals.*Draft.*admin approval/i);

    const ready = getTrackPublishBlockers({
      status: 'draft',
      courses: [
        { _id: 'c1', title: 'Node Basics', status: 'approved' },
        { _id: 'c2', title: 'MongoDB Internals', status: 'approved' },
      ],
    });
    assert.equal(ready.eligible, true);
    assert.deepEqual(ready.reasons, []);
  });

  it('resets instructor tracks state synchronously on session switch or sign-out and aborts pending calls', async () => {
    const instScope = buildInstructorScopeKey({
      userId: 'inst-1',
      token: 'jwt-inst-1',
      role: 'instructor',
    });
    const learnerScope = buildInstructorScopeKey({
      userId: 'learner-1',
      token: 'jwt-learner',
      role: 'learner',
    });
    const signedOutScope = buildInstructorScopeKey({ userId: '', token: '', role: '' });

    const loaded = {
      scopeKey: instScope,
      tracks: [{ _id: 't1', title: 'Private Draft Track' }],
      courses: [{ _id: 'c1', title: 'Owned Course' }],
    };

    assert.equal(getScopedTrackListState(loaded, instScope).tracks.length, 1);
    assert.deepEqual(getScopedTrackListState(loaded, learnerScope), { tracks: [], courses: [] });
    assert.deepEqual(getScopedTrackListState(loaded, signedOutScope), { tracks: [], courses: [] });

    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('jwt-inst-1', { id: 'inst-1', role: 'instructor', name: 'Farhan' });
    const origFetch = globalThis.fetch;
    globalThis.fetch = (_url, opts = {}) =>
      new Promise((_resolve, reject) => {
        opts.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });

    try {
      const ctrl = new AbortController();
      const pending = api.getMyTracks({ signal: ctrl.signal, token: 'jwt-inst-1' });
      clearStoredAuth();
      ctrl.abort();
      await assert.rejects(pending, (err) => err.name === 'AbortError');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
