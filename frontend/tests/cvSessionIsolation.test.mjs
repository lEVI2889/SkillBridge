import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, clearStoredAuth, setStoredAuth } from '../src/api/client.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Frontend API Client Cancellation & Multipart Headers', () => {
  it('omits manual Content-Type on FormData uploads and attaches Bearer token', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('token-learner-1', { id: 'l1', role: 'learner', name: 'Arif' });

    let capturedHeaders = null;
    globalThis.fetch = async (_url, opts) => {
      capturedHeaders = opts.headers;
      return {
        ok: true,
        status: 201,
        json: async () => ({ success: true, data: { _id: 'cv1' } }),
      };
    };

    const form = new FormData();
    form.append('cvFile', new Blob(['pdf'], { type: 'application/pdf' }), 'test.pdf');
    await api.uploadCV(form);

    assert.equal(capturedHeaders.Authorization, 'Bearer token-learner-1');
    assert.equal(capturedHeaders['Content-Type'], undefined);
  });

  it('aborts deliberately delayed listCVs, getCV, and getCVFileBlob requests on session switch/sign-out', async () => {
    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('token-learner-1', { id: 'l1', role: 'learner', name: 'Arif' });

    const observedSignals = [];
    globalThis.fetch = (_url, opts) =>
      new Promise((resolve, reject) => {
        observedSignals.push(opts.signal);
        const timer = setTimeout(() => {
          resolve({
            ok: true,
            status: 200,
            json: async () => ({ success: true, data: [{ _id: 'stale-arif-cv' }] }),
            blob: async () => new Blob(['stale-pdf']),
          });
        }, 250);

        opts.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const listCtrl = new AbortController();
    const detailCtrl = new AbortController();
    const fileCtrl = new AbortController();

    const pList = api.listCVs({ signal: listCtrl.signal });
    const pDetail = api.getCV('cv1', { signal: detailCtrl.signal });
    const pFile = api.getCVFileBlob('cv1', false, { signal: fileCtrl.signal });

    // Simulate persona switch / sign-out while all 3 requests are in flight
    clearStoredAuth();
    listCtrl.abort();
    detailCtrl.abort();
    fileCtrl.abort();

    await assert.rejects(pList, (err) => err.name === 'AbortError');
    await assert.rejects(pDetail, (err) => err.name === 'AbortError');
    await assert.rejects(pFile, (err) => err.name === 'AbortError');
    assert.equal(observedSignals.length, 3);
    assert.ok(observedSignals.every((s) => s.aborted === true));
  });
});
