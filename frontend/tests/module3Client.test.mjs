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

describe('Module 3 Frontend API Client Helpers (Tailor & Hiring)', () => {
  it('routes Tailor Studio and PDF export requests with Bearer auth', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('learner-jwt', { id: 'l1', role: 'learner', name: 'Arif' });

    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({ url, method: opts.method || 'GET', auth: opts.headers?.Authorization });
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
        blob: async () => new Blob(['%PDF-1.4']),
      };
    };

    await api.generateTailoredDoc({ jobId: 'j1', tone: 'concise', language: 'en' });
    await api.listTailoredDocs();
    await api.updateTailoredDoc('doc1', { title: 'Updated' });
    await api.downloadTailoredDocPdfBlob('doc1');
    await api.deleteTailoredDoc('doc1');

    assert.equal(calls[0].url, '/api/tailor/generate');
    assert.equal(calls[0].method, 'POST');
    assert.equal(calls[1].url, '/api/tailor');
    assert.equal(calls[2].url, '/api/tailor/doc1');
    assert.equal(calls[2].method, 'PUT');
    assert.equal(calls[3].url, '/api/tailor/doc1/pdf');
    assert.equal(calls[4].method, 'DELETE');
    assert.ok(calls.every((c) => c.auth === 'Bearer learner-jwt'));
  });

  it('routes Anonymized Talent Search, Pipeline & Learner Invites correctly', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('recruiter-jwt', { id: 'r1', role: 'recruiter', name: 'Rohan' });

    const calls = [];
    globalThis.fetch = async (url, opts) => {
      calls.push({ url, method: opts.method || 'GET', body: opts.body });
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      };
    };

    await api.searchAnonymizedCandidates({
      jobId: 'job99',
      minAssessmentScore: 80,
      verifiedSkillIds: 's1,s2',
    });
    await api.shortlistCandidate({ candidateId: 'c1', jobId: 'job99', matchPercentage: 90 });
    await api.sendInterviewInvite('p1', { inviteMessage: 'Join interview' });
    await api.recordHiringOutcome('p1', { outcome: 'hired' });
    await api.respondToInterviewInvite('p1', 'accepted');

    assert.equal(
      calls[0].url,
      '/api/hiring/candidates?jobId=job99&minAssessmentScore=80&verifiedSkillIds=s1%2Cs2'
    );
    assert.equal(calls[1].url, '/api/hiring/shortlist');
    assert.equal(calls[2].url, '/api/hiring/pipeline/p1/invite');
    assert.equal(calls[3].url, '/api/hiring/pipeline/p1/outcome');
    assert.equal(calls[3].method, 'PATCH');
    assert.equal(calls[4].url, '/api/hiring/my-invites/p1/respond');
  });
});
