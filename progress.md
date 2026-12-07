# SkillBridge — Course Module Integration Checkpoint (Phase 6: Forum Live Courses & Payment Expiry Complete)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`  
**Integration Branch:** `integration/course-module`  
**Phase 5 Checkpoint SHA:** `137e6e3f872d02c94ea80e94e121cac2925eea93`  
**Phase 4 Checkpoint SHA:** `2819f7e23e8040afb403a4b3fd672633ffca3bae`  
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

## 7. Work Completed in Phase 5 (Checkout, Coupons, Subscriptions & Replica-Set Fulfillment)

1. **`c2a493c` — Track Publication Race Closure (`fix(tracks): condition publish on validated track revision and course order`):**
   - Conditioned `CareerTrack.findOneAndUpdate` in `backend/controllers/trackController.js` on the exact validated `status`, `updatedAt`, `__v`, and ordered `courses[]` array so concurrent edits between validation and commit return `409 Conflict` instead of publishing mutated drafts.
   - Added deterministic race regression test `6` in `backend/tests/tracks.test.js`.
2. **`21e2a71` — Backend Payments, Coupons, Subscriptions & Replica-Set Transactions (`feat(payments): integrate SSLCommerz checkout, scoped coupons, subscriptions, and replica-set transactions`):**
   - Switched in-memory MongoDB (`backend/config/db.js`) to `MongoMemoryReplSet` (`count: 1`) so all transactions run on real replica-set sessions; enabled `express.urlencoded` in `backend/app.js` for SSLCommerz form callbacks and exposed operational `502`/`503` gateway errors cleanly.
   - Added models `User`, `Coupon`, `CouponUsage`, `CouponUserLimit`, `Subscription`, and checkout-snapshot `Payment` (`bundleCourses`, `bundleCourseSnapshots`, `unitPrice`), plus `backend/services/sslcommerzGateway.js` locked to sandbox mode (`SSL_COMMERZ_IS_LIVE=true` rejected with `503`).
   - Added `backend/controllers/couponController.js` & `couponRoutes.js`, and `backend/controllers/paymentController.js` & `paymentRoutes.js` covering server-side BDT pricing, free/paid courses, free/paid bundles (immutable `bundleCourses` snapshots), cumulative 30-day Premium subscriptions, explicit reactivation of `cancelled`/`refunded` enrollments, idempotent gateway verification + failure/cancellation reconciliation + expiry cleanup, minimal `GET /api/payments/mine` payloads, and ownership-protected PDFKit receipts (`GET /api/payments/:id/receipt`).
   - Added `backend/tests/payments.test.js` covering replica-set transactions, gateway mocks, mismatch rejection, duplicate callbacks, bundle post-checkout edits, expiry release, coupon limits, receipts, and preserved access for archived/pending courses.
3. **`ed5b178` — Stitch Checkout, Coupons, Payments & My Learning UI (`feat(payments-ui): add checkout, coupon management, payment receipts, and live enrollments`):**
   - Built `/checkout` (`CheckoutPage.jsx`), `/payment/:status` (`PaymentResultPage.jsx`), `/payments` (`PaymentsPage.jsx`), `/instructor/coupons` (`InstructorCouponsPage.jsx`), wired live `/my-learning` (`MyLearningPage.jsx` -> `/api/payments/enrollments`), and added checkout entry points from `/courses`, `/courses/:id`, `/tracks`, and `/courses/:id/learn`.
   - Applied synchronous session scope isolation (`paymentSessionScope.js`) and `AbortController` cleanup across account-specific payment, receipt, enrollment, and coupon views; added `frontend/tests/paymentFrontend.test.mjs`.

---

## 8. Verification Results (Phase 5)

