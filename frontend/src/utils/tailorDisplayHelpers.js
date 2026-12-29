// ============================================================
// FILE: utils/tailorDisplayHelpers.js
// PURPOSE: Format tailored CV bullets and alignment notes into
//          crisp, one-glance skimmable highlights & skill chips
// ============================================================

const KEYWORD_PATTERNS = [
  { label: 'JavaScript', regex: /\bjavascript\b/i },
  { label: 'TypeScript', regex: /\btypescript\b/i },
  { label: 'HTML', regex: /\bhtml5?\b/i },
  { label: 'CSS', regex: /\bcss3?\b/i },
  { label: 'React', regex: /\breact(?:\.js)?\b/i },
  { label: 'Node.js', regex: /\bnode(?:\.js)?\b/i },
  { label: 'Express', regex: /\bexpress(?:\.js)?\b/i },
  { label: 'MongoDB', regex: /\bmongodb\b/i },
  { label: 'SQL', regex: /\bsql\b/i },
  { label: 'Python', regex: /\bpython\b/i },
  { label: 'Java', regex: /\bjava\b(?!script)/i },
  { label: 'Git', regex: /\bgit\b/i },
  { label: 'Docker', regex: /\bdocker\b/i },
  { label: 'REST API', regex: /\brest(?:ful)?\s+apis?\b/i },
  { label: 'Tailwind', regex: /\btailwind(?:\s*css)?\b/i },
  { label: 'Responsive UI', regex: /\bresponsive\s+(?:user\s+interfaces?|uis?|designs?|layouts?)\b/i },
  { label: 'UI Components', regex: /\b(?:interactive\s+)?(?:web|ui)\s+components?\b/i },
  { label: 'Product Teams', regex: /\bproduct\s+teams?\b/i },
  { label: 'Code Review', regex: /\bcode\s+reviews?\b/i },
  { label: 'Team Collaboration', regex: /\b(?:team\s+collaboration|collaborat(?:ing|ive|ion))\b/i },
  { label: 'Production Ready', regex: /\bproduction[- ]ready\b/i },
  { label: 'Communication', regex: /\bcommunicat(?:e|ing|ion)\b/i },
  { label: 'Testing', regex: /\btesting\b/i },
  { label: 'Full-Stack', regex: /\bfull[- ]stack\b/i },
  { label: 'Frontend', regex: /\bfront[- ]?end\b/i },
  { label: 'Backend', regex: /\bback[- ]?end\b/i },
];

const DANGLING_WORDS = new Set([
  'with',
  'and',
  'to',
  'in',
  'of',
  'for',
  'a',
  'an',
  'the',
  'using',
  'on',
  'by',
  'as',
  'or',
  'into',
  'from',
]);

function trimDanglingTail(phrase) {
  let cleaned = String(phrase || '')
    .trim()
    .replace(/[,:;.\-–—]+$/g, '')
    .trim();

  let words = cleaned.split(/\s+/).filter(Boolean);
  while (words.length > 3 && DANGLING_WORDS.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
    words.pop();
  }
  cleaned = words.join(' ').replace(/[,:;.\-–—]+$/g, '').trim();
  return cleaned;
}

/**
 * Extract up to 4 clean, high-signal keyword chips from a bullet and its note.
 */
export function extractBulletKeywords(bulletText = '', impactNote = '') {
  const combined = `${bulletText || ''} ${impactNote || ''}`.trim();
  if (!combined) return [];

  const found = [];
  for (const item of KEYWORD_PATTERNS) {
    if (item.regex.test(combined) && !found.includes(item.label)) {
      found.push(item.label);
    }
    if (found.length >= 4) break;
  }
  return found;
}

/**
 * Condense verbose tailored bullets into a crisp one-glance highlight line.
 * Leaves already-short bullets (<= maxWords) and concise Bangla bullets untouched.
 */
export function formatSkimBullet(text = '', maxWords = 12) {
  const normalized = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return '';

  const allWords = normalized.split(' ');
  if (allWords.length <= maxWords) {
    return normalized;
  }

  let candidate = normalized;
  const commaClauseMatch = candidate.match(/,\s*(?:ensuring|establishing|supporting|while)\b/i);
  const clauseMatch = candidate.match(
    /\s+(?:while|in order to|ensuring|establishing|to support|within|directly aligning|supporting)\b/i
  );

  const splitIndex =
    clauseMatch && typeof clauseMatch.index === 'number'
      ? clauseMatch.index
      : commaClauseMatch && typeof commaClauseMatch.index === 'number'
        ? commaClauseMatch.index
        : -1;

  if (splitIndex > 0) {
    const before = candidate.slice(0, splitIndex).trim();
    if (before.split(/\s+/).filter(Boolean).length >= 4) {
      candidate = before;
    }
  }

  const candidateWords = candidate.split(/\s+/).filter(Boolean);
  if (candidateWords.length > maxWords) {
    candidate = candidateWords.slice(0, maxWords).join(' ');
  }

  const finalLine = trimDanglingTail(candidate);
  return finalLine || normalized;
}

/**
 * Condense verbose alignment explanations into a quick match highlight.
 */
export function formatSkimAlignment(note = '') {
  let cleaned = String(note || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  cleaned = cleaned
    .replace(/^alignment\s*:\s*/i, '')
    .replace(/^matches?\s*:\s*/i, '')
    .replace(/^(?:highlights|addresses|mirrors|directly reflects|connects|demonstrates)\s+/i, '')
    .trim();

  if (!cleaned) return '';

  const words = cleaned.split(' ');
  if (words.length > 10) {
    const clause = cleaned.split(/,\s*|\s+while\s+|\s+and\s+/i)[0]?.trim() || '';
    if (clause && clause.split(/\s+/).length >= 3 && clause.split(/\s+/).length <= 10) {
      cleaned = clause;
    } else {
      cleaned = words.slice(0, 10).join(' ');
    }
  }

  cleaned = trimDanglingTail(cleaned);
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
