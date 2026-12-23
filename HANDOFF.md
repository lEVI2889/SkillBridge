# SkillBridge HANDOFF

## Module 3 and Stripe (Member-3)

- Backend: `http://localhost:5000`
- Frontend: `http://localhost:5173`
- Stripe is the default paid-provider mode. Missing `STRIPE_SECRET_KEY` is a configuration error; the app never silently falls back to mock.
- SSLCommerz and local mock providers remain available only when explicitly selected through `PAYMENT_PROVIDER`.
- Mock is local-development-only and is rejected in production.
- Dev persona login remains available only with `ENABLE_DEV_AUTH=true` outside production.

### Stripe configuration

Set placeholders in `backend/.env`:

- `STRIPE_SECRET_KEY`
- `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_CURRENCY=usd`
- `BDT_PER_USD=120`
- `READINESS_BEGINNER_READY_THRESHOLD=40`
- `READINESS_ALMOST_THERE_THRESHOLD=80`
- `PLATFORM_FEE_PERCENT=20`
- `MIN_PAYOUT_BDT=500`
- `CONVERSION_WINDOW_DAYS=30`
- `BACKEND_URL=http://localhost:5000`
- `FRONTEND_URL=http://localhost:5173`

Stripe listens on the backend port:

```bash
stripe listen --forward-to localhost:5000/api/payments/stripe/webhook
```

Copy the printed `whsec_...` value into `STRIPE_WEBHOOK_SECRET`, then restart the backend.

### Stripe browser test guide

Use Stripe test-mode keys and a learner account. Create a course, career track, and Premium monthly/yearly checkout separately. Apply a coupon before paying and confirm the discounted BDT total is converted to Stripe currency. A zero-total coupon completes without creating a Stripe Checkout Session; a converted total under Stripe's 50-cent minimum is rejected with a user-facing explanation.

1. Use `4242 4242 4242 4242` with any future expiry and any CVC to complete a successful test payment.
2. Use `4000 0000 0000 0002` with any future expiry and any CVC to verify a declined test payment.
3. In the Stripe Dashboard, switch to **Test mode**, open Payments and Checkout Sessions, and confirm the amount/currency and completed or failed status. Confirm successful course/track/Premium access in SkillBridge.
4. Keep `stripe listen --forward-to localhost:5000/api/payments/stripe/webhook` running; confirm `checkout.session.completed` and the corresponding webhook delivery appear for a successful payment. The webhook route must receive the raw request body.
5. Verify the Stripe test balance/events only. No live payment or payout is initiated by this flow.

The previous `/api/payments/pricing` 503 was caused by running the legacy SSLCommerz sandbox check for Stripe requests. Pricing now applies that check only when `PAYMENT_PROVIDER=sslcommerz`; with Stripe selected it returns Premium prices, BDT, Stripe currency, and `BDT_PER_USD`. An unconfigured Stripe checkout now reports `Stripe is not configured: set STRIPE_SECRET_KEY` instead of falling back to mock. Checkout initialization failures are surfaced as `Could not initialize Stripe Checkout.`; the original browser's 500 cannot be attributed to a specific Stripe API error without its server log, and no external Stripe request was made during local verification.

### Coupon scopes and endpoints

- Coupon codes are unique across instructor and platform scopes.
- Existing coupons default to instructor scope. Backfill old records idempotently with:

  ```bash
  npm --prefix backend run migrate:coupon-scopes
  ```

- Instructor coupons apply only to their own courses/tracks. Platform coupons apply only to selected Premium plans and cannot reduce instructor course/track earnings. Shared validation/discount calculations live in `backend/services/pricing.js`.
- Coupon amounts are applied in BDT before Stripe conversion. Refunding a coupon-backed payment restores `usedCount` for either scope; previously used coupons remain undeletable and can be deactivated.

