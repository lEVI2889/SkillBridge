// ============================================================
// FILE: services/mockInterviewService.js
// PURPOSE: Call OpenAI-compatible Chat Completions API to:
//          1. Generate 5 tailored mock interview questions from
//             the learner's active CV & target job (incl. missing skills)
//          2. Grade submitted answers (/10 each, /100 overall) and
//             provide model strong answers in English or Bangla
// ============================================================

const axios = require('axios');
const { QUESTION_CATEGORIES } = require('../models/MockInterview');

const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_QUESTION_COUNT = 5;

function getOpenAIChatUrl() {
  const base = (process.env.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return `${base}/chat/completions`;
}

function getModelName() {
  return (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim();
}

function redactSecrets(text) {
  return String(text || '').replace(/(?:sk-|gsk_)[A-Za-z0-9_-]+/g, '[redacted]');
}

function clampNumber(value, min, max, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function normalizeCategory(category) {
  const clean = String(category || '')
    .trim()
    .toLowerCase();
  return QUESTION_CATEGORIES.includes(clean) ? clean : 'technical';
}

function deriveReadinessLevel(overallScore) {
  if (overallScore >= 80) return 'interview_ready';
  if (overallScore >= 50) return 'almost_ready';
  return 'needs_practice';
}

/**
 * Identify required job skills that do not appear in the learner's tagged CV skills
 * or extracted CV text so the interview can deliberately probe skill gaps.
 */
function computeMissingSkills(cv, job) {
  if (!job || !Array.isArray(job.requiredSkills)) return [];

  const taggedLower = new Set(
    (cv?.skills || [])
      .map((s) => String(s?.name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const cvTextLower = String(cv?.extractedText || '').toLowerCase();

  const missing = [];
  for (const skill of job.requiredSkills) {
    const name = typeof skill === 'object' ? String(skill?.name || '').trim() : String(skill || '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    const inTags = taggedLower.has(lower);
    const inText = lower.length >= 2 && cvTextLower.includes(lower);
    if (!inTags && !inText && !missing.includes(name)) {
      missing.push(name);
    }
    if (missing.length >= 6) break;
  }
  return missing;
}

/**
 * Shared OpenAI/Groq-compatible JSON call with safe error mapping & key redaction.
 */
async function callOpenAIJson({ systemPrompt, userPrompt, temperature = 0.3, httpPost = axios.post }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error(
      'OpenAI API key is not configured. Add OPENAI_API_KEY to backend/.env to run AI Mock Interview.'
    );
    err.status = 503;
    err.expose = true;
    throw err;
  }

  const model = getModelName();
  let response;
  try {
    response = await httpPost(
      getOpenAIChatUrl(),
      {
        model,
        temperature,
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
      message = `OpenAI API error: ${redactSecrets(rawMsg)}`;
    }

    const err = new Error(message);
    err.status = 502;
    err.expose = true;
    throw err;
  }

  const rawContent = response?.data?.choices?.[0]?.message?.content;
  if (!rawContent) {
    const err = new Error('OpenAI returned an empty mock interview response.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  let parsed;
  try {
    parsed = typeof rawContent === 'string' ? JSON.parse(rawContent) : rawContent;
  } catch {
    const err = new Error('OpenAI returned malformed JSON for mock interview.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  return { parsed, modelUsed: model };
}

/**
 * Generate tailored mock interview questions based on the learner's CV & target role/job.
 */
async function generateInterviewQuestions(
  {
    cv,
    job = null,
    targetRole = '',
    difficulty = 'junior',
    language = 'en',
    questionCount = DEFAULT_QUESTION_COUNT,
  },
  { httpPost = axios.post } = {}
) {
  const lang = language === 'bn' ? 'bn' : 'en';
  const count = Math.max(1, Math.min(10, Number(questionCount) || DEFAULT_QUESTION_COUNT));
  const resolvedRole = job?.title || String(targetRole || '').trim() || cv?.targetRole || 'Software Developer';
  const companyLabel = job?.companyName || job?.recruiterName || '';
  const missingSkills = computeMissingSkills(cv, job);

  const requiredSkills = (job?.requiredSkills || [])
    .map((s) => (typeof s === 'object' ? s.name : s))
    .filter(Boolean);
  const niceSkills = (job?.niceToHaveSkills || [])
    .map((s) => (typeof s === 'object' ? s.name : s))
    .filter(Boolean);
  const cvSkills = (cv?.skills || []).map((s) => `${s.name} (${s.level || 'Beginner'})`);

  const languageInstruction =
    lang === 'bn'
      ? 'Write every questionText in clear, natural Bangla (বাংলা). Keep JSON keys, category values, and technical skill names (like React, Docker, SQL) in English.'
      : 'Write every questionText in clear, concise, realistic English.';

  const systemPrompt = [
    'You are an experienced technical interviewer and career coach.',
    `Generate exactly ${count} realistic, role-specific interview questions tailored to the candidate CV and target role.`,
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "questions": [',
    '    {',
    '      "questionNumber": number (1..N),',
    '      "category": "technical" | "behavioral" | "skill-gap" | "project",',
    '      "focusSkill": string (short skill or topic label, e.g. "React", "Docker", "Teamwork"),',
    '      "questionText": string (a clear, specific interview question)',
    '    }',
    '  ]',
    '}',
    'Include a balanced mix: at least one project/CV question, technical questions matching the difficulty level, one behavioral question, and skill-gap questions whenever missing skills exist.',
    languageInstruction,
  ].join('\n');

  const userPrompt = [
    `Target Job Title: ${resolvedRole}`,
    companyLabel ? `Company: ${companyLabel}` : null,
    `Difficulty Level: ${difficulty}`,
    requiredSkills.length ? `Job Required Skills: ${requiredSkills.join(', ')}` : null,
    niceSkills.length ? `Job Nice-to-Have Skills: ${niceSkills.join(', ')}` : null,
    missingSkills.length ? `Missing Required Skills to Probe: ${missingSkills.join(', ')}` : null,
    job?.description ? `Job Description:\n${String(job.description).slice(0, 1800)}` : null,
    '',
    `Candidate CV (${cv?.fileName || 'Active CV'}, v${cv?.version || 1})`,
    `Candidate Tagged Skills: ${cvSkills.join(', ') || 'None tagged yet'}`,
    `Extracted CV Text:\n${String(cv?.extractedText || '').slice(0, 3500)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed, modelUsed } = await callOpenAIJson({
    systemPrompt,
    userPrompt,
    temperature: 0.4,
    httpPost,
  });

  const rawList = Array.isArray(parsed?.questions) ? parsed.questions : [];
  const questions = rawList
    .map((item, idx) => {
      const text =
        typeof item === 'string'
          ? item.trim()
          : String(item?.questionText || item?.question || '').trim();
      if (!text) return null;
      return {
        questionNumber: idx + 1,
        category: typeof item === 'object' ? normalizeCategory(item.category) : 'technical',
        focusSkill: typeof item === 'object' ? String(item.focusSkill || '').trim() : '',
        questionText: text,
        userAnswer: '',
        score: null,
        feedback: '',
        strengths: [],
        improvements: [],
        modelAnswer: '',
      };
    })
    .filter(Boolean)
    .slice(0, count);

  if (questions.length === 0) {
    const err = new Error('OpenAI response did not include any valid interview questions.');
    err.status = 502;
    err.expose = true;
    throw err;
  }

  return {
    questions,
    missingSkillsTested: missingSkills,
    modelUsed,
  };
}

/**
 * Grade learner answers for a completed mock interview and return model strong answers.
 */
async function evaluateInterviewAnswers(
  {
    jobTitle,
    companyName = '',
    difficulty = 'junior',
    language = 'en',
    cv = null,
    questions = [],
  },
  { httpPost = axios.post } = {}
) {
  const lang = language === 'bn' ? 'bn' : 'en';
  const languageInstruction =
    lang === 'bn'
      ? 'Write overallSummary, feedback, strengths, improvements, and modelAnswer in clear, natural Bangla (বাংলা). Keep JSON keys and technical terms in English.'
      : 'Write overallSummary, feedback, strengths, improvements, and modelAnswer in clear, encouraging, constructive English.';

  const systemPrompt = [
    'You are an experienced technical interviewer grading a candidate mock interview.',
    'Grade each question strictly from 0 to 10. Score blank/unanswered questions as 0.',
    'Return ONLY valid JSON matching this schema:',
    '{',
    '  "overallScore": number (0 to 100),',
    '  "overallSummary": string (2-4 sentence summary of readiness and key advice),',
    '  "evaluations": [',
    '    {',
    '      "questionNumber": number,',
    '      "score": number (0 to 10),',
    '      "feedback": string (specific critique of the candidate answer),',
    '      "strengths": [string] (1 to 3 short bullet points),',
    '      "improvements": [string] (1 to 3 actionable bullet points),',
    '      "modelAnswer": string (concise, high-scoring example answer)',
    '    }',
    '  ]',
    '}',
    languageInstruction,
  ].join('\n');

  const qaBlock = questions
    .map((q) => {
      const answer = String(q.userAnswer || '').trim();
      return [
        `Q${q.questionNumber} [${q.category}${q.focusSkill ? ` - ${q.focusSkill}` : ''}]: ${q.questionText}`,
        `Candidate Answer: ${answer || '(No answer provided)'}`,
      ].join('\n');
    })
    .join('\n\n');

  const userPrompt = [
    `Target Role: ${jobTitle}${companyName ? ` at ${companyName}` : ''}`,
    `Difficulty Level: ${difficulty}`,
    cv?.skills?.length
      ? `Candidate Tagged Skills: ${cv.skills.map((s) => s.name).join(', ')}`
      : null,
    '',
    'Interview Q&A to Grade:',
    qaBlock,
  ]
    .filter(Boolean)
    .join('\n');

  const { parsed, modelUsed } = await callOpenAIJson({
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    httpPost,
  });

  const evalByNumber = new Map();
  for (const ev of Array.isArray(parsed?.evaluations) ? parsed.evaluations : []) {
    const qNum = Number(ev?.questionNumber);
    if (Number.isInteger(qNum) && qNum >= 1) {
      evalByNumber.set(qNum, ev);
    }
  }

  const evaluations = questions.map((q) => {
    const rawEval = evalByNumber.get(q.questionNumber) || {};
    const hasAnswer = Boolean(String(q.userAnswer || '').trim());
    const score = hasAnswer ? clampNumber(rawEval.score, 0, 10, 5) : 0;

    return {
      questionNumber: q.questionNumber,
      score,
      feedback: String(rawEval.feedback || (hasAnswer ? 'Answer evaluated.' : 'No answer was provided for this question.')).trim(),
      strengths: Array.isArray(rawEval.strengths)
        ? rawEval.strengths.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
        : [],
      improvements: Array.isArray(rawEval.improvements)
        ? rawEval.improvements.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
        : [],
      modelAnswer: String(rawEval.modelAnswer || '').trim(),
    };
  });

  const avgOutOf100 =
    evaluations.length > 0
      ? Math.round((evaluations.reduce((sum, e) => sum + e.score, 0) / evaluations.length) * 10)
      : 0;

  const hasValidOverall = Number.isFinite(Number(parsed?.overallScore));
  const overallScore = hasValidOverall
    ? clampNumber(parsed.overallScore, 0, 100, avgOutOf100)
    : avgOutOf100;

  const overallSummary = String(
    parsed?.overallSummary || 'Mock interview completed. Review each question feedback and model answer to strengthen weak areas.'
  ).trim();

  return {
    overallScore,
    overallSummary,
    readinessLevel: deriveReadinessLevel(overallScore),
    evaluations,
    modelUsed,
  };
}

module.exports = {
  DEFAULT_QUESTION_COUNT,
  computeMissingSkills,
  deriveReadinessLevel,
  generateInterviewQuestions,
  evaluateInterviewAnswers,
};
