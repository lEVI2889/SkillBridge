# Deploying SkillBridge on Vercel Services

SkillBridge deploys both `frontend/` (Vite + React 19 SPA) and `backend/` (Express + Mongoose API) as a single Vercel project using **Vercel Services** (currently **Beta** on all plans).

Public requests enter through root [`vercel.json`](vercel.json):
- `/api/(.*)` routes to the `backend` service (`backend/app.js`, path prefix `/api` preserved, `maxDuration: 60`s to cover the 45s OpenAI timeout, and `includeFiles` bundling `pdf-parse`'s dynamic `pdf.js` asset directory).
- `/(.*)` routes to the `frontend` service (`frontend/`), which applies a service-scoped SPA catch-all rewrite to `/index.html` for React Router deep links.

---

## 1. MongoDB Atlas Setup

SkillBridge uses multi-document transactions for payment flows, so MongoDB must run as a **replica set**.

1. Create a **MongoDB Atlas** cluster (M0 Free Tier and above run as replica sets automatically).
2. Under **Database Access**, create a database user with read/write access to the `skillbridge` database.
3. Under **Network Access**, add `0.0.0.0/0` (Allow Access from Anywhere) so Vercel serverless functions can connect.
4. Copy the SRV connection string and include the database name:
   ```text
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/skillbridge?retryWrites=true&w=majority
   ```

---

## 2. Vercel Project Import Settings

1. Import this repository in Vercel.
2. Configure the project settings:
   - **Root Directory:** `./` (repository root where `vercel.json` lives)
   - **Application Preset:** `Services` *(Beta)*
3. Do **not** override the root build/output settings; each service owns its own root in `vercel.json` (`frontend` and `backend`).
4. Root [`.vercelignore`](.vercelignore) automatically excludes `node_modules`, local docs/PDFs/`Jira.csv`, `backend/private_uploads/*` (keeping `.gitkeep`), `forum-store.json`, test directories, and `.env` files.

---

## 3. Environment Variables

Set backend variables in **Vercel Dashboard → Project → Settings → Environment Variables**. Leave `VITE_API_BASE_URL` **unset / empty** so the browser uses same-origin `/api` requests.

### Required (Before First Production Deploy)

| Variable | Example / Notes |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas SRV replica-set URI (`mongodb+srv://.../skillbridge?...`) |
| `JWT_SECRET` | Long random secret string |
| `PAYMENT_PROVIDER` | `stripe` (`mock` is blocked in production) |
| `STRIPE_SECRET_KEY` | `sk_test_...` (or live key) |
| `STRIPE_PUBLISHABLE_KEY` | `pk_test_...` (checked by backend env warnings) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` from Stripe webhook endpoint (see Section 4) |
| `PREMIUM_MONTHLY_PRICE_BDT` | `499` (positive BDT amount; required when `NODE_ENV=production`, or `/api/payments/pricing` fails) |
| `PREMIUM_YEARLY_PRICE_BDT` | `4999` (positive BDT amount; required when `NODE_ENV=production`, or `/api/payments/pricing` fails) |
| `PREMIUM_DURATION_DAYS` | `30` (positive integer; required when `NODE_ENV=production`, or monthly checkout returns `503`) |

### Post-Deploy URL Variables (Set to Your Live Vercel Origin)

Set all 5 variables to your deployed origin with **no trailing slash** and **no `/api` suffix** (e.g., `https://skillbridge-demo.vercel.app`):

| Variable | Purpose |
| --- | --- |
| `CLIENT_ORIGIN` | **Single canonical URL** in production (do **not** use a comma-separated list here, because `certificatePdf.js` and `profileController.js` interpolate it directly into verification/QR and public profile URLs). |
| `CLIENT_URL` | Stripe/payment redirects and mentorship callbacks |
| `FRONTEND_URL` | Stripe Checkout success/cancel redirects |
| `BACKEND_URL` | Backend callback base URL used by payment controllers |
| `API_BASE_URL` | Default base for Google Calendar redirect URI and legacy gateway callbacks |

### Demo Auth (Optional — CSE471 / Evaluation Demos Only)

| Variable | Default | Notes |
| --- | --- | --- |
| `ALLOW_DEMO_AUTH` | `false` | Set to `true` **only** when intentionally exposing the demo Role Switcher (`/api/auth/dev-login`) on a production Vercel deployment. |
| `ENABLE_DEV_AUTH` | — | Local dev only; keep unset/`false` in production. |

### Frontend Build Variable

| Variable | Notes |
| --- | --- |
| `VITE_API_BASE_URL` | **Leave unset / empty** on Vercel Services so `frontend` calls same-origin `/api/...`. |

### Optional Integrations & Tuning

| Variable | Default / Notes |
| --- | --- |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` | Signed course thumbnail uploads (returns `503` if omitted). |
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, `FREE_MONTHLY_CV_SCANS` | AI CV analysis (`OPENAI_MODEL` defaults to `gpt-4o-mini`, `FREE_MONTHLY_CV_SCANS` to `3`). |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY` | Adzuna job importer (`ADZUNA_COUNTRY` defaults to `gb`). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_TOKEN_ENCRYPTION_KEY` | Google Calendar OAuth2 mentorship sync (`.ics` and quick-add work without these). If omitted, `GOOGLE_REDIRECT_URI` defaults to `${API_BASE_URL}/api/mentorship/google/callback`. |
| `STRIPE_CURRENCY`, `BDT_PER_USD` | Defaults in `.env.example`: `usd`, `120`. |
| `PLATFORM_FEE_PERCENT`, `MIN_PAYOUT_BDT`, `CONVERSION_WINDOW_DAYS`, `PAYMENT_PENDING_TIMEOUT_MINUTES` | Defaults in `.env.example`: `20`, `500`, `30`, `60`. |
| `READINESS_BEGINNER_READY_THRESHOLD`, `READINESS_ALMOST_THERE_THRESHOLD` | Defaults in `.env.example`: `40`, `80`. |
| `MAX_FILE_SIZE` | Defaults to `5242880` (5 MB). Vercel serverless request bodies cap at **4.5 MB**; set `4194304` (4 MB) on Vercel so oversized CV uploads hit Multer's limit cleanly before Vercel rejects the request. |
| `CV_UPLOAD_DIR` | On Vercel (`VERCEL=1`), defaults to `/tmp/skillbridge-private-uploads`. |
| `FORUM_STORE_PATH` | On Vercel (`VERCEL=1`), defaults to `/tmp/skillbridge-forum-store.json`. |

---

## 4. Post-Deploy Steps

1. **Update the 5 URL env vars** (`CLIENT_ORIGIN`, `CLIENT_URL`, `FRONTEND_URL`, `BACKEND_URL`, `API_BASE_URL`) to `https://<your-deployment>.vercel.app` (no trailing slash, no `/api`), then **redeploy** so the backend picks them up.
2. **Configure Stripe Webhook:**
   - In Stripe Dashboard → **Developers → Webhooks**, add endpoint:
     ```text
     https://<your-deployment>.vercel.app/api/payments/stripe/webhook
     ```
   - Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET` in Vercel and redeploy.
   - `backend/app.js` mounts this route with `express.raw({ type: 'application/json' })` before `express.json()` so signature verification works cleanly.
3. **Seed MongoDB Atlas** from your local machine (pointing `MONGODB_URI` at your Atlas replica-set URI). Set `NODE_ENV=development` explicitly when running `seed:demo-catalog` because `backend/scripts/seedDemoCatalog.js` throws if `NODE_ENV=production`:
   ```bash
   MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/skillbridge?retryWrites=true&w=majority" \
     npm --prefix backend run seed:skills

   NODE_ENV=development \
   MONGODB_URI="mongodb+srv://<user>:<password>@<cluster>.mongodb.net/skillbridge?retryWrites=true&w=majority" \
     npm --prefix backend run seed:demo-catalog
   ```

---

## 5. Verification Checklist

1. **API Health:** Open `https://<your-deployment>.vercel.app/api/health` and confirm HTTP `200` with:
   ```json
   { "ok": true, "service": "skillbridge-backend", "devAuthEnabled": true }
   ```
   (`devAuthEnabled` is `true` only when `ALLOW_DEMO_AUTH=true`.)
2. **SPA Deep-Link Refresh:** Navigate directly to `https://<your-deployment>.vercel.app/courses` and hard-refresh the page; it should serve the React app (not a 404).
3. **Same-Origin API Traffic:** Open DevTools → Network and confirm API requests go to `https://<your-deployment>.vercel.app/api/...` (no `localhost:5000` calls, no CORS errors).
4. **Demo Role Switcher (if enabled):** Confirm signing in via the Role Switcher succeeds and loads seeded skills/courses from Atlas.
5. **Stripe Checkout (if testing payments):** Complete a test checkout and verify the webhook arrives with HTTP `200` in Stripe Dashboard.

---

## 6. Serverless Caveats (`/tmp` Ephemeral Storage)

Vercel serverless functions have a read-only deployment filesystem and ephemeral per-instance `/tmp` storage:
- **Uploaded CVs (`CV_UPLOAD_DIR`):** When `VERCEL=1`, uploads default to `/tmp/skillbridge-private-uploads`. Files may disappear on cold starts or when routed to a different warm instance, and sample CV PDFs written locally by `seed:demo-catalog` will not exist on Vercel `/tmp`. For persistent CV storage in real production, move CV files to external object storage (e.g., S3/Cloudinary/Vercel Blob).
- **Discussion Forum (`FORUM_STORE_PATH`):** When `VERCEL=1`, the JSON store defaults to `/tmp/skillbridge-forum-store.json`. Threads/posts written there are ephemeral per instance and are **not** shared across concurrent serverless instances or preserved across redeploys. Migrate discussions to MongoDB for durable multi-instance persistence.