- **Backend tests (`npm --prefix backend test`):** **56/56 passed** across 7 suites (`courseModels.test.js` 5, `courses.test.js` 13, `cv.test.js` 5, `discussions.test.js` 6, `jobPost.test.js` 11, `payments.test.js` 6 with mocked gateway + `MongoMemoryReplSet`, `skill.test.js` 4, `tracks.test.js` 6).
- **Frontend unit tests (`node --test frontend/tests/*.test.mjs`):** **14/14 passed** across 6 suites (`courseFrontend.test.mjs` 4, `coursePlayerIsolation.test.mjs` 2, `cvSessionIsolation.test.mjs` 2, `paymentFrontend.test.mjs` 2, `trackFrontend.test.mjs` 4).
- **Frontend production build (`npm --prefix frontend run build`):** Exited `0` (`vite build`, 1,726 modules).
- **Isolated Browser Verification (`http://localhost:5175` -> `http://localhost:5050` using scratch mock SSLCommerz redirect loop):**
  - Verified `960x800` tablet header layout (theme toggle & Dev Auth completely onscreen, `960px` width, zero document overflow) and instructor coupon creation (`BUNDLE300`).
  - Verified track checkout with `BUNDLE300` (`BDT 1,200.00`) -> mocked sandbox redirect -> `/payment/success` status page -> `/my-learning` showing all 3 enrollments (including `"Archived Legacy Node Systems"` badged `"Archived · Access Preserved"` and verified playable at `/courses/:id/learn`).
  - Verified Premium checkout (`BDT 499.00`), active membership badge, `/payments` history & HTTP 200 PDF receipt download, synchronous session clearing on switch to `Nusrat Jahan`, `/payment/cancelled`, `390x844` mobile layout (`390px` width, zero overflow), smoke checks on `/`, `/courses`, `/recruiter/jobs`, `/cv`, `/forum`, and 0 console/page errors.
  - **Environment Note:** Real SSLCommerz sandbox credentials and live Cloudinary keys were absent from the local environment (`NO_SANDBOX_ENV_VARS`, no `backend/.env`), so live external SSLCommerz sandbox and live Cloudinary upload were not executed against third-party servers.

---

## 9. Work Completed in Phase 6 (Payment Expiry Reconciliation & Forum Live Courses)

1. **`f32ab7a` — Payment Expiry Gateway Reconciliation (`fix(payments): reconcile expired gateway checkouts before releasing reservations`):**
   - Added `gatewaySessionInitialized` to `backend/models/Payment.js` and updated `reconcileExpiredPendingPayments()` / `expirePendingPayments()` in `backend/controllers/paymentController.js`.
   - Expired checkouts with initialized gateway sessions are reconciled against the gateway first: confirmed `VALID` transactions fulfill idempotently (`usageCount +1`), verified `FAILED`/`CANCELLED`/`EXPIRED` transactions release reserved coupons cleanly, unresolved/unavailable gateway responses preserve the pending payment and coupon reservation for retry, and locally recorded checkouts with `gatewaySessionInitialized: false` release reservations immediately without querying the gateway.
   - Switched `paymentRoutes.js` rate-limiter limits to runtime evaluation for `NODE_ENV=test` compatibility and added test `7` in `backend/tests/payments.test.js`.
2. **`50aea68` — Forum Live Course Catalog Integration (`feat(forum): wire course discussions to live approved courses with historical fallback`):**
   - Updated `backend/modules/discussions/adapters/external.adapter.js` (`getCoursesList`, `getApprovedCourseById`, `getForumCoursesLookup`, `resolveThreadCourseSummary`) to return minimal summary fields strictly from `approved` MongoDB `Course` documents (`coursesAreDemo: false`), while keeping historical demo threads and threads linked to archived/pending/removed courses readable with unavailable markers.
   - Updated `backend/modules/discussions/controllers/thread.controller.js` (`getMeta`, `listThreads`, `createThread`, `getThreadDetail`, `updateThread`): rejects non-approved/demo course IDs on thread creation or explicit `courseId` reassignment, while letting authors edit unrelated fields (`title`, `body`, `skillTags`) on historical/unavailable threads without replacing their linked course.
   - Updated `frontend/src/utils/forumCourseHelpers.js`, `ThreadCard.jsx`, `ThreadFormModal.jsx`, and `ForumPage.jsx`: distinguishes catalog load errors (`Retry Catalog`) from healthy empty catalogs (`No published courses yet`), links available courses directly to `/courses/:id`, displays non-linkable unavailable badges on historical/demo courses, and adds unit tests in `frontend/tests/forumCourseFrontend.test.mjs`.

---

## 10. Verification Results (Phase 6)

