# SkillBridge — Member 3 feature starter

This workspace implements Member 3's instructor course/career-track management and payments, enrollments, receipts, and coupons. It is an isolated starter because the supplied folder did not contain the team's app.

## Structure

```text
server/
  src/
    config/           Cloudinary configuration
    controllers/      Course, track, coupon, payment, skill, upload handlers
    middleware/       JWT role checks, validation, centralized errors
    models/           Course, CareerTrack, Enrollment, Payment, Coupon,
                      CouponUsage, CouponUserLimit, Subscription, placeholders
    routes/
    scripts/          Development fixture seed
client/
  src/pages/
    instructor/       Courses, course builder, tracks, coupons
    learner/          Checkout, payment results, enrollments, payment history
    admin/            Pending course approval
```

Course sections and lessons are embedded because their ordering and lifecycle belong to one course and are edited together. Course, track, payment, and enrollment documents remain separate for catalog, reporting, purchase history, and progress queries. Subscription history is stored in `Subscription`; successful premium payments also update `User.subscriptionStatus` and `User.subscriptionExpiresAt`.

### Course draft and approval flow

1. On **Instructor → Courses**, choose **Create course** and click **Save draft**. It is persisted as a Course document in the configured MongoDB database (`skillbridge` for the default URI); unfinished sections and lessons are allowed in drafts.
2. Return to **Instructor → Courses → Drafts** at any time and choose **Resume draft**. Status tabs also show submitted, rejected, published, and archived courses.
3. Complete every section and lesson, then use **Submit to admin for approval** (or **Submit to admin** on a saved draft card). This sends one API request that saves the course as `pending` in MongoDB. Incomplete lesson details can be saved as a draft, but submission requires a title and valid content for every lesson. After a successful save or submission, the editor closes and the saved course appears in the list with its status.
4. Open **Admin approvals** using the **admin JWT**. The queue fetches pending courses from the same database and automatically refreshes every 10 seconds. It shows course details with the pending status on the right.
5. If the queue is empty, check that the course status is pending, the API health endpoint works, and an admin-role JWT is saved. The admin endpoint intentionally does not list drafts.

## Run locally

1. Copy the root `.env.example` to **`471/.env`** (not `server/.env`) and set `MONGODB_URI`, a strong `JWT_SECRET`, and `PREMIUM_MONTHLY_PRICE_BDT`. The server and development seed load that root file. Set Cloudinary and SSLCommerz sandbox values to enable those integrations. Optionally copy `client/.env.example` to `client/.env.local` to override the API URL.
2. The default URI targets local MongoDB at `127.0.0.1:27017`, database `skillbridge`. Standalone local MongoDB is enough for course drafts, approval, tracks, and coupons. Payment fulfillment uses MongoDB transactions, so configure MongoDB Atlas or a local replica set before using payment/enrollment fulfillment; a standalone local `mongod` is insufficient for those operations. Verify the API reports `{"status":"ok"}` at `http://localhost:5000/api/health`; the API only listens after it successfully connects to MongoDB.
3. Install and start:

   ```sh
   npm install
   npm --prefix server install
   npm --prefix client install
   npm run dev
   ```

4. For local role-based UI/API testing, run `npm --prefix server run seed:dev`. It creates placeholder users and skills and prints a JWT for each role. Paste the instructor token to create/save/submit courses; paste the admin token to view and approve the pending queue. Only the single currently saved token is used, so replace it when changing roles. The seed command refuses to run when `NODE_ENV=production`.
5. To receive SSLCommerz callbacks locally, expose the API with a public HTTPS tunnel and set `API_BASE_URL` to that tunnel URL. Use only sandbox credentials.

The backend listens on port 5000 and the Vite client on port 5173. Set `CLIENT_URL` and `API_BASE_URL` to deployed origins before deployment. `VITE_API_URL` may override the client API endpoint.

## Shared-model integration

`server/src/models/User.js`, `Skill.js`, and `server/src/middleware/auth.js` are **explicit placeholders** because no shared project files were present. Replace them with the team's User, Skill, and JWT authentication implementations. Preserve `User._id`, `email`, `name`, `role`, `subscriptionStatus`, and `subscriptionExpiresAt` (or adapt the premium-sync service). Course skills reference the shared Skill ObjectId; instructor and learner references use the shared User ObjectId. Do not retain duplicate placeholder models after integration.

## API

