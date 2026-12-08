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

describe('Module 2 Frontend API Client Helpers', () => {
  it('calls /api/cv-analysis/analyze and /api/skills/:slug with proper auth and encoding', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('learner-jwt', { id: 'l1', role: 'learner', name: 'Arif' });

    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({ url, method: opts.method, body: opts.body, auth: opts.headers.Authorization });
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      };
    };

    await api.analyzeCV({ language: 'bn', cvId: 'cv123' });
    await api.getSkillBySlug('c-plus-plus');
    await api.getCVAnalysisQuota();
    await api.getCVAnalysisHistory();

    assert.equal(calls[0].url, '/api/cv-analysis/analyze');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[0].auth, 'Bearer learner-jwt');
    assert.equal(JSON.parse(calls[0].body).language, 'bn');
    assert.equal(calls[1].url, '/api/skills/c-plus-plus');
    assert.equal(calls[2].url, '/api/cv-analysis/quota');
    assert.equal(calls[3].url, '/api/cv-analysis/history');
  });
});
