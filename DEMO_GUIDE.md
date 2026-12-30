# Local browser test data

This developer guide explains the records created by the local catalog seeder. Synthetic records carry explicit demo markers and are shown in a separate, clearly labeled dashboard data scope.

## Commands

Run from the repository root:

```bash
npm --prefix backend run seed:demo-catalog
npm --prefix backend run seed:demo-catalog:clean
npm --prefix backend run seed:demo-catalog:reset
```

`reset` cleans the catalog and the existing Module 3 demo records, then seeds everything again. The seed is repeatable, creates no duplicate records, and never creates or edits Skill documents. It reports missing required Skill names and stops if any are absent; if needed, run `npm --prefix backend run seed:skills` first. None of these commands requires Cloudinary or Stripe credentials. Both seed and clean refuse to run when `NODE_ENV=production`.

Existing commands remain available:

```bash
npm --prefix backend run seed:m3-demo
npm --prefix backend run seed:m3-demo:clean
```

The combined clean command also invokes the Module 3 clean routine. Seed-created User, JobPost, CV, CVAnalysis, Review, and other record IDs are tracked in `demo_seed_manifest`; clean removes the recorded records, the generated CV file, and Module 3 records marked as demo. Real earnings, enrollments, CV analyses, and employment outcomes are not removed by the Module 3 clean routine.

## Local personas

Use the workspace persona selector or `/api/auth/dev-login` while local dev auth is enabled.

| Persona | Role | Use |
|---|---|---|
| Abu Musa Rohan | Recruiter | Browse roles and test recruiter ownership. |
| Nadia Karim | Recruiter | Confirm recruiter isolation and view a different employer's roles. |
| Arif Hasan | Learner | Has a CV analysis, course and track progress across two career paths, a receipt, and hiring outcomes. |
| Nusrat Jahan | Learner | Has progress across two career paths; use her unpurchased catalog courses for a purchase flow. |
| Farhan Chowdhury | Instructor | Owns 20 frontend courses across all workflow stages, five career tracks, coupons, earnings, and payout history. |
| Tanvir Ahmed | Instructor | Owns 20 data courses across all workflow stages, five career tracks, coupons, and more than BDT 500 available to withdraw. |
| Samira Tasnim | Admin | Review courses, platform coupons, outcomes, payments, and payouts. |

Four additional learner records supply course reviews and payment activity; they are not local login personas.

## Coupons

| Code | Owner | What it does | Expected validation result |
|---|---|---|---|
| `GET10` | Farhan Chowdhury | 10% off his paid courses and Frontend Developer Career Path. | Valid for his items; invalid for Tanvir's items or Premium. |
| `SAVE15` | Tanvir Ahmed | 15% off his paid courses. | Valid for his paid courses; invalid for Farhan's items or Premium. |
| `PREMIUM20` | Admin | 20% off monthly and yearly Premium. | Valid for either Premium plan; rejected for courses and tracks. |
| `EXPIRED5` | Farhan Chowdhury | Expired one day before seeding. | “This coupon has expired.” |
| `SOON10` | Farhan Chowdhury | Starts seven days after seeding. | “This coupon has not started yet.” |
| `USEDUP` | Farhan Chowdhury | One total use, already consumed. | “This coupon has been used up (usage limit reached).” |
| `ONCE5` | Farhan Chowdhury | One use per learner; Arif has used it on his paid React course. | Arif gets the already-used error on another eligible course; other eligible learners can use it. |
| `MIN500` | Farhan Chowdhury | Requires a purchase of at least BDT 500. | Rejected on the BDT 30 course with a minimum-purchase error. |

## Browser paths

### Course and track management

1. Sign in as Farhan and open Instructor Courses. Inspect his 20 courses, including published, approved, draft, pending, rejected, and archived examples.
2. Open Instructor Tracks and inspect his three published and two draft tracks. The Frontend Developer Career Path has an ordered three-course progression.
3. Sign in as Tanvir and inspect his 20 data courses and five career tracks, including draft and published examples.
4. Sign in as Samira to review and approve pending courses. The application schema represents pending approval with the existing `pending` status.

### Enrollment, payments, and coupons

