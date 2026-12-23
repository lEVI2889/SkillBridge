import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const pages = [
  '../src/pages/instructor/OutcomesPage.jsx',
  '../src/pages/instructor/EarningsPage.jsx',
  '../src/pages/instructor/PayoutsPage.jsx',
  '../src/pages/admin/AdminPayoutsPage.jsx',
  '../src/pages/admin/AdminCouponsPage.jsx',
];

describe('Member 3 seeded-data UI wording', () => {
  it('visibly distinguishes seeded demo data from real outcomes, earnings, and payout records', async () => {
    const sources = await Promise.all(
      pages.map((page) => readFile(new URL(page, import.meta.url), 'utf8'))
    );
    for (const source of sources.slice(0, 4)) {
      assert.match(source, /DEMO DATA/);
    }
    assert.match(sources[0], /row\.source/);
    assert.match(sources[1], /row\.demo/);
    assert.match(sources[2], /row\.demo/);
    assert.match(sources[3], /row\.demo/);
  });

  it('shows local card simulation only when the configured provider is explicitly mock', async () => {
    const [checkout, gateway] = await Promise.all([
      readFile(new URL('../src/pages/courses/CheckoutPage.jsx', import.meta.url), 'utf8'),
      readFile(new URL('../src/pages/courses/MockGatewayPage.jsx', import.meta.url), 'utf8'),
    ]);
    assert.match(checkout, /paymentMode === 'mock'\s*&&/);
    assert.match(gateway, /pricing\.mode !== 'mock'/);
    assert.match(gateway, /if \(!providerAllowed && !error\)/);
  });
});
