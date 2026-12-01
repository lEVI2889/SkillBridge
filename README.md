# SkillBridge — AI Career & Community Learning Platform

**CSE471: System Analysis and Design (Fall 2026) — Group 04, Section 06**

## Team Members
| Member | Student ID | Name |
|---|---|---|
| Member 1 | `23201163` | Naim Ahmed Rafi |
| Member 2 | `23201206` | Abu Musa Rohan |
| Member 3 | `24301586` | Mohsina Binte Harun |
| Member 4 | `22301639` | Raiyan Ahmed |

## Tech Stack
- **Frontend:** React (Vite), TailwindCSS, Axios, React Router, React Icons
- **Backend:** Node.js, Express.js, Multer, `pdf-parse`, `mammoth`
- **Database:** MongoDB with Mongoose ODM

---

## Module 1 — Member 1 (CV Upload, Text Extraction & Skill Tag Manager)
- Upload CVs as `.pdf` or `.docx` (drag & drop or file browser, 5MB max)
- Automatic text extraction (`pdf-parse` for PDF, `mammoth` for DOCX) stored in MongoDB
- View all CV versions, rename, replace file (auto-increments version), and delete
- Set one CV version as **Active**
- Choose or type a **Target Job Role**
- **Skill Tag Manager:** Add, edit (name & proficiency level), and remove skills per CV

## Quick Start
1. Configure `MONGODB_URI` in `backend/.env` (MongoDB Atlas or local MongoDB).
2. Install & start backend (runs on port `1163`):
   ```bash
   cd backend
   npm install
   npm run dev
   ```
3. Install & start frontend (runs on port `5173`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173` in your browser.