All JSON responses use `{ ... }`; validation errors return `400` with field details, missing resources `404`, role/ownership failures `403`, duplicate/conflicting operations `409`, and unexpected errors `500`. Protected endpoints require `Authorization: Bearer <JWT>`.

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/courses` | Public | Approved course summaries |
| GET | `/api/courses/mine` | Instructor | Instructor's courses |
| POST/PUT/DELETE | `/api/courses[/:id]` | Instructor | Save/edit/delete or archive |
| POST | `/api/courses/:id/submit` | Instructor | Submit draft/rejected course |
| GET | `/api/courses/:id/content` | Learner | Course content; full content requires enrollment, otherwise previews only |
| GET | `/api/tracks` | Public | Approved career tracks |
| GET | `/api/tracks/mine` | Instructor | Instructor's tracks |
| POST/PUT/DELETE | `/api/tracks[/:id]` | Instructor | Build/edit/delete or archive |
| POST | `/api/tracks/:id/publish` | Instructor | Publish track containing approved courses |
| GET | `/api/admin/courses/pending` | Admin | Pending submissions |
| POST | `/api/admin/courses/:id/review` | Admin | `{ "decision":"approve" }` or reject with `{ "decision":"reject","reason":"..." }` |
| GET | `/api/skills` | Public | Skill choices for course builder |
| GET | `/api/uploads/cloudinary-signature` | Instructor | Signed thumbnail upload parameters |
| POST | `/api/coupons` | Instructor | Create coupon |
| GET | `/api/coupons/mine` | Instructor | List instructor coupons |
| PUT/DELETE | `/api/coupons/:id` | Instructor | Edit/deactivate coupon |
| POST | `/api/payments/coupon/validate` | Learner | Validate coupon for course/track |
| POST | `/api/payments/checkout` | Learner | Free enrollment or initialize SSLCommerz checkout |
| POST | `/api/payments/callback/{success,fail,cancel,ipn}` | SSLCommerz | Callback; success/IPN is verified server-side |
| GET | `/api/payments/enrollments` | Learner | Current enrollments |
| GET | `/api/payments/mine` | Authenticated user | Payment history |
| GET | `/api/payments/:id/receipt` | Payment owner | Download successful-payment PDF |
| GET | `/api/payments/pricing` | Public | Configured monthly premium price |

Course and track prices are always loaded from MongoDB. Coupon reservations are held while a payment is pending and finalized/released on verified success/failure callbacks. Payments and enrollment fulfillment are idempotent and transactional. Pending checkouts expire after `PAYMENT_PENDING_TIMEOUT_MINUTES` (default 60); an API worker releases coupon reservations for expired payments. A late gateway success is still validated and processed, with the coupon usage counted even if its reservation was previously released.

## Test checklist

- **Models/course management:** Seed fixtures; as instructor create a free course with a skill, section, and video/text/attachment lesson; edit its draft; submit; confirm it is absent from `GET /api/courses` while pending. As admin approve and verify it becomes public. Reject another pending course with a reason and confirm the instructor sees the reason. Try editing another instructor's course and expect `404`.
- **Tracks/coupons:** As instructor create/publish a track from approved courses; create a percent and fixed-amount coupon with item scope, expiry, usage limit, and per-user limit. Validate valid, expired, wrong-item, and exhausted coupon cases.
- **Free enrollment/access:** As learner enroll in a free course through checkout; confirm duplicate enrollment is prevented and `/api/courses/:id/content` returns full content only after enrollment. Try a paid course without enrollment and verify only preview lessons are returned.
- **Payments:** With SSLCommerz sandbox credentials and public callback URL, initialize a course, track, and premium checkout. Verify no payment grants access before the server-side validation callback; verify success creates one payment and the correct enrollments/subscription, callbacks do not double-process, failure/cancel create no access, and each successful payment receipt downloads as PDF.
- **Frontend:** `npm run build`; exercise instructor course/track/coupon forms, admin approval, checkout coupon calculation/result states, enrollments, and payment history at narrow/mobile widths. Confirm loading and error messages render.
- Run `npm --prefix server test` for database-independent model validation coverage.

### Postman examples

```http
GET http://localhost:5000/api/courses
Authorization: Bearer <LEARNER_TOKEN>
```

```http
POST http://localhost:5000/api/courses
Authorization: Bearer <INSTRUCTOR_TOKEN>
Content-Type: application/json

{
  "title": "React Foundations",
  "description": "Build reusable interfaces with components, state, and hooks.",
  "level": "beginner",
  "skills": ["<SKILL_OBJECT_ID>"],
  "thumbnailUrl": "",
  "price": 0,
  "isFree": true,
  "sections": [{
    "title": "Getting started",
    "order": 0,
    "lessons": [{
      "title": "Welcome",
      "type": "video",
      "videoUrl": "https://example.com/intro",
      "order": 0,
      "durationMinutes": 5,
      "isPreview": true
    }]
  }]
}
```

```http
POST http://localhost:5000/api/payments/checkout
Authorization: Bearer <LEARNER_TOKEN>
Content-Type: application/json

{ "itemType": "course", "itemId": "<APPROVED_COURSE_ID>", "phone": "+8801712345678" }
```