- **Backend tests (`npm --prefix backend test`):** **58/58 passed** across 7 suites (`courseModels.test.js` 5, `courses.test.js` 13, `cv.test.js` 5, `discussions.test.js` 7, `jobPost.test.js` 11, `payments.test.js` 7 with mocked gateway + `MongoMemoryReplSet`, `skill.test.js` 4, `tracks.test.js` 6).
- **Frontend unit tests (`node --test frontend/tests/*.test.mjs`):** **17/17 passed** across 7 suites (`courseFrontend.test.mjs` 4, `coursePlayerIsolation.test.mjs` 2, `cvSessionIsolation.test.mjs` 2, `forumCourseFrontend.test.mjs` 3, `paymentFrontend.test.mjs` 2, `trackFrontend.test.mjs` 4).
- **Frontend production build (`npm --prefix frontend run build`):** Exited `0` (`vite build`, 1,727 modules).
- **Isolated Browser Verification (`http://localhost:5175` -> `http://localhost:5050`):**
  - Confirmed `/forum` renders without the old Demo placeholder notice, displays `(Unavailable: archived)` on a historical archived-course thread and `(Legacy Demo)` on seeded demo thread `660000000000000000001001`, lists strictly `approved` courses (`Fullstack Node.js Systems`, `React TypeScript Mastery`) while excluding `draft` and `archived` courses in `"New Thread"` & `"Filter by course"`, creates a live course thread linking to `/courses/:id`, edits the archived-course thread title (`PATCH` HTTP 200) without replacing `courseId`, and passes `960x800` tablet header checks (`width: 960`, theme toggle right `936 <= 960`) and `390x844` mobile responsiveness with `0` console/page errors.

---

## 11. Work Completed in Phase 6.1 (Ambiguous Gateway Initialization Hardening — `d155c24`)

- **Persisted Pre-Gateway Initialization Attempt (`backend/models/Payment.js`, `backend/controllers/paymentController.js`):**
  - Added `gatewayInitState` (`enum: ['local_only', 'init_attempted', 'initialized', 'unknown']`, schema default `'unknown'`) and `gatewayInitAttemptedAt` to `Payment`.
  - New pending checkouts start as `'local_only'` (`gatewaySessionInitialized: false`) and atomically persist `gatewayInitState: 'init_attempted'` + `gatewayInitAttemptedAt` **before** calling `getGatewayAdapter().initSession(payload)`.
  - Pre-gateway failures (e.g. missing gateway configuration or failure to mark `init_attempted`) release coupon reservations immediately without gateway contact.
  - Ambiguous outcomes after `'init_attempted'` (such as an `initSession` timeout or a DB failure to record `gatewayInitState: 'initialized'` / `gatewaySessionInitialized: true`) leave `Payment` in `status: 'pending'` (`gatewayInitState: 'init_attempted'`) and preserve the coupon reservation (`Coupon`, `CouponUserLimit`, `CouponUsage`) until reconciled.
- **Conservative Reconciliation (`reconcileExpiredPendingPayments`):**
  - Uses `isKnownLocalOnlyPayment()` so only checkouts proven local (`gatewayInitState === 'local_only'`, `!gatewayInitAttemptedAt`, `gatewaySessionInitialized !== true`) skip `reconcileWithGateway()`.
  - Older pending records lacking `gatewayInitState` or marked `'unknown'` are treated conservatively and queried via `reconcileWithGateway()` before releasing reservations: verified `VALID` payments fulfill idempotently, verified `FAILED`/`CANCELLED`/`EXPIRED` payments release reservations cleanly, and inconclusive/unreachable lookups remain `'pending'` for retry.
- **Regression Coverage (`backend/tests/payments.test.js`):**
  - Expanded test `7C` for explicit `'local_only'` unattempted checkouts and added test `8` covering pre-gateway config failure (`503`), initialization timeout (`502`) + inconclusive `PENDING` lookup + later verified `VALID` recovery, post-gateway DB write failure (`502`) + later `FAILED` release, and conservative reconciliation of legacy pending records lacking `gatewayInitState`.
- **Verification Results:**
  - `npm --prefix backend test`: **59/59 passed** across 7 suites (`courseModels.test.js` 5, `courses.test.js` 13, `cv.test.js` 5, `discussions.test.js` 7, `jobPost.test.js` 11, `payments.test.js` 8 with mocked gateway + `MongoMemoryReplSet`, `skill.test.js` 4, `tracks.test.js` 6).
  - `node --test frontend/tests/*.test.mjs`: **17/17 passed** across 7 suites (`courseFrontend.test.mjs` 4, `coursePlayerIsolation.test.mjs` 2, `cvSessionIsolation.test.mjs` 2, `forumCourseFrontend.test.mjs` 3, `paymentFrontend.test.mjs` 2, `trackFrontend.test.mjs` 4).
  - `npm --prefix frontend run build`: exited `0` (`vite build`, 1,727 modules).

