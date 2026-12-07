const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('./seedSkills');
const { DEFAULT_ADZUNA_COUNTRY, importAdzunaJobs } = require('../services/adzunaImporter');

function parseCliArgs(argv) {
  const args = {
    country: process.env.ADZUNA_COUNTRY || DEFAULT_ADZUNA_COUNTRY,
    what: '',
    where: '',
    page: 1,
    resultsPerPage: 20,
  };

  for (const token of argv) {
    if (token.startsWith('--country=')) {
      args.country = token.slice('--country='.length);
    } else if (token.startsWith('--what=')) {
      args.what = token.slice('--what='.length);
    } else if (token.startsWith('--where=')) {
      args.where = token.slice('--where='.length);
    } else if (token.startsWith('--page=')) {
      args.page = Number(token.slice('--page='.length));
    } else if (token.startsWith('--results=')) {
      args.resultsPerPage = Number(token.slice('--results='.length));
    }
  }

  return args;
}

if (require.main === module) {
  (async () => {
    const options = parseCliArgs(process.argv.slice(2));
    try {
      await connectDB();

      if (process.env.USE_IN_MEMORY_DB === 'true' && process.env.NODE_ENV !== 'production') {
        await seedSkills();
      }

      const summary = await importAdzunaJobs(options);
      console.log(
        `Adzuna import complete [market=${summary.marketLabel}, what="${summary.query.what}", where="${summary.query.where}"]: fetched=${summary.fetchedCount}, created=${summary.createdCount}, updated=${summary.updatedCount}, skipped=${summary.skippedCount}`
      );
    } catch (err) {
      console.error('Adzuna import failed:', err.message);
      process.exitCode = 1;
    } finally {
      await disconnectDB();
    }
  })();
}

module.exports = { parseCliArgs };
