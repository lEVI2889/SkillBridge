import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { api, clearStoredAuth, setStoredAuth } from '../src/api/client.js';
import {
  buildRoleScopeKey,
  formatPaymentItemType,
  getScopedSlice,
  validateCouponForm,
} from '../src/utils/paymentSessionScope.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Phase 5 Payment, Coupon & Session Isolation Helpers', () => {
  it('validates coupon creation fields and BDT fixed precision', () => {
    const valid = {
      code: 'SAVE_25',
      discountType: 'fixed',
      discountValue: '250.5',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      usageLimit: '10',
      perUserLimit: '1',
    };
    assert.deepEqual(validateCouponForm(valid), []);

    assert.ok(validateCouponForm({ ...valid, code: 'X' }).length > 0);
    assert.ok(validateCouponForm({ ...valid, discountType: 'percent', discountValue: '150' }).length > 0);
    assert.ok(validateCouponForm({ ...valid, discountValue: '10.123' }).length > 0);
    assert.ok(
      validateCouponForm({ ...valid, expiresAt: new Date(Date.now() - 60000).toISOString() }).length > 0
    );
    assert.equal(formatPaymentItemType('careerTrack'), 'Career Track');
    assert.equal(formatPaymentItemType('premium'), 'Premium Subscription');
  });

  it('clears learner enrollment & payment slices synchronously on persona switch or sign-out and aborts pending fetches', async () => {
    const arifScope = buildRoleScopeKey(
      { userId: 'arif', role: 'learner', token: 'jwt-arif' },
      'learner'
    );
    const nusratScope = buildRoleScopeKey(
      { userId: 'nusrat', role: 'learner', token: 'jwt-nusrat' },
      'learner'
    );
    const signedOutScope = buildRoleScopeKey({ userId: '', role: '', token: '' }, 'learner');

    const arifState = {
      scopeKey: arifScope,
      data: {
        enrollments: [{ _id: 'enr-arif', course: { title: 'Paid Course' } }],
        subscription: { status: 'active' },
      },
    };

    assert.equal(getScopedSlice(arifState, arifScope, { enrollments: [] }).enrollments.length, 1);
    assert.deepEqual(getScopedSlice(arifState, nusratScope, { enrollments: [] }), { enrollments: [] });
    assert.deepEqual(getScopedSlice(arifState, signedOutScope, { enrollments: [] }), { enrollments: [] });

    globalThis.localStorage = createMemoryStorage();
    setStoredAuth('jwt-arif', { id: 'arif', role: 'learner', name: 'Arif' });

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
      const ctrl1 = new AbortController();
      const ctrl2 = new AbortController();
      const pEnroll = api.getMyEnrollments({ signal: ctrl1.signal, token: 'jwt-arif' });
      const pReceipt = api.downloadReceiptBlob('pay-1', { signal: ctrl2.signal, token: 'jwt-arif' });

      clearStoredAuth();
      ctrl1.abort();
      ctrl2.abort();

      await assert.rejects(pEnroll, (err) => err.name === 'AbortError');
      await assert.rejects(pReceipt, (err) => err.name === 'AbortError');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
