# SkillBridge — Module 1 Progress Checkpoint

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-01  
**Current Branch:** `feature/m1-m2-job-posts`

---

## 1. Verified Git Branch Tips

| Branch | Base / Previous Commit | Latest Scope |
|--------|------------------------|--------------|
| `shared/skills-schema` | `9d3dde15756327c8f28f71f2ed6200c36d8ac471` (`9d3dde1`, untouched) | Pre-Module Prerequisite: shared Mongoose `Skill` model (`backend/models/Skill.js`), idempotent seed (`backend/scripts/seedSkills.js`), unit tests (`backend/tests/skill.test.js`), and Phase 1 `INSTRUCTIONS.md`. |
| `feature/m1-m2-job-posts` | `201fe9727e5b375f81f0cd19c5d5fd8a72453548` (`201fe97`) | Module 1 (Member-2): `JobPost` model, Express API, React + TailwindCSS recruiter UI, validation fixes (strict salary parsing + partial PATCH skill-overlap precedence), regression tests, `INSTRUCTIONS.md`, and `progress.md`. |

No GitHub remote is configured and no branches have been pushed.

---

## 2. Validation Fixes Applied Since `201fe97`

1. **Strict Salary Input Validation (`backend/controllers/jobPostController.js`):**
   - Added `parseStrictNonNegativeNumber(raw)` before numeric coercion so `null`, booleans (`true`/`false`), blank strings (`""`, `"   "`), arrays, objects, `NaN`, and `Infinity` are rejected with HTTP `400`.
   - Preserved valid `0` (e.g., unpaid internships), valid numeric strings/numbers, and cross-field `salaryMax >= salaryMin` checks when a `PATCH` updates only one salary bound.
2. **Partial `PATCH` Skill-List Overlap (`backend/controllers/jobPostController.js`):**
   - In `updateJob`, `niceToHaveSkills` is now filtered against the effective `job.requiredSkills` set after `Object.assign(job, sanitized)`, ensuring `requiredSkills` takes precedence even on partial `PATCH` requests that omit `requiredSkills`.

---

## 3. How the Running In-Memory Server Gets Its Skills

Verified from `backend/config/db.js` and `backend/server.js`:

1. `connectDB()` in `backend/config/db.js` starts an isolated `MongoMemoryServer` instance whenever `USE_IN_MEMORY_DB === 'true'` (or `MONGODB_URI` is unset) and `NODE_ENV !== 'production'`.
2. In `backend/server.js`, `startServer()` calls `await connectDB()`, and when `process.env.USE_IN_MEMORY_DB === 'true' && process.env.NODE_ENV !== 'production'`, it automatically runs `await seedSkills()` (`backend/scripts/seedSkills.js`), populating the 24 starting skills before `app.listen(PORT)`.
3. With a persistent `MONGODB_URI` (`USE_IN_MEMORY_DB !== 'true'`), `server.js` does not auto-seed; run `npm --prefix backend run seed:skills` manually.

---

## 4. Verification Results

- **Backend test suite (run in this round):** `npm --prefix backend test` passed **15/15** tests across 2 suites:
  - `backend/tests/jobPost.test.js`: **11/11** passed (including new regression tests for `null`/boolean/blank-string/array/object salary rejection, valid `0` salary, single-bound `PATCH` salary ordering, and `niceToHaveSkills`-only `PATCH` overlap with existing `requiredSkills`).
  - `backend/tests/skill.test.js`: **4/4** passed (initial seed, second-run idempotency, custom skill preservation, case-insensitive uniqueness, `C++`/`C#` slug generation).
- **Seed script (previously run on `9d3dde1`):** `USE_IN_MEMORY_DB=true npm --prefix backend run seed:skills` exited `0` (`inserted=24, alreadyPresent=0, totalInDB=24`).
- **Frontend production build (previously run on `201fe97`):** `npm --prefix frontend run build` exited `0` (`vite build`, 45 modules transformed).
- **Browser E2E flow (previously run on `201fe97`):** Verified on `http://localhost:5173/recruiter/jobs` (dev sign-in, invalid salary `400`, create with seeded skills, edit, close, reopen, delete).

---

## 5. What Remains Unverified / Open for Integration

1. **Persistent MongoDB (Open):** `mongod` / `mongosh` are not installed locally; persistent MongoDB / Atlas (`MONGODB_URI`) behavior remains unverified.
2. **Team Auth & `User` Model Integration (Open):** Currently uses local-only `/api/auth/dev-login` (disabled in production). Needs connection to the team's shared `User` model and auth middleware.
3. **Linting:** No ESLint configuration or `lint` script is configured.
4. **Frontend / Browser re-run after validation patch:** Only the backend test suite was re-run after the controller fix (frontend files were unchanged).

---

## 6. Next Checkpoint

1. Create the team GitHub repository, add `origin`, and push `shared/skills-schema` and `feature/m1-m2-job-posts`.
2. Verify against persistent MongoDB / Atlas (`MONGODB_URI`) and wire in shared team auth.
3. Unblock Member-2 Module 2 (`feature/m2-m2-adzuna-import`) and teammates' Module 1 branches.
