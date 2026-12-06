# SkillBridge — Course Module Integration Checkpoint (Phase 4: Career Tracks Integration Complete)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`  
**Integration Branch:** `integration/course-module`  
**Phase 3.1 Checkpoint SHA:** `95291681c624a52100dca58975a88f50f771a67f`  
**Phase 3 Checkpoint SHA:** `8489e8e31fadcf0de87d766050d69f31c223c9b8`  
**Phase 2.1 Checkpoint SHA:** `f3e817fabd80ef841f82ed31d8d81f12cb323330`  
**Origin Base SHA (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54`  
**Course Source Branch / SHA:** `origin/instructor-course-create-edit-delete-merge` (`6998b1b090e17b133259fe42bcffd1cbf978a607`)

---

## 1. Work Completed in Phase 3 (Atomic Commits T1–T6)

1. **T1 — Shared API Client, Auth Bar & Unified Navigation (`2dbb0c0`):**
   - Extended `frontend/src/api/client.js` with `uploadWithProgress` (`POST /api/uploads/thumbnail` via `XMLHttpRequest` + `AbortController` + `skillbridge_dev_token` Bearer header) and all Course/Admin API methods.
   - Created `frontend/src/components/LocalDevAuthBar.jsx` (`LocalDevAuthBar`, `RoleGateNotice`) reusing the shared `/api/auth/dev-login` session.
   - Updated `frontend/src/components/Navbar.jsx` (`Courses` catalog live link + role-appropriate `Course Studio` / `Approvals` / `My Learning` tabs) and `frontend/src/components/RoleSwitcherModal.jsx` (added `ShieldCheck` icon for `admin`), plus `admin`/`instructor` redirects in `frontend/src/App.jsx`.
2. **T2 — Instructor Course Studio & Server-Proxied Upload (`7d0070a`):**
   - Created `frontend/src/utils/courseValidation.js`, `frontend/src/components/courses/ThumbnailUpload.jsx` (`POST /api/uploads/thumbnail` field `thumbnail`, 5MB / JPG/PNG/WebP checks + progress bar + error states), and `frontend/src/components/courses/CourseEditorForm.jsx` (reusing shared `<SkillSelector />`, sections & lessons reordering, `video`/`text`/`attachments`, preview toggle, inline validation, safe approved-edit warning).
   - Created `frontend/src/pages/courses/InstructorCoursesPage.jsx` (`/instructor/courses`) and `InstructorCourseEditorPage.jsx` (`/instructor/courses/new`, `/instructor/courses/:id/edit`).
3. **T3 — Admin Course Approval Dashboard (`ac91eb3`):**
   - Created `frontend/src/pages/courses/AdminApprovalsPage.jsx` (`/admin/courses/approvals`) using `GET /api/admin/courses/pending` and `POST /api/admin/courses/:id/review` with inline reject reason form, duplicate submission lock, and role-gate fallback.
4. **T4 — Public Course Catalog & Detail Page (`fac4e1a`):**
   - Replaced `/courses` placeholder with `frontend/src/pages/courses/CoursesCatalogPage.jsx` (`/courses`) and `CourseDetailPage.jsx` (`/courses/:id`) using `GET /api/courses` and `GET /api/courses/:id` (search/level filter, Stitch cards, loading skeletons, empty/retry error states, preview lessons only).
5. **T5 — Learner Course Player & My Learning Hub (`eed413e`):**
   - Created `frontend/src/pages/courses/CoursePlayerPage.jsx` (`/courses/:id/learn`) and `MyLearningPage.jsx` (`/my-learning`) using `GET /api/courses/:id/content`, enforcing backend preview vs enrolled access cleanly without faking enrollment.
6. **T6 — Frontend Unit Tests, Browser E2E Verification & Docs:**
   - Added `frontend/tests/courseFrontend.test.mjs` testing `courseValidation.js` and `api.uploadCourseThumbnail` / `api.listPendingCourses` (`skillbridge_dev_token` + `403` propagation).

---

## 2. Integrated Routes & Auth Decisions

- **Routes:**
  - Public: `/courses`, `/courses/:id`
  - Learner: `/my-learning`, `/courses/:id/learn`
  - Instructor: `/instructor/courses`, `/instructor/courses/new`, `/instructor/courses/:id/edit`
  - Admin: `/admin/courses/approvals`
  - Preserved existing routes: `/`, `/recruiter/jobs`, `/cv`, `/forum`, `/forum/:threadId`.
- **Auth & API Conventions:** Uses `skillbridge_dev_token` + `/api/auth/dev-login` exclusively (no `skillbridge_token` or raw-JWT paste UI). Backend middleware (`requireAuth` / `requireRole`) remains authoritative on every mutation and protected read.

---

## 3. Work Completed in Phase 3.1 (Access Privacy & Session Isolation)

1. **`9d7aa61` — Course Serialization Privacy (`fix(course): omit instructor email from non-admin course responses`):**
   - Updated `serializeCourse()` in `backend/controllers/courseController.js` to resolve `instructor` summary before deleting both `publishedSnapshot` and top-level `instructorEmail` from every serialized response.
   - `instructor.email` is now included **only** when explicitly enabled via `{ includeEmail: true }` in admin `GET /api/admin/courses/pending`, and is completely omitted (alongside top-level `instructorEmail`) from public catalog (`GET /api/courses`), public details (`GET /api/courses/:id`), learner player (`GET /api/courses/:id/content`, including approved `publishedSnapshot`), and instructor responses.
   - Added regression test `22` in `backend/tests/courses.test.js` covering public, learner preview, live enrolled, snapshot-backed enrolled, and admin pending endpoints.
2. **`dfb405f` — Learner Session & Course Isolation (`fix(course-ui): isolate course player state across learner sessions and course changes`):**
   - Created `frontend/src/utils/coursePlayerScope.js` (`buildPlayerScopeKey`, `getScopedPlayerView`, `pickInitialLessonKey`, `fetchScopedCourseContent`).
   - Updated `frontend/src/pages/courses/CoursePlayerPage.jsx` to derive rendered course/preview/lesson state synchronously against the active `(courseId, userId, role, token)` scope, reset state and abort in-flight requests via `AbortController` on any persona/session/course switch, and ignore delayed stale responses (`CourseDetailPage.jsx` also clears stale course state and aborts on `:id` change).
   - Added unit regression coverage in `frontend/tests/coursePlayerIsolation.test.mjs`.

---

## 4. Verification Results (Phase 3.1)

- **Backend tests (`npm --prefix backend test`):** **44/44 passed** across 5 suites (`courseModels.test.js` 5, `courses.test.js` 13 blocks including test #21 upload security & #22 email privacy, `cv.test.js` 5, `discussions.test.js` 6, `jobPost.test.js` 11, `skill.test.js` 4).
- **Frontend unit tests (`node --test frontend/tests/*.test.mjs`):** **8/8 passed** across 4 suites (`courseFrontend.test.mjs` 4, `coursePlayerIsolation.test.mjs` 2, `cvSessionIsolation.test.mjs` 2).
- **Frontend production build (`npm --prefix frontend run build`):** Exited `0` (`vite build`, 1,718 modules transformed in 897ms).
- **Live Browser Verification (isolated smoke servers `:5050` / `:5175`):**
  - Verified `/courses/:id` DOM and JSON (`/api/courses`, `/api/courses/:id`, `/api/courses/:id/content`) omit `instructorEmail` and `instructor.email` completely while still displaying instructor name.
  - Verified mid-flight isolation with 1000ms `/content` latency on the scratch smoke server: switching `Arif Hasan (Learner)` -> `Nusrat Jahan (Learner)` cleared `Enrolled · Full Access` / private lesson content immediately (observed `"Loading course lessons..."` at 344ms) before landing on `Preview Mode (Not Enrolled)`.
  - Verified SPA cross-course switch (`Course A -> Course B`) cleared Course A lessons immediately during pending fetch (observed `"Loading course lessons..."` at 407ms) and rendered Course B, and verified Sign Out cleared player lessons cleanly with zero console/page errors.
- **Thumbnail Upload Status:** Live browser Cloudinary upload (`POST /api/uploads/thumbnail`) remains **unverified** in Phase 3.1 because no `backend/.env` or Cloudinary test credentials exist in this worktree (`NO_BACKEND_ENV_FILE`). Server-enforced upload checks (byte size, magic bytes, folder isolation, Bearer auth, secret omission) remain verified via automated checks (`backend/tests/courses.test.js` #21 and `frontend/tests/courseFrontend.test.mjs`).

*(Earlier Phase 3 baseline verification: 43/43 backend tests, 6/6 frontend unit tests, Stitch E2E Instructor/Admin/Public/Learner/Mobile/Regression flows on `8489e8e3`.)*

---

## 5. Work Completed in Phase 4 (Career Tracks API & Stitch UI)

1. **`b3d286e` — Career Tracks Backend API (`feat(tracks): integrate CareerTrack API with ownership, publish eligibility, and archival safety`):**
   - Ported Career Tracks endpoints to `backend/controllers/trackController.js` and `backend/routes/trackRoutes.js`, mounted at `/api/tracks` in `backend/app.js`, reusing `CareerTrack`, `Course`, `Enrollment`, `requireAuth`, `requireRole`, `req.user.id`, `resolveInstructorSummary`, and `isBdtAmount`.
   - Enforced instructor ownership on both tracks (`403` on foreign track) and bundled courses (`403` on foreign course references), non-empty unique ordered ObjectId validation (`400`), `http://`/`https://` thumbnail validation, and free (`0` BDT) vs positive two-decimal BDT pricing.
   - Kept newly created tracks and edited published tracks in `draft` (`approvedAt: null`), enforced all component courses `approved` before `POST /api/tracks/:id/publish`, excluded tracks with missing/non-approved courses from public `GET /api/tracks` while omitting `instructor.email`, `instructorEmail`, `sections`, and `publishedSnapshot`, preserved ordered course arrays, archived published or `Enrollment`-referenced tracks (`DELETE /api/tracks/:id`), hard-deleted only unused drafts, and used atomic `findOneAndUpdate` / `findOneAndDelete` status guards against concurrent requests.
   - Added `backend/tests/tracks.test.js` covering auth, ownership, invalid/foreign refs, publish eligibility, course ordering, public filtering, republication on edit, archival with enrollment history, and concurrent publish safety.
2. **`cd72263` — Stitch Career Tracks Frontend (`feat(tracks-ui): add instructor Career Tracks studio and public tracks browser`):**
   - Extended `frontend/src/api/client.js` with `listPublishedTracks`, `getMyTracks`, `createTrack`, `updateTrack`, `deleteTrack`, and `publishTrack`, and updated `ThumbnailUpload.jsx` with a configurable label.
   - Added `frontend/src/utils/trackValidation.js` (`validateTrackForm`, `addTrackCourse`, `removeTrackCourse`, `moveTrackCourse`, `getTrackPublishBlockers`, `buildInstructorScopeKey`, `getScopedTrackListState`).
   - Built `frontend/src/pages/courses/InstructorTracksPage.jsx` (`/instructor/tracks`) with ordered sequence controls (`Move Up` / `Move Down` / `Remove`), BDT/Free bundle pricing, inline publish-blocker reasons, published-edit draft warning, inline Delete/Archive confirmations, and synchronous session reset + `AbortController` cancellation on persona change/sign-out.
   - Built `frontend/src/pages/courses/CareerTracksPage.jsx` (`/tracks`) linked from `/courses` (`CoursesCatalogPage.jsx`) and `WorkspaceNavbar` (`Navbar.jsx`), displaying bundle pricing, ordered courses, and links to `/courses/:id` without exposing emails or protected lessons.
   - Added `frontend/tests/trackFrontend.test.mjs` covering validation, ordering, publish-blocker reporting, synchronous session reset, and request cancellation.
   - Polished `WorkspaceNavbar` in `frontend/src/components/Navbar.jsx` (`min-w-0` / `overflow-x-auto` / `shrink-0`) so right-side controls stay onscreen across tablet (`768px–1024px`) and desktop viewports.

---

## 6. Verification Results (Phase 4)

- **Backend tests (`npm --prefix backend test`):** **49/49 passed** across 6 suites (`courseModels.test.js` 5, `courses.test.js` 13, `cv.test.js` 5, `discussions.test.js` 6, `jobPost.test.js` 11, `skill.test.js` 4, `tracks.test.js` 5).
- **Frontend unit tests (`node --test frontend/tests/*.test.mjs`):** **12/12 passed** across 5 suites (`courseFrontend.test.mjs` 4, `coursePlayerIsolation.test.mjs` 2, `cvSessionIsolation.test.mjs` 2, `trackFrontend.test.mjs` 4).
- **Frontend production build (`npm --prefix frontend run build`):** Exited `0` (`vite build`, 1,721 modules).
- **Isolated Browser Verification (`http://localhost:5175` -> `http://localhost:5050`):**
  - **Lifecycle:** Verified signed-out instructor role gate, Farhan sign-in, draft creation with mixed Approved + Draft courses (displaying why `"Docker Deployment Draft"` blocked publish), removing draft course & reordering (`MongoDB Schema Design` -> `Node.js API Foundations`), publishing to `/tracks` (verified ordered roadmap, `BDT 2,200`, `View Course` link to `/courses/:id`, zero email in DOM & JSON), editing published track (draft return warning -> `Draft` -> hidden on `/tracks`), republishing (`BDT 1,950`), archiving via inline `Confirm Archive` (`Archived`), and session switch reset to `Arif Hasan (Learner)`.
  - **Responsive & Smoke Checks:** Verified `390x844` mobile layout (`scrollWidth === 390`, zero overflow) on `/courses`, `/tracks`, `/instructor/tracks`, plus smoke-tested `/`, `/recruiter/jobs`, `/cv`, `/forum` with zero console/page errors.
  - **Upload Environment Gap:** Live Cloudinary upload (`POST /api/uploads/thumbnail`) remains unverified in browser without `backend/.env` Cloudinary keys (`NO_BACKEND_ENV_FILE`); UI graceful error handling and server-side enforcement remain covered in `courses.test.js` #21 and `courseFrontend.test.mjs`.

---

## 7. Remaining Work & Next Phases

- **Phase 5:** Integrate Coupons (`Coupon`, `CouponUsage`, `CouponUserLimit`), `Subscription`, SSLCommerz checkout/callbacks + replica-set transaction support, and real `GET /api/payments/enrollments` wiring in `/my-learning`.
- **Phase 6:** Replace Discussion Forum's `DEMO_COURSES` with live approved `Course` records from MongoDB.
- **Manual Follow-up:** Configure local Cloudinary credentials in `backend/.env` before browser-testing live thumbnail uploads.
