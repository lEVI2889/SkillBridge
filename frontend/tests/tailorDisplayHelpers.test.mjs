import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBulletKeywords,
  formatSkimAlignment,
  formatSkimBullet,
} from '../src/utils/tailorDisplayHelpers.js';

describe('Tailor Studio Quick-Skim Display Helpers', () => {
  it('shortens verbose bullets into punchy one-lookers and extracts skill chips', () => {
    const bullet =
      'Built responsive user interfaces using JavaScript, HTML, and CSS while collaborating with product teams to deliver frontend features.';
    const note =
      'Alignment: Highlights core JavaScript and frontend experience plus product collaboration, directly aligning with Greenline Apps’ team-based development environment.';

    const skimmed = formatSkimBullet(bullet);
    assert.ok(skimmed.split(/\s+/).length <= 12, `Expected <= 12 words, got: "${skimmed}"`);
    assert.ok(skimmed.includes('JavaScript'));
    assert.ok(skimmed.includes('HTML'));
    assert.ok(skimmed.includes('CSS'));
    assert.ok(!skimmed.includes('while collaborating'));

    const keywords = extractBulletKeywords(bullet, note);
    assert.deepEqual(keywords, ['JavaScript', 'HTML', 'CSS', 'Responsive UI']);
    assert.ok(keywords.length <= 4);

    const shortMatch = formatSkimAlignment(note);
    assert.ok(shortMatch.split(/\s+/).length <= 10, `Expected <= 10 words, got: "${shortMatch}"`);
    assert.ok(!/^Alignment:/i.test(shortMatch));
    assert.ok(!/^Highlights/i.test(shortMatch));
  });

  it('preserves already-short bullets and Bangla text untouched', () => {
    const shortEn = 'Built responsive React dashboards with REST APIs.';
    assert.equal(formatSkimBullet(shortEn), shortEn);

    const shortBn = 'JavaScript ও React ব্যবহার করে দ্রুত ফ্রন্টএন্ড তৈরি করেছি।';
    assert.equal(formatSkimBullet(shortBn), shortBn);

    assert.equal(formatSkimBullet(''), '');
    assert.equal(formatSkimAlignment(''), '');
    assert.deepEqual(extractBulletKeywords('', ''), []);
  });

  it('handles bullets with no trailing clause word by cleanly capping word count', () => {
    const longBullet =
      'Managed source code with Git to support seamless team collaboration and integration of frontend changes across shared repositories.';
    const skimmed = formatSkimBullet(longBullet, 10);
    assert.ok(skimmed.split(/\s+/).length <= 10);
    assert.ok(!/\b(to|with|and|of|the)$/i.test(skimmed));
  });
});
