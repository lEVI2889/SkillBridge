const Skill = require("../models/Skill");

async function list(req, res) {
  const skills = await Skill.find().select("name").sort({ name: 1 }).limit(500);
  res.json({ skills });
}

module.exports = { list };
