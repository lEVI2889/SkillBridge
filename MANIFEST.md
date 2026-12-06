# SkillBridge Course Module — Integration Manifest (Phase 6 Forum & Expiry Complete)

- **Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`
- **Integration Branch:** `integration/course-module`
- **Origin Base (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54`
- **Course Source Branch (`origin/instructor-course-create-edit-delete-merge`):** `6998b1b090e17b133259fe42bcffd1cbf978a607`
- **Phase 5 Checkpoint SHA:** `137e6e3f872d02c94ea80e94e121cac2925eea93`

## Phase 6 Commits
- `f32ab7a` — `fix(payments): reconcile expired gateway checkouts before releasing reservations`
- `50aea68` — `feat(forum): wire course discussions to live approved courses with historical fallback`
- Documentation checkpoint committed directly on top of `50aea68` (`progress.md`, `INSTRUCTIONS.md`, `MANIFEST.md`), forming the exact `HEAD` exported in `skillbridge-course-phase6-forum-review.zip`.

## Verification Summary
- `npm --prefix backend test`: **58/58 passed** across 7 suites (`MongoMemoryReplSet` transactions, gateway mocks, live Forum course wiring & expiry reconciliation).
- `node --test frontend/tests/*.test.mjs`: **17/17 passed** across 7 suites (`forumCourseFrontend.test.mjs`, `paymentFrontend.test.mjs`, `trackFrontend.test.mjs`, `coursePlayerIsolation.test.mjs`, `courseFrontend.test.mjs`, `cvSessionIsolation.test.mjs`).
- `npm --prefix frontend run build`: exited `0` (`vite build`, 1,727 modules).
- Isolated browser verification (`http://localhost:5175` -> `:5050`): verified approved-course Forum picker & filter, draft/archived exclusions, live `/courses/:id` course link, historical archived & legacy demo thread readability, editing archived thread without replacing `courseId`, `960x800` tablet header (`width: 960`, toggle onscreen), `390x844` mobile `/forum`, and `0` console/page errors.
- External SSLCommerz sandbox and Cloudinary browser uploads remain pending external credentials in `backend/.env`.