1. Sign in as Arif. He already owns **Building Reliable React Interfaces**; attempting to buy it again should report that he already has access. His receipt is available from payment history.
2. Apply `ONCE5` to another eligible Farhan course to verify the per-user limit. Try `EXPIRED5`, `SOON10`, `USEDUP`, and `MIN500` to see their individual errors.
3. Sign in as Nusrat to try a catalog purchase flow with courses she has not enrolled in. Try `GET10` on Farhan's paid course or track, `SAVE15` on Tanvir's paid course, and `PREMIUM20` for either Premium term.
4. **HTML and CSS Essentials** is free. **React Components: A Short Practice Course** costs BDT 30 and is below the configured Stripe USD 0.50 minimum when `BDT_PER_USD=120`; it should show a clear amount error before redirecting.
5. With Stripe test credentials configured for the app, complete a card checkout using `4242 4242 4242 4242`, then verify a decline with `4000 0000 0000 0002`. The seed itself does not contact Stripe. For local tests that do not use Stripe, explicitly set `PAYMENT_PROVIDER=mock`.
6. Nusrat has an old pending checkout whose expiry timestamp has passed; use it to inspect payment reconciliation and expired-checkout handling.

### Catalog, recommendations, and readiness

1. Sign in as Arif. His CV suggestions include skills taught by both instructors and required by recruiter-posted jobs. Review “Suggested by your CV,” skill-gap recommendations, and readiness.
2. Arif has progress in two tracks: the Frontend Developer path starts at 80% readiness and the Data Analyst path at 47%. Course completion updates the corresponding readiness score.
3. Sign in as Nusrat. Her Frontend Developer and Data Analyst track readiness starts at 20% and 50%, respectively; completing an enrolled course increases the score.
4. Open job listings from both recruiters and compare required versus nice-to-have skills.

### Outcomes, earnings, and payouts

1. Sign in as Farhan and open Outcomes. Keep **Demo data** selected to see clearly labeled seeded course performance, CV-to-course conversions, completion, and interview/hiring outcomes. Try a date range, search for a course or instructor, filter by instructor, and export CSV. Switch to **Real records** to exclude the seeded figures.
2. Open Earnings and Payouts. Demo earnings and request history are selected in local development; the records include pending, approved, rejected, and paid states. Process the seeded pending request as Samira, then Farhan can submit a new demo payout request and track its status.
3. Sign in as Tanvir. His demo earnings exceed BDT 500 and can be used to demonstrate a payout request. Demo payout requests are not real transfers.
4. Sign in as Samira and review platform outcomes, payments, and payout history. Platform outcomes include instructor/course counts, course performance, total CV scans, conversions, interviews, hires, and pending payouts. Filter by course/instructor/date. Approve a pending request before marking an approved request paid; the UI records manual transfers and does not call a payout gateway.

## Data notes

- Published catalog courses use existing Skill documents and inline SVG thumbnails. Lesson resources may be pasted as links or uploaded to Cloudinary using the existing Cloudinary credentials; file uploads reuse `MAX_FILE_SIZE` (5 MB by default) and need no new environment variables.
- Eight to ten recruiter-owned job posts use BDT salaries, local/remote locations, future deadlines, and Skill references.
- Each instructor has 20 courses (11 published, with approved, draft, pending, rejected, and archived examples) and five tracks (three published and two draft). Course sales provide instructor demo earnings above BDT 500 and several thousand BDT in demo revenue for the outcomes dashboard.
- Paid course and track records cover the last 60 days; one course payment is refunded, and one pending checkout has an expired timestamp.
- Demo CV analyses, payments, enrollments, earnings, payout requests, and hiring outcomes carry demo markers; dashboard scope filters and visible labels keep them separate from real records.
- The connected demonstration uses Arif's seeded CV skill suggestions, a matching paid course enrollment, recorded course completion, and a later hiring outcome. CV conversion is calculated from scan dates, suggested skills, and the corresponding enrollment.
- Real instructor/admin employment outcomes are stored separately from demo hiring outcomes. Instructor ownership and learner enrollment are checked by the API before an outcome is recorded.
- Ratings are stored through the existing Review model. CV analysis uses the current CV and CVAnalysis fields.
- The seed does not change teammate models or create Skill records.
