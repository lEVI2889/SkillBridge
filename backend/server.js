const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { seedSkills } = require('./scripts/seedSkills');

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDB();

  // When running with an isolated in-memory database in local dev, seed the
  // shared Skill catalog automatically so the UI has skills immediately.
  if (process.env.USE_IN_MEMORY_DB === 'true' && process.env.NODE_ENV !== 'production') {
    const summary = await seedSkills();
    console.log(`Seeded in-memory skills catalog (${summary.totalCount} skills ready).`);
  }

  const server = app.listen(PORT, () => {
    console.log(`SkillBridge backend listening on http://localhost:${PORT}`);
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
