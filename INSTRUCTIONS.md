# INSTRUCTIONS.md — Recruiter Job Post Creation by Abu Musa Rohan (Member-2)

> This file is written by the author of this branch for the AI orchestrator and teammates.
> Do NOT deviate from the patterns described here when building dependent features.

---

## 1. What This Branch Implements

**Module:** M1
**Member:** Member-2 — Abu Musa Rohan
**Feature:** Recruiter Job Post Creation
**Branch:** `feature/m1-m2-job-posts` (branched from `shared/skills-schema`)

Implements the Express API and React + TailwindCSS recruiter UI for creating, listing, editing, closing, reopening, and deleting job posts with BDT salary ranges, deadlines, job types, locations, and separate required and nice-to-have skills referenced by `ObjectId` from the shared `Skill` model (`backend/models/Skill.js`).

---

## 2. Files Created / Modified

```
backend/
  app.js                        ← Express app wiring (/api/health, /api/auth, /api/skills, /api/jobs)
  server.js                     ← HTTP server startup, DB connection, dev in-memory auto-seed
  package.json                  ← Added express, cors, jsonwebtoken, dev/start scripts
  .env.example                  ← Documented PORT, NODE_ENV, CLIENT_ORIGIN, JWT_SECRET, ENABLE_DEV_AUTH
  models/
    Skill.js                    ← Unchanged from shared/skills-schema (single shared Skill model)
    JobPost.js                  ← JobPost Mongoose model (collection: 'jobposts')
  middleware/
    auth.js                     ← requireAuth, requireRole, getJwtSecret, isDevAuthEnabled
  controllers/
    jobPostController.js        ← Validation, ownership checks, and CRUD/close/reopen handlers
  routes/
    authRoutes.js               ← Local-only dev auth (/api/auth/dev-personas, /api/auth/dev-login)
    skillRoutes.js              ← Public skill catalog listing/search (/api/skills)
    jobPostRoutes.js            ← Recruiter management + public read routes (/api/jobs)
  tests/
    jobPost.test.js             ← Integration tests for auth, role, ownership, validation, and lifecycle
frontend/
  package.json                  ← React 19, react-router-dom, TailwindCSS v4, Vite 6
  .env.example                  ← Documents VITE_API_BASE_URL
  vite.config.js                ← Vite + TailwindCSS plugin + /api proxy to localhost:5000
  index.html                    ← Root HTML document
  src/
    index.css                   ← TailwindCSS entrypoint
    main.jsx                    ← React root mount
    App.jsx                     ← Router (/recruiter/jobs)
    api/
      client.js                 ← Fetch wrapper attaching Bearer JWT and auth storage helpers
    components/
      SkillSelector.jsx         ← Searchable multi-select skill picker using shared /api/skills
      JobPostForm.jsx           ← Create/edit job post form with inline server validation feedback
    pages/
      RecruiterJobsPage.jsx     ← Recruiter dashboard for listing, filtering, creating, editing, closing, reopening, and deleting job posts
```

---

## 3. Mongoose Models

```js
// JobPost  (backend/models/JobPost.js)
// MongoDB collection: 'jobposts'
{
  recruiter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  recruiterName: { type: String, trim: true, default: '' },
  title: { type: String, required: true, trim: true, maxlength: 150 },
  description: { type: String, required: true, trim: true, maxlength: 5000 },
  salaryMin: { type: Number, required: true, min: 0 },
  salaryMax: { type: Number, required: true, min: 0 }, // validated >= salaryMin
  currency: { type: String, default: 'BDT', immutable: true },
  location: { type: String, required: true, trim: true, maxlength: 150 },
  jobType: { type: String, required: true, enum: ['full-time', 'part-time', 'internship', 'contract', 'remote'] },
  deadline: { type: Date, required: true },
  requiredSkills: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }],
  niceToHaveSkills: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Skill' }],
  status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
  source: { type: String, enum: ['recruiter', 'adzuna'], default: 'recruiter' },
  closedAt: { type: Date, default: null },
  createdAt: Date,
  updatedAt: Date,
}
```

- References `Skill` from `backend/models/Skill.js` by `ObjectId` (does not redefine `Skill`).

---

## 4. API Endpoints (Local Contracts)

