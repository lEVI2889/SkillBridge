const mongoose = require("mongoose");

// PLACEHOLDER: replace with the shared skills database model.
const skillSchema = new mongoose.Schema(
  { name: { type: String, required: true, trim: true, unique: true } },
  { timestamps: true }
);

module.exports = mongoose.models.Skill || mongoose.model("Skill", skillSchema);
