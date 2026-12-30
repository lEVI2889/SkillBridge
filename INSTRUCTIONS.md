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

---

## 9. Phase 2 Addition — Backend Course Management & Admin Approval (`integration/course-module`)

### New Backend Dependencies (`backend/package.json`)
- `express-validator` (`^7.2.1`) — Request body/param validation via `backend/middleware/validate.js`.
- `cloudinary` (`^2.5.1`) — Signed thumbnail upload parameter generation via `backend/config/cloudinary.js`.
- `helmet` (`^8.0.0`) — HTTP security headers in `backend/app.js` (configured with `crossOriginResourcePolicy: { policy: 'cross-origin' }`).

### New Models & Shared Relationships (`backend/models/`)
- `Course.js` (`courses`): `skills` references the shared `Skill` model (`backend/models/Skill.js`); `instructor` references `'User'` (`req.user.id`, with `instructorName`/`instructorEmail` snapshot helpers matching `JobPost.js`); embedded `sections[]` and `lessons[]` (`video`, `text`, `attachments`); lifecycle `status` (`draft`, `pending`, `approved`, `rejected`, `archived`); `publishedSnapshot` stores the latest admin-approved snapshot.
- `CareerTrack.js` (`careertracks`): references `User` (`instructor`) and `Course` (`courses[]`), enforcing no duplicate course references and BDT/free price consistency.
- `Enrollment.js` (`enrollments`): unique `{ learner, course }` index tracking `active`, `completed`, `refunded`, and `cancelled` learner enrollments (`progressPercent`, optional `careerTrack` & `payment` refs).

### Approved-Course Editing Strategy
- When an instructor edits an already `approved` course (`PUT /api/courses/:id`), the existing `publishedSnapshot` (last admin-approved content) is preserved while `status` transitions to `pending` for administrator re-review.
- **Result:** Existing enrolled learners (`Enrollment` with status `active` or `completed`) continue receiving the approved `publishedSnapshot` via `GET /api/courses/:id/content` (`previewOnly: false`) during re-review, rejection, or archiving — preventing accidental lockouts while ensuring unapproved edits never leak prior to approval.

### New API Endpoints
| Method | Path | Auth / Role | Purpose |
|--------|------|-------------|---------|
| GET | `/api/courses` | Public | List approved courses with shared `Skill` details |
| GET | `/api/courses/mine` | `requireAuth` + `instructor` | List signed-in instructor's courses |
| GET | `/api/courses/:id` | Public | Approved course details with `isPreview: true` lessons only |
| POST | `/api/courses` | `requireAuth` + `instructor` | Create draft or submit for approval |
| PUT | `/api/courses/:id` | `requireAuth` + `instructor` (owner) | Edit draft/rejected/approved course |
| DELETE | `/api/courses/:id` | `requireAuth` + `instructor` (owner) | Delete unused draft/rejected course or archive approved/enrolled/tracked course |
| POST | `/api/courses/:id/submit` | `requireAuth` + `instructor` (owner) | Submit draft/rejected course for admin review |
| GET | `/api/courses/:id/content` | `requireAuth` + `learner` | Enrolled learners get full content (`previewOnly: false`); unenrolled learners get preview lessons only (`previewOnly: true`) on approved courses |
| GET | `/api/admin/courses/pending` | `requireAuth` + `admin` | Admin pending course queue (excludes drafts) |
| POST | `/api/admin/courses/:id/review` | `requireAuth` + `admin` | `{ decision: 'approve' \| 'reject', reason? }` (atomic `pending`-only guard; returns `409` on duplicate/concurrent race) |
| GET | `/api/uploads/cloudinary-signature` | `requireAuth` + `instructor` | Direct-upload signature (`folder`, `allowed_formats`, optional `CLOUDINARY_UPLOAD_PRESET`; reports `sizeEnforcedServerSide: false` honestly) |
| POST | `/api/uploads/thumbnail` | `requireAuth` + `instructor` | Multipart `thumbnail` upload with Multer byte limit (`<= MAX_FILE_SIZE`), MIME + binary magic-byte verification (JPEG/PNG/WebP), and server-proxied Cloudinary stream |
| POST | `/api/uploads/lesson-attachment` | `requireAuth` + `instructor` | Multipart `attachment` upload to an instructor-scoped Cloudinary raw folder; allowlisted document/data/image/ZIP extensions, MIME validation, and existing `MAX_FILE_SIZE` limit |

