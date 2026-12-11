import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBangladeshSalaryRange,
  formatUnlockHeadline,
  splitLearningGoals,
} from '../src/utils/skillGapHelpers.js';

describe('Module 3 Tier B #5: Skill Gap & Learning Goal Helpers', () => {
  it('formats Bangladesh BDT average salary ranges and empty state accurately', () => {
    assert.equal(
      formatBangladeshSalaryRange({
        currency: 'BDT',
        avgMin: 55000,
        avgMax: 85000,
        sampleCount: 3,
      }),
      'BDT 55,000 – 85,000 / mo'
    );
    assert.equal(
      formatBangladeshSalaryRange({
        currency: 'BDT',
        avgMin: 60000,
        avgMax: 60000,
        sampleCount: 1,
      }),
      'BDT 60,000 / mo'
    );
    assert.equal(
      formatBangladeshSalaryRange({
        currency: 'BDT',
        avgMin: null,
        avgMax: null,
        sampleCount: 0,
      }),
      'No Bangladesh BDT salary data yet'
    );
    assert.equal(formatBangladeshSalaryRange(null), 'No Bangladesh BDT salary data yet');
  });

  it('formats singular and plural unlock headlines cleanly', () => {
    assert.equal(formatUnlockHeadline('Docker', 8), 'Learn Docker to unlock 8 more jobs');
    assert.equal(formatUnlockHeadline('Python', 1), 'Learn Python to unlock 1 more job');
    assert.equal(formatUnlockHeadline('AWS', 0), 'Learn AWS to unlock 0 more jobs');
  });

  it('splits learning goals into currently learning and learned buckets', () => {
    const goals = [
      { _id: '1', status: 'learning', skill: { name: 'Docker' } },
      { _id: '2', status: 'learned', skill: { name: 'React' } },
      { _id: '3', status: 'learning', skill: { name: 'AWS' } },
    ];
    const { learning, learned } = splitLearningGoals(goals);
    assert.equal(learning.length, 2);
    assert.equal(learned.length, 1);
    assert.equal(learned[0].skill.name, 'React');
  });
});
