# SkillBridge Member-3 Handoff

## Authentication contract

The shared authentication middleware must set:

```js
req.user = {
  _id,
  role,
  name,
  email,
};
```

Roles are `instructor`, `learner`, and `admin`. This shape is shared by JWT auth and temporary dev auth.

The course, enrollment, payment, coupon, track, and subscription modules reference the Mongoose model registered as `User` in [backend/course-api/src/models/User.js](backend/course-api/src/models/User.js). Partners using a shared User model must keep that same collection name and `_id` value, or replace this model and remap all `ref: "User"` fields to the shared model name. `User` documents must use the role values above and have `name`, `email`, `role`, `subscriptionStatus`, and `subscriptionExpiresAt` fields.

## Replace temporary dev role switching

1. Replace or update [backend/course-api/src/middleware/devAuth.js](backend/course-api/src/middleware/devAuth.js) to populate `req.user` from the real JWT/session and retain `requireRole(...roles)`.
2. Keep [backend/course-api/src/middleware/auth.js](backend/course-api/src/middleware/auth.js) for JWT verification if it is the shared login mechanism.
3. Replace [frontend/course-app/src/context/RoleContext.jsx](frontend/course-app/src/context/RoleContext.jsx) with real-login state, but preserve `useCurrentUser()` returning at least `{ currentUser, role, switchRole }`.
4. Remove [frontend/course-app/src/components/DevRoleSwitcher.jsx](frontend/course-app/src/components/DevRoleSwitcher.jsx) or hide it with `VITE_SHOW_DEV_SWITCHER=false`. `switchRole` is dev-only and must not remain in real-login code.
5. Replace frontend headers/axios auth in [frontend/course-app/src/api.js](frontend/course-app/src/api.js) with the real bearer/JWT transport. Existing route guards depend only on `useCurrentUser().role`, not on the switcher.

## Premium helper

[backend/course-api/src/services/subscription.js](backend/course-api/src/services/subscription.js) exports:

```js
isPremium(userId)
```

It returns `true` only when an active `Subscription` exists for the user and `expiresAt` is in the future. It returns `false` for missing, expired, or inactive subscriptions.

Member-1 can import `{ isPremium }` and await it. An hourly job in [backend/course-api/src/server.js](backend/course-api/src/server.js) marks expired subscriptions as `expired`.

## Skills integration

`Course.skills` is a Mongoose array of `ObjectId` references to `Skill`, using [backend/course-api/src/models/Skill.js](backend/course-api/src/models/Skill.js). Later, Member-2's shared skills database should be linked through the existing `ref: "Skill"` field and same `skills` collection. Partners must not add duplicate Skill models or create incompatible ObjectId values.

## Course player placeholder

The route `/learn/:courseId` is implemented as [frontend/course-app/src/pages/LearnPlaceholderPage.jsx](frontend/course-app/src/pages/LearnPlaceholderPage.jsx). It deliberately says the course player belongs to Member-4. My Enrollments links only to it when the course status is `published`; archived/unpublished courses show an unavailable notice.

## Enrollment fields for Member-4

Member-4 can query `Enrollment` by `learner` and `course`:

```js
{
  learner: ObjectId,
  course: ObjectId,
  track: ObjectId | null,
  source: "free" | "purchase" | "track" | "premium",
  payment: ObjectId | null,
  status: "active" | "completed" | "refunded" | "revoked" | "cancelled",
  enrolledAt: Date,
  completedAt: Date | null,
  progressPercent: Number,
  createdAt: Date,
  updatedAt: Date,
}
```

Indexes:

- Unique `(learner, course)`
- `(learner, status, enrolledAt)`
- `(course, status)`

Progress fields remain owned by Member-4. SkillBridge Module 3 code must not extend or reset progress fields.

## Provider assumptions

- Mock is the default provider when no real credentials are configured.
- Production refuses mock payments and dev authentication at startup.
- SSLCommerz and aamarPay use canonical `/api/payments/success|fail|cancel|ipn` callbacks.
- Provider amount, currency, and transaction verification happen before shared finalization.
- CORS is limited to `FRONTEND_URL` (with local development origins when `NODE_ENV !== "production"`).

## Asset assumptions

- Course duplicate creates independent Cloudinary copies with new public IDs.
- Asset-copy failures remove copied assets and do not create the duplicate course.
- Temp video/attachment files are removed after upload or abort.

## Environment variables

Set placeholders locally or on Render; never commit real secrets:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/skillbridge
JWT_SECRET=
NODE_ENV=development
ENABLE_DEV_AUTH=true
VITE_SHOW_DEV_SWITCHER=true
COURSE_API_PORT=5001
COURSE_CLIENT_URL=http://localhost:5174
BACKEND_URL=http://localhost:5001
FRONTEND_URL=http://localhost:5174
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
LESSON_VIDEO_MAX_MB=200
PAYMENT_PROVIDER=mock
SSLC_STORE_ID=
SSLC_STORE_PASSWORD=
SSLC_IS_LIVE=false
AAMARPAY_STORE_ID=
AAMARPAY_SIGNATURE_KEY=
AAMARPAY_IS_LIVE=false
PREMIUM_MONTHLY_BDT=499
PREMIUM_YEARLY_BDT=4999
PREMIUM_DURATION_DAYS=30
PAYMENT_PENDING_TIMEOUT_MINUTES=30
VITE_API_BASE_URL=http://localhost:5001/api
```

## Database commands

```sh
npm run seed
npm run migrate
npm run indexes:sync
npm run dev
```

- `npm run seed` creates one instructor, two learners, one admin, and demo skills.
- `npm run migrate` performs idempotent status, item, enrollment, thumbnail and payment renames.
- `npm run indexes:sync` drops stale indexes and syncs the Mongoose indexes for payments, enrollments, coupons, subscriptions and refund logs.

## Known integration boundaries

- Receipts, payment history, sales, admin refunds, coupon manager, and premium status are Member-3 surfaces.
- Member-4 owns course player progress and should read enrollments from the fields above.
- Member-1 owns real login/JWT and CV premium limits.