### URL, Upload & Hardening Conventions (Phase 2.1)
- **Lesson & Thumbnail URL Validation:** `thumbnailUrl`, `sections[].lessons[].videoUrl`, and `sections[].lessons[].attachments[].url` accept only `http://` and `https://` protocols (rejecting `javascript:`, `data:`, etc., even in drafts).
- **Strict Nested Payload Validation:** `validateSectionsStructure` ensures `sections`, `lessons`, and `attachments` reject `null` elements, non-array containers, nested arrays (`sections: [[...]]`), and non-string/negative fields with HTTP `400` rather than `500`. Express `entity.too.large` returns `413` and `entity.parse.failed` returns `400`.
- **Upload Enforcement Limitation:** Direct browser-to-Cloudinary thumbnail uploads via `GET /api/uploads/cloudinary-signature` enforce `folder` and `allowed_formats` in the HMAC signature, **not** actual uploaded byte size (query `fileSize` is only a client pre-check). For guaranteed byte-size and image magic-byte enforcement without relying on a Cloudinary Upload Preset (`CLOUDINARY_UPLOAD_PRESET`), use **`POST /api/uploads/thumbnail`**. Lesson attachment file uploads use the authenticated server-proxied **`POST /api/uploads/lesson-attachment`** endpoint; existing Cloudinary credentials and `MAX_FILE_SIZE` are reused.
- **Dev Admin Persona:** `Samira Tasnim (Admin)` (`640000000000000000000006`, `role: 'admin'`) added to `backend/routes/authRoutes.js` (`/api/auth/dev-login`, disabled with `404` when `NODE_ENV === 'production'`).
- **Environment Variables (`backend/.env.example`):** Optional `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` (upload endpoints return `503` cleanly when core keys are unconfigured); existing `MAX_FILE_SIZE` (default `5242880`) enforces CV, thumbnail, and lesson attachment upload limits.
- **Testing:** Run `npm --prefix backend test` (`node --test tests/*.test.js` executes `courseModels.test.js`, `courses.test.js`, `tracks.test.js`, `payments.test.js` on `MongoMemoryReplSet` alongside CV, Forum, JobPost, and Skill suites), `node --test frontend/tests/*.test.mjs` (`courseFrontend.test.mjs`, `coursePlayerIsolation.test.mjs`, `cvSessionIsolation.test.mjs`, `paymentFrontend.test.mjs`, `trackFrontend.test.mjs`), and `npm --prefix frontend run build`.

---

## 10. Phase 3 / Phase 3.1 Addition — Integrated Stitch Frontend Course Module (`integration/course-module`)

### Integrated Frontend Files (`frontend/src/`)
- `api/client.js`: Added Course/Admin/Approval API methods plus `uploadWithProgress` (`POST /api/uploads/thumbnail`, `thumbnail` FormData field, Bearer `skillbridge_dev_token`, `AbortController`).
- `components/LocalDevAuthBar.jsx`: Shared Stitch `LocalDevAuthBar` & `RoleGateNotice` components.
- `components/Navbar.jsx`, `components/RoleSwitcherModal.jsx`, `App.jsx`: Added `/courses`, `/courses/:id`, `/courses/:id/learn`, `/my-learning`, `/instructor/courses`, `/instructor/courses/new`, `/instructor/courses/:id/edit`, `/admin/courses/approvals`, replacing the `/courses` pending placeholder while keeping `/`, `/recruiter/jobs`, `/cv`, `/forum` intact.
- `utils/courseValidation.js`, `utils/coursePlayerScope.js`: Form/URL/pricing validation helpers and synchronous session/course player scope isolation (`buildPlayerScopeKey`, `getScopedPlayerView`, `fetchScopedCourseContent`) with `AbortController` cleanup.
- `components/courses/{CourseEditorForm.jsx,ThumbnailUpload.jsx}`: Stitch course editor reusing shared `SkillSelector` + server-enforced thumbnail upload.
- `pages/courses/{CoursesCatalogPage.jsx,CourseDetailPage.jsx,CoursePlayerPage.jsx,MyLearningPage.jsx,InstructorCoursesPage.jsx,InstructorCourseEditorPage.jsx,AdminApprovalsPage.jsx}`: Public catalog & preview detail, session-isolated learner player (preview vs server-verified enrolled access), instructor studio/editor, and admin approval dashboard.
- `backend/controllers/courseController.js`: `serializeCourse()` omits both top-level `instructorEmail` and nested `instructor.email` from public, learner (`content` + `publishedSnapshot`), and instructor responses, exposing `instructor.email` only to authenticated admins in `GET /api/admin/courses/pending`.
- `frontend/tests/{courseFrontend.test.mjs,coursePlayerIsolation.test.mjs}`: Frontend unit checks covering `courseValidation.js`, `api.uploadCourseThumbnail`, `api.listPendingCourses`, synchronous scope clearing, and mid-flight abort/stale discard.

