# INSTRUCTIONS.md — Shared Skills Schema by Abu Musa Rohan (Member-2)

> This file is written by the author of this branch for the AI orchestrator and teammates.
> Do NOT deviate from the patterns described here when building dependent features.

---

## 1. What This Branch Implements

**Module:** Pre-Module Prerequisite
**Member:** Member-2 — Abu Musa Rohan
**Feature:** Shared `Skill` Mongoose Model & Repeatable Seed
**Branch:** `shared/skills-schema`

Defines the single shared Mongoose `Skill` model at `backend/models/Skill.js` and provides an idempotent seed script (`backend/scripts/seedSkills.js`) that populates a starting catalog of 24 technical and career skills without duplicating records or removing existing skills.

---

## 2. Files Created / Modified

- `backend/package.json` — Backend dependencies (`mongoose`, `dotenv`) and scripts (`seed:skills`, `test`).
- `backend/.env.example` — Documents `MONGODB_URI` and local-only `USE_IN_MEMORY_DB` environment variables.
- `backend/config/db.js` — MongoDB connection helper (`connectDB`, `disconnectDB`) with local in-memory fallback when `USE_IN_MEMORY_DB=true`.
- `backend/models/Skill.js` — Single shared Mongoose `Skill` model and `normalizeSkillSlug` helper.
- `backend/scripts/seedSkills.js` — Idempotent skill catalog seed script (`npm run seed:skills`).
- `backend/tests/skill.test.js` — Verification tests for seed idempotency, uniqueness, and slug generation.
- `.gitignore` — Ignores `node_modules/`, `.env`, build outputs, and local non-project files.

---

## 3. Mongoose Models

```js
// Skill  (backend/models/Skill.js)
// MongoDB collection: 'skills'
{
  name: { type: String, required: true, trim: true, maxlength: 80 },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  normalizedName: { type: String, required: true, unique: true, lowercase: true, trim: true },
  category: { type: String, required: true, trim: true, default: 'General' },
  aliases: { type: [String], default: [] },
  description: { type: String, trim: true, default: '', maxlength: 500 },
  createdAt: Date, // via timestamps: true
  updatedAt: Date, // via timestamps: true
}
```

### Uniqueness & Normalization Rules
- A `pre('validate')` hook trims `name`, sets `normalizedName = name.trim().toLowerCase()`, and sets `slug` via `normalizeSkillSlug(slug || name)`.
- Both `slug` and `normalizedName` have unique indexes (`unique: true`), preventing case-insensitive duplicates (e.g., `"React"` and `"react"` collide on `normalizedName`).
- `normalizeSkillSlug` preserves `+` as `-plus` (`C++` -> `c-plus-plus`) and `#` as `-sharp` (`C#` -> `c-sharp`).

### Export Path
```js
const Skill = require('../models/Skill'); // from backend/models/Skill.js
```

---

## 4. Seed Command

From `backend/`:
```bash
npm run seed:skills
```
Or with an isolated local in-memory database (when no `mongod` is running locally):
```bash
USE_IN_MEMORY_DB=true npm run seed:skills
```

### Idempotency Behavior
- Uses `Skill.updateOne({ $or: [{ normalizedName }, { slug }] }, { $setOnInsert: ... }, { upsert: true })` for each item in `STARTING_SKILLS`.
- Safe to run multiple times: never duplicates skills, never overwrites existing fields, and never deletes custom skills added by users or other features.

---

## 5. How Downstream Features Reference `Skill`

All downstream features (Job Posts, CV Upload, Course Creation, Forum, Adzuna Auto-Tagging, Job–Skill Match %, Skill Gap Analysis) MUST import `Skill` from `backend/models/Skill.js` and reference skills by `ObjectId`:

```js
requiredSkills: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }]
```

Do NOT redefine a `Skill` model in another file.

---

## 6. Naming & Environment Conventions

- **Collection name:** `skills`
- **Environment variables:**
  - `MONGODB_URI` — MongoDB connection URI (required in production)
  - `USE_IN_MEMORY_DB` — Optional local dev/test flag (`true` / `false`)
