const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const mongoose = require('mongoose');

const { isDevAuthEnabled } = require('../middleware/auth');
const { getUploadDir } = require('../middleware/upload');
const { getStorePath } = require('../modules/discussions/store/jsonStore');
const { connectDB, disconnectDB } = require('../config/db');
const app = require('../app');

const ENV_KEYS = [
  'NODE_ENV',
  'ALLOW_DEMO_AUTH',
  'ENABLE_DEV_AUTH',
  'VERCEL',
  'VERCEL_URL',
  'CLIENT_ORIGIN',
  'CV_UPLOAD_DIR',
  'FORUM_STORE_PATH',
  'MONGODB_URI',
  'USE_IN_MEMORY_DB',
];

function snapshotEnv() {
  const saved = {};
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
  }
  return saved;
}

function restoreEnv(saved) {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

async function withServer(fn) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

describe('Vercel serverless readiness', () => {
  let savedEnv;

  beforeEach(() => {
    savedEnv = snapshotEnv();
    for (const key of ENV_KEYS) {
      delete process.env[key];
    }
  });

  afterEach(() => {
    restoreEnv(savedEnv);
  });

  describe('isDevAuthEnabled()', () => {
    it('returns false in production when ALLOW_DEMO_AUTH is unset or false', () => {
      process.env.NODE_ENV = 'production';
      assert.equal(isDevAuthEnabled(), false);

      process.env.ALLOW_DEMO_AUTH = 'false';
      assert.equal(isDevAuthEnabled(), false);

      process.env.ENABLE_DEV_AUTH = 'true';
      assert.equal(isDevAuthEnabled(), false);
    });

    it('returns true in production when ALLOW_DEMO_AUTH=true', () => {
      process.env.NODE_ENV = 'production';
      process.env.ALLOW_DEMO_AUTH = 'true';
      assert.equal(isDevAuthEnabled(), true);

      process.env.ALLOW_DEMO_AUTH = 'TRUE';
      assert.equal(isDevAuthEnabled(), true);
    });

    it('preserves existing ENABLE_DEV_AUTH and NODE_ENV=test behavior', () => {
      process.env.NODE_ENV = 'test';
      assert.equal(isDevAuthEnabled(), true);

      process.env.NODE_ENV = 'development';
      assert.equal(isDevAuthEnabled(), false);

      process.env.ENABLE_DEV_AUTH = 'true';
      assert.equal(isDevAuthEnabled(), true);
    });
  });

  describe('Writable path fallbacks on Vercel', () => {
    it('uses os.tmpdir() for getUploadDir() when VERCEL=1 and respects CV_UPLOAD_DIR', () => {
      const localDefault = path.resolve(__dirname, '..', 'private_uploads');
      assert.equal(getUploadDir(), localDefault);

      process.env.VERCEL = '1';
      const expectedTmpDir = path.join(os.tmpdir(), 'skillbridge-private-uploads');
      assert.equal(getUploadDir(), expectedTmpDir);
      assert.equal(fs.existsSync(expectedTmpDir), true);

      const customDir = path.join(os.tmpdir(), `skillbridge-custom-uploads-${Date.now()}`);
      process.env.CV_UPLOAD_DIR = customDir;
      try {
        assert.equal(getUploadDir(), path.resolve(customDir));
        assert.equal(fs.existsSync(customDir), true);
      } finally {
        fs.rmSync(customDir, { recursive: true, force: true });
      }
    });

    it('uses os.tmpdir() for getStorePath() when VERCEL=1 and respects FORUM_STORE_PATH', () => {
      const localDefault = path.resolve(
        __dirname,
        '..',
        'modules',
        'discussions',
        'store',
        'forum-store.json'
      );
      assert.equal(getStorePath(), localDefault);

      process.env.VERCEL = '1';
      assert.equal(getStorePath(), path.join(os.tmpdir(), 'skillbridge-forum-store.json'));

      const customPath = path.join(os.tmpdir(), 'custom-forum-store.json');
      process.env.FORUM_STORE_PATH = customPath;
      assert.equal(getStorePath(), path.resolve(customPath));
    });
  });

  describe('CORS and proxy configuration', () => {
    it('sets trust proxy to 1 for Vercel reverse proxy compatibility', () => {
      assert.equal(app.get('trust proxy'), 1);
    });

    it('allows comma-separated CLIENT_ORIGIN, VERCEL_URL, and no-Origin requests while blocking unknown origins', async () => {
      process.env.CLIENT_ORIGIN = 'https://app.skillbridge.example, https://preview.skillbridge.example/';
      process.env.VERCEL_URL = 'skillbridge-git-main.vercel.app';

      await withServer(async (baseUrl) => {
        const res1 = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: 'https://app.skillbridge.example' },
        });
        assert.equal(res1.status, 200);
        assert.equal(res1.headers.get('access-control-allow-origin'), 'https://app.skillbridge.example');
        assert.equal(res1.headers.get('access-control-allow-credentials'), 'true');

        const res2 = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: 'https://preview.skillbridge.example' },
        });
        assert.equal(res2.headers.get('access-control-allow-origin'), 'https://preview.skillbridge.example');

        const resVercel = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: 'https://skillbridge-git-main.vercel.app' },
        });
        assert.equal(
          resVercel.headers.get('access-control-allow-origin'),
          'https://skillbridge-git-main.vercel.app'
        );

        const resNoOrigin = await fetch(`${baseUrl}/api/health`);
        assert.equal(resNoOrigin.status, 200);

        const resBlocked = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: 'https://evil.example' },
        });
        assert.equal(resBlocked.status, 200);
        assert.equal(resBlocked.headers.get('access-control-allow-origin'), null);
      });
    });

    it('falls back to http://localhost:5173 when CLIENT_ORIGIN is unset', async () => {
      await withServer(async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/health`, {
          headers: { Origin: 'http://localhost:5173' },
        });
        assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      });
    });
  });

  describe('connectDB() promise caching', () => {
    it('shares a single in-flight mongoose.connect() call across concurrent callers and clears cache on error', async () => {
      const originalConnect = mongoose.connect;
      const originalDisconnect = mongoose.disconnect;
      const readyStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

      let connectCalls = 0;
      let capturedOptions = null;
      let simulatedReadyState = 0;
      let shouldFailFirst = true;

      Object.defineProperty(mongoose.connection, 'readyState', {
        configurable: true,
        get: () => simulatedReadyState,
      });

      mongoose.connect = async (_uri, options) => {
        connectCalls += 1;
        capturedOptions = options;
        await new Promise((resolve) => setTimeout(resolve, 25));
        if (shouldFailFirst) {
          shouldFailFirst = false;
          throw new Error('Transient connection failure');
        }
        simulatedReadyState = 1;
        return mongoose.connection;
      };
      mongoose.disconnect = async () => {
        simulatedReadyState = 0;
      };

      try {
        process.env.MONGODB_URI = 'mongodb://example.invalid:27017/skillbridge_test';

        // Concurrent failing attempts should share one mongoose.connect() call.
        const failedResults = await Promise.allSettled([connectDB(), connectDB(), connectDB()]);
        assert.equal(connectCalls, 1);
        assert.equal(capturedOptions?.serverSelectionTimeoutMS, 10000);
        assert.ok(failedResults.every((r) => r.status === 'rejected'));

        // After error, cache is cleared so subsequent concurrent attempts retry once together.
        const succeededResults = await Promise.all([connectDB(), connectDB(), connectDB()]);
        assert.equal(connectCalls, 2);
        assert.equal(succeededResults[0], mongoose.connection);
        assert.equal(succeededResults[1], mongoose.connection);
        assert.equal(succeededResults[2], mongoose.connection);

        // Once connected, subsequent calls return immediately without reconnecting.
        await connectDB();
        assert.equal(connectCalls, 2);

        await disconnectDB();
        assert.equal(simulatedReadyState, 0);
      } finally {
        mongoose.connect = originalConnect;
        mongoose.disconnect = originalDisconnect;
        if (readyStateDesc) {
          Object.defineProperty(mongoose.connection, 'readyState', readyStateDesc);
        } else {
          delete mongoose.connection.readyState;
        }
      }
    });

    it('keeps /api/health unblocked while ensuring DB connection on /api/payments/stripe/webhook when VERCEL=1', async () => {
      const originalConnect = mongoose.connect;
      const readyStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

      let connectCalls = 0;
      let simulatedReadyState = 0;

      Object.defineProperty(mongoose.connection, 'readyState', {
        configurable: true,
        get: () => simulatedReadyState,
      });

      mongoose.connect = async () => {
        connectCalls += 1;
        simulatedReadyState = 1;
        return mongoose.connection;
      };

      try {
        process.env.VERCEL = '1';
        process.env.MONGODB_URI = 'mongodb://example.invalid:27017/skillbridge_test';

        await withServer(async (baseUrl) => {
          const healthRes = await fetch(`${baseUrl}/api/health`);
          assert.equal(healthRes.status, 200);
          assert.equal(connectCalls, 0);

          const webhookRes = await fetch(`${baseUrl}/api/payments/stripe/webhook`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({}),
          });
          // Route runs ensureDbConnection before reaching stripeWebhook (503 since STRIPE_WEBHOOK_SECRET unset).
          assert.equal(webhookRes.status, 503);
          assert.equal(connectCalls, 1);
        });
      } finally {
        mongoose.connect = originalConnect;
        if (readyStateDesc) {
          Object.defineProperty(mongoose.connection, 'readyState', readyStateDesc);
        } else {
          delete mongoose.connection.readyState;
        }
      }
    });
  });
});
