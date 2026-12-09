// ============================================================
// FILE: services/cvAnalyzer.js
// PURPOSE: Call the OpenAI API to analyze a CV in English or Bangla
// ============================================================
// HOW IT WORKS:
// 1. Reads OPENAI_API_KEY from backend/.env
// 2. Builds numbered lines from the CV's extractedText so OpenAI can
//    reference exact line numbers for line-by-line suggestions
// 3. Requests structured JSON output from OpenAI Chat Completions
// 4. Normalizes scores (0-100) and matches suggested skills against
//    the shared Skill catalog (backend/models/Skill.js) by slug
// ============================================================

const axios = require('axios');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';

function getOpenAIChatUrl() {
  const base = (process.env.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return `${base}/chat/completions`;
}

/**
 * Clamp a numeric score safely between 0 and 100.
 */
function clampScore(value, fallback = 50) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

/**
 * Prefix each non-empty CV line with [L1], [L2]... so AI suggestions
 * map accurately back to real lines in the extracted CV text.
 */
function buildNumberedCVText(extractedText) {
  const lines = String(extractedText || '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '');

  return lines.slice(0, 140).map((line, idx) => `[L${idx + 1}] ${line}`).join('\n');
}

/**
 * Build a slug/name lookup map from the shared Skill catalog.
 */
function buildSkillCatalogLookup(catalogSkills) {
  const bySlug = new Map();
  for (const skill of catalogSkills || []) {
    const candidates = [skill.slug, skill.name, skill.normalizedName, ...(skill.aliases || [])];
    for (const item of candidates) {
      const slug = normalizeSkillSlug(item);
      if (slug && !bySlug.has(slug)) {
        bySlug.set(slug, skill);
      }
    }
  }
  return bySlug;
}

/**
 * Call OpenAI Chat Completions API and parse structured JSON feedback.
 * Accepts optional httpClient injection for isolated automated tests.
 */
async function analyzeCVWithOpenAI(
  { cv, language = 'en' },
  { httpPost = axios.post } = {}
) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'OpenAI API key is not configured. Add OPENAI_API_KEY to backend/.env to run AI CV analysis.'
    );
    err.status = 503;
    err.expose = true;
    throw err;
  }

  const lang = language === 'bn' ? 'bn' : 'en';
  const model = (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim();

  // Load shared Skill catalog so OpenAI prefers existing SkillBridge skill names
  const catalogSkills = await Skill.find({})
    .select('_id name slug normalizedName aliases category')
    .lean();
  const skillLookup = buildSkillCatalogLookup(catalogSkills);
  const catalogNames = catalogSkills.map((s) => s.name).slice(0, 60);

  const numberedText = buildNumberedCVText(cv.extractedText);
  const existingSkillsList = (cv.skills || [])
    .map((s) => `${s.name} (${s.level})`)
    .join(', ');

  const languageInstruction =
    lang === 'bn'
      ? 'Write summary, issue, recommendation, suggestedRewrite, and suggestedSkills[].reason in natural, clear Bangla (বাংলা). Keep JSON keys and skill names (e.g. React, Docker, TypeScript) in English.'
      : 'Write all feedback in clear, actionable English.';

  const systemPrompt = [
    'You are an expert ATS (Applicant Tracking System) & Technical Career Coach.',
    'Analyze the learner CV and return ONLY valid JSON matching this exact schema:',
    '{',
    '  "overallScore": number (0-100),',
    '  "breakdown": {',
    '    "formatting": number (0-100),',
    '    "clarity": number (0-100),',
    '    "impact": number (0-100),',
    '    "skills": number (0-100),',
    '    "atsFriendliness": number (0-100)',
    '  },',
    '  "summary": string (2-3 sentences overall assessment),',
    '  "suggestions": [',
    '    {',
    '      "lineNumber": number or null,',
    '      "originalLine": string,',
    '      "issue": string,',
    '      "recommendation": string,',
    '      "suggestedRewrite": string,',
    '      "severity": "high" | "medium" | "low"',
    '    }',
    '  ] (provide 5 to 8 specific line-by-line suggestions),',
    '  "suggestedSkills": [',
    '    {',
    '      "name": string,',
    '      "reason": string',
    '    }',
    '  ] (suggest 4 to 6 high-impact skills the candidate is missing or should add)',
    '}',
    languageInstruction,
    catalogNames.length > 0
      ? `Prefer matching skill names from this catalog when relevant: ${catalogNames.join(', ')}.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Target Job Role: ${cv.targetRole || 'General Software / Tech Role'}`,
    `CV Version: v${cv.version || 1} (${cv.fileName})`,
    `Skills Already Listed on CV: ${existingSkillsList || 'None listed'}`,
    '',
    'Extracted CV Content (numbered by line):',
    numberedText,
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
        'OpenAI API has no remaining credits (429). Add billing credits at https://platform.openai.com/settings/organization/billing/ or use a funded OPENAI_API_KEY in backend/.env.';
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
    const err = new Error('OpenAI returned an empty analysis response.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  let parsed;
  try {
    parsed = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent;
  } catch {
    const err = new Error('OpenAI returned malformed JSON feedback.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  // Normalize 5-category breakdown scores
  const rawBreakdown = parsed.breakdown || {};
  const breakdown = {
    formatting: clampScore(rawBreakdown.formatting, 65),
    clarity: clampScore(rawBreakdown.clarity, 65),
    impact: clampScore(rawBreakdown.impact, 60),
    skills: clampScore(rawBreakdown.skills, 65),
    atsFriendliness: clampScore(rawBreakdown.atsFriendliness, 65),
  };

  const averageScore = Math.round(
    (breakdown.formatting +
      breakdown.clarity +
      breakdown.impact +
      breakdown.skills +
      breakdown.atsFriendliness) /
      5
  );
  const overallScore = clampScore(parsed.overallScore, averageScore);

  // Normalize line-by-line suggestions
  const suggestions = Array.isArray(parsed.suggestions)
    ? parsed.suggestions
        .filter((item) => item && item.issue && item.recommendation)
        .slice(0, 10)
        .map((item) => {
          const sev = String(item.severity || 'medium').toLowerCase();
          return {
            lineNumber: Number.isFinite(Number(item.lineNumber)) ? Number(item.lineNumber) : null,
            originalLine: String(item.originalLine || '').trim().slice(0, 400),
            issue: String(item.issue).trim(),
            recommendation: String(item.recommendation).trim(),
            suggestedRewrite: String(item.suggestedRewrite || '').trim(),
            severity: ['high', 'medium', 'low'].includes(sev) ? sev : 'medium',
          };
        })
    : [];

  // Normalize suggested skills & link to shared Skill catalog by slug
  const seenSlugs = new Set();
  const suggestedSkills = Array.isArray(parsed.suggestedSkills)
    ? parsed.suggestedSkills
        .filter((item) => item && (item.name || typeof item === 'string'))
        .map((item) => {
          const name = String(typeof item === 'string' ? item : item.name).trim();
          const slug = normalizeSkillSlug(name);
          const catalogMatch = slug ? skillLookup.get(slug) : null;
          return {
            name: catalogMatch ? catalogMatch.name : name,
            slug: catalogMatch ? catalogMatch.slug : slug,
            skillId: catalogMatch ? catalogMatch._id : null,
            category: catalogMatch ? catalogMatch.category : 'General',
            reason: String((typeof item === 'object' && item.reason) || '').trim(),
          };
        })
        .filter((item) => {
          if (!item.name || !item.slug || seenSlugs.has(item.slug)) return false;
          seenSlugs.add(item.slug);
          return true;
        })
        .slice(0, 8)
    : [];

  return {
    language: lang,
    overallScore,
    breakdown,
    summary: String(parsed.summary || '').trim(),
    suggestions,
    suggestedSkills,
    modelUsed: response?.data?.model || model,
  };
}

module.exports = {
  analyzeCVWithOpenAI,
  buildNumberedCVText,
  buildSkillCatalogLookup,
};
