import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, clearStoredAuth, setStoredAuth } from '../src/api/client.js';
import {
  buildPlayerScopeKey,
  fetchScopedCourseContent,
  getScopedPlayerView,
  pickInitialLessonKey,
} from '../src/utils/coursePlayerScope.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Course Player Scope & Session Isolation', () => {
  it('hides previous learner or previous course lessons synchronously when scope changes', () => {
    const arifCourseA = buildPlayerScopeKey({
      courseId: 'course-a',
      userId: 'learner-arif',
      token: 'jwt-arif',
      role: 'learner',
    });
    const nusratCourseA = buildPlayerScopeKey({
      courseId: 'course-a',
      userId: 'learner-nusrat',
      token: 'jwt-nusrat',
      role: 'learner',
    });
    const arifCourseB = buildPlayerScopeKey({
      courseId: 'course-b',
      userId: 'learner-arif',
      token: 'jwt-arif',
      role: 'learner',
    });
    const signedOutScope = buildPlayerScopeKey({
      courseId: 'course-a',
      userId: '',
      token: '',
      role: '',
    });
    const instructorScope = buildPlayerScopeKey({
      courseId: 'course-a',
      userId: 'inst-1',
      token: 'jwt-inst',
      role: 'instructor',
    });

    const loadedCourse = {
      _id: 'course-a',
      title: 'Fullstack Security',
      sections: [
        {
          _id: 'sec-1',
          title: 'Private Module',
          lessons: [{ _id: 'les-secret', title: 'Enrolled Secret Lesson', type: 'text' }],
        },
      ],
    };

    const arifLoadedState = {
      scopeKey: arifCourseA,
      course: loadedCourse,
      previewOnly: false,
      activeLessonKey: pickInitialLessonKey(loadedCourse),
    };

    const arifView = getScopedPlayerView(arifLoadedState, arifCourseA);
    assert.equal(arifView.course?.title, 'Fullstack Security');
    assert.equal(arifView.previewOnly, false);
    assert.equal(arifView.activeLessonKey, 'sec-1:les-secret');

    // Switching learner, signing out, switching role, or opening another course must clear immediately
    for (const nextScope of [nusratCourseA, arifCourseB, signedOutScope, instructorScope]) {
      const nextView = getScopedPlayerView(arifLoadedState, nextScope);
      assert.equal(nextView.course, null);
      assert.equal(nextView.previewOnly, true);
      assert.equal(nextView.activeLessonKey, '');
    }
  });

  it('aborts in-flight getCourseContent requests and discards delayed stale responses on switch', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('jwt-arif', { id: 'learner-arif', role: 'learner', name: 'Arif Hasan' });

    const observedSignals = [];
    const origFetch = globalThis.fetch;

    globalThis.fetch = (_url, opts = {}) =>
      new Promise((resolve, reject) => {
        observedSignals.push({ signal: opts.signal, auth: opts.headers?.Authorization });
        const timer = setTimeout(() => {
          resolve({
            ok: true,
            status: 200,
            json: async () => ({
              previewOnly: false,
              course: {
                _id: 'course-a',
                title: 'Enrolled Arif Course',
                sections: [
                  {
                    _id: 's1',
                    lessons: [{ _id: 'l1', title: 'Private Lesson 1', type: 'text' }],
                  },
                ],
              },
            }),
          });
        }, 250);

        opts.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });

    try {
      // Case 1: Abort when switching from Arif to Nusrat mid-flight
      const ctrl1 = new AbortController();
      const scopeArif = buildPlayerScopeKey({
        courseId: 'course-a',
        userId: 'learner-arif',
        token: 'jwt-arif',
        role: 'learner',
      });
      let currentScope = scopeArif;

      const req1 = fetchScopedCourseContent({
        courseId: 'course-a',
        token: 'jwt-arif',
        scopeKey: scopeArif,
        signal: ctrl1.signal,
        fetcher: api.getCourseContent,
        isCurrent: (s) => currentScope === s,
      });

      currentScope = buildPlayerScopeKey({
        courseId: 'course-a',
        userId: 'learner-nusrat',
        token: 'jwt-nusrat',
        role: 'learner',
      });
      setStoredAuth('jwt-nusrat', { id: 'learner-nusrat', role: 'learner', name: 'Nusrat Jahan' });
      ctrl1.abort();

      await assert.rejects(req1, (err) => err.name === 'AbortError');
      assert.equal(observedSignals[0].auth, 'Bearer jwt-arif');
      assert.equal(observedSignals[0].signal.aborted, true);

      // Case 2: Late-resolving response ignored even if transport did not honor abort
      clearStoredAuth();
      const ctrl2 = new AbortController();
      currentScope = scopeArif;
      const req2 = fetchScopedCourseContent({
        courseId: 'course-a',
        token: 'jwt-arif',
        scopeKey: scopeArif,
        signal: ctrl2.signal,
        fetcher: async () => ({
          previewOnly: false,
          course: { _id: 'course-a', title: 'Stale Arif Response', sections: [] },
        }),
        isCurrent: (s) => currentScope === s,
      });
      // Switch to Course B before req2 settles
      currentScope = buildPlayerScopeKey({
        courseId: 'course-b',
        userId: 'learner-arif',
        token: 'jwt-arif',
        role: 'learner',
      });
      const outcome = await req2;
      assert.deepEqual(outcome, { stale: true });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