---

## 12. Work Completed in Phase 6.2 (Local-Only Expiry vs Initialization Race Fix — `8275c28`)

- **Guarded Atomic Update (`backend/controllers/paymentController.js`):**
  - Defined `LOCAL_ONLY_PAYMENT_FILTER` (`{ gatewayInitState: 'local_only', gatewayInitAttemptedAt: null, gatewaySessionInitialized: { $ne: true } }`) and extended `updateFailure(payment, gatewayResponse, status, extraFilter)` so local-only expiry and pre-gateway cleanup pass `LOCAL_ONLY_PAYMENT_FILTER` directly into `Payment.findOneAndUpdate(...)` alongside `_id` and `status: 'pending'`.
  - Coupon release via `releaseCoupon(updated, session, false)` executes in the same MongoDB transaction **only** when that guarded update matches and returns the updated document. Verified gateway outcomes and conservative legacy-record reconciliation continue to operate cleanly, while `checkout()` reuses the same local-only guard when transitioning to `init_attempted` (`409` if expiry already closed the payment, preventing gateway contact).
- **Deterministic Race Regression (`backend/tests/payments.test.js`):**
  - Added Test `9` using deferred synchronization barriers (zero timing sleeps):
    - `9A`: Pauses local-only expiry after reading `local_only`, lets `checkout()` persist `init_attempted`, resumes expiry, and verifies the payment remains `pending` (`init_attempted`) and the coupon remains reserved before completing checkout and fulfilling cleanly via IPN.
    - `9B`: Verifies an expired payment still in `local_only` fails and releases its coupon cleanly.
    - `9C`: Lets expiry win before `init_attempted` and verifies `checkout()` fails (`409`) without invoking `gatewayAdapter.initSession()`.
- **Targeted & Full Verification Results:**
  - `node --test backend/tests/payments.test.js`: **9/9 passed** (`3840.55ms`).
  - `npm --prefix backend test`: **60/60 passed** across 7 suites.
  - `node --test frontend/tests/*.test.mjs`: **17/17 passed** across 7 suites.
  - `npm --prefix frontend run build`: exited `0` (`vite build`, 1,727 modules).

---

## 13. Remaining Verification & External Service Gaps

- Live external SSLCommerz sandbox and Cloudinary uploads remain **pending external service verification** until valid `SSL_COMMERZ_STORE_ID`, `SSL_COMMERZ_STORE_PASSWORD`, and Cloudinary credentials are configured in local `backend/.env`.

---

## 14. Work Completed in Module 2 · Member 2 · Phase 1 (`feature/m2-m2-adzuna-import`)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-M2-Adzuna`  
**Feature Branch:** `feature/m2-m2-adzuna-import`  
**Base (`origin/main`):** `4d9e2e914306b46cdd01284e09666b8a9cc22466`

1. **`c92809e` — JobPost Provider Metadata, DB Deduplication Index & Public/Ownership Filtering (`feat(jobs): add Adzuna provider metadata, deduplication index, and public open-date filtering`):**
   - Extended `backend/models/JobPost.js` with `isAdzunaContext()` conditional requirements so recruiter CRUD stays strictly validated while `source: 'adzuna'` records preserve missing provider fields (`recruiter: null`, `salaryMin: null`, `salaryMax: null`, `currency: null`, `jobType: null`, `deadline: null`) without fabrication.
   - Added provider identity and market fields (`externalId`, `externalUrl`, `externalMarket`, `marketLabel`, `companyName`, `salaryIsPredicted`, `providerCreatedAt`, `importedAt`) plus a partial unique index on `{ source: 1, externalMarket: 1, externalId: 1 }` (`externalId: { $type: 'string' }`).
   - Updated `backend/controllers/jobPostController.js` so `GET /api/jobs` returns eligible Adzuna imports (`deadline: null` or `deadline > now`) alongside open recruiter posts, excludes elapsed closing dates from open results (including them under `?status=closed`), excludes `source: 'adzuna'` from `GET /api/jobs/mine`, and rejects recruiter mutations on imported jobs with `403`.
