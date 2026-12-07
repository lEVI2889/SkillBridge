const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const { seedSkills } = require('../scripts/seedSkills');
const Skill = require('../models/Skill');
const JobPost = require('../models/JobPost');
const app = require('../app');
const {
  importAdzunaJobs,
  validateAdzunaCountry,
  buildSkillLookup,
  extractRecognizedSkillIds,
} = require('../services/adzunaImporter');
const { parseCliArgs } = require('../scripts/importAdzunaJobs');

let server;
let baseUrl;
let recruiterToken;
let seededSkills = [];

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function createMockFetch(results, capture = []) {
  return async (url) => {
    capture.push(url);
    return {
      ok: true,
      status: 200,
      async json() {
        return { results };
      },
    };
  };
}

describe('Adzuna Job Import & Auto-Tagging (M2 M2 Phase 1)', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    await connectDB();
    await seedSkills();
    await Skill.create({ name: 'C++', category: 'Backend' });
    await Skill.create({ name: 'C#', category: 'Backend' });
    seededSkills = await Skill.find().lean();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const login = await api('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiterToken = login.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
  });

  it('rejects unsupported Bangladesh (bd) market and missing credentials cleanly', async () => {
    assert.throws(
      () => validateAdzunaCountry('bd'),
      /does not support Bangladesh \(bd\)/i
    );
    assert.throws(
      () => validateAdzunaCountry('zz'),
      /Unsupported Adzuna market/i
    );

    const ukMarket = validateAdzunaCountry('GB');
    assert.equal(ukMarket.code, 'gb');
    assert.equal(ukMarket.label, 'United Kingdom (gb)');
    assert.equal(ukMarket.currency, 'GBP');

    await assert.rejects(
      () =>
        importAdzunaJobs({
          country: 'gb',
          what: 'node',
          appId: '',
          appKey: '',
          fetchImpl: createMockFetch([]),
        }),
      /Missing Adzuna credentials/i
    );

    await assert.rejects(
      () =>
        importAdzunaJobs({
          country: 'gb',
          what: 'node',
          appId: 'secret-id-123',
          appKey: 'secret-key-456',
          fetchImpl: async (url) => {
            throw new Error(`Request failed for ${url}`);
          },
        }),
      (err) =>
        err instanceof Error &&
        !err.message.includes('secret-id-123') &&
        !err.message.includes('secret-key-456') &&
        err.message.includes('[REDACTED]')
    );
  });

  it('forwards keyword and location query parameters and parses CLI flags', async () => {
    const cli = parseCliArgs([
      '--country=us',
      '--what=backend engineer',
      '--where=Austin',
      '--page=2',
      '--results=15',
    ]);
    assert.deepEqual(cli, {
      country: 'us',
      what: 'backend engineer',
      where: 'Austin',
      page: 2,
      resultsPerPage: 15,
    });

    const capturedUrls = [];
    const summary = await importAdzunaJobs({
      country: 'gb',
      what: 'node developer',
      where: 'London',
      page: 1,
      resultsPerPage: 10,
      appId: 'test-app-id',
      appKey: 'test-app-key',
      fetchImpl: createMockFetch([], capturedUrls),
    });

    assert.equal(capturedUrls.length, 1);
    const parsedUrl = new URL(capturedUrls[0]);
    assert.equal(parsedUrl.pathname, '/v1/api/jobs/gb/search/1');
    assert.equal(parsedUrl.searchParams.get('app_id'), 'test-app-id');
    assert.equal(parsedUrl.searchParams.get('app_key'), 'test-app-key');
    assert.equal(parsedUrl.searchParams.get('what'), 'node developer');
    assert.equal(parsedUrl.searchParams.get('where'), 'London');
    assert.equal(parsedUrl.searchParams.get('results_per_page'), '10');
    assert.equal(summary.market, 'gb');
    assert.equal(summary.marketLabel, 'United Kingdom (gb)');
  });

  it('maps recognized skills using shared Skill normalization without false-positive JS on Node.js', () => {
    const lookup = buildSkillLookup(seededSkills);
    const bySlug = new Map(seededSkills.map((s) => [s.slug, String(s._id)]));

    const matchedNodeOnly = extractRecognizedSkillIds(
      'Senior Backend Engineer building APIs with Node.js, Postgres, C++, and C#.',
      lookup
    ).map(String);

    assert.equal(matchedNodeOnly.includes(bySlug.get('node-js')), true);
    assert.equal(matchedNodeOnly.includes(bySlug.get('postgresql')), true);
    assert.equal(matchedNodeOnly.includes(bySlug.get('c-plus-plus')), true);
    assert.equal(matchedNodeOnly.includes(bySlug.get('c-sharp')), true);
    assert.equal(matchedNodeOnly.includes(bySlug.get('javascript')), false);

    const matchedAliasAndMultiWord = extractRecognizedSkillIds(
      'Frontend role: React.js, JS, HTML/CSS, and UI/UX Design.',
      lookup
    ).map(String);

    assert.equal(matchedAliasAndMultiWord.includes(bySlug.get('react')), true);
    assert.equal(matchedAliasAndMultiWord.includes(bySlug.get('javascript')), true);
    assert.equal(matchedAliasAndMultiWord.includes(bySlug.get('html-css')), true);
    assert.equal(matchedAliasAndMultiWord.includes(bySlug.get('ui-ux-design')), true);
  });

  it('represents missing provider fields honestly without fabricating salaries, deadlines, or recruiters', async () => {
    const summary = await importAdzunaJobs({
      country: 'gb',
      what: 'software engineer',
      where: 'Manchester',
      appId: 'test-app-id',
      appKey: 'test-app-key',
      fetchImpl: createMockFetch([
        {
          id: 'adz-missing-1',
          title: 'Graduate Software Engineer',
          description: 'Work with Python and Docker.',
          redirect_url: 'javascript:alert(1)',
        },
        {
          id: 'adz-predicted-2',
          title: 'Full Stack Developer',
          description: 'Build services in Node.js and MongoDB.',
          company: { display_name: 'Acme UK Ltd' },
          location: { display_name: 'London, UK', area: ['UK', 'London'] },
          salary_min: 45000,
          salary_max: 60000,
          salary_is_predicted: 1,
          contract_time: 'full_time',
          created: '2026-12-01T10:00:00Z',
          redirect_url: 'https://www.adzuna.co.uk/jobs/land/ad/adz-predicted-2',
        },
        {
          // Missing id must be skipped rather than fabricated
          title: 'Broken Provider Record',
        },
      ]),
    });

    assert.equal(summary.fetchedCount, 3);
    assert.equal(summary.createdCount, 2);
    assert.equal(summary.skippedCount, 1);

    const minimal = await JobPost.findOne({ source: 'adzuna', externalId: 'adz-missing-1' }).lean();
    assert.equal(minimal.recruiter, null);
    assert.equal(minimal.recruiterName, '');
    assert.equal(minimal.companyName, '');
    assert.equal(minimal.salaryMin, null);
    assert.equal(minimal.salaryMax, null);
    assert.equal(minimal.currency, null);
    assert.equal(minimal.jobType, null);
    assert.equal(minimal.deadline, null);
    assert.equal(minimal.externalUrl, null);
    assert.equal(minimal.externalMarket, 'gb');
    assert.equal(minimal.marketLabel, 'United Kingdom (gb)');
    assert.equal(minimal.status, 'open');
    assert.equal(minimal.requiredSkills.length, 2);

    const rich = await JobPost.findOne({ source: 'adzuna', externalId: 'adz-predicted-2' }).lean();
    assert.equal(rich.companyName, 'Acme UK Ltd');
    assert.equal(rich.location, 'London, UK');
    assert.equal(rich.salaryMin, 45000);
    assert.equal(rich.salaryMax, 60000);
    assert.equal(rich.currency, 'GBP');
    assert.equal(rich.salaryIsPredicted, true);
    assert.equal(rich.jobType, 'full-time');
    assert.equal(rich.deadline, null);
    assert.equal(rich.externalUrl, 'https://www.adzuna.co.uk/jobs/land/ad/adz-predicted-2');
  });

  it('deduplicates repeated and concurrent imports at the database level', async () => {
    const mockJob = {
      id: 'adz-dedup-99',
      title: 'Platform Engineer',
      description: 'AWS and Docker infrastructure role.',
      location: { display_name: 'Bristol' },
      redirect_url: 'https://www.adzuna.co.uk/jobs/land/ad/adz-dedup-99',
    };

    // Concurrent race on a brand-new provider listing
    const [runA, runB] = await Promise.all([
      importAdzunaJobs({
        country: 'gb',
        what: 'platform',
        appId: 'test-app-id',
        appKey: 'test-app-key',
        fetchImpl: createMockFetch([mockJob]),
      }),
      importAdzunaJobs({
        country: 'gb',
        what: 'docker',
        appId: 'test-app-id',
        appKey: 'test-app-key',
        fetchImpl: createMockFetch([mockJob]),
      }),
    ]);

    assert.equal(runA.createdCount + runB.createdCount, 1);
    assert.equal(runA.updatedCount + runB.updatedCount, 1);

    const countAfterRace = await JobPost.countDocuments({
      source: 'adzuna',
      externalMarket: 'gb',
      externalId: 'adz-dedup-99',
    });
    assert.equal(countAfterRace, 1);

    // Repeated import updates existing record instead of creating a duplicate
    const repeat = await importAdzunaJobs({
      country: 'gb',
      what: 'platform',
      appId: 'test-app-id',
      appKey: 'test-app-key',
      fetchImpl: createMockFetch([{ ...mockJob, title: 'Senior Platform Engineer' }]),
    });
    assert.equal(repeat.createdCount, 0);
    assert.equal(repeat.updatedCount, 1);

    const updatedDoc = await JobPost.findOne({
      source: 'adzuna',
      externalMarket: 'gb',
      externalId: 'adz-dedup-99',
    }).lean();
    assert.equal(updatedDoc.title, 'Senior Platform Engineer');

    // Direct duplicate insert must be blocked by the database unique index
    await assert.rejects(
      () =>
        JobPost.create({
          source: 'adzuna',
          externalMarket: 'gb',
          externalId: 'adz-dedup-99',
          title: 'Direct Duplicate Attempt',
        }),
      (err) => err && err.code === 11000
    );
  });

  it('exposes eligible imports in GET /api/jobs, excludes elapsed closing dates, and blocks recruiter mutations', async () => {
    const recruiterCreate = await api('/api/jobs', {
      method: 'POST',
      token: recruiterToken,
      body: {
        title: 'Recruiter Local React Role',
        description: 'Recruiter-owned post in Dhaka.',
        salaryMin: 50000,
        salaryMax: 80000,
        location: 'Dhaka',
        jobType: 'full-time',
        deadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        requiredSkills: [String(seededSkills[0]._id)],
      },
    });
    assert.equal(recruiterCreate.status, 201);

    const futureClosing = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const pastClosing = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    await importAdzunaJobs({
      country: 'gb',
      what: 'engineer',
      appId: 'test-app-id',
      appKey: 'test-app-key',
      fetchImpl: createMockFetch([
        {
          id: 'adz-open-future',
          title: 'Open Future Closing Job',
          description: 'Requires TypeScript.',
          closing_date: futureClosing,
        },
        {
          id: 'adz-expired-past',
          title: 'Expired Closing Job',
          description: 'Requires Python.',
          expires: pastClosing,
        },
      ]),
    });

    // Also test an imported record whose closing date passes after import while status remained 'open'
    const becomesExpired = await JobPost.create({
      source: 'adzuna',
      externalMarket: 'gb',
      externalId: 'adz-elapsed-open-status',
      title: 'Elapsed Open-Status Imported Job',
      description: 'Should be excluded from open public results.',
      status: 'open',
      deadline: new Date(Date.now() - 60 * 1000),
    });

    const publicOpen = await api('/api/jobs');
    assert.equal(publicOpen.status, 200);
    const openTitles = publicOpen.data.jobs.map((j) => j.title);

    assert.equal(openTitles.includes('Recruiter Local React Role'), true);
    assert.equal(openTitles.includes('Graduate Software Engineer'), true); // deadline: null stays open
    assert.equal(openTitles.includes('Open Future Closing Job'), true);
    assert.equal(openTitles.includes('Expired Closing Job'), false);
    assert.equal(openTitles.includes('Elapsed Open-Status Imported Job'), false);

    // Populated skills contract preserved on imported jobs
    const importedOpenItem = publicOpen.data.jobs.find((j) => j.externalId === 'adz-open-future');
    assert.ok(importedOpenItem);
    assert.equal(importedOpenItem.requiredSkills[0].slug, 'typescript');
    assert.equal(importedOpenItem.marketLabel, 'United Kingdom (gb)');

    // Closed query includes elapsed imported jobs
    const publicClosed = await api('/api/jobs?status=closed');
    assert.equal(publicClosed.status, 200);
    const closedTitles = publicClosed.data.jobs.map((j) => j.title);
    assert.equal(closedTitles.includes('Expired Closing Job'), true);
    assert.equal(closedTitles.includes('Elapsed Open-Status Imported Job'), true);

    // Recruiter management exclusion (/api/jobs/mine) and 403 protection on mutations
    const mine = await api('/api/jobs/mine', { token: recruiterToken });
    assert.equal(mine.status, 200);
    assert.equal(mine.data.jobs.some((j) => j.source === 'adzuna'), false);
    assert.equal(mine.data.jobs.some((j) => j.title === 'Recruiter Local React Role'), true);

    const targetId = importedOpenItem._id;
    const patchRes = await api(`/api/jobs/${targetId}`, {
      method: 'PATCH',
      token: recruiterToken,
      body: { title: 'Tampered Title' },
    });
    assert.equal(patchRes.status, 403);

    const closeRes = await api(`/api/jobs/${targetId}/close`, {
      method: 'PATCH',
      token: recruiterToken,
    });
    assert.equal(closeRes.status, 403);

    const reopenRes = await api(`/api/jobs/${targetId}/reopen`, {
      method: 'PATCH',
      token: recruiterToken,
    });
    assert.equal(reopenRes.status, 403);

    const deleteRes = await api(`/api/jobs/${targetId}`, {
      method: 'DELETE',
      token: recruiterToken,
    });
    assert.equal(deleteRes.status, 403);

    // Verify GET /api/jobs/:id works and imported record is intact
    const detailRes = await api(`/api/jobs/${targetId}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.job.title, 'Open Future Closing Job');
    assert.ok(becomesExpired._id);
  });
});
