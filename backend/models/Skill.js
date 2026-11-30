const mongoose = require('mongoose');

/**
 * Convert a skill name into a URL-safe, collision-free slug.
 * Preserves '+' (C++) and '#' (C#) before stripping punctuation.
 */
function normalizeSkillSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\+/g, '-plus')
    .replace(/#/g, '-sharp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const skillSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Skill name is required'],
      trim: true,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    normalizedName: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: 'General',
    },
    aliases: {
      type: [String],
      default: [],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    collection: 'skills',
  }
);

skillSchema.pre('validate', function normalizeFields(next) {
  if (this.name) {
    const trimmed = this.name.trim();
    this.name = trimmed;
    this.normalizedName = trimmed.toLowerCase();
    this.slug = normalizeSkillSlug(this.slug || trimmed);
  }
  if (Array.isArray(this.aliases)) {
    this.aliases = [...new Set(this.aliases.map((a) => String(a).trim()).filter(Boolean))];
  }
  next();
});

const Skill = mongoose.models.Skill || mongoose.model('Skill', skillSchema);

module.exports = Skill;
module.exports.normalizeSkillSlug = normalizeSkillSlug;