| Method | Path | Auth Required | Body / Params | Returns |
|--------|------|--------------|---------------|---------|
| GET | `/api/health` | No | — | `{ ok, service, devAuthEnabled }` |
| GET | `/api/skills` | No | `?q=&category=` | `{ skills: [{ _id, name, slug, category, aliases, description }] }` |
| GET | `/api/jobs` | No | `?status=open\|closed` | `{ jobs: [JobPost (populated skills)] }` |
| GET | `/api/jobs/:id` | No | `:id` | `{ job: JobPost (populated skills) }` |
| GET | `/api/jobs/mine` | Yes (`recruiter`) | — | `{ jobs: [JobPost (populated skills)] }` |
| POST | `/api/jobs` | Yes (`recruiter`) | `{ title, description, salaryMin, salaryMax, location, jobType, deadline, requiredSkills, niceToHaveSkills? }` | `201 { job }` |
| PATCH | `/api/jobs/:id` | Yes (`recruiter` + owner) | Partial update of job fields | `200 { job }` |
| PATCH | `/api/jobs/:id/close` | Yes (`recruiter` + owner) | — | `200 { job }` |
| PATCH | `/api/jobs/:id/reopen` | Yes (`recruiter` + owner) | `{ deadline? }` (required if existing deadline passed) | `200 { job }` |
| DELETE | `/api/jobs/:id` | Yes (`recruiter` + owner) | — | `200 { message, id }` |
| GET | `/api/auth/dev-personas` | Dev only (404 in prod) | — | `{ personas }` |
| POST | `/api/auth/dev-login` | Dev only (404 in prod) | `{ personaId }` | `{ token, user }` |

### Validation Rules
- **Salary (`salaryMin`, `salaryMax`):** Accepts only finite non-negative numbers or non-blank numeric strings (including `0`). Rejects `null`, booleans, blank strings, arrays, objects, `NaN`, and `Infinity`. Enforces `salaryMax >= salaryMin` on both create and single-bound partial `PATCH` updates.
- **Skill overlap:** `requiredSkills` takes precedence over `niceToHaveSkills`. On both create and partial `PATCH` updates (including when `requiredSkills` is omitted), any skill present in the effective `requiredSkills` list is stripped from `niceToHaveSkills`.

---

## 5. Auth & Role Conventions

- **Token transport:** `Authorization: Bearer <token>` header.
- **`req.user` shape:** `{ id: string, role: string, name: string, email: string }` populated by `requireAuth` in `backend/middleware/auth.js`.
- **Roles enforced:** Management routes (`/api/jobs/mine`, `POST /api/jobs`, `PATCH /api/jobs/:id`, `PATCH /api/jobs/:id/close`, `PATCH /api/jobs/:id/reopen`, `DELETE /api/jobs/:id`) require `requireAuth` + `requireRole('recruiter')`. Single-post mutations also enforce ownership (`String(job.recruiter) === String(req.user.id)`).
- **Local-only dev auth:** `/api/auth/dev-personas` and `/api/auth/dev-login` are disabled (`404`) when `NODE_ENV === 'production'` or when `ENABLE_DEV_AUTH` is not `'true'` (except `NODE_ENV === 'test'`).
- **Team Auth Integration Point:** Replace/remove `backend/routes/authRoutes.js` when the shared User/Auth module is merged; ensure the shared `requireAuth` middleware signs/verifies `JWT_SECRET` and populates `req.user` with `{ id, role, name, email }`.

---

## 6. Naming & Environment Conventions

- **Files:** camelCase for backend JS (`jobPostController.js`, `jobPostRoutes.js`), PascalCase for Mongoose models (`JobPost.js`, `Skill.js`) and React components (`RecruiterJobsPage.jsx`, `JobPostForm.jsx`, `SkillSelector.jsx`).
- **MongoDB collections:** `skills`, `jobposts`.
- **Environment variables:**
  - Backend (`backend/.env.example`): `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `MONGODB_URI`, `USE_IN_MEMORY_DB`, `JWT_SECRET`, `ENABLE_DEV_AUTH`.
  - Frontend (`frontend/.env.example`): `VITE_API_BASE_URL`.

---

## 7. What Downstream Features Can Reuse

- **M2·M2 (Adzuna Job Import & Auto-Tagging):**
  - Import `JobPost` from `backend/models/JobPost.js` and `Skill` from `backend/models/Skill.js`.
  - Set `source: 'adzuna'` on imported job documents (and extend `JobPost` with Adzuna external ID / URL fields if needed).
  - Use `Skill.aliases` and `Skill.slug` for auto-tagging imported descriptions.
- **M3A·M2 (Job–Skill Match % & Job Browser):**
  - Call `GET /api/jobs` (returns open jobs with populated `requiredSkills` and `niceToHaveSkills`) and `GET /api/jobs/:id`.
  - Match learner CV skills against `job.requiredSkills` and `job.niceToHaveSkills` by `Skill._id`.

---

## 8. Known Limitations / Integration TODOs

- **Shared Authentication:** Uses local-only dev persona sign-in (`/api/auth/dev-login`). Must be connected to the team's real User registration/login system before production deployment.
- **User Model Reference:** `JobPost.recruiter` has `ref: 'User'`, but no `User` model is defined on this branch yet.
- **Local MongoDB Binary:** If `mongod` is not installed locally, `USE_IN_MEMORY_DB=true` provides an isolated ephemeral database for local testing; connect `MONGODB_URI` to a persistent MongoDB / Atlas instance for shared team persistence.
