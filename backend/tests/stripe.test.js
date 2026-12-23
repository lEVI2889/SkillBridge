const { test } = require('node:test');
const assert = require('node:assert/strict');
const { convertBdtAmount } = require('../services/stripeGateway');
const { getPremiumDurationDays, getPremiumPrices } = require('../services/pricing');

test('local Premium defaults are available when price variables are absent', () => {
  assert.deepEqual(getPremiumPrices({
    NODE_ENV: 'development',
  }), {
    configured: true,
    monthly: 499,
    yearly: 4999,
  });
  assert.deepEqual(getPremiumPrices({
    NODE_ENV: 'production',
  }), {
    configured: false,
    monthly: null,
    yearly: null,
  });
});

test('Premium plan duration is 30 days monthly and 365 days yearly', () => {
  const originalEnvironment = {
    NODE_ENV: process.env.NODE_ENV,
    PREMIUM_DURATION_DAYS: process.env.PREMIUM_DURATION_DAYS,
  };
  process.env.NODE_ENV = 'development';
  process.env.PREMIUM_DURATION_DAYS = '30';
  assert.equal(getPremiumDurationDays('monthly'), 30);
  assert.equal(getPremiumDurationDays('yearly'), 365);
  if (originalEnvironment.NODE_ENV === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalEnvironment.NODE_ENV;
  if (originalEnvironment.PREMIUM_DURATION_DAYS === undefined) delete process.env.PREMIUM_DURATION_DAYS;
  else process.env.PREMIUM_DURATION_DAYS = originalEnvironment.PREMIUM_DURATION_DAYS;
});

test('Stripe conversion rounds BDT to USD cents and returns exchange details', () => {
  process.env.STRIPE_CURRENCY = 'usd';
  process.env.BDT_PER_USD = '120';
  assert.deepEqual(convertBdtAmount(1200), {
    currency: 'usd',
    chargedAmount: 1000,
    exchangeRate: 120,
    displayAmount: 10,
  });
});

test('Stripe conversion enforces the USD 50-cent minimum', () => {
  process.env.STRIPE_CURRENCY = 'usd';
  process.env.BDT_PER_USD = '120';
  assert.throws(() => convertBdtAmount(50), /minimum charge/);
});

test('Stripe BDT presentment uses paise as smallest units', () => {
  process.env.STRIPE_CURRENCY = 'bdt';
  assert.deepEqual(convertBdtAmount(1200), {
    currency: 'bdt',
    chargedAmount: 120000,
    exchangeRate: 1,
    displayAmount: 1200,
  });
});

test('Stripe webhook rejects a bad signature', async () => {
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
  const app = require('../app');
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const address = server.address();
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/payments/stripe/webhook`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': 't=1,v1=bad',
      },
      body: JSON.stringify({ type: 'checkout.session.completed' }),
    });
    assert.equal(response.status, 400);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
