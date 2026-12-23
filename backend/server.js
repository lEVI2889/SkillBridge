const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const app = require('./app');
const { connectDB, disconnectDB, assertTransactionSupport } = require('./config/db');
const { seedSkills } = require('./scripts/seedSkills');
const { integrationStatus } = require('./course-api/src/services/integrations');
const {
  getPaymentEnvironmentWarnings,
  getPremiumPrices,
  getPremiumDurationDays,
} = require('./services/pricing');

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  const paymentProvider = String(process.env.PAYMENT_PROVIDER || 'stripe').trim().toLowerCase();
  const environmentWarnings = getPaymentEnvironmentWarnings();
  if (environmentWarnings.length) {
    console.warn(
      `Backend environment configuration needs attention:\n${environmentWarnings.map((warning) => `- ${warning}`).join('\n')}`
    );
  } else {
    console.log('Backend payment and URL environment configuration is complete.');
  }

  if (paymentProvider === 'stripe' && !String(process.env.STRIPE_SECRET_KEY || '').trim()) {
    throw new Error('Stripe is not configured: set STRIPE_SECRET_KEY');
  }
  const premiumPrices = getPremiumPrices();
  if (process.env.NODE_ENV === 'production' && !premiumPrices.configured) {
    throw new Error(
      'Premium pricing is not configured: set valid PREMIUM_MONTHLY_PRICE_BDT and PREMIUM_YEARLY_PRICE_BDT values.'
    );
  }
  if (process.env.NODE_ENV === 'production') getPremiumDurationDays('monthly');
  if (process.env.NODE_ENV === 'production') {
    if (String(process.env.ENABLE_DEV_AUTH || '').toLowerCase() === 'true') {
      throw new Error('ENABLE_DEV_AUTH is disabled in production.');
    }
    if (String(process.env.PAYMENT_PROVIDER || '').trim().toLowerCase() === 'mock') {
      throw new Error('The mock payment provider is disabled in production.');
    }
  }
  await connectDB();
  await assertTransactionSupport();

  // When running with an isolated in-memory database in local dev, seed the
  // shared Skill catalog automatically so the UI has skills immediately.
  if (process.env.USE_IN_MEMORY_DB === 'true' && process.env.NODE_ENV !== 'production') {
    const summary = await seedSkills();
    console.log(`Seeded in-memory skills catalog (${summary.totalCount} skills ready).`);
  }

  const server = app.listen(PORT, () => {
    console.log(`SkillBridge backend listening on http://localhost:${PORT}`);
    console.log(`M3 integrations: ${integrationStatus()}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