---

## 11. Phase 4 Addition — Integrated Career Tracks (`integration/course-module`)

### Track Backend API (`/api/tracks`)
Mounted via `backend/routes/trackRoutes.js` and `backend/controllers/trackController.js` in `backend/app.js`:

| Method | Path | Auth / Role | Purpose |
|--------|------|-------------|---------|
| GET | `/api/tracks` | Public | List published (`approved`) tracks whose courses are all present and `approved` (ordered, email/lesson/snapshot stripped) |
| GET | `/api/tracks/mine` | `requireAuth` + `instructor` | List signed-in instructor's tracks with ordered component course statuses |
| POST | `/api/tracks` | `requireAuth` + `instructor` | Create draft career track with non-empty ordered unique owned `courses[]` |
| PUT | `/api/tracks/:id` | `requireAuth` + `instructor` (owner) | Edit draft/rejected/published track; returns published tracks to `draft` (`approvedAt: null`) for republication |
| DELETE | `/api/tracks/:id` | `requireAuth` + `instructor` (owner) | Archive `approved`/enrolled tracks (`archived`); hard-delete only unused `draft`/`rejected` tracks |
| POST | `/api/tracks/:id/publish` | `requireAuth` + `instructor` (owner) | Publish `draft`/`rejected` track to `approved` atomically when all component courses exist, are owned, and are `approved` |

### Integrated Frontend Track UI (`frontend/src/`)
- `api/client.js`: Added `listPublishedTracks`, `getMyTracks`, `createTrack`, `updateTrack`, `deleteTrack`, `publishTrack`.
- `utils/trackValidation.js`: Track validation, ordering helpers (`addTrackCourse`, `removeTrackCourse`, `moveTrackCourse`), publish-blocker diagnostics (`getTrackPublishBlockers`), and synchronous session isolation (`buildInstructorScopeKey`, `getScopedTrackListState`).
- `pages/courses/CareerTracksPage.jsx` (`/tracks`): Public Career Tracks view linked from `/courses` and navbar, showing ordered component courses, pricing, instructor name (no email), and links to `/courses/:id`.
- `pages/courses/InstructorTracksPage.jsx` (`/instructor/tracks`): Instructor track studio with ordered course builder, `POST /api/uploads/thumbnail` support (`thumbnail` field), inline publish-eligibility explanations, published-edit draft warning, inline archive/delete confirmations, and session-switch state reset.
- `frontend/tests/trackFrontend.test.mjs` & `backend/tests/tracks.test.js`: Automated regression coverage for backend lifecycle/ownership/filtering/concurrency and frontend ordering/validation/isolation.

---

## 12. Phase 5 Addition — Checkout, Coupons, Subscriptions & Enrollments (`integration/course-module`)

### Payment, Coupon & Subscription Backend (`/api/coupons`, `/api/payments`)
Mounted via `backend/routes/couponRoutes.js` and `backend/routes/paymentRoutes.js` in `backend/app.js`, with `MongoMemoryReplSet` support in `backend/config/db.js` for multi-document transactions and `express.urlencoded` for SSLCommerz sandbox form callbacks:

