const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const app = require('../app');

describe('Local instructor dev persona profile', () => {
  let server;
  let baseUrl;
  const previousEnvironment = {
    NODE_ENV: process.env.NODE_ENV,
    USE_IN_MEMORY_DB: process.env.USE_IN_MEMORY_DB,
  };

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.USE_IN_MEMORY_DB = 'true';
    await connectDB();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('lists Tanvir Ahmed and creates his instructor profile on dev login', async () => {
    const personasResponse = await fetch(`${baseUrl}/api/auth/dev-personas`);
    const personas = (await personasResponse.json()).personas;
    const tanvir = personas.find((persona) => persona.id === '640000000000000000000007');
    assert.equal(tanvir?.name, 'Tanvir Ahmed');
    assert.equal(tanvir?.role, 'instructor');

    const loginResponse = await fetch(`${baseUrl}/api/auth/dev-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personaId: tanvir.id }),
    });
    assert.equal(loginResponse.status, 200);

    const profile = await User.findById(tanvir.id).lean();
    assert.deepEqual(
      { name: profile.name, email: profile.email, role: profile.role },
      {
        name: 'Tanvir Ahmed',
        email: 'tanvir.ahmed@skillbridge.local',
        role: 'instructor',
      }
    );
  });
});
