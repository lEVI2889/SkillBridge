# INSTRUCTIONS.md — CV Upload, Text Extraction & Skill Tag Manager by Naim Ahmed Rafi (Member-1)

> Written for teammates and integration on `lEVI2889/SkillBridge`.

---

## 1. What This Branch Implements

**Module:** M1
**Member:** Member-1 — Naim Ahmed Rafi (`23201163`)
**Feature:** CV Upload, PDF/DOCX Text Extraction, Version Management & Skill Tag Manager
**Branch:** `feature/m1-cv-manager` (branched from `shared/skills-schema`)

Implements the Express API and React + TailwindCSS UI allowing learners to:
- Upload CV files as `.pdf` or `.docx` (max 5MB) via Multer
- Automatically extract text (`pdf-parse` for PDF, `mammoth` for DOCX) and persist in MongoDB
- View all CV versions, rename, replace file (increments version & removes old file), and delete
- Set one CV version as Active (`isActive: true`)
- Choose or enter a Target Job Role
- Add, edit (name & proficiency level), and remove skill tags on each CV

---

## 2. Files Created / Modified

```text
backend/
  server.js                     ← Express app wiring (/api/cv, /uploads static, error handler)
  package.json                  ← Added express, cors, multer, pdf-parse, mammoth, nodemon
  .env.example                  ← Preserved from shared/skills-schema (add PORT=1163 in .env)
  config/db.js                  ← Preserved { connectDB, disconnectDB } from shared/skills-schema
  models/
    Skill.js                    ← Preserved from shared/skills-schema
    CV.js                       ← CV Mongoose model (collection: 'cvs') with embedded skills array
  middleware/
    upload.js                   ← Multer disk storage, 5MB limit & .pdf/.docx filter
  controllers/
    cvController.js             ← PDF/DOCX extraction + 11 CRUD handlers
  routes/
    cvRoutes.js                 ← /api/cv REST endpoints
  uploads/.gitkeep              ← Ensures uploads folder exists on fresh clone
frontend/
  package.json                  ← React 18, react-router-dom, axios, react-icons, TailwindCSS v3, Vite 5
  vite.config.js                ← Vite dev server (port 5173) + /api proxy to localhost:1163
  tailwind.config.js            ← SkillBridge colors (primary Indigo, emerald, amber)
  postcss.config.js
  index.html
  public/vite.svg
  src/
    App.jsx                     ← Router & top navigation
    index.css                   ← TailwindCSS entrypoint
    main.jsx                    ← React root mount
    pages/CVManager.jsx         ← Main CV & Skill Manager dashboard
    components/CVUpload.jsx     ← Drag-and-drop FormData uploader
    components/CVList.jsx       ← Version list, rename, replace, active toggle, delete
    components/CVDetail.jsx     ← Target job role picker, extracted text viewer, open original file
    components/SkillTagManager.jsx ← Skill tag CRUD (add, quick-add, inline edit, delete)
```

---

## 3. Mongoose Model (`backend/models/CV.js`)

```js
// CV (collection: 'cvs')
{
  userId: String,            // Currently defaults to 'user_naim' until auth integration
  fileName: String,
  originalName: String,
  filePath: String,
  storedFileName: String,
  fileType: 'pdf' | 'docx',
  fileSize: Number,
  extractedText: String,
  isActive: Boolean,
  targetRole: String,
  skills: [{ name: String, level: 'Beginner' | 'Intermediate' | 'Advanced' }],
  version: Number,
  createdAt: Date,
  updatedAt: Date,
}
```

---

## 4. API Endpoints (`/api/cv`)

- `POST /api/cv/upload` — Upload PDF/DOCX (`cvFile` multipart field) & extract text
- `GET /api/cv` — List all CVs for user (sorted by `updatedAt` desc, omits `extractedText`)
- `GET /api/cv/:id` — Get full CV details including `extractedText`
- `PUT /api/cv/:id/rename` — Rename CV (`{ fileName }`)
- `PUT /api/cv/:id/replace` — Replace CV file (`cvFile`), re-extract text & increment `version`
- `DELETE /api/cv/:id` — Delete CV & disk file; promotes newest remaining CV if active
- `PUT /api/cv/:id/set-active` — Marks chosen CV active and deactivates others
- `PUT /api/cv/:id/target-role` — Set target job role (`{ targetRole }`)
- `POST /api/cv/:id/skills` — Add skill (`{ name, level }`)
- `PUT /api/cv/:id/skills/:skillId` — Edit skill (`{ name, level }`)
- `DELETE /api/cv/:id/skills/:skillId` — Remove skill

---

## 5. Running Locally

1. Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` and `PORT=1163`.
2. Backend: `cd backend && npm install && npm run dev`
3. Frontend: `cd frontend && npm install && npm run dev`
4. Open `http://localhost:5173`.
