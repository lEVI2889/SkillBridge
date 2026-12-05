const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { connectDB, disconnectDB } = require('../config/db');
const CV = require('../models/CV');
const app = require('../app');

let server;
let baseUrl;
let tempUploadDir;
let learner1Token;
let learner2Token;
let recruiterToken;
let learner1PdfId;
let learner1DocxId;
let learner1SkillId;

/**
 * Build a minimal valid PDF containing extractable ASCII text.
 */
function createSyntheticPdfBuffer(text = 'Abu Musa Rohan React NodeJS CV') {
  const safeText = text.replace(/[()\\]/g, '');
  const streamContent = `BT /F1 12 Tf 72 720 Td (${safeText}) Tj ET`;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

/**
 * Build a minimal valid uncompressed ZIP/DOCX buffer readable by mammoth.
 */
function createSyntheticDocxBuffer(text = 'Synthetic DOCX Resume TypeScript MongoDB') {
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>';

  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>';

  const documentXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    `<w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body>` +
    '</w:document>';

  const entries = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels', data: Buffer.from(rels, 'utf8') },
    { name: 'word/document.xml', data: Buffer.from(documentXml, 'utf8') },
  ];

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const crc = zlib.crc32(entry.data) >>> 0;
    const size = entry.data.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, entry.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

async function apiJson(routePath, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function apiUpload(routePath, { method = 'POST', token, filename, mimeType, buffer, fields = {} }) {
  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType });
  form.append('cvFile', blob, filename);
  for (const [k, v] of Object.entries(fields)) {
    form.append(k, v);
  }

  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('CV Upload & Management API (Auth, Ownership, Private Storage & Lifecycle)', () => {
  before(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.NODE_ENV = 'test';
    tempUploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skillbridge-cv-test-'));
    process.env.CV_UPLOAD_DIR = tempUploadDir;

    await connectDB();

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const r = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000001' },
    });
    recruiterToken = r.data.token;

    const l1 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000003' },
    });
    learner1Token = l1.data.token;

    const l2 = await apiJson('/api/auth/dev-login', {
      method: 'POST',
      body: { personaId: '640000000000000000000004' },
    });
    learner2Token = l2.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    delete process.env.CV_UPLOAD_DIR;
    if (tempUploadDir && fs.existsSync(tempUploadDir)) {
      fs.rmSync(tempUploadDir, { recursive: true, force: true });
    }
  });

  it('rejects anonymous requests with 401 and recruiter requests with 403', async () => {
    const anonList = await apiJson('/api/cv');
    assert.equal(anonList.status, 401);

    const anonUpload = await apiUpload('/api/cv/upload', {
      filename: 'anon.pdf',
      mimeType: 'application/pdf',
      buffer: createSyntheticPdfBuffer(),
    });
    assert.equal(anonUpload.status, 401);

    const recList = await apiJson('/api/cv', { token: recruiterToken });
    assert.equal(recList.status, 403);

    const recUpload = await apiUpload('/api/cv/upload', {
      token: recruiterToken,
      filename: 'recruiter.pdf',
      mimeType: 'application/pdf',
      buffer: createSyntheticPdfBuffer(),
    });
    assert.equal(recUpload.status, 403);
    assert.equal(fs.readdirSync(tempUploadDir).length, 0);
  });

  it('uploads synthetic PDF and DOCX CVs for learner 1, sets first active, and keeps files private', async () => {
    const pdfBuf = createSyntheticPdfBuffer('Arif Frontend React CV');
    const pdfRes = await apiUpload('/api/cv/upload', {
      token: learner1Token,
      filename: 'arif_frontend.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf,
      fields: { fileName: 'Frontend Resume', targetRole: 'Junior Frontend Developer' },
    });
    assert.equal(pdfRes.status, 201);
    assert.equal(pdfRes.data.data.isActive, true);
    assert.equal(pdfRes.data.data.version, 1);
    assert.equal(pdfRes.data.data.fileType, 'pdf');
    assert.equal(pdfRes.data.data.extractionStatus, 'extracted');
    assert.match(pdfRes.data.data.extractedText, /Arif Frontend React CV/);
    learner1PdfId = pdfRes.data.data._id;

    // Public /uploads static route must NOT expose files
    const publicRes = await fetch(`${baseUrl}/uploads/${pdfRes.data.data.storedFileName}`);
    assert.equal(publicRes.status, 404);

    // Authenticated owner can stream the private file
    const fileRes = await fetch(`${baseUrl}/api/cv/${learner1PdfId}/file`, {
      headers: { Authorization: `Bearer ${learner1Token}` },
    });
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('content-type'), 'application/pdf');
    const downloadedBuf = Buffer.from(await fileRes.arrayBuffer());
    assert.equal(Buffer.compare(downloadedBuf, pdfBuf), 0);

    // Upload DOCX as second version
    const docxBuf = createSyntheticDocxBuffer('Arif Fullstack TypeScript NodeJS');
    const docxRes = await apiUpload('/api/cv/upload', {
      token: learner1Token,
      filename: 'arif_fullstack.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: docxBuf,
      fields: { fileName: 'Fullstack DOCX' },
    });
    assert.equal(docxRes.status, 201);
    assert.equal(docxRes.data.data.isActive, false);
    assert.equal(docxRes.data.data.version, 2);
    assert.match(docxRes.data.data.extractedText, /TypeScript/);
    learner1DocxId = docxRes.data.data._id;
  });

  it('prevents anonymous users and a second learner from accessing learner 1 records or files', async () => {
    // Learner 2 sees empty list
    const l2List = await apiJson('/api/cv', { token: learner2Token });
    assert.equal(l2List.status, 200);
    assert.equal(l2List.data.count, 0);

    // Anonymous file fetch -> 401
    const anonFile = await fetch(`${baseUrl}/api/cv/${learner1PdfId}/file`);
    assert.equal(anonFile.status, 401);

    // Learner 2 detail, file, rename, replace, set-active, target-role, skill, delete -> all 403
    const l2Detail = await apiJson(`/api/cv/${learner1PdfId}`, { token: learner2Token });
    assert.equal(l2Detail.status, 403);

    const l2File = await fetch(`${baseUrl}/api/cv/${learner1PdfId}/file`, {
      headers: { Authorization: `Bearer ${learner2Token}` },
    });
    assert.equal(l2File.status, 403);

    const l2Rename = await apiJson(`/api/cv/${learner1PdfId}/rename`, {
      method: 'PUT',
      token: learner2Token,
      body: { fileName: 'Stolen CV' },
    });
    assert.equal(l2Rename.status, 403);

    const filesBefore = fs.readdirSync(tempUploadDir).length;
    const l2Replace = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner2Token,
      filename: 'evil.pdf',
      mimeType: 'application/pdf',
      buffer: createSyntheticPdfBuffer('evil'),
    });
    assert.equal(l2Replace.status, 403);
    assert.equal(fs.readdirSync(tempUploadDir).length, filesBefore);

    const l2Active = await apiJson(`/api/cv/${learner1PdfId}/set-active`, {
      method: 'PUT',
      token: learner2Token,
    });
    assert.equal(l2Active.status, 403);

    const l2Role = await apiJson(`/api/cv/${learner1PdfId}/target-role`, {
      method: 'PUT',
      token: learner2Token,
      body: { targetRole: 'Hijacked' },
    });
    assert.equal(l2Role.status, 403);

    const l2Skill = await apiJson(`/api/cv/${learner1PdfId}/skills`, {
      method: 'POST',
      token: learner2Token,
      body: { name: 'Hacking', level: 'Advanced' },
    });
    assert.equal(l2Skill.status, 403);

    const l2Delete = await apiJson(`/api/cv/${learner1PdfId}`, {
      method: 'DELETE',
      token: learner2Token,
    });
    assert.equal(l2Delete.status, 403);
  });

  it('supports rename, replace, set-active, target-role, skill CRUD, and delete with active promotion', async () => {
    const renameRes = await apiJson(`/api/cv/${learner1PdfId}/rename`, {
      method: 'PUT',
      token: learner1Token,
      body: { fileName: 'Frontend Resume v1' },
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.data.data.fileName, 'Frontend Resume v1');

    const replacePdfBuf = createSyntheticPdfBuffer('Replaced PDF GraphQL Express');
    const replacePdfRes = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner1Token,
      filename: 'replaced_cv.pdf',
      mimeType: 'application/pdf',
      buffer: replacePdfBuf,
    });
    assert.equal(replacePdfRes.status, 200);
    assert.equal(replacePdfRes.data.data.version, 2);
    assert.equal(replacePdfRes.data.data.extractionStatus, 'extracted');
    assert.match(replacePdfRes.data.data.extractedText, /Replaced PDF GraphQL Express/);

    const replaceRes = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner1Token,
      filename: 'replaced_cv.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: createSyntheticDocxBuffer('Replaced DOCX Docker Kubernetes'),
    });
    assert.equal(replaceRes.status, 200);
    assert.equal(replaceRes.data.data.version, 3);
    assert.equal(replaceRes.data.data.extractionStatus, 'extracted');
    assert.match(replaceRes.data.data.extractedText, /Kubernetes/);

    // Failed DB save during replacement must preserve original CV record and original file
    const expectedCurrentBytes = createSyntheticDocxBuffer('Replaced DOCX Docker Kubernetes');
    const filesCountBeforeFail = fs.readdirSync(tempUploadDir).length;
    const origSave = CV.prototype.save;
    CV.prototype.save = async function failOnce() {
      CV.prototype.save = origSave;
      throw new Error('Simulated DB save failure');
    };
    const failedReplaceRes = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner1Token,
      filename: 'should_rollback.pdf',
      mimeType: 'application/pdf',
      buffer: createSyntheticPdfBuffer('Rollback Phrase'),
    });
    CV.prototype.save = origSave;
    assert.equal(failedReplaceRes.status, 500);
    assert.equal(fs.readdirSync(tempUploadDir).length, filesCountBeforeFail);

    const intactDetail = await apiJson(`/api/cv/${learner1PdfId}`, { token: learner1Token });
    assert.equal(intactDetail.status, 200);
    assert.equal(intactDetail.data.data.version, 3);
    assert.equal(intactDetail.data.data.originalName, 'replaced_cv.docx');

    const intactFileRes = await fetch(`${baseUrl}/api/cv/${learner1PdfId}/file`, {
      headers: { Authorization: `Bearer ${learner1Token}` },
    });
    assert.equal(intactFileRes.status, 200);
    const intactBuf = Buffer.from(await intactFileRes.arrayBuffer());
    assert.equal(Buffer.compare(intactBuf, expectedCurrentBytes), 0);

    // Failed extraction during replacement must reject with 400, clean up rejected file,
    // and preserve original CV record and downloadable file
    const corruptReplaceRes = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner1Token,
      filename: 'corrupt_replace.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\ncorrupt-not-valid', 'utf8'),
    });
    assert.equal(corruptReplaceRes.status, 400);
    assert.equal(corruptReplaceRes.data.extractionStatus, 'failed');
    assert.equal(fs.readdirSync(tempUploadDir).length, filesCountBeforeFail);

    const afterCorruptDetail = await apiJson(`/api/cv/${learner1PdfId}`, { token: learner1Token });
    assert.equal(afterCorruptDetail.status, 200);
    assert.equal(afterCorruptDetail.data.data.version, 3);
    assert.equal(afterCorruptDetail.data.data.originalName, 'replaced_cv.docx');

    const afterCorruptFileRes = await fetch(`${baseUrl}/api/cv/${learner1PdfId}/file`, {
      headers: { Authorization: `Bearer ${learner1Token}` },
    });
    assert.equal(afterCorruptFileRes.status, 200);
    assert.equal(Buffer.compare(Buffer.from(await afterCorruptFileRes.arrayBuffer()), expectedCurrentBytes), 0);

    // Readable PDF with no selectable text (empty) should still replace cleanly
    const emptyTextPdfBuf = createSyntheticPdfBuffer('');
    const emptyReplaceRes = await apiUpload(`/api/cv/${learner1PdfId}/replace`, {
      method: 'PUT',
      token: learner1Token,
      filename: 'empty_text.pdf',
      mimeType: 'application/pdf',
      buffer: emptyTextPdfBuf,
    });
    assert.equal(emptyReplaceRes.status, 200);
    assert.equal(emptyReplaceRes.data.data.version, 4);
    assert.equal(emptyReplaceRes.data.data.extractionStatus, 'empty');
    assert.equal(emptyReplaceRes.data.data.extractedText, '');

    const activeRes = await apiJson(`/api/cv/${learner1DocxId}/set-active`, {
      method: 'PUT',
      token: learner1Token,
    });
    assert.equal(activeRes.status, 200);
    assert.equal(activeRes.data.data.isActive, true);

    const roleRes = await apiJson(`/api/cv/${learner1DocxId}/target-role`, {
      method: 'PUT',
      token: learner1Token,
      body: { targetRole: 'Full Stack Developer' },
    });
    assert.equal(roleRes.status, 200);
    assert.equal(roleRes.data.data.targetRole, 'Full Stack Developer');

    const addSkillRes = await apiJson(`/api/cv/${learner1DocxId}/skills`, {
      method: 'POST',
      token: learner1Token,
      body: { name: 'React', level: 'Intermediate' },
    });
    assert.equal(addSkillRes.status, 201);
    assert.equal(addSkillRes.data.data.skills.length, 1);
    learner1SkillId = addSkillRes.data.data.skills[0]._id;

    const editSkillRes = await apiJson(
      `/api/cv/${learner1DocxId}/skills/${learner1SkillId}`,
      {
        method: 'PUT',
        token: learner1Token,
        body: { name: 'React.js', level: 'Advanced' },
      }
    );
    assert.equal(editSkillRes.status, 200);
    assert.equal(editSkillRes.data.data.skills[0].name, 'React.js');
    assert.equal(editSkillRes.data.data.skills[0].level, 'Advanced');

    const delSkillRes = await apiJson(
      `/api/cv/${learner1DocxId}/skills/${learner1SkillId}`,
      {
        method: 'DELETE',
        token: learner1Token,
      }
    );
    assert.equal(delSkillRes.status, 200);
    assert.equal(delSkillRes.data.data.skills.length, 0);

    // Delete active CV -> remaining CV is promoted to active
    const delActiveRes = await apiJson(`/api/cv/${learner1DocxId}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(delActiveRes.status, 200);

    const listAfterDel = await apiJson('/api/cv', { token: learner1Token });
    assert.equal(listAfterDel.status, 200);
    assert.equal(listAfterDel.data.count, 1);
    assert.equal(listAfterDel.data.data[0]._id, learner1PdfId);
    assert.equal(listAfterDel.data.data[0].isActive, true);

    const delRemaining = await apiJson(`/api/cv/${learner1PdfId}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(delRemaining.status, 200);
    assert.equal(fs.readdirSync(tempUploadDir).length, 0);
  });

  it('reports extraction failure accurately without storing error text as extractedText', async () => {
    const badPdfRes = await apiUpload('/api/cv/upload', {
      token: learner1Token,
      filename: 'corrupt.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\ncorrupt-not-valid', 'utf8'),
    });
    assert.equal(badPdfRes.status, 201);
    assert.equal(badPdfRes.data.data.extractionStatus, 'failed');
    assert.equal(badPdfRes.data.data.extractedText, '');
    assert.ok(badPdfRes.data.data.extractionError.length > 0);
    assert.match(badPdfRes.data.message, /extraction failed/i);

    const cleanup = await apiJson(`/api/cv/${badPdfRes.data.data._id}`, {
      method: 'DELETE',
      token: learner1Token,
    });
    assert.equal(cleanup.status, 200);
    assert.equal(fs.readdirSync(tempUploadDir).length, 0);
  });
});
