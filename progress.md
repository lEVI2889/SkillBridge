# SkillBridge — Course Module Integration Checkpoint (Phase 2: Backend Core Complete)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`  
**Integration Branch:** `integration/course-module`  
**Base Commit SHA (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54` (`58e40b8`)  
**Course Source Branch / SHA:** `origin/instructor-course-create-edit-delete-merge` (`6998b1b090e17b133259fe42bcffd1cbf978a607` / `6998b1b`)

---

## 1. Objective

Integrate Mohsina's **Core Course Management & Admin Approval Backend** cleanly into SkillBridge's existing Express server using shared authentication, shared `Skill` catalog, safe upload signing, and comprehensive automated tests while leaving frontend course UI, CareerTrack endpoints, coupons, and SSLCommerz payments for subsequent phases.

---

## 2. Work Completed in Phase 2 (Atomic Commits on `integration/course-module`)

1. **T1 — Backend Dependencies, Utilities & Error Handling:**
   - Added `express-validator` (`^7.2.1`), `cloudinary` (`^2.5.1`), and `helmet` (`^8.0.0`) to `backend/package.json` & `backend/package-lock.json` (no payment dependencies installed).
   - Ported `backend/utils/asyncHandler.js`, `backend/utils/money.js`, `backend/middleware/validate.js`, `backend/config/cloudinary.js`.
   - Updated `backend/app.js` with `helmet` (`crossOriginResourcePolicy: cross-origin`), `2mb` JSON body limit, and error handling for `CastError` (`400`), duplicate key `11000` (`409`), `ValidationError` (`400`), and explicit `err.status` HTTP errors while preserving CV Multer (`LIMIT_FILE_SIZE` / file-filter), Job Posts, and Forum error responses.
2. **T2 — Dev Admin Persona & Course Models:**
   - Added local-dev-only `Samira Tasnim (Admin)` (`640000000000000000000006`, `role: 'admin'`) to `DEV_PERSONAS` in `backend/routes/authRoutes.js` (uses existing `/api/auth/dev-login`, disabled in production).
   - Ported `backend/models/Course.js`, `backend/models/CareerTrack.js`, and `backend/models/Enrollment.js` referencing the shared `Skill` model (`backend/models/Skill.js`) and existing `User` ID convention (`req.user.id`), omitting Mohsina's placeholder `Skill.js` and `User.js`.
   - Added `publishedSnapshot`, `instructorName`, and `instructorEmail` fields to `Course.js` so approved courses retain safe access for enrolled learners during re-edits or archiving.
3. **T3 — Course Management & Admin Approval APIs + Security Fixes:**
   - Ported and adapted `backend/controllers/courseController.js`, `backend/routes/courseRoutes.js`, and `backend/routes/adminRoutes.js`, mounted at `/api/courses` and `/api/admin/courses` in `backend/app.js`.
   - Enforced `requireAuth` & `requireRole`, converted `req.user._id` -> `req.user.id`, enforced strict `403` instructor ownership checks, added `GET /api/courses/:id` preview endpoint, validated `http://`/`https://` URLs in both drafts and submissions (`thumbnailUrl`, `videoUrl`, `attachments[].url`), and implemented `publishedSnapshot` preservation for enrolled learners when editing or archiving approved courses.
4. **T4 — Upload Integration & Security:**
   - Ported and adapted `backend/controllers/uploadController.js` and `backend/routes/uploadRoutes.js` mounted at `/api/uploads` (`/cloudinary-signature`).
   - Enforced `requireAuth` + `requireRole('instructor')`, MIME type validation (`image/jpeg`, `image/png`, `image/webp`), byte size bounds (`1..MAX_FILE_SIZE`), clean `503` when Cloudinary env vars are unset, and strict omission of `CLOUDINARY_API_SECRET` from responses.
5. **T5 — Automated Tests & Documentation:**
   - Added `backend/tests/courseModels.test.js` (5 model/URL validation tests) and `backend/tests/courses.test.js` (9 integration scenarios covering all 16+ requirements + upload signature security + production dev-auth lock).
   - Updated `backend/.env.example`, `INSTRUCTIONS.md`, and `progress.md`.

---

## 3. Verification Results (Phase 2)

- **`npm --prefix backend test`:** **40/40 passed** across `node --test tests/*.test.js` (`5` suites + `5` model tests in `courseModels.test.js`):
  - Existing baseline: `cv.test.js` (**5/5**), `discussions.test.js` (**6/6**), `jobPost.test.js` (**11/11**), `skill.test.js` (**4/4**) — **26/26 passing, 0 regressions**.
  - New Phase 2 tests: `courseModels.test.js` (**5/5**) + `courses.test.js` (**9 test cases covering all 18 checks**).
- **`npm --prefix frontend run build`:** Not modified in Phase 2 (no frontend edits performed; standalone `course-app/` remains excluded per scope).

---

## 4. Known Limitations & Remaining Phases

- **Deferred Scope (by design in Phase 2):**
  - Frontend course studio, admin approvals UI, and learner catalog/player (`frontend/course-app/` not ported yet -> **Phase 3**).
  - CareerTrack CRUD & publish endpoints (`trackController.js`, `trackRoutes.js` -> **Phase 4**).
  - Coupons, Subscriptions, and SSLCommerz payments + MongoDB transaction handling (`couponController.js`, `paymentController.js` -> **Phase 5**).
  - Replacing Discussion Forum's `DEMO_COURSES` with live approved `Course` records (**Phase 6**).
- **Local Testing Dependencies:** Tests use `USE_IN_MEMORY_DB=true` (`MongoMemoryServer`) and mocked Cloudinary env vars; live Cloudinary uploads require real `CLOUDINARY_*` values in `backend/.env`.
