# SkillBridge — Agent Instructions

Two-package repository: `backend/` (Node.js, Express, Mongoose) and `frontend/` (React 19, Vite 6, TailwindCSS v4). No root `package.json`.

## 1. Viva & Live-Coding Visibility
- **Before editing:** List the exact files and functions/symbols you will change and briefly explain why.
- **After editing:** Summarize the end-to-end data flow of the change in plain English so every edit can be followed and explained in a viva.

## 2. Execution & Quality Rules
- Keep changes minimal and strictly scoped to the task (YAGNI; avoid unnecessary abstractions or new dependencies).
- Verify changes with observed command output (tests, typecheck, or build) before claiming completion.
- Report changed files and verification results, and wait for user approval before committing or pushing.

## 3. Project Commands
Run from the repository root:

- **Backend dev / start:** `npm --prefix backend run dev` (`node server.js`)
- **Backend test:** `npm --prefix backend test` (`node --test tests/*.test.js`)
- **Backend seed skills:** `npm --prefix backend run seed:skills`
- **Frontend dev:** `npm --prefix frontend run dev` (`vite --port 5173`, proxies `/api` to `localhost:5000`)
- **Frontend build:** `npm --prefix frontend run build` (`vite build`)
- **Frontend preview:** `npm --prefix frontend run preview` (`vite preview --port 4173`)
- **Frontend test:** Not configured in `frontend/package.json` (on branches with `frontend/tests/*.test.mjs`, run `node --test frontend/tests/*.test.mjs`).
- **Lint / Typecheck:** None configured (no ESLint, Prettier, or TypeScript setup in `backend/` or `frontend/`).
