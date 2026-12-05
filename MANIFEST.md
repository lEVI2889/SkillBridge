# SkillBridge Course Module — Integration Manifest (Phase 2.1 Hardening)

- **Worktree Path:** `/Users/levi/Desktop/Study/10th Semester/471/SkillBridge-Course-Integration`
- **Integration Branch:** `integration/course-module`
- **Base Commit (`origin/main`):** `58e40b8ac78a9582fd9b7976fd587a676bba5b54`
- **Course Source Branch (`origin/instructor-course-create-edit-delete-merge`):** `6998b1b090e17b133259fe42bcffd1cbf978a607`
- **Phase 2 Checkpoint SHA:** `50a14015488a01acd8f602865cef10e19ba6158d`

## Phase 2.1 Hardening Commits (Prior to Docs Commit)
- `27f3744` — `fix(uploads): add server-enforced thumbnail upload and document direct-upload size limits`
- `69712f9` — `fix(course): validate nested sections/lessons/attachments and make admin review atomic`
- `8599317` — `test(course): add Phase 2.1 upload, malformed payload, concurrency, and snapshot tests`

## Known Upload Limitation Documented
- `GET /api/uploads/cloudinary-signature` signs `folder`, `allowed_formats`, and optional `upload_preset`; Cloudinary direct-upload signatures do not enforce max byte size unless `CLOUDINARY_UPLOAD_PRESET` is bound on Cloudinary Dashboard. Use `POST /api/uploads/thumbnail` for server-enforced Multer byte limits + magic-byte validation + Cloudinary upload streaming.

## Test Verification
- `npm --prefix backend test`: **43/43 passed** (26 existing regression + 14 Phase 2 course + 3 Phase 2.1 hardening test blocks).
