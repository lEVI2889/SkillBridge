# SkillBridge

SkillBridge is a CSE471 career and community learning platform built with React, Express, and MongoDB.

## Module 1 Demo

- **Recruiter Job Posts** (`/recruiter/jobs`) — Create and manage job listings.
- **CV Management** (`/cv`) — Upload, replace, and manage CVs.
- **Discussion Forum** (`/forum`) — Create threads, reply, vote, and mark accepted answers.
- **Courses** (`/courses`) — Integration pending.

See `INSTRUCTIONS.md` for the project setup.

## Module 2 Demo

- **AI CV Analyzer** (`/cv` → **AI CV Analyzer** tab) — OpenAI CV scoring (English & Bangla), breakdown, line-by-line suggestions, score history across versions, suggested skill links (`/skills/:slug`), and Free vs. Premium limits.
- **Adzuna Job Import** (`/` `#jobs`) — Imported Adzuna listings alongside recruiter posts.

## Module 3 Demo (Member 1)

- **Job-Tailored CV & Cover Letter Studio** (`/cv` → **Tailor & Cover Letter (M3)** tab) — Select any open job, generate tailored CV summary, rewritten bullet points, and cover letter via OpenAI, edit/save/delete, and export as PDF.
- **Anonymized Talent Search & Hiring Pipeline** (`/recruiter/candidates` & `/cv` → **Interview Invites (M3)** tab) — Recruiters search anonymized candidates (`Candidate #XXXXXX`) ranked by match % and filtered by verified skills & assessment scores, shortlist, send interview invites, unlock candidate contact info only after candidate acceptance, and record interviewed/hired outcomes.
- **AI Mock Interview Coach** (`/cv` → **AI Mock Interview (M3)** tab) — Generate 5 role- and CV-tailored interview questions (including missing required skills) in English or Bangla, save drafts, submit answers for AI grading (`/10` per question, `/100` overall readiness score + model strong answers), and track practice history & score trends.
