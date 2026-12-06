# SkillBridge Module 2 · Member 2 (Phase 1 & Phase 2) — Adzuna Job Import & Public UI Manifest

- **Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-M2-Adzuna`
- **Feature Branch:** `feature/m2-m2-adzuna-import`
- **Base (`origin/main`):** `4d9e2e914306b46cdd01284e09666b8a9cc22466`
- **Phase 1 Checkpoint SHA:** `05654a7c8a734c2a021e3c256ae33baaf65cf956`
- **Exported Final Commit (HEAD):** `$Format:%H$`

## Phase 1 & Phase 2 Commits
- `c92809e` — `feat(jobs): add Adzuna provider metadata, deduplication index, and public open-date filtering`
- `eb19b99` — `feat(adzuna): add local importer CLI, shared skill auto-tagging, and mocked tests`
- `05654a7` — `docs(adzuna): document Phase 1 implementation, market coverage, and manifest`
- `0597943` — `feat(jobs-ui): render Adzuna market labels, honest salaries/dates, and external apply links`
- Phase 2 documentation & manifest commit on top of `0597943` (`INSTRUCTIONS.md`, `progress.md`, `MANIFEST.md`), forming the exported `HEAD` (`$Format:%H$`).

## Market Coverage & Public UI Display Rules
- **Adzuna Market Verification:** Official Adzuna Jobs API supports 19 countries (`at, au, be, br, ca, ch, de, es, fr, gb, in, it, mx, nl, nz, pl, sg, us, za`). **Bangladesh (`bd`) is not supported** and is rejected explicitly by `validateAdzunaCountry()`. Demo imports default to `gb` (`United Kingdom (gb)`) and label each imported job with `externalMarket` and `marketLabel`.
- **Missing Fields & Closing Dates:** Missing salaries stay `null` (`currency: null` when both bounds are missing); missing `contract_time`/`contract_type` stays `jobType: null`; `recruiter` stays `null` (`recruiterName: ''`, provider employer stored in `companyName`); missing closing dates stay `deadline: null` and remain eligible in `GET /api/jobs` (`status=open`), while elapsed provider closing dates (`deadline <= now`) are excluded from open results and returned under `?status=closed`.
- **Public Jobs UI (`HomepagePage.jsx`, `jobDisplayHelpers.js`):** Renders listing-supplied currency (`BDT ... / mo` for recruiter posts; `GBP`/`USD` without `/ mo` and optional ` (estimated)` for Adzuna), one-sided bounds (`From ...`, `Up to ...`), `"Salary not disclosed"` when both bounds are absent, `"Type not specified"` and `"No closing date"` when omitted, `Adzuna • <marketLabel>` badges, and `Apply on Adzuna` links strictly for valid HTTP(S) `externalUrl` values (`Apply link unavailable` otherwise), while keeping recruiter posts and `/recruiter/jobs` untouched.

## Verification Summary (Baseline + Phase 2 Checks)
- `node --test frontend/tests/jobDisplay.test.mjs`: **4/4 passed**.
- `node --test frontend/tests/*.test.mjs`: **21/21 passed** across 8 suites.
- `npm --prefix frontend run build`: exited `0` (`vite build`, 1,728 modules).
- `npm --prefix backend test`: **66/66 passed** across 8 suites (Phase 1 verified; re-run by Phase 2 verifier on `HEAD`).
- Live Adzuna API import into a local DB remains **pending external credentials** (`ADZUNA_APP_ID` and `ADZUNA_APP_KEY` are absent from the local environment).