| Method | Endpoint | Access | Request / response |
|---|---|---|---|
| GET | `/api/payments/pricing` | Public | Returns Premium monthly/yearly BDT prices, currency, Stripe currency, and BDT conversion rate. |
| POST | `/api/payments/coupon/validate` | Learner | `{code,itemType,itemId?,plan?}`; returns original amount, discount, and final BDT amount or a specific validation error. |
| POST | `/api/payments/checkout` | Learner | `{itemType,itemId?,plan?,couponCode?}`; creates Stripe Checkout, or completes a zero-total coupon checkout without Stripe. |
| GET | `/api/coupons/mine` | Instructor | Lists only the instructor's coupons and use information. |
| POST | `/api/coupons` | Instructor | Creates an instructor coupon for owned course/track IDs. |
| PUT | `/api/coupons/:id` | Owning instructor | Edits an instructor coupon. |
| DELETE | `/api/coupons/:id` | Owning instructor | Deletes only if never used; otherwise deactivates. |
| GET | `/api/coupons/admin` | Admin | Lists all scopes, with optional scope/owner filters and use information. |
| POST | `/api/coupons/admin` | Admin | Creates a platform coupon; request includes code, discount, applicablePlans, maxUses, perUserLimit, minPurchase, startsAt, expiresAt. |
| PUT | `/api/coupons/admin/:id` | Admin | Updates a platform coupon. |
| DELETE | `/api/coupons/admin/:id` | Admin | Deletes only if never used; otherwise deactivates. |

Coupon management is forbidden to learners and recruiters. Only admins can create platform-scope coupons. Admins see instructor coupons read-only.

### Course skill migration

Old courses that store skill names can be converted idempotently:

```bash
npm --prefix backend run migrate:course-skills
```

## Module 3: Outcomes, earnings, and payouts

### Data and rules

- Outcome revenue uses `Payment.amount` in BDT. Career-track payment shares use the checkout-time course prices and allocate the remaining paisa so the course shares equal the full paid amount.
- Completion rate is completed enrollments divided by active plus completed enrollments. Refunds and cancellations are excluded.
- CV conversion counts distinct learners exposed to a matching suggested course skill; purchase must follow the scan within `CONVERSION_WINDOW_DAYS` (30 by default).
- Hiring numbers are returned per course with `source: "demo"` or `"real"` and `demo: true/false`. Demo records are clearly marked.
- Readiness labels default to `<40 Beginner-ready`, `40–79 Almost there`, and `>=80 Job-ready`; `READINESS_BEGINNER_READY_THRESHOLD` and `READINESS_ALMOST_THERE_THRESHOLD` configure the boundaries.
- Earning creation is idempotent by payment/course. Refunds reverse available earning entries. Payouts are a manual ledger only; marking paid does not invoke a payment gateway. Only an approved request can be marked paid.

### Endpoints

| Method | Endpoint | Access |
|---|---|---|
| GET | `/api/dashboard/outcomes` | Instructor (own courses), Admin |
| GET | `/api/earnings/mine` | Instructor |
| GET | `/api/earnings/summary` | Instructor |
| POST | `/api/payouts` | Instructor |
| GET | `/api/payouts/mine` | Instructor |
| POST | `/api/payouts/:id/cancel` | Owning instructor, pending request only |
| GET | `/api/admin/payouts` | Admin |
| POST | `/api/admin/payouts/:id/approve` | Admin |
| POST | `/api/admin/payouts/:id/reject` | Admin; reason required |
| POST | `/api/admin/payouts/:id/mark-paid` | Admin; approved request and reference required |

### Demo records

For a local/demo database with an approved course and at least one learner:

```bash
npm --prefix backend run seed:m3-demo
npm --prefix backend run seed:m3-demo:clean
```

Seed creates marked demo hiring outcomes, one successful BDT payment, one earning, and pending/paid payout requests. Clean deletes only records marked `demo: true`. Both commands refuse to run when `NODE_ENV=production`.

### Manual role checks

1. **Instructor:** Sign in with the local instructor persona. Open Outcomes, set date filters, inspect the CV/hiring empty states and demo badge, sort the course table, and export CSV. Open Earnings to inspect balance cards, monthly summaries, status filters and pagination. In Payouts, try an amount below BDT 500, an amount above balance, and a valid request; verify the account is masked and pending request can be cancelled.
2. **Admin:** Open Outcomes and switch instructor filter; inspect platform totals and top instructors. In Admin Payouts, search/filter requests, inspect details, reject with a reason, approve another request, then mark it paid with a transfer reference. Verify the manual-transfer disclaimer.
3. **Learner:** Directly request `/api/dashboard/outcomes`, `/api/earnings/mine`, and `/api/payouts/mine` with a learner token; each must return 403.
4. **Recruiter:** Repeat the learner checks with a recruiter token; each must return 403 and the instructor/admin menu links must not appear.

### Follow-up integration

- The hiring outcome data remains a labelled demo fallback until the team that owns the hiring model supplies its real model/service and connects it to the adapter in `backend/course-api/src/services/integrations.js`.
- Paid transfers remain an admin-recorded manual action. A future payout gateway integration must replace the explicit manual workflow and its confirmation requirements.
