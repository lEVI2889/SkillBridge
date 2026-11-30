const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { connectDB, disconnectDB } = require('../config/db');
const Skill = require('../models/Skill');
const { seedSkills, STARTING_SKILLS } = require('../scripts/seedSkills');

describe('Shared Skill Model & Idempotent Seed', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    await connectDB();
  });

  after(async () => {
    await disconnectDB();
  });

  it('seeds the starting catalog on first run', async () => {
    const first = await seedSkills();
    assert.equal(first.insertedCount, STARTING_SKILLS.length);
    assert.equal(first.existingCount, 0);
    assert.equal(first.totalCount, STARTING_SKILLS.length);
  });

  it('is idempotent on second run and preserves existing custom skills', async () => {
    await Skill.create({
      name: 'GraphQL',
      category: 'Backend',
      aliases: ['GQL'],
      description: 'Custom pre-existing skill',
    });

    const second = await seedSkills();
    assert.equal(second.insertedCount, 0);
    assert.equal(second.existingCount, STARTING_SKILLS.length);
    assert.equal(second.totalCount, STARTING_SKILLS.length + 1);

    const custom = await Skill.findOne({ slug: 'graphql' });
    assert.ok(custom);
    assert.equal(custom.description, 'Custom pre-existing skill');
  });

  it('enforces uniqueness on case-insensitive skill names and slugs', async () => {
    await assert.rejects(
      async () => {
        await Skill.create({ name: 'react', category: 'Frontend' });
      },
      (err) => err && err.code === 11000
    );
  });

  it('generates collision-free slugs for C++ and C#', async () => {
    const cpp = await Skill.create({ name: 'C++', category: 'Backend' });
    const csharp = await Skill.create({ name: 'C#', category: 'Backend' });
    assert.equal(cpp.slug, 'c-plus-plus');
    assert.equal(csharp.slug, 'c-sharp');
    assert.notEqual(cpp.slug, csharp.slug);
  });
});
