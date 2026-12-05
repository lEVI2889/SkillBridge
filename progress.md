# SkillBridge — Course Module Integration Checkpoint (Phase 2.1: Backend Hardening)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`  
**Integration Branch:** `integration/course-module`  
**Phase 2 Baseline SHA:** `50a14015488a01acd8f602865cef10e19ba6158d`  
**Origin Base SHA (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54`  
**Course Source Branch / SHA:** `origin/instructor-course-create-edit-delete-merge` (`6998b1b090e17b133259fe42bcffd1cbf978a607`)

---

## 1. Phase 2.1 Hardening Work Completed

1. **Upload Enforcement & Honest Signature Architecture (`27f3744`):**
   - Added reliable server-enforced endpoint `POST /api/uploads/thumbnail` (`backend/routes/uploadRoutes.js`, `backend/controllers/uploadController.js`) using Multer `memoryStorage()` with:
     - Authenticated instructor guard (`requireAuth` + `requireRole('instructor')`).
     - Actual byte-size enforcement (`limits: { fileSize: MAX_THUMBNAIL_SIZE_BYTES }`, default `5242880` bytes / 5 MB, rejecting larger files with HTTP `400`).
     - MIME filter + binary magic-byte header verification (`detectImageFormatFromBuffer`: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF....WEBP`) preventing disguised HTML/SVG payloads.
     - Instructor-scoped Cloudinary streaming (`skillbridge/course-thumbnails/<userId>`) via `config/cloudinary.js` with zero API keys/secrets exposed in the response.
   - Updated `GET /api/uploads/cloudinary-signature` to support optional dashboard `CLOUDINARY_UPLOAD_PRESET` binding and transparently report `sizeEnforcedServerSide: false`, `sizeEnforcedByPreset: Boolean(uploadPreset)`, and `recommendedUploadEndpoint: '/api/uploads/thumbnail'`.
2. **Nested Payload Validation, Payload Error Handling & Atomic Admin Review (`69712f9`):**
   - Added `validateSectionsStructure(sections)` in `backend/controllers/courseController.js` rejecting `null` sections, `null` lessons, malformed attachment objects, nested arrays, and invalid field types with HTTP `400` instead of `500` TypeErrors.
   - Added explicit `entity.too.large` (`413`) and `entity.parse.failed` (`400`) JSON error handlers in `backend/app.js`.
   - Hardened `courseController.review` with atomic `Course.findOneAndUpdate({ _id, status: 'pending' }, ...)` so concurrent/repeated approve or reject attempts return clean `409 Conflict` instead of overwriting reviewed decisions.
3. **Hardening Regression & Edge-Case Tests (`8599317`):**
   - Expanded `backend/tests/courses.test.js` with suites `19`, `20`, and `21` covering all input edge cases, oversized/malformed JSON payloads, invalid ObjectIds, `Enrollment` duplicate E11000 rejection, concurrent & repeated admin reviews, multi-revision `publishedSnapshot` preservation + archive access, spoofed magic-byte upload rejection, actual `>5MB` upload rejection, folder scoping, and secret protection.

---

## 2. Verification Results

- **`npm --prefix backend test`:** **43/43 passed** across `node --test tests/*.test.js` (`5` suites + `5` model tests in `courseModels.test.js`):
  - Existing team regression suites: `cv.test.js` (**5/5**), `discussions.test.js` (**6/6**), `jobPost.test.js` (**11/11**), `skill.test.js` (**4/4**) — **26/26 passing**.
  - Phase 2 course tests: `courseModels.test.js` (**5/5**) + `courses.test.js` original tests (**9/9**) — **14/14 passing**.
  - Phase 2.1 new hardening suites: `courses.test.js` tests `19`, `20`, `21` — **3/3 passing**.
- **Frontend application:** Untouched per Phase 2.1 restrictions.

---

## 3. Remaining Upload Limitations & Open Items

- **Direct Browser-to-Cloudinary Signature Limitation:** Cloudinary's signed `/image/upload` parameters (`timestamp`, `folder`, `allowed_formats`) do **not** enforce per-request max file bytes on Cloudinary's servers without binding a dashboard-configured Upload Preset (`CLOUDINARY_UPLOAD_PRESET`). Because the frontend `course-app` has not been ported yet, `Phase 3` must either route thumbnail uploads through `POST /api/uploads/thumbnail` (recommended for strict server enforcement) or mandate `CLOUDINARY_UPLOAD_PRESET` for direct uploads.
- **Deferred Scope:** Frontend course studio/admin/catalog UI (**Phase 3**), CareerTrack CRUD/publish endpoints (**Phase 4**), Coupons/Subscriptions/SSLCommerz payments + replica-set transactions (**Phase 5**), and replacing Forum `DEMO_COURSES` (**Phase 6**).