| Method | Path | Auth / Role | Purpose |
|--------|------|-------------|---------|
| GET | `/api/coupons/mine` | `requireAuth` + `instructor` | List signed-in instructor's coupons |
| POST | `/api/coupons` | `requireAuth` + `instructor` | Create percentage or BDT fixed coupon scoped to owned courses/tracks |
| PUT | `/api/coupons/:id` | `requireAuth` + `instructor` (owner) | Edit coupon when `reservedCount === 0` |
| DELETE | `/api/coupons/:id` | `requireAuth` + `instructor` (owner) | Deactivate coupon (`isActive: false`) when no pending reservations exist |
| GET | `/api/payments/pricing` | Public | Returns configured `PREMIUM_MONTHLY_PRICE_BDT` in `BDT` (`503` if live mode or unset) |
| POST | `/api/payments/coupon/validate` | `requireAuth` + `learner` | Server-side discount preview for course/track (disallowed for premium) |
| POST | `/api/payments/checkout` | `requireAuth` + `learner` | Free enrollment (course/track), 100%-coupon instant unlock, or SSLCommerz sandbox session init; snapshots ordered `bundleCourses` & reactivates cancelled/refunded enrollments |
| POST/GET | `/api/payments/callback/{success,fail,cancel}` | Public gateway | Validates (`val_id`, `tran_id`, exact `amount`, `BDT`) or reconciles failure/cancel before changing payment state; redirects to `/payment/:status` with payment and transaction references |
| POST | `/api/payments/callback/ipn` | Public gateway | Idempotent server-to-server gateway notification handler |
| POST | `/api/payments/stripe/webhook` | Stripe signature | Retrieves and validates Checkout Sessions before atomic payment, enrollment, and instructor earning fulfillment; returns retryable errors if settlement fails |
| GET | `/api/payments/status/:transactionId` | `requireAuth` (owner/admin) | Reconciles pending Stripe and SSLCommerz transactions directly with the provider before returning status |
| GET | `/api/payments/mine` | `requireAuth` | Minimal safe learner payment history (strips `gatewayResponse` / `gatewayValidationId`), expiry cleanup, and server-side provider reconciliation for recent pending transactions |
| GET | `/api/payments/enrollments` | `requireAuth` + `learner` | Signed-in learner enrollments (including preserved archived/pending courses) + active subscription status |
| GET | `/api/payments/:id/receipt` | `requireAuth` (owner) | Streams PDFKit receipt (`application/pdf`) with learner/course/transaction details only for `success` payments owned by `req.user.id` |

### Integrated Frontend Payment & Learning Views (`frontend/src/`)
- `utils/paymentSessionScope.js`: Synchronous session-isolation guards (`buildRoleScopeKey`, `getScopedSlice`), coupon validation (`validateCouponForm`), and item labels.
- `pages/courses/CheckoutPage.jsx` (`/checkout`): Supports `?type=course|careerTrack|premium&id=...`, server coupon validation, phone validation only when due > 0, and SSLCommerz sandbox gateway redirect.
- `pages/courses/PaymentResultPage.jsx` (`/payment/:status`): Polls backend-verified payment status, then redirects successful purchases to Payment History; free course enrollments go directly to My Learning.
- `pages/courses/PaymentsPage.jsx` (`/payments`): Session-isolated transaction history and authenticated PDF receipt download (`api.downloadReceiptBlob`).
- `pages/courses/InstructorCouponsPage.jsx` (`/instructor/coupons`): Instructor coupon builder scoped to owned courses/tracks with inline deactivation confirmation.
- `pages/courses/MyLearningPage.jsx` (`/my-learning`): Wired to `GET /api/payments/enrollments`, displaying active/preserved enrollments, re-enrollment CTAs for cancelled/refunded records, and Premium status.
- **Instructor earnings:** Verified course/track payments write idempotent `Earning` records in the same MongoDB transaction as payment success and enrollment. Instructor earnings/payout views read the available net balance; admins can audit successful transactions and platform outcomes.
- **Environment (`backend/.env.example`):** Added `SSL_COMMERZ_IS_LIVE=false`, `SSL_COMMERZ_STORE_ID`, `SSL_COMMERZ_STORE_PASSWORD`, `API_BASE_URL`, `CLIENT_URL`, `PREMIUM_MONTHLY_PRICE_BDT`, `PREMIUM_DURATION_DAYS`, and `PAYMENT_PENDING_TIMEOUT_MINUTES`. Live payment mode remains disabled (`503`).

- **Testing:** Run `npm --prefix backend test` (`node --test tests/*.test.js` executes `courseModels.test.js`, `courses.test.js`, `tracks.test.js`, `payments.test.js`, `discussions.test.js`, `cv.test.js`, `jobPost.test.js`, `skill.test.js` on `MongoMemoryReplSet`), `node --test frontend/tests/*.test.mjs` (`courseFrontend.test.mjs`, `coursePlayerIsolation.test.mjs`, `cvSessionIsolation.test.mjs`, `forumCourseFrontend.test.mjs`, `paymentFrontend.test.mjs`, `trackFrontend.test.mjs`), and `npm --prefix frontend run build`.

---

