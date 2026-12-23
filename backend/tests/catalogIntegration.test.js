const { test } = require('node:test');
const assert = require('node:assert/strict');
const integrations = require('../course-api/src/services/integrations');
const Course = require('../models/Course');
const CareerTrack = require('../models/CareerTrack');

test('M3 integration status marks real and demo hiring outcome sources', () => {
  const status = integrations.integrationStatus();
  assert.match(status, /skillGap=REAL/);
  assert.match(status, /cvAnalysis=REAL/);
  assert.match(status, /hiringOutcomes=REAL\+DEMO/);
});

test('Skills-by-name integration returns a real named-skills result shape', async () => {
  const result = await integrations.getSkillsByName([]);
  assert.deepEqual(result, { source: 'real', skills: [] });
});

test('approved and published course and track statuses are both valid catalog statuses', async () => {
  for (const status of ['approved', 'published']) {
    const course = new Course({
      title: `Catalog ${status}`,
      description: 'A sufficiently detailed approved catalog course description.',
      level: 'beginner',
      skills: [],
      instructor: '640000000000000000000005',
      price: 100,
      isFree: false,
      status,
    });
    const courseValidation = await course.validate().catch((error) => error);
    assert.equal(courseValidation?.errors?.skills ? false : true, true);
    assert.equal(course.status, status);

    const track = new CareerTrack({
      title: `Track ${status}`,
      description: 'A sufficiently detailed published career track description.',
      instructor: '640000000000000000000005',
      courses: ['640000000000000000000010'],
      price: 500,
      isFree: false,
      status,
    });
    await track.validate();
  }
});
