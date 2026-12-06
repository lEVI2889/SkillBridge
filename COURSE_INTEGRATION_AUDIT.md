# SkillBridge — Course Module Integration Audit & Plan (Phase 1)

**Date:** 2026-12-06  
**Worktree:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`  
**Integration Branch:** `integration/course-module`  
**Base Commit (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54` (`58e40b8`)  
**Course Source Branch (`origin/instructor-course-create-edit-delete-merge`):** `6998b1b090e17b133259fe42bcffd1cbf978a607` (`6998b1b`)  
**Scope:** Audit-only inspection, conflict analysis, and phased integration plan. Zero application source code modified.

---

## 1. Executive Summary

Mohsina's branch (`origin/instructor-course-create-edit-delete-merge`, branched off `58e40b8`) implements **two standalone sub-applications** nested inside the team repository (`backend/course-api/` on port `5001` and `frontend/course-app/` on port `5174`), wired together with a root `package.json` (`concurrently`).

Because SkillBridge's `origin/main` already runs a **single unified Express server** (`backend/`, port `5000`) and a **single unified React 19 + Tailwind v4 Vite frontend** (`frontend/`, port `5173`) serving Recruiter Job Posts, CV Management, and Discussion Forum, the course branch **cannot be merged as-is**. Attempting to run `course-api` and `course-app` verbatim would duplicate servers, package trees, `User`/`Skill` schemas, auth verification, and UI frameworks (React 18 + Tailwind v3 vs React 19 + Tailwind v4).

Instead, the course domain models, controllers, routes, validators, and UI workflows should be **selectively ported in atomic phases** into the unified `backend/` and `frontend/` apps while keeping all shared models, JWT auth, and Stitch design tokens intact.

---

## 2. Functionality Already Implemented on Course Branch

### Backend (`backend/course-api/src/`)
1. **Course Authoring, Sections & Lessons (`models/Course.js`, `controllers/courseController.js`, `routes/courseRoutes.js`):**
   - Embedded ordered `sections[]` and `lessons[]` supporting three lesson types (`video`, `text`, `attachments`), `durationMinutes`, and `isPreview`.
   - Lifecycle statuses: `draft`, `pending`, `approved`, `rejected`, `archived`.
   - Incomplete sections/lessons can be saved in `draft`; full validation (`validateSubmissionContent`) runs on create/update when `submitForApproval === true`, on `POST /api/courses/:id/submit`, and when editing an already `approved` course.
   - BDT price consistency enforced (`isFree: true` requires `price === 0`; paid requires `price > 0` with max 2 decimal places via `utils/money.js`).
   - `DELETE /api/courses/:id`: blocks deleting `pending`; archives (`status = 'archived'`) if `approved`, enrolled (`Enrollment.exists`), or referenced by a non-archived `CareerTrack`; otherwise hard-deletes.
   - `GET /api/courses/:id/content` (learner role): returns full sections/lessons if actively enrolled (`active` / `completed`), or filters to `isPreview: true` lessons only (`previewOnly: true`).
2. **Admin Course Review (`routes/adminRoutes.js`, `courseController.listPending`, `courseController.review`):**
   - `GET /api/admin/courses/pending` lists pending courses (excluding drafts) with instructor & skill population.
   - `POST /api/admin/courses/:id/review` approves (sets `approvedAt` & `publishedAt`) or rejects with a required `reason`.
3. **Career Track Bundling (`models/CareerTrack.js`, `controllers/trackController.js`, `routes/trackRoutes.js`):**
   - Bundles instructor's own courses into a track with BDT/free pricing and duplicate-course rejection.
   - `POST /api/tracks/:id/publish` moves track to `approved` directly once all included courses have `status === 'approved'`.
   - `GET /api/tracks` filters out published tracks if any referenced course is no longer `approved`.