## 13. Phase 6 Addition — Forum Live Course Catalog & Payment Expiry Hardening (`integration/course-module`)

### Discussion Forum Live Course Wiring (`/api/discussions`)
- `backend/modules/discussions/adapters/external.adapter.js`: `getCoursesList()` and `getApprovedCourseById()` query MongoDB `Course` (`status: 'approved'`) returning minimal `{ _id, title, level, status, isAvailable, isDemo }` summaries (`coursesAreDemo: false`). `getForumCoursesLookup()` & `resolveThreadCourseSummary()` keep legacy demo threads (`isDemo: true, isAvailable: false`) and historical archived/pending/removed course threads (`isAvailable: false, unavailableReason`) readable without breaking existing thread IDs.
- `backend/modules/discussions/controllers/thread.controller.js`: `createThread` and explicit `courseId` changes on `updateThread` enforce approved-course eligibility (`400` otherwise); unrelated edits (`title`, `body`, `skillTags`) on historical/unavailable course threads preserve `courseId` without forcing replacement.
- `frontend/src/utils/forumCourseHelpers.js`, `frontend/src/pages/ForumPage.jsx`, `ThreadFormModal.jsx`, `ThreadCard.jsx`: Distinguishes metadata load errors (`metaError` retry banner) from empty catalogs (`No published courses yet`), links available courses to `/courses/:id`, and displays unavailable/legacy-demo badges cleanly.

### Payment Expiry Reconciliation & Ambiguous Gateway Init (`backend/controllers/paymentController.js`, `backend/models/Payment.js`)
- `Payment` tracks `gatewayInitState` (`'local_only' | 'init_attempted' | 'initialized' | 'unknown'`, default `'unknown'`) and `gatewayInitAttemptedAt` alongside `gatewaySessionInitialized`.
- `checkout()` creates new pending checkouts as `'local_only'`, releases coupons immediately only if a failure occurs before gateway contact (e.g., missing config or failure before marking `'init_attempted'`), persists `'init_attempted'` + `gatewayInitAttemptedAt` before invoking `initSession()`, and keeps both `status: 'pending'` and the coupon reservation on ambiguous errors (such as a gateway timeout or failure to persist `gatewayInitState: 'initialized'`).
- `expirePendingPayments()` / `reconcileExpiredPendingPayments()` skip gateway queries **only** when stored fields prove the checkout stayed local (`gatewayInitState === 'local_only'`, `!gatewayInitAttemptedAt`, `gatewaySessionInitialized !== true`), AND enforce that exact guard atomically inside `Payment.findOneAndUpdate(...)` (`LOCAL_ONLY_PAYMENT_FILTER`) before calling `releaseCoupon()` in the same transaction; `'init_attempted'`, `'initialized'`, and older/unknown pending records reconcile conservatively via `reconcileWithGateway()` (fulfilling verified `VALID` transactions idempotently, releasing verified `FAILED`/`CANCELLED`/`EXPIRED` reservations cleanly, and keeping inconclusive/unreachable lookups pending for retry), while `checkout()` also enforces the local-only guard when transitioning to `'init_attempted'` so expired checkouts (`409`) cannot contact the gateway.

### Scope Boundaries & Pending External Checks
- External live SSLCommerz sandbox and Cloudinary browser uploads remain unverified without live/sandbox credentials in local `backend/.env`.

---

## 14. Module 2 Member 2 Phase 1 Addition — Adzuna Job Import & Auto-Tagging (`feature/m2-m2-adzuna-import`)

### Adzuna API Market Coverage & Endpoint Contract
- **Endpoint:** `GET https://api.adzuna.com/v1/api/jobs/{country}/search/{page}` with server-side `app_id`, `app_key`, `results_per_page`, `what` (keyword), and `where` (location).
- **Supported Markets (`ADZUNA_MARKETS`):** `at`, `au`, `be`, `br`, `ca`, `ch`, `de`, `es`, `fr`, `gb`, `in`, `it`, `mx`, `nl`, `nz`, `pl`, `sg`, `us`, `za`.
- **Bangladesh Coverage:** Adzuna does **not** support Bangladesh (`bd`). Requests targeting `bd` are rejected explicitly, and Phase 1 defaults to documented market `gb` (`United Kingdom (gb)`) with `externalMarket` and `marketLabel` recorded on every imported job.

