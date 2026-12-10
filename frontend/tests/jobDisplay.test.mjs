import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildJobSearchQuery,
  formatJobDeadline,
  formatJobSalary,
  formatJobType,
  getJobEmployerName,
  getMatchBadgeTone,
  getProviderMarketLabel,
  getSafeExternalApplyUrl,
  isJobRemote,
} from '../src/utils/jobDisplayHelpers.js';

describe('Public Jobs Display Helpers (Recruiter & Adzuna)', () => {
  it('formats recruiter BDT salaries, Adzuna GBP/USD salaries, one-sided ranges, and missing salaries', () => {
    assert.equal(
      formatJobSalary({ source: 'recruiter', currency: 'BDT', salaryMin: 45000, salaryMax: 75000 }),
      'BDT 45,000 – 75,000 / mo'
    );
    assert.equal(
      formatJobSalary({ source: 'recruiter', currency: 'BDT', salaryMin: 0, salaryMax: 0 }),
      'BDT 0 – 0 / mo'
    );
    assert.equal(
      formatJobSalary({
        source: 'adzuna',
        currency: 'GBP',
        salaryMin: 45000,
        salaryMax: 60000,
        salaryIsPredicted: false,
      }),
      'GBP 45,000 – 60,000'
    );
    assert.equal(
      formatJobSalary({
        source: 'adzuna',
        currency: 'GBP',
        salaryMin: 50000,
        salaryMax: 50000,
        salaryIsPredicted: true,
      }),
      'GBP 50,000 (estimated)'
    );
    assert.equal(
      formatJobSalary({ source: 'adzuna', currency: 'GBP', salaryMin: 40000, salaryMax: null }),
      'From GBP 40,000'
    );
    assert.equal(
      formatJobSalary({ source: 'adzuna', currency: 'USD', salaryMin: null, salaryMax: 120000 }),
      'Up to USD 120,000'
    );
    assert.equal(
      formatJobSalary({ source: 'adzuna', currency: null, salaryMin: null, salaryMax: null }),
      'Salary not disclosed'
    );
  });

  it('handles missing jobType and deadline without fabricating values', () => {
    assert.equal(formatJobType(null), 'Type not specified');
    assert.equal(formatJobType(''), 'Type not specified');
    assert.equal(formatJobType('full-time'), 'Full-time');
    assert.equal(formatJobType('internship'), 'Internship');

    assert.equal(formatJobDeadline(null), 'No closing date');
    assert.equal(formatJobDeadline('not-a-date'), 'No closing date');
    assert.match(formatJobDeadline('2026-12-20T12:00:00.000Z'), /^Closes 20 Dec 2026$/);
  });

  it('labels Adzuna listings with provider and market while keeping recruiter display intact', () => {
    assert.equal(
      getProviderMarketLabel({ source: 'adzuna', externalMarket: 'gb', marketLabel: 'United Kingdom (gb)' }),
      'Adzuna • United Kingdom (gb)'
    );
    assert.equal(
      getProviderMarketLabel({ source: 'adzuna', externalMarket: 'us', marketLabel: '' }),
      'Adzuna • US'
    );
    assert.equal(getProviderMarketLabel({ source: 'recruiter' }), null);

    assert.equal(
      getJobEmployerName({ source: 'adzuna', companyName: 'Acme UK Ltd', recruiterName: '' }),
      'Acme UK Ltd'
    );
    assert.equal(
      getJobEmployerName({ source: 'adzuna', companyName: '', recruiterName: '' }),
      'Employer via Adzuna'
    );
    assert.equal(
      getJobEmployerName({ source: 'recruiter', recruiterName: 'Nadia Rahman' }),
      'Nadia Rahman'
    );
    assert.equal(
      getJobEmployerName({ source: 'recruiter', recruiterName: '' }),
      'SkillBridge Hiring Partner'
    );
  });

  it('allows only valid HTTP(S) external apply URLs', () => {
    assert.equal(
      getSafeExternalApplyUrl('https://www.adzuna.co.uk/jobs/land/ad/12345'),
      'https://www.adzuna.co.uk/jobs/land/ad/12345'
    );
    assert.equal(
      getSafeExternalApplyUrl('http://adzuna.co.uk/jobs/land/ad/12345'),
      'http://adzuna.co.uk/jobs/land/ad/12345'
    );
    assert.equal(getSafeExternalApplyUrl('javascript:alert(1)'), null);
    assert.equal(getSafeExternalApplyUrl('data:text/html,<script>'), null);
    assert.equal(getSafeExternalApplyUrl(''), null);
    assert.equal(getSafeExternalApplyUrl(null), null);
  });

  it('detects remote jobs, builds clean search queries, and classifies match badge tones', () => {
    assert.equal(isJobRemote({ jobType: 'remote', location: 'Dhaka' }), true);
    assert.equal(isJobRemote({ jobType: 'full-time', location: 'Remote (BD)' }), true);
    assert.equal(isJobRemote({ jobType: 'full-time', location: 'Dhaka' }), false);

    assert.equal(
      buildJobSearchQuery({
        q: ' React ',
        location: '',
        workMode: 'remote',
        jobType: 'all',
        minSalary: '40000',
        maxSalary: '',
        minMatch: 0,
        savedOnly: false,
        sort: 'match',
      }),
      'q=React&workMode=remote&minSalary=40000&sort=match'
    );
    assert.equal(buildJobSearchQuery({}), '');

    assert.deepEqual(getMatchBadgeTone(85, true), { tone: 'high', label: '85% Match' });
    assert.deepEqual(getMatchBadgeTone(55, true), { tone: 'medium', label: '55% Match' });
    assert.deepEqual(getMatchBadgeTone(20, true), { tone: 'low', label: '20% Match' });
    assert.deepEqual(getMatchBadgeTone(0, false), { tone: 'none', label: 'No skill tags' });
  });
});