4. **Coupons (`models/Coupon.js`, `CouponUsage.js`, `CouponUserLimit.js`, `controllers/couponController.js`, `routes/couponRoutes.js`):**
   - Instructor coupon CRUD (`percent` `<= 100` or `fixed` BDT, future `expiresAt`, optional `usageLimit`, `perUserLimit`, scoped to instructor's courses/tracks or all instructor items).
   - Blocks editing/deactivating while `reservedCount > 0`.
5. **Checkout, SSLCommerz Payments, Enrollments, Subscriptions & PDF Receipts (`models/Payment.js`, `Enrollment.js`, `Subscription.js`, `controllers/paymentController.js`, `routes/paymentRoutes.js`):**
   - `POST /api/payments/coupon/validate` and `POST /api/payments/checkout` (free enrollment + 100%-coupon instant fulfillment + paid SSLCommerz initialization).
   - Server-side price lookup from MongoDB, atomic coupon reservation (`CouponUserLimit` + `CouponUsage` + `Coupon`), background expiry worker (`expirePendingPayments`, every 60s), idempotent `finishSuccess` with SSLCommerz validator verification, enrollment upsert, premium `Subscription` + `User.subscriptionStatus` sync, and `pdfkit` PDF receipt download (`GET /api/payments/:id/receipt`).
6. **Cloudinary Thumbnail Signature (`config/cloudinary.js`, `controllers/uploadController.js`, `routes/uploadRoutes.js`):**
   - `GET /api/uploads/cloudinary-signature` returns signed upload parameters scoped to `skillbridge/course-thumbnails/<userId>` (returns `503` if Cloudinary env vars are absent).
7. **Unit Model Tests (`test/models.test.js`):**
   - 5 `node:test` specs covering `Course` schema/price validation, `validateSubmissionContent`, `CareerTrack` duplicate course rejection, `Coupon` percent bounds, and `Payment` BDT precision/non-negative checks (database-independent).

### Frontend (`frontend/course-app/src/`)
- **Instructor Pages:** `CoursesPage.jsx` (status tabs + draft resume + submit/archive), `CourseEditor.jsx` (section/lesson builder, skill multi-select, thumbnail upload, draft/submit actions), `TracksPage.jsx`, `CouponsPage.jsx`.
- **Admin Page:** `ApprovalsPage.jsx` (10s auto-polling pending queue, approve/reject controls).
- **Learner / Checkout Pages:** `CheckoutPage.jsx` (course/track/premium selector, coupon validation, SSLCommerz redirect / free enrollment), `PaymentResultPage.jsx`, `EnrollmentsPage.jsx`, `PaymentsPage.jsx` (with PDF receipt download).
- **Shared Components:** `ThumbnailUpload.jsx`, `Notice.jsx`, `TokenSetup.jsx` (standalone JWT paste box).

### Observed Functional Gaps in Course Branch
- **No public Course Catalog / Browse page or Course Lesson Player UI** exists on the frontend yet (`GET /api/courses` is only consumed inside `CheckoutPage.jsx`, and `GET /api/courses/:id/content` has no frontend page calling it!). Learners can see `EnrollmentsPage` cards, but cannot open a course's video/text/attachment lessons from the UI yet.
- **No HTTP/controller integration tests** exist (only model unit tests in `test/models.test.js`; controllers, auth, routes, checkout, and admin review have no automated API tests).

---

## 3. Side-by-Side Comparison with `origin/main` (`58e40b8`)

| Area | `origin/main` (`58e40b8`) | Course Branch (`6998b1b`) | Conflict / Resolution |
|------|---------------------------|---------------------------|-----------------------|
| **Server Startup & App** | `backend/server.js` + `backend/app.js` on `PORT=5000`; connects via `connectDB()` (`MONGODB_URI` or `USE_IN_MEMORY_DB=true`); seeds 24 skills automatically in in-memory mode. | `backend/course-api/src/server.js` on `COURSE_API_PORT=5001`; requires `MONGODB_URI` and `JWT_SECRET` at boot; starts `setInterval(expirePendingPayments, 60s)`. | **Conflict:** Two separate Express servers. **Fix:** Mount course routers inside `backend/app.js` cleanly; remove `course-api/src/server.js` and start optional payment-expiry cleanup safely inside `backend/server.js` (only when transactions are supported). |
| **React Router & App** | `frontend/src/App.jsx` (React 19, `BrowserRouter`, single `WorkspaceNavbar`, `/courses` currently renders `PendingModulePage`). | `frontend/course-app/src/App.jsx` (React 18, own navbar + `TokenSetup` + 8 routes under `/instructor/*`, `/admin/*`, `/learner/*`, `/checkout`, `/payment/:status`). | **Conflict:** Separate Vite SPA on port `5174`. **Fix:** Port course pages into `frontend/src/App.jsx` under `/courses` (and `/courses/instructor`, `/courses/admin`, `/courses/checkout`, `/courses/enrollments`, etc.) preserving existing top-level navigation. |
| **JWT Authentication** | `backend/middleware/auth.js` verifies JWT via `getJwtSecret()` (allows dev secret fallback locally, throws in prod); populates `req.user = { id, role, name, email }`; local personas via `/api/auth/dev-login` (`recruiter`, `learner`, `instructor`). | `backend/course-api/src/middleware/auth.js` queries `User.findById(userId)`, sets `req.user` to a Mongoose `User` doc (`req.user._id`, `role`, `email`, `subscriptionStatus`). | **Critical Conflict:** Course controllers read `req.user._id` (and checkout requires `req.user.email`), whereas `origin/main` populates `req.user.id` without a `User` collection, and has **no `admin` dev persona** yet. **Fix:** Keep `backend/middleware/auth.js` as the single auth middleware; adapt course controllers to use `req.user.id` (or normalize `_id`/`id`); add a local dev `admin` persona to `DEV_PERSONAS`; resolve `email` from `req.user.email` cleanly. |
| **User Model** | No `User` Mongoose model yet (`DEV_PERSONAS` provides local dev IDs `640000000000000000000001..05`). | Placeholder `backend/course-api/src/models/User.js` (`name`, `email`, `role`, `subscriptionStatus`, `subscriptionExpiresAt`). | **Conflict:** `paymentController.js` updates `User.findById(payment.user)` on premium payment fulfillment! **Fix:** Do NOT overwrite shared auth; store `Subscription` ledger unconditionally and sync `User` doc only if/when a `User` record exists (or wait for shared team `User` model), documenting the required `subscriptionStatus` / `subscriptionExpiresAt` contract. |
| **Skill Model & API** | `backend/models/Skill.js` (`name`, `slug`, `normalizedName`, `category`, `aliases`, `description`); `routes/skillRoutes.js` (`GET /api/skills` with `?q=&category=`); `scripts/seedSkills.js` (24 skills). | Placeholder `models/Skill.js` (`{ name }` only); `routes/skillRoutes.js` (`GET /api/skills`); `seedDevelopment.js` upserts `{ name }` directly without `slug`/`normalizedName`. | **Critical Conflict:** Mohsina's `Skill` schema and `seedDevelopment.js` break `origin/main`'s unique `slug` & `normalizedName` indexes and lack categories/aliases! **Fix:** Discard course branch's `Skill.js`, `skillController.js`, `skillRoutes.js`, and `seedDevelopment.js`; wire all Course references directly to `origin/main`'s `backend/models/Skill.js` and `GET /api/skills`. |
| **API Client** | `frontend/src/api/client.js` uses relative `/api/*` (Vite proxies to `:5000`), `localStorage.skillbridge_dev_token`, `AbortController` `signal` support, and `fetchBlob` for binary PDFs. | `frontend/course-app/src/api.js` calls `VITE_API_URL` (`http://localhost:5001/api`), `localStorage.skillbridge_token`, includes `.pdf` blob detection and `jsonBody`. | **Conflict:** Different storage keys (`skillbridge_token` vs `skillbridge_dev_token`) and hardcoded `:5001` URL. **Fix:** Add course/track/coupon/payment/admin/upload API methods to `frontend/src/api/client.js` reusing relative `/api/*`, `signal`, and `skillbridge_dev_token`. |
| **MongoDB Config** | `backend/config/db.js` supports `MONGODB_URI` OR `USE_IN_MEMORY_DB=true` (`MongoMemoryServer.create()` standalone). | Direct `mongoose.connect(process.env.MONGODB_URI)` in `course-api/src/server.js`; uses `session.withTransaction()` across checkout, tracks, callbacks, and expiry worker. | **Critical Runtime Conflict:** Standalone `MongoMemoryServer.create()` and standalone local `mongod` reject multi-document transactions (`Transaction numbers are only allowed on a replica set member or mongos`)! **Fix:** Use `MongoMemoryReplSet` in dev/test when transactions are needed OR abstract a transaction helper that uses sessions on replica sets/Atlas and graceful fallback / explicit `503` guard on standalone dev DBs; do NOT break `npm test` for existing suites. |
| **Env Variables** | `backend/.env.example` has `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`, `MONGODB_URI`, `USE_IN_MEMORY_DB`, `JWT_SECRET`, `ENABLE_DEV_AUTH`, `MAX_FILE_SIZE`, `CV_UPLOAD_DIR`, `FORUM_STORE_PATH`. | Course branch added `COURSE_API_PORT=5001`, `COURSE_CLIENT_URL=http://localhost:5174` to `backend/.env.example`, and reads 11 additional env vars in code without documenting them (`API_BASE_URL`, `CLIENT_URL`, `PREMIUM_MONTHLY_PRICE_BDT`, `PREMIUM_DURATION_DAYS`, `PAYMENT_PENDING_TIMEOUT_MINUTES`, `SSL_COMMERZ_STORE_ID`, `SSL_COMMERZ_STORE_PASSWORD`, `SSL_COMMERZ_IS_LIVE`, `CLOUDINARY_*`). | **Gap:** Missing `.env.example` documentation and `CLIENT_ORIGIN` vs `CLIENT_URL` duplication (`cors` uses `CLIENT_ORIGIN`, payment redirects use `CLIENT_URL`). **Fix:** Unify on `CLIENT_ORIGIN` (with `CLIENT_URL` fallback) and document all optional course/payment/Cloudinary env vars in `backend/.env.example`. |
| **Dependencies** | Backend: `express`, `mongoose`, `jsonwebtoken`, `cors`, `dotenv`, `multer`, `pdf-parse`, `mammoth`, `mongodb-memory-server`. Frontend: `react@^19`, `react-router-dom@^7.1.5`, `lucide-react`, `@tailwindcss/vite@^4.0.9`. | Course Backend adds: `axios`, `cloudinary`, `express-rate-limit`, `express-validator`, `helmet`, `pdfkit`. Course Frontend uses older `react@^18.3.1`, `tailwindcss@^3.4.17`. | **Action:** Merge only the 6 backend runtime packages into `backend/package.json`; add zero new frontend packages (`frontend/` already has React 19, Router 7, Tailwind v4, Lucide). Verify `CourseEditor`/hooks compatibility on React 19. |
| **Stitch Design & Navigation** | `@theme` color/font tokens in `frontend/src/index.css`, dark/light toggle, `WorkspaceNavbar`, Local Dev Auth bar, `RoleSwitcherModal`, `HomepagePage` static `HOMEPAGE_TRACKS` preview, Forum `DEMO_COURSES`. | Indigo/Slate Tailwind v3 classes (`.panel`, `.field`, `.btn-primary`), `window.confirm` / `window.prompt` dialogs, raw JWT `TokenSetup` box. | **Conflict:** Completely different visual theme & UX patterns. **Fix:** Restyle all ported course pages using Stitch tokens/components, replace `window.prompt`/`confirm` with inline modals/confirm bars matching Jobs/CV/Forum, integrate `RoleSwitcherModal` + Dev Auth bar, and wire `/forum` `external.adapter.js` + Homepage to real approved courses when ready. |

---

## 4. File Classification for Integration

### A. Files Reusable Without Structural Logic Changes (Path & Import Adaptation Only)
- `backend/course-api/src/utils/asyncHandler.js` -> `backend/utils/asyncHandler.js`
- `backend/course-api/src/utils/money.js` -> `backend/utils/money.js`
- `backend/course-api/src/middleware/validate.js` -> `backend/middleware/validate.js`
- `backend/course-api/src/config/cloudinary.js` -> `backend/config/cloudinary.js`
- `backend/course-api/src/models/Course.js`, `CareerTrack.js`, `Coupon.js`, `CouponUsage.js`, `CouponUserLimit.js`, `Enrollment.js`, `Payment.js`, `Subscription.js` -> `backend/models/` (clean domain schemas referencing `'Skill'` and `'User'`)
- `backend/course-api/test/models.test.js` -> `backend/tests/courseModels.test.js` (adapt import paths + `validateSubmissionContent`)

### B. Files Requiring Adaptation Before Merging
- **Backend:**
  - `backend/app.js` & `backend/server.js`: Mount `/api/courses`, `/api/tracks`, `/api/coupons`, `/api/payments`, `/api/admin`, `/api/uploads`; integrate `CastError` (`400`), `11000` (`409`), and `err.status` forwarding alongside existing Multer/ValidationError handlers; optionally schedule `expirePendingPayments()` safely when DB supports transactions.
  - `backend/middleware/auth.js` & `backend/routes/authRoutes.js`: Keep existing `requireAuth`/`requireRole`; add dev-only `admin` persona (`id: 640000000000000000000006`) for testing `/api/admin/courses/*` locally.
  - `courseController.js`, `trackController.js`, `couponController.js`, `uploadController.js`, `paymentController.js`: Replace `req.user._id` with `req.user.id`; replace `authenticate` import with `requireAuth`; harden `videoUrl` / `attachment.url` protocols (`http:`/`https:` only); resolve `CLIENT_ORIGIN || CLIENT_URL`; handle missing `User` collection / standalone Mongo transactions gracefully.
  - `courseRoutes.js`, `trackRoutes.js`, `couponRoutes.js`, `paymentRoutes.js`, `adminRoutes.js`, `uploadRoutes.js`: Rewire imports to shared `requireAuth` / `requireRole`, add URL protocol validation for nested lessons/attachments, and add `course/:id/content` or catalog fixes.
  - `backend/modules/discussions/adapters/external.adapter.js` (optional/final cleanup): Once `Course` exists in MongoDB, merge approved `Course` records into `getCoursesList` / `getCourseById` alongside or replacing `DEMO_COURSES`.
  - `backend/.env.example`: Document `PREMIUM_MONTHLY_PRICE_BDT`, `PREMIUM_DURATION_DAYS`, `PAYMENT_PENDING_TIMEOUT_MINUTES`, `API_BASE_URL`, `SSL_COMMERZ_*`, `CLOUDINARY_*` (keep `PORT=5000` & `CLIENT_ORIGIN=http://localhost:5173`, remove `COURSE_API_PORT=5001` / `COURSE_CLIENT_URL=5174` once unified).
- **Frontend:**
  - `frontend/src/api/client.js`: Add Course, Track, Coupon, Admin, Upload, Enrollment, and Payment endpoints with `signal` cancellation.
  - `frontend/src/App.jsx`, `frontend/src/components/Navbar.jsx`, `frontend/src/components/RoleSwitcherModal.jsx`: Change `Course Builder` tab to `live`, add `/courses/*` routes, support `admin` icon/redirect in role switcher.
  - Port & restyle with Stitch UI (`index.css` tokens, inline confirmations instead of `window.prompt`/`window.confirm`, session-epoch guards):
    - `CoursesPage.jsx`, `CourseEditor.jsx`, `TracksPage.jsx`, `CouponsPage.jsx`, `ApprovalsPage.jsx`, `CheckoutPage.jsx`, `PaymentResultPage.jsx`, `EnrollmentsPage.jsx`, `PaymentsPage.jsx`, `ThumbnailUpload.jsx`.
  - Build missing learner catalog/player views reusing `GET /api/courses`, `GET /api/tracks`, and `GET /api/courses/:id/content`.

### C. Files That MUST NOT Be Imported
- Root `package.json` & `package-lock.json` (`skillbridge-member-3`)
- `backend/course-api/package.json` & `backend/course-api/package-lock.json`
- `backend/course-api/src/server.js` (duplicate `:5001` Express app)
- `backend/course-api/src/middleware/auth.js` (conflicts with `requireAuth`)
- `backend/course-api/src/models/User.js` (placeholder; wait for shared auth integration or isolate only subscription ledger cleanly)
- `backend/course-api/src/models/Skill.js`, `src/controllers/skillController.js`, `src/routes/skillRoutes.js` (conflicts with shared `Skill` catalog & slug normalization)
- `backend/course-api/src/scripts/seedDevelopment.js` (would insert broken Skill docs without `slug`/`normalizedName` and duplicate `authRoutes` dev login)
- `frontend/course-app/package.json`, `package-lock.json`, `vite.config.js`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/main.jsx`, `src/styles.css`, `src/api.js`, `src/components/TokenSetup.jsx`

---

## 5. Critical Conflicts vs Optional Improvements & Security Risks

### Critical Issues (Must Fix During Integration)
1. **Unauthenticated `fail` / `cancel` SSLCommerz callbacks:** `POST /api/payments/callback/fail` and `/cancel` accept any `tran_id` without gateway verification or signature check, allowing third parties to abort another user's pending payment/coupon reservation. Require SSLCommerz validation/signature verification (or gateway state query via `transaction-query-api`) before mutating payment status.
2. **`req.user._id` vs `req.user.id` crash:** Every course/track/coupon/payment controller reads `req.user._id`, which is `undefined` with `origin/main`'s JWT middleware (`req.user.id`).
3. **Duplicate `Skill` schema & unsafe seed script:** `course-api`'s `Skill` lacks `slug` and `normalizedName`, breaking the shared `skills` collection indexes.
4. **MongoDB Transactions fail on standalone `MongoMemoryServer` / local standalone `mongod`:** `checkout`, `fulfillFreeTrack`, `finishSuccess`, and `updateFailure` throw `Transaction numbers are only allowed on a replica set member or mongos` under `USE_IN_MEMORY_DB=true` unless handled via replica-set test setup or conditional transaction wrapper.
5. **XSS / `javascript:` URI risk in lesson URLs:** `courseRoutes.js` validates `thumbnailUrl` (`isURL({ require_protocol: true })`) but does **not** validate protocols on `sections[].lessons[].videoUrl` or `sections[].lessons[].attachments[].url`. Must restrict to `http://` and `https://`.
6. **Live course blackout on approved-course edit:** `courseController.update` sets `approved` -> `pending` in place, hiding an already published course from **already enrolled learners** (`learnerContent` requires `status: 'approved'`) and temporarily breaking `CareerTrack` visibility. Keep enrolled access valid or warn clearly until versioning exists.
7. **Missing `admin` persona for dev verification:** `DEV_PERSONAS` lacks an `admin` role for `/api/admin/courses/pending` and `/review`.

### Payment & Concurrency Audit Notes
- `finishSuccess` uses an atomic `findOneAndUpdate({ _id, status: { $in: ["pending", "failed", "cancelled"] } }, { $set: { status: "success", ... } })` **after** calling `verifyGatewayPayment`, preventing double enrollment/double coupon redemption under concurrent success redirect + IPN webhooks. (`gatewayResponse` stores raw SSLCommerz JSON in DB — acceptable if never returned to unauthenticated routes, though `myPayments` returns whole `Payment` docs including `gatewayResponse`; strip sensitive gateway fields in `myPayments`!)
- `couponController` + `paymentController` properly load prices from MongoDB (never trusting client prices) and atomically track `CouponUsage` + `CouponUserLimit` (`reservedCount` + `usageCount`).

### Optional Improvements (Post-Core Integration)
- Add a public Learner Course & Track Catalog (`/courses`) + Lesson Player page calling `GET /api/courses`, `GET /api/tracks`, and `GET /api/courses/:id/content`.
- Replace `window.prompt` / `window.confirm` in `ApprovalsPage`, `CoursesPage`, `TracksPage`, and `CouponsPage` with accessible Stitch inline confirmation bars / modals.
- Wire `/forum` `external.adapter.js` (`getCoursesList`/`getCourseById`) and Homepage `HOMEPAGE_TRACKS` to live approved courses & tracks.
- Strip `gatewayResponse` / `gatewayValidationId` from `GET /api/payments/mine` response projection.
- Add `ipnCallback` graceful error handling (log and return `200`/`400` instead of leaking unhandled error behavior if retried).

---

## 6. Recommended Phased Implementation Order

### Phase 2 — Core Backend Models & Course + Admin Approval API (Smallest Safe First Slice)
1. Install only needed backend packages in `backend/package.json` (`axios`, `cloudinary`, `express-rate-limit`, `express-validator`, `helmet`, `pdfkit`) if installing in this slice or add `express-validator` + `cloudinary` first, reserving payment deps until Phase 4.
2. Add `backend/utils/asyncHandler.js`, `backend/utils/money.js`, `backend/middleware/validate.js`, `backend/config/cloudinary.js`, and shared error handling improvements (`CastError`, `11000`, `err.status`) in `backend/app.js` without altering existing CV/Jobs/Forum responses.
3. Add an `admin` persona to `DEV_PERSONAS` in `backend/routes/authRoutes.js` (dev-only).
4. Port `Course.js` & `CareerTrack.js` & `Enrollment.js` models cleanly referencing shared `Skill` and `User` (`req.user.id`).
5. Port `courseController.js`, `courseRoutes.js`, `adminRoutes.js`, `uploadController.js`, `uploadRoutes.js` adapting `req.user._id -> req.user.id`, enforcing `http/https` URL validation on lessons/attachments, and using `origin/main`'s existing `/api/skills`.
6. Port `test/models.test.js` AND write comprehensive API tests (`courses.test.js`) covering draft save, validation, submission, admin approve/reject, ownership `404`/`403`, archive vs delete, and enrolled vs preview-only `learnerContent` — verify all existing 26 tests + new tests pass!

### Phase 3 — Frontend Course Studio, Admin Approvals & Catalog UI (`/courses`)
1. Add course, track, and admin methods to `frontend/src/api/client.js`.
2. Update `Navbar.jsx` (`Course Builder` tab -> `live`), `RoleSwitcherModal.jsx` (support `admin` & `instructor` roles clearly), and `App.jsx` routing (`/courses` + nested/sibling subviews).
3. Port & restyle `CoursesPage`, `CourseEditor`, `ThumbnailUpload`, `ApprovalsPage` into Stitch UI with inline modals/confirmations, plus build the learner public catalog & lesson viewer (`GET /api/courses/:id/content`).
4. Run `vite build` + frontend tests + browser E2E check across instructor draft/submit, admin approve/reject, and learner preview/enrollment views.

### Phase 4 — Career Tracks (`TracksPage`, `/api/tracks`)
1. Port `trackController.js` & `trackRoutes.js` (adapting `req.user.id` and standalone-DB-safe track enrollment helper).
2. Add integration tests for track CRUD, course ownership, publish gate, and archive-on-enrollment.
3. Port & restyle `TracksPage.jsx` inside the Stitch `/courses` workspace and verify in browser.

### Phase 5 — Coupons, SSLCommerz Checkout, Enrollments & PDF Receipts (Conditional on Transaction / Sandbox Strategy)
1. Port `Coupon.js`, `CouponUsage.js`, `CouponUserLimit.js`, `Payment.js`, `Subscription.js`, `couponController.js`, `paymentController.js`, `couponRoutes.js`, `paymentRoutes.js`.
2. Resolve MongoDB replica-set requirement for `USE_IN_MEMORY_DB=true` (e.g. `MongoMemoryReplSet` or transaction wrapper fallback), fix unverified `fail`/`cancel` callback spoofing, project safe fields in `myPayments`, and unify `CLIENT_ORIGIN` + document env vars in `backend/.env.example`.
3. Add thorough coupon/checkout/free-enrollment/receipt tests (mocked gateway HTTP for SSLCommerz verification) and port `CouponsPage`, `CheckoutPage`, `PaymentResultPage`, `EnrollmentsPage`, `PaymentsPage` in Stitch styling.

### Phase 6 — Cross-Module Polish
1. Replace Forum's `DEMO_COURSES` adapter (`backend/modules/discussions/adapters/external.adapter.js`) with live approved `Course` queries (keeping fallback when empty).
2. Optionally wire Homepage `HOMEPAGE_TRACKS` / courses preview to live `GET /api/courses` & `GET /api/tracks`.
