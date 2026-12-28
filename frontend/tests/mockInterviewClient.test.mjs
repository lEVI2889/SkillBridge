import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, setStoredAuth } from '../src/api/client.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Module 3 Frontend API Client Helpers (AI Mock Interview)', () => {
  it('routes all 6 mock interview endpoints with correct method, body, and Bearer auth', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('learner-jwt', { id: 'l1', role: 'learner', name: 'Arif' });

    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({
        url,
        method: opts.method || 'GET',
        auth: opts.headers?.Authorization,
        body: opts.body ? JSON.parse(opts.body) : undefined,
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      };
    };

    const answers = [{ questionNumber: 1, userAnswer: 'I use React hooks.' }];

    await api.startMockInterview({ jobId: 'j1', difficulty: 'junior', language: 'en' });
    await api.listMockInterviews();
    await api.getMockInterview('mi-123');
    await api.saveMockInterviewDraft('mi-123', answers);
    await api.submitMockInterview('mi-123', answers);
    await api.deleteMockInterview('mi-123');

    assert.equal(calls[0].url, '/api/mock-interviews/start');
    assert.equal(calls[0].method, 'POST');
    assert.deepEqual(calls[0].body, { jobId: 'j1', difficulty: 'junior', language: 'en' });

    assert.equal(calls[1].url, '/api/mock-interviews');
    assert.equal(calls[1].method, 'GET');

    assert.equal(calls[2].url, '/api/mock-interviews/mi-123');
    assert.equal(calls[2].method, 'GET');

    assert.equal(calls[3].url, '/api/mock-interviews/mi-123/draft');
    assert.equal(calls[3].method, 'PATCH');
    assert.deepEqual(calls[3].body, { answers });

    assert.equal(calls[4].url, '/api/mock-interviews/mi-123/submit');
    assert.equal(calls[4].method, 'POST');
    assert.deepEqual(calls[4].body, { answers });

    assert.equal(calls[5].url, '/api/mock-interviews/mi-123');
    assert.equal(calls[5].method, 'DELETE');

    assert.ok(calls.every((c) => c.auth === 'Bearer learner-jwt'));
  });
});