### Files Created / Modified
- `backend/models/JobPost.js`:
  - Preserves recruiter requirements when `source !== 'adzuna'`, while allowing `source: 'adzuna'` records to omit `recruiter`, `salaryMin`, `salaryMax`, `jobType`, `deadline`, `location`, and `description` without fabricating defaults.
  - Adds provider fields `companyName`, `salaryIsPredicted`, `externalId`, `externalUrl`, `externalMarket`, `marketLabel`, `providerCreatedAt`, and `importedAt`.
  - Adds database-enforced unique partial index `{ source: 1, externalMarket: 1, externalId: 1 }` (`partialFilterExpression: { externalId: { $type: 'string' } }`) to deduplicate repeated and concurrent imports while keeping recruiter posts unindexed.
- `backend/controllers/jobPostController.js`:
  - `GET /api/jobs` (`status=open` / default): returns open recruiter posts alongside open imported jobs whose closing date is either `null` (no closing date provided by Adzuna) or in the future (`deadline > now`); imported jobs with elapsed closing dates (`deadline <= now`) are excluded from open results and surfaced under `?status=closed`.
  - `GET /api/jobs/mine` and `assertOwnership()` explicitly exclude `source === 'adzuna'` records (`403` on recruiter `PATCH`/`close`/`reopen`/`DELETE` attempts).
- `backend/services/adzunaImporter.js`:
  - Validates documented Adzuna country codes, forwards `what` and `where` filters, redacts credentials from any transport error, maps missing provider fields honestly (`null`/`''`), maps recognized skills via `Skill` (`slug`, `name`, `normalizedName`, `aliases`) and `normalizeSkillSlug()`, and performs atomic upserts with `E11000` race recovery.
- `backend/scripts/importAdzunaJobs.js`, `backend/package.json` (`import:adzuna`), `backend/.env.example`:
  - Local CLI importer reading server-side `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, and optional `ADZUNA_COUNTRY` (default `gb`).
- `backend/tests/adzunaImport.test.js`:
  - Mocked-fetch integration tests covering market validation (`bd` rejection), `what`/`where`/CLI arg forwarding, shared skill normalization (including `C++`, `C#`, aliases, and avoiding false-positive `JS` on `Node.js`), honest missing-data representation, repeated + concurrent DB deduplication, public API visibility with expired/missing closing dates, and recruiter ownership protections.

### Local Run Instructions
```bash
# Configure ADZUNA_APP_ID and ADZUNA_APP_KEY in backend/.env (never commit credentials)
npm --prefix backend run import:adzuna -- --country=gb --what="software engineer" --where="london" --page=1 --results=20
```