2. **`eb19b99` — Adzuna Importer Service, CLI & Mocked Test Suite (`feat(adzuna): add local importer CLI, shared skill auto-tagging, and mocked tests`):**
   - Verified official Adzuna Jobs API documentation (`https://api.adzuna.com/v1/api/jobs/{country}/search/{page}`): confirmed Bangladesh (`bd`) is unsupported, documented the 19 supported markets (`at, au, be, br, ca, ch, de, es, fr, gb, in, it, mx, nl, nz, pl, sg, us, za`), and defaulted the demo market to `gb` (`United Kingdom (gb)`).
   - Built `backend/services/adzunaImporter.js` and `backend/scripts/importAdzunaJobs.js` (`npm --prefix backend run import:adzuna`), mapping recognized skills via shared `Skill` normalization (`normalizeSkillSlug`), redacting credentials from transport errors, and handling concurrent `E11000` upsert races atomically.
   - Added `backend/tests/adzunaImport.test.js` (6 tests) and documented `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, and `ADZUNA_COUNTRY=gb` in `backend/.env.example`.

### Verification Results (M2·M2 Phase 1)
- `node --test backend/tests/adzunaImport.test.js backend/tests/jobPost.test.js`: **17/17 passed** (6 Adzuna importer + 11 Recruiter JobPost API).
- `npm --prefix backend test`: **66/66 passed** across 8 suites (`MongoMemoryReplSet`, mocked Adzuna HTTP fetch).
- `node --test frontend/tests/*.test.mjs`: **17/17 passed** across 7 suites.
- `npm --prefix frontend run build`: exited `0` (`vite build`, 1,727 modules).
- Live Adzuna API import remains **pending local Adzuna credentials** (`ADZUNA_APP_ID`, `ADZUNA_APP_KEY` not present in local environment).

---

## 15. Work Completed in Module 2 · Member 2 · Phase 2 (`feature/m2-m2-adzuna-import`)

**Author:** Abu Musa Rohan (Member-2)  
**Date:** 2026-12-06  
**Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-M2-Adzuna`  
**Feature Branch:** `feature/m2-m2-adzuna-import`  
**Phase 1 Baseline Commit:** `05654a7c8a734c2a021e3c256ae33baaf65cf956`

1. **`0597943` — Public Jobs UI Display for Imported Adzuna & Recruiter Listings (`feat(jobs-ui): render Adzuna market labels, honest salaries/dates, and external apply links`):**
   - Added `frontend/src/utils/jobDisplayHelpers.js` (`formatJobSalary`, `formatJobType`, `formatJobDeadline`, `getProviderMarketLabel`, `getJobEmployerName`, `getSafeExternalApplyUrl`).
   - Updated `frontend/src/pages/HomepagePage.jsx` (`#jobs`) to render each listing's actual currency and one-sided/complete ranges, `"Salary not disclosed"` when both salary bounds are `null`, `"Type not specified"` and `"No closing date"` when omitted, `Adzuna • <marketLabel>` badges (e.g., `Adzuna • United Kingdom (gb)`), `companyName` on imported listings, and `Apply on Adzuna` links strictly for validated HTTP(S) `externalUrl`s while preserving recruiter post rendering and `/recruiter/jobs` management.
   - Added `frontend/tests/jobDisplay.test.mjs` (4 unit tests across salary, date/type, market/employer labeling, and apply URL safety).

### Pre-Verification Checks (M2·M2 Phase 2)
- `node --test frontend/tests/jobDisplay.test.mjs`: **4/4 passed**.
- `node --test frontend/tests/*.test.mjs`: **21/21 passed** across 8 suites.
- `npm --prefix frontend run build`: exited `0` (`vite build`, 1,728 modules).

---

## 16. PR Preparation & User Live Verification (2026-12-07)

- **User-Reported Live Adzuna Verification (2026-12-07, UK / London):**
  - First London (`country=gb`) import created **5** jobs.
  - Repeating the same London import updated all **5** existing records and created **0** duplicates.
  - All **5** imported jobs appeared in `GET /api/jobs` and on the homepage (`#jobs`) with UK market labels (`Adzuna • United Kingdom (gb)`) and estimated `GBP` salaries.
  - Clicking one `"Apply on Adzuna"` link opened the matching Adzuna listing in a new tab; Adzuna displayed a regional restriction, so external application completion was not verified.
- **Known Limitations:**
  - `HomepagePage.jsx` (`#jobs`) displays at most 6 open cards (`jobs.slice(0, 6)`), without pagination, search, or market filters.
  - Downstream application completion on Adzuna's external listing page was not verified due to Adzuna's regional restriction on the opened UK listing (and Bangladesh `bd` remains unsupported by Adzuna).
