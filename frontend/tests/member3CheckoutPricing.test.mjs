import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const checkout = readFileSync(
  new URL('../src/pages/courses/CheckoutPage.jsx', import.meta.url),
  'utf8'
);

test('course and track checkout do not request Premium pricing', () => {
  assert.equal((checkout.match(/api\.getPaymentPricing/g) || []).length, 1);
  assert.match(
    checkout,
    /else if \(itemType === 'premium'\) \{\s*requests\.push\(\['pricing', api\.getPaymentPricing/
  );
  assert.match(checkout, /itemType === 'course'\)\s*\{\s*requests\.push\(\['courses'/);
  assert.match(checkout, /itemType === 'careerTrack'\)\s*\{\s*requests\.push\(\['tracks'/);
});

test('Premium checkout shows its unavailable state and disables subscription', () => {
  assert.match(checkout, /Premium is not available right now/);
  assert.match(checkout, /itemType === 'premium' && premiumConfigured !== true/);
});
