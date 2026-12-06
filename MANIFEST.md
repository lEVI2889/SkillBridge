# SkillBridge Module 2 · Member 2 (Phase 1) — Adzuna Job Import & Auto-Tagging Manifest

- **Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-M2-Adzuna`
- **Feature Branch:** `feature/m2-m2-adzuna-import`
- **Base (`origin/main`):** `4d9e2e914306b46cdd01284e09666b8a9cc22466`
- **Exported Final Commit (HEAD):** `$Format:%H$`

## Phase 1 Commits
- `c92809e` — `feat(jobs): add Adzuna provider metadata, deduplication index, and public open-date filtering`
- `eb19b99` — `feat(adzuna): add local importer CLI, shared skill auto-tagging, and mocked tests`
- Documentation & manifest commit on top of `eb19b99` (`INSTRUCTIONS.md`, `progress.md`, `MANIFEST.md`), forming the exported `HEAD` (`$Format:%H$`).

## Market Coverage & Data Representation
- **Adzuna Market Verification:** Official Adzuna Jobs API supports 19 countries (`at, au, be, br, ca, ch, de, es, fr, gb, in, it, mx, nl, nz, pl, sg, us, za`). **Bangladesh (`bd`) is not supported** and is rejected explicitly by `validateAdzunaCountry()`. Demo imports default to `gb` (`United Kingdom (gb)`) and label each imported job with `externalMarket` and `marketLabel`.
- **Missing Fields & Closing Dates:** Missing salaries stay `null` (`currency: null` when both bounds are missing); missing `contract_time`/`contract_type` stays `jobType: null`; `recruiter` stays `null` (`recruiterName: ''`, provider employer stored in `companyName`); missing closing dates stay `deadline: null` and remain eligible in `GET /api/jobs` (`status=open`), while elapsed provider closing dates (`deadline <= now`) are excluded from open results and returned under `?status=closed`.

## Verification Summary
- `node --test backend/tests/adzunaImport.test.js backend/tests/jobPost.test.js`: **17/17 passed** (6 Adzuna importer tests + 11 Recruiter JobPost API tests).
- `npm --prefix backend test`: **66/66 passed** across 8 suites (`MongoMemoryReplSet` + mocked Adzuna HTTP fetch).
- `node --test frontend/tests/*.test.mjs`: **17/17 passed** across 7 suites.
- `npm --prefix frontend run build`: exited `0` (`vite build`, 1,727 modules).
- Live Adzuna API import into a local DB remains **pending external credentials** (`ADZUNA_APP_ID` and `ADZUNA_APP_KEY` are absent from the local environment; mocked `fetchImpl` tests verified URL path/query parameters, missing-field handling, skill auto-tagging, repeated & concurrent DB deduplication, closing-date filtering, public API integration, and recruiter `403` protections).