### Missing Data & Closing Date Rules
- **No Fabrication:** Missing provider `salary_min`/`salary_max` remain `null` (with `currency: null` when both bounds are absent; otherwise the market's ISO currency such as `GBP`); missing `contract_time`/`contract_type` remains `jobType: null`; `recruiter` stays `null` (`recruiterName: ''`, `companyName` stores Adzuna `company.display_name`); invalid/non-HTTP(S) `redirect_url` values become `externalUrl: null`.
- **Closing Dates:** Adzuna's standard search response exposes `created` and omits closing/expiry dates. Imported jobs with `deadline: null` stay open in `GET /api/jobs`; imported jobs carrying an elapsed provider closing date are marked `closed` at import time and dynamically excluded from open `GET /api/jobs` results once `deadline <= now`.

---

## 15. Module 2 Member 2 Phase 2 Addition — Public Jobs UI Integration (`feature/m2-m2-adzuna-import`)

### Frontend Files Created / Modified
- `frontend/src/utils/jobDisplayHelpers.js`:
  - `formatJobSalary(job)`: Displays the listing's actual `currency` (`BDT ... / mo` for recruiter posts, `GBP ...` / `USD ...` without `/ mo` for Adzuna, appending ` (estimated)` when `salaryIsPredicted` is `true`), handles one-sided bounds (`From ...`, `Up to ...`), and displays `Salary not disclosed` when both `salaryMin` and `salaryMax` are missing.
  - `formatJobType(jobType)`: Returns `Type not specified` when `jobType` is missing rather than inventing a role type.
  - `formatJobDeadline(deadline)`: Returns `No closing date` when `deadline` is `null` and `Closes DD Mon YYYY` when a valid closing date exists.
  - `getProviderMarketLabel(job)` & `getJobEmployerName(job)`: Labels Adzuna listings as `Adzuna • <marketLabel>` (e.g. `Adzuna • United Kingdom (gb)`) and displays `companyName` (`Employer via Adzuna` fallback) without attributing imported jobs to SkillBridge recruiters.
  - `getSafeExternalApplyUrl(url)`: Permits only valid `http://` or `https://` URLs (`null` otherwise).
- `frontend/src/pages/HomepagePage.jsx`:
  - Reuses the `#jobs` card layout to display imported Adzuna listings alongside recruiter posts: renders provider/market badges on `source === 'adzuna'`, accurate currency/missing-salary formatting, missing job-type/deadline/location fallbacks, `Apply on Adzuna` external links (`target="_blank" rel="noopener noreferrer"`) only when `getSafeExternalApplyUrl(job.externalUrl)` is valid (`Apply link unavailable` otherwise), and preserves `View in Workspace` + `/recruiter/jobs` management for recruiter posts.
- `frontend/tests/jobDisplay.test.mjs`:
  - Unit tests covering complete, one-sided, predicted, and missing salaries, missing `jobType` and `deadline`, provider/market labels, employer display, and HTTP(S)-only external apply links.

### Known Limitations (Phase 1 & Phase 2)
- **Homepage Six-Card Limit:** `HomepagePage.jsx` (`#jobs`) renders up to six open job cards (`jobs.slice(0, 6)`) without search, pagination, or market filters; `GET /api/jobs` continues returning the full open list.
- **External Application Flow & Regional Access:** Live UK (`gb`) import verification confirmed `Apply on Adzuna` opens the matching external Adzuna listing in a new tab, where Adzuna displayed a regional restriction; downstream application completion on the external site remains unverified.

---

## 16. Module 2 Member 1 Addition — AI CV Analysis & Scoring via OpenAI (`feature/m2-cv-ai-analysis`)

### Backend Files Created / Modified
- `backend/models/CVAnalysis.js`: Stores scan history in `cvanalyses` collection (`userId`, `cvId`, `cvName`, `cvVersion`, `targetRole`, `language: 'en'|'bn'`, `overallScore`, 5-part `breakdown` (`formatting`, `clarity`, `impact`, `skills`, `atsFriendliness`), `summary`, line-by-line `suggestions[]`, `suggestedSkills[]` linked by `slug`/`skillId`, `planAtScan`, `modelUsed`).
- `backend/services/cvAnalyzer.js`: Calls OpenAI Chat Completions (`OPENAI_API_KEY`, default model `gpt-4o-mini`) with `response_format: { type: 'json_object' }`, requesting English or Bangla feedback, line-by-line suggestions with numbered CV lines, and skill suggestions matched to `backend/models/Skill.js` via `normalizeSkillSlug()`.
- `backend/controllers/cvAnalysisController.js` & `backend/routes/cvAnalysisRoutes.js`: Protected with `requireAuth` + `requireRole('learner')` under `/api/cv-analysis`:
  - `GET /api/cv-analysis/quota` — Checks `User.subscriptionStatus` / `Subscription` for Premium unlimited access vs. Free monthly limit (`FREE_MONTHLY_CV_SCANS=3`).
  - `POST /api/cv-analysis/analyze` — Analyzes active (or specified owned) CV in `'en'` or `'bn'`; enforces Free scan cap (`403 SCAN_LIMIT_REACHED`) and returns top 3 basic suggestions on Free vs. full suggestions + `suggestedRewrite` on Premium.
  - `GET /api/cv-analysis/history` & `GET /api/cv-analysis/:analysisId` — Score history across CV versions and full report lookup (ownership checked).
- `backend/routes/skillRoutes.js`: Added public `GET /api/skills/:slug` returning skill metadata plus matching open jobs and approved courses.
- `backend/app.js` & `backend/.env.example`: Mounted `/api/cv-analysis` and documented `OPENAI_API_KEY`, `OPENAI_MODEL`, and `FREE_MONTHLY_CV_SCANS`.

### Frontend Files Created / Modified
- `frontend/src/api/client.js`: Added `getSkillBySlug`, `getCVAnalysisQuota`, `analyzeCV`, `getCVAnalysisHistory`, and `getCVAnalysisById`.
- `frontend/src/components/cv/CVAnalysisPanel.jsx`: Learner AI CV Analyzer panel with English/বাংলা toggle, Free vs. Premium quota badge, `/payments` upgrade CTA, score breakdown bars, clickable suggested skill cards linking to `/skills/:slug`, line-by-line suggestions (with Premium rewrite unlock notice), and multi-version score history.
- `frontend/src/pages/CVManagerPage.jsx`: Added `CV & Skills (Module 1)` and `AI CV Analyzer (Module 2)` workspace tabs.
- `frontend/src/pages/SkillDetailPage.jsx` & `frontend/src/App.jsx`: Added `/skills/:slug` route for suggested skill links.
- `frontend/tests/cvAnalysisClient.test.mjs` & `backend/tests/cvAnalysis.test.js`: Added mocked OpenAI integration and client tests.

---

## 17. Module 3 Member 1 Addition — Job-Tailored Application Studio (Tier A) & Anonymized Hiring Pipeline (Tier B) (`feature/m3-cv-tailor-and-hiring-pipeline`)

### Tier A — Tailored CV Summary, Rewritten Bullets, Cover Letter & PDF Export (`/api/tailor`)
- `backend/models/TailoredDocument.js`: Stores generated application documents (`userId`, `cvId`, `cvName`, `cvVersion`, `jobId`, `jobTitle`, `companyName`, `title`, `tailoredSummary`, `rewrittenBullets[]`, `coverLetter`, `tone`, `language`, `modelUsed`) in `tailoreddocuments`.
- `backend/services/tailorGenerator.js`: Calls OpenAI-compatible Chat Completions (`OPENAI_API_KEY`, optional `OPENAI_BASE_URL`, `OPENAI_MODEL`, `response_format: { type: 'json_object' }`) to tailor the learner's Active CV for a selected `JobPost`, and provides `renderTailoredDocumentPdf()` via `pdfkit` (`application/pdf` attachment stream).
- `backend/controllers/tailorController.js` & `backend/routes/tailorRoutes.js`: Learner-authenticated CRUD (`POST /api/tailor/generate`, `GET /api/tailor`, `GET /api/tailor/:id`, `PUT /api/tailor/:id`, `DELETE /api/tailor/:id`, `GET /api/tailor/:id/pdf`) enforcing CV & document ownership (`403`).
- `frontend/src/components/cv/CVTailorPanel.jsx` (mounted as `Tailor & Cover Letter (M3)` tab inside `CVManagerPage.jsx`): Job picker, tone/language selectors, editable summary/bullets/cover letter studio, save/delete with inline confirm, and PDF export.

### Tier B — Anonymized Candidate Search, Invites & Hiring Outcomes (`/api/hiring`)
- `backend/models/HiringPipeline.js`: Tracks `(recruiter, candidate, job)` pipeline lifecycle (`shortlisted | invited | interviewed | hired | rejected`), `inviteMessage`, `interviewScheduledAt`, `candidateResponse` (`none | pending | accepted | declined`), `outcomeNotes`, and timestamps in `hiringpipelines`.
- `backend/controllers/hiringController.js` & `backend/routes/hiringRoutes.js`:
  - **Recruiter endpoints (`requireRole('recruiter')`):** `GET /api/hiring/candidates` (weighted ranking via `jobMatcher.js`, filters by `jobId`, `verifiedSkillIds`, `minAssessmentScore`, `minMatch`, and non-identifying `q` on role/skills), `GET /api/hiring/pipeline`, `POST /api/hiring/shortlist`, `POST /api/hiring/pipeline/:id/invite`, `PATCH /api/hiring/pipeline/:id/outcome` (requires `candidateResponse === 'accepted'` for `'interviewed'`/`'hired'`), `DELETE /api/hiring/pipeline/:id`.
  - **Privacy Guarantee:** Candidate identity uses deterministic SHA-256 `Candidate #XXXXXX` labels; `contactDetails` (`name`, `email`) stay `null` until that specific pipeline record has `candidateResponse === 'accepted'`.
  - **Learner endpoints (`requireRole('learner')`):** `GET /api/hiring/my-invites`, `PATCH /api/hiring/my-invites/:id/respond` (`accepted` / `declined`).
- `frontend/src/pages/RecruiterCandidatesPage.jsx` (`/recruiter/candidates`), `frontend/src/components/cv/CandidateInvitesPanel.jsx` (`Interview Invites (M3)` tab inside `CVManagerPage.jsx`), `Navbar.jsx`, and `App.jsx`: Complete recruiter search/pipeline workspace and learner invite consent UI.
- `backend/tests/tailor.test.js`, `backend/tests/hiringPipeline.test.js`, & `frontend/tests/module3Client.test.mjs`: Automated integration & client tests.
