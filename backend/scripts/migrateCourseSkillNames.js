const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const Course = require('../models/Course');
const Skill = require('../models/Skill');

async function migrateCourseSkillNames() {
  await connectDB();
  const courses = await Course.find({
    skills: { $exists: true, $ne: [] },
  }).lean();

  let converted = 0;
  let removed = 0;

  for (const course of courses) {
    const nextIds = [];
    for (const rawSkill of course.skills || []) {
      if (rawSkill && mongoose.isObjectIdOrHexString(rawSkill)) {
        nextIds.push(new mongoose.Types.ObjectId(String(rawSkill)));
        continue;
      }

      const name = String(rawSkill || '').trim();
      if (!name) continue;
      const skill = await Skill.findOne({
        $or: [
          { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
          { normalizedName: name.toLowerCase() },
          { slug: name.toLowerCase() },
        ],
      }).select('_id').lean();
      if (skill) nextIds.push(skill._id);
      else removed += 1;
    }

    const unique = [...new Map(nextIds.map((id) => [String(id), id])).values()];
    if (JSON.stringify(unique.map(String).sort()) !== JSON.stringify((course.skills || []).map(String).sort())) {
      await Course.updateOne({ _id: course._id }, { $set: { skills: unique } });
      converted += 1;
    }
  }

  console.log(`Course skill migration complete: converted=${converted}, unresolvedNamesRemoved=${removed}`);
  await disconnectDB();
}

migrateCourseSkillNames().catch(async (error) => {
  console.error('Course skill migration failed:', error.message);
  try {
    await disconnectDB();
  } catch {}
  process.exit(1);
});
