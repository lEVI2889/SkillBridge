const Stripe = require('stripe');

let activeClientFactory = null;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  return error;
}

function getStripeClient() {
  const secretKey = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secretKey) {
    throw httpError(503, 'Stripe is not configured: set STRIPE_SECRET_KEY');
  }
  return activeClientFactory ? activeClientFactory(secretKey) : new Stripe(secretKey);
}

function setStripeClientFactory(factory) {
  activeClientFactory = factory;
}

function resetStripeClientFactory() {
  activeClientFactory = null;
}

function getStripeCurrency() {
  return String(process.env.STRIPE_CURRENCY || 'usd').trim().toLowerCase();
}

function convertBdtAmount(amountBdt) {
  const bdt = Number(amountBdt);
  if (!Number.isFinite(bdt) || bdt < 0) {
    throw httpError(400, 'Invalid BDT amount.');
  }

  const currency = getStripeCurrency();
  if (currency === 'bdt') {
    const smallestUnit = Math.round((bdt + Number.EPSILON) * 100);
    if (smallestUnit < 100) {
      throw httpError(400, 'Stripe minimum charge is 1 BDT for BDT payments.');
    }
    return {
      currency,
      chargedAmount: smallestUnit,
      exchangeRate: 1,
      displayAmount: Number((smallestUnit / 100).toFixed(2)),
    };
  }

  const exchangeRate = Number(process.env.BDT_PER_USD || 120);
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    throw httpError(500, 'BDT_PER_USD must be a positive number.');
  }

  const chargedAmount = Math.round((bdt / exchangeRate + Number.EPSILON) * 100);
  if (chargedAmount < 50) {
    throw httpError(
      400,
      `Payment is below Stripe's minimum charge for ${currency.toUpperCase()} (approximately USD 0.50).`
    );
  }
  return {
    currency,
    chargedAmount,
    exchangeRate,
    displayAmount: Number((chargedAmount / 100).toFixed(2)),
  };
}

function getPaymentProvider() {
  return String(process.env.PAYMENT_PROVIDER || 'stripe').trim().toLowerCase();
}

function assertStripeOrDevelopmentFallback() {
  const provider = getPaymentProvider();
  if (!['stripe', 'mock', 'sslcommerz'].includes(provider)) {
    throw httpError(503, `Unsupported payment provider "${provider}".`);
  }
  if (provider === 'stripe' && !String(process.env.STRIPE_SECRET_KEY || '').trim()) {
    throw httpError(503, 'Stripe is not configured: set STRIPE_SECRET_KEY');
  }
  if (provider === 'mock' && process.env.NODE_ENV === 'production') {
    throw httpError(503, 'The mock payment provider is disabled in production.');
  }
}

module.exports = {
  getStripeClient,
  setStripeClientFactory,
  resetStripeClientFactory,
  getStripeCurrency,
  getPaymentProvider,
  convertBdtAmount,
  assertStripeOrDevelopmentFallback,
};
