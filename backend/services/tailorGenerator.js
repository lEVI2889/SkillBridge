// ============================================================
// FILE: services/tailorGenerator.js
// PURPOSE: Call OpenAI-compatible Chat Completions API to generate
//          job-tailored CV summary, bullet rewrites & cover letter,
//          and export saved documents as downloadable PDF files
// ============================================================

const axios = require('axios');

async function loadPdfKit() {
  const mod = await import('pdfkit');
  return mod.default || mod;
}

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';

function getOpenAIChatUrl() {
  const base = (process.env.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return `${base}/chat/completions`;
}

/**
 * Generate a job-tailored CV summary, rewritten bullet points, and cover letter
 * using the learner's CV and the selected JobPost.
 */
async function generateTailoredApplication(
  { cv, job, tone = 'professional', language = 'en' },
  { httpPost = axios.post } = {}
) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'OpenAI API key is not configured. Add OPENAI_API_KEY to backend/.env to generate tailored applications.'
    );
    err.status = 503;
    err.expose = true;
    throw err;
  }

  const validTone = ['professional', 'enthusiastic', 'concise'].includes(tone)
    ? tone
    : 'professional';
  const lang = language === 'bn' ? 'bn' : 'en';
  const model = (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim();

  const requiredSkills = (job.requiredSkills || [])
    .map((s) => (typeof s === 'object' ? s.name : s))
    .filter(Boolean);
  const niceSkills = (job.niceToHaveSkills || [])
    .map((s) => (typeof s === 'object' ? s.name : s))
    .filter(Boolean);
  const cvSkills = (cv.skills || []).map((s) => `${s.name} (${s.level})`);
  const companyLabel = job.companyName || job.recruiterName || 'Hiring Team';

  const languageInstruction =
    lang === 'bn'
      ? 'Write tailoredSummary, rewrittenBullets[].rewrittenBullet, rewrittenBullets[].impactNote, and coverLetter in clear, natural Bangla (বাংলা). Keep JSON keys and technical terms/skills in English.'
      : `Write all tailored content in clear, compelling English using a ${validTone} tone.`;

  const systemPrompt = [
    'You are an expert technical career writer and ATS resume strategist.',
    'Tailor the candidate CV specifically for the target job and return ONLY valid JSON matching this schema:',
    '{',
    '  "tailoredSummary": string (2-3 concise, scannable sentences tailored to the role),',
    '  "rewrittenBullets": [',
    '    {',
    '      "originalBullet": string (short 5-10 word excerpt from CV),',
    '      "rewrittenBullet": string (punchy 8-12 word one-glance bullet starting with a strong action verb + key skill/outcome; no wordy filler clauses),',
    '      "impactNote": string (ultra-short 3-6 word match highlight, e.g. "Matches: JavaScript, HTML/CSS, Teamwork")',
    '    }',
    '  ] (provide 3 to 5 tailored bullet rewrites),',
    '  "coverLetter": string (a well-structured multi-paragraph cover letter addressed to the company)',
    '}',
    languageInstruction,
    'Never invent fake degrees, employers, or years of experience that are absent from the CV.',
  ].join('\n');

  const userPrompt = [
    `Target Job Title: ${job.title}`,
    `Company: ${companyLabel}`,
    `Location: ${job.location || 'Not specified'} | Type: ${job.jobType || 'Not specified'}`,
    `Required Skills: ${requiredSkills.join(', ') || 'None specified'}`,
    `Nice-to-Have Skills: ${niceSkills.join(', ') || 'None specified'}`,
    `Job Description:\n${String(job.description || '').slice(0, 2200)}`,
    '',
    `Candidate CV (${cv.fileName}, v${cv.version || 1})`,
    `Target Role on CV: ${cv.targetRole || 'Not specified'}`,
    `Candidate Tagged Skills: ${cvSkills.join(', ') || 'None listed'}`,
    `Extracted CV Content:\n${String(cv.extractedText || '').slice(0, 4000)}`,
  ].join('\n');

  let response;
  try {
    response = await httpPost(
      getOpenAIChatUrl(),
      {
        model,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        timeout: 45000,
      }
    );
  } catch (apiError) {
    const status = apiError.response?.status;
    const code =
      apiError.response?.data?.error?.code || apiError.response?.data?.error?.type || '';
    const rawMsg =
      apiError.response?.data?.error?.message || apiError.message || 'OpenAI request failed.';

    let message;
    if (status === 401) {
      message =
        'OpenAI rejected the API key (401 Unauthorized). Check OPENAI_API_KEY in backend/.env.';
    } else if (
      status === 429 &&
      (code === 'insufficient_quota' ||
        code === 'credit_balance_exhausted' ||
        /quota|credit|billing/i.test(rawMsg))
    ) {
      message =
        'OpenAI API has no remaining credits (429). Add billing credits or use a funded OPENAI_API_KEY in backend/.env.';
    } else if (status === 429) {
      message = 'OpenAI rate limit reached (429). Please wait a moment and try again.';
    } else {
      const safeMsg = String(rawMsg).replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]');
      message = `OpenAI API error: ${safeMsg}`;
    }

    const err = new Error(message);
    err.status = 502;
    err.expose = true;
    throw err;
  }

  const rawContent = response?.data?.choices?.[0]?.message?.content;
  if (!rawContent) {
    const err = new Error('OpenAI returned an empty tailoring response.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  let parsed;
  try {
    parsed = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent;
  } catch {
    const err = new Error('OpenAI returned malformed JSON for tailored application.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  const tailoredSummary = String(parsed.tailoredSummary || '').trim();
  const coverLetter = String(parsed.coverLetter || '').trim();
  if (!tailoredSummary || !coverLetter) {
    const err = new Error('OpenAI response was missing tailored summary or cover letter.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  const rewrittenBullets = Array.isArray(parsed.rewrittenBullets)
    ? parsed.rewrittenBullets
        .filter((b) => b && (b.rewrittenBullet || typeof b === 'string'))
        .slice(0, 8)
        .map((b) =>
          typeof b === 'string'
            ? { originalBullet: '', rewrittenBullet: b.trim(), impactNote: '' }
            : {
                originalBullet: String(b.originalBullet || '').trim(),
                rewrittenBullet: String(b.rewrittenBullet || '').trim(),
                impactNote: String(b.impactNote || '').trim(),
              }
        )
        .filter((b) => b.rewrittenBullet)
    : [];

  return {
    tailoredSummary,
    rewrittenBullets,
    coverLetter,
    tone: validTone,
    language: lang,
    modelUsed: response?.data?.model || model,
  };
}

/**
 * Stream a saved TailoredDocument as a clean A4 PDF attachment using pdfkit.
 */
async function renderTailoredDocumentPdf(doc, res) {
  const PDFDocument = await loadPdfKit();
  const safeBase = String(doc.title || doc.jobTitle || 'tailored-application')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'tailored-application';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeBase}.pdf"`);

  const pdf = new PDFDocument({ size: 'A4', margin: 50 });
  pdf.pipe(res);

  pdf.fontSize(18).text(doc.title || 'Tailored Application Package');
  pdf.moveDown(0.3);
  pdf
    .fontSize(10)
    .fillColor('#555555')
    .text(
      `Role: ${doc.jobTitle}${doc.companyName ? ` | Company: ${doc.companyName}` : ''} | Source CV: ${doc.cvName} (v${doc.cvVersion || 1})`
    );
  pdf.text(
    `Tone: ${doc.tone || 'professional'} | Language: ${doc.language === 'bn' ? 'Bangla (bn)' : 'English (en)'} | Updated: ${new Date(doc.updatedAt || doc.createdAt || Date.now()).toISOString().slice(0, 10)}`
  );

  pdf.moveDown(1);
  pdf.fillColor('#111111').fontSize(13).text('Tailored CV Summary');
  pdf.moveDown(0.3);
  pdf.fontSize(11).text(doc.tailoredSummary || '', { lineGap: 3 });

  if (Array.isArray(doc.rewrittenBullets) && doc.rewrittenBullets.length > 0) {
    pdf.moveDown(1);
    pdf.fontSize(13).text('Rewritten CV Bullet Points');
    pdf.moveDown(0.3);
    doc.rewrittenBullets.forEach((item, index) => {
      pdf.fontSize(11).text(`${index + 1}. ${item.rewrittenBullet}`, { lineGap: 2 });
      if (item.originalBullet) {
        pdf
          .fontSize(9)
          .fillColor('#555555')
          .text(`   Original: ${item.originalBullet}`);
      }
      if (item.impactNote) {
        pdf
          .fontSize(9)
          .fillColor('#555555')
          .text(`   Alignment: ${item.impactNote}`);
      }
      pdf.fillColor('#111111').moveDown(0.4);
    });
  }

  pdf.moveDown(0.8);
  pdf.fontSize(13).text('Tailored Cover Letter');
  pdf.moveDown(0.3);
  pdf.fontSize(11).text(doc.coverLetter || '', { lineGap: 3 });

  pdf.end();
}

module.exports = {
  generateTailoredApplication,
  renderTailoredDocumentPdf,
};
