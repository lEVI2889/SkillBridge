const JobPost = require('../models/JobPost');
const Skill = require('../models/Skill');
const { normalizeSkillSlug } = require('../models/Skill');

const ADZUNA_API_BASE = 'https://api.adzuna.com/v1/api/jobs';
const DEFAULT_ADZUNA_COUNTRY = 'gb';
const DEFAULT_RESULTS_PER_PAGE = 20;

// Documented Adzuna Jobs API markets (Bangladesh 'bd' is not supported by Adzuna)
const ADZUNA_MARKETS = {
  at: { name: 'Austria', currency: 'EUR' },
  au: { name: 'Australia', currency: 'AUD' },
  be: { name: 'Belgium', currency: 'EUR' },
  br: { name: 'Brazil', currency: 'BRL' },
  ca: { name: 'Canada', currency: 'CAD' },
  ch: { name: 'Switzerland', currency: 'CHF' },
  de: { name: 'Germany', currency: 'EUR' },
  es: { name: 'Spain', currency: 'EUR' },
  fr: { name: 'France', currency: 'EUR' },
  gb: { name: 'United Kingdom', currency: 'GBP' },
  in: { name: 'India', currency: 'INR' },
  it: { name: 'Italy', currency: 'EUR' },
  mx: { name: 'Mexico', currency: 'MXN' },
  nl: { name: 'Netherlands', currency: 'EUR' },
  nz: { name: 'New Zealand', currency: 'NZD' },
  pl: { name: 'Poland', currency: 'PLN' },
  sg: { name: 'Singapore', currency: 'SGD' },
  us: { name: 'United States', currency: 'USD' },
  za: { name: 'South Africa', currency: 'ZAR' },
};

function validateAdzunaCountry(country) {
  const code = String(country || DEFAULT_ADZUNA_COUNTRY).trim().toLowerCase();
  if (code === 'bd') {
    throw new Error(
      'Adzuna Jobs API does not support Bangladesh (bd). Use a documented supported market such as gb, us, in, or sg.'
    );
  }
  const market = ADZUNA_MARKETS[code];
  if (!market) {
    throw new Error(
      `Unsupported Adzuna market "${code}". Supported codes: ${Object.keys(ADZUNA_MARKETS).join(', ')}.`
    );
  }
  return {
    code,
    name: market.name,
    label: `${market.name} (${code})`,
    currency: market.currency,
  };
}

function buildSkillLookup(skills) {
  const lookup = new Map();
  for (const skill of skills || []) {
    const id = skill._id;
    const candidates = [skill.slug, skill.name, skill.normalizedName, ...(skill.aliases || [])];
    for (const candidate of candidates) {
      const slug = normalizeSkillSlug(candidate);
      if (slug && !lookup.has(slug)) {
        lookup.set(slug, id);
      }
    }
  }
  return lookup;
}

function tokenizeForSkills(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  // Keep '.' inside tokens (e.g. Node.js) so '.js' suffixes do not falsely trigger standalone 'js'
  return text
    .split(/[\s,;/()\[\]{}:|!?"“”‘’]+/)
    .map((token) => token.replace(/^[.,!?'"`~*]+|[.,!?'"`~*]+$/g, ''))
    .filter(Boolean);
}

function extractRecognizedSkillIds(text, skillLookup) {
  if (!skillLookup || skillLookup.size === 0) return [];
  const tokens = tokenizeForSkills(text);
  if (tokens.length === 0) return [];

  const matched = [];
  const seen = new Set();

  for (let i = 0; i < tokens.length; i += 1) {
    for (let len = 1; len <= 4 && i + len <= tokens.length; len += 1) {
      const slug = normalizeSkillSlug(tokens.slice(i, i + len).join(' '));
      if (!slug) continue;
      const skillId = skillLookup.get(slug);
      if (skillId) {
        const key = String(skillId);
        if (!seen.has(key)) {
          seen.add(key);
          matched.push(skillId);
        }
      }
    }
  }

  return matched;
}

function parseFiniteNonNegative(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function parseValidDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sanitizeHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function mapAdzunaJobType(raw) {
  const contractTime = typeof raw?.contract_time === 'string' ? raw.contract_time.trim().toLowerCase() : '';
  const contractType = typeof raw?.contract_type === 'string' ? raw.contract_type.trim().toLowerCase() : '';
  if (contractTime === 'full_time') return 'full-time';
  if (contractTime === 'part_time') return 'part-time';
  if (contractType === 'contract') return 'contract';
  return null;
}

function mapAdzunaRecord(raw, market, skillLookup, now = new Date()) {
  const externalId = raw && raw.id != null ? String(raw.id).trim() : '';
  const title = typeof raw?.title === 'string' ? raw.title.trim().slice(0, 150) : '';
  if (!externalId || !title) {
    return null;
  }

  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 5000) : '';
  const companyName =
    typeof raw.company?.display_name === 'string' ? raw.company.display_name.trim().slice(0, 150) : '';

  const displayLocation =
    typeof raw.location?.display_name === 'string' ? raw.location.display_name.trim() : '';
  const areaLocation = Array.isArray(raw.location?.area)
    ? raw.location.area.map((part) => String(part || '').trim()).filter(Boolean).join(', ')
    : '';
  const location = (displayLocation || areaLocation).slice(0, 150);

  const salaryMin = parseFiniteNonNegative(raw.salary_min);
  let salaryMax = parseFiniteNonNegative(raw.salary_max);
  if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) {
    salaryMax = null;
  }
  const hasSalary = salaryMin !== null || salaryMax !== null;

  const deadline = parseValidDate(
    raw.closing_date ?? raw.closingDate ?? raw.expires_at ?? raw.expires
  );
  const isElapsed = Boolean(deadline && deadline.getTime() <= now.getTime());

  const requiredSkills = extractRecognizedSkillIds(`${title} ${description}`, skillLookup);

  return {
    source: 'adzuna',
    externalId,
    externalMarket: market.code,
    marketLabel: market.label,
    externalUrl: sanitizeHttpUrl(raw.redirect_url),
    companyName,
    title,
    description,
    location,
    salaryMin,
    salaryMax,
    currency: hasSalary ? market.currency : null,
    salaryIsPredicted:
      raw.salary_is_predicted === 1 ||
      raw.salary_is_predicted === '1' ||
      raw.salary_is_predicted === true,
    jobType: mapAdzunaJobType(raw),
    deadline,
    status: isElapsed ? 'closed' : 'open',
    closedAt: isElapsed ? deadline : null,
    requiredSkills,
    niceToHaveSkills: [],
    providerCreatedAt: parseValidDate(raw.created),
    importedAt: now,
  };
}

function buildAdzunaSearchUrl({ country, what, where, page = 1, resultsPerPage = DEFAULT_RESULTS_PER_PAGE, appId, appKey }) {
  const market = validateAdzunaCountry(country);
  const safePage = Number.isInteger(Number(page)) && Number(page) >= 1 ? Number(page) : 1;
  const safeResults =
    Number.isInteger(Number(resultsPerPage)) && Number(resultsPerPage) >= 1 && Number(resultsPerPage) <= 50
      ? Number(resultsPerPage)
      : DEFAULT_RESULTS_PER_PAGE;

  const params = new URLSearchParams({
    app_id: appId,
    app_key: appKey,
    results_per_page: String(safeResults),
  });
  if (typeof what === 'string' && what.trim()) {
    params.set('what', what.trim());
  }
  if (typeof where === 'string' && where.trim()) {
    params.set('where', where.trim());
  }

  return {
    market,
    page: safePage,
    resultsPerPage: safeResults,
    what: typeof what === 'string' ? what.trim() : '',
    where: typeof where === 'string' ? where.trim() : '',
    url: `${ADZUNA_API_BASE}/${market.code}/search/${safePage}?${params.toString()}`,
  };
}

async function fetchAdzunaJobs({
  country = DEFAULT_ADZUNA_COUNTRY,
  what = '',
  where = '',
  page = 1,
  resultsPerPage = DEFAULT_RESULTS_PER_PAGE,
  appId = process.env.ADZUNA_APP_ID,
  appKey = process.env.ADZUNA_APP_KEY,
  fetchImpl = globalThis.fetch,
} = {}) {
  const credentialsId = typeof appId === 'string' ? appId.trim() : '';
  const credentialsKey = typeof appKey === 'string' ? appKey.trim() : '';
  if (!credentialsId || !credentialsKey) {
    throw new Error('Missing Adzuna credentials: set ADZUNA_APP_ID and ADZUNA_APP_KEY in server environment.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation available for Adzuna API requests.');
  }

  const request = buildAdzunaSearchUrl({
    country,
    what,
    where,
    page,
    resultsPerPage,
    appId: credentialsId,
    appKey: credentialsKey,
  });

  let response;
  try {
    response = await fetchImpl(request.url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    const safeMsg = String(err?.message || 'Network error')
      .replace(/app_id=[^&\s]+/gi, 'app_id=[REDACTED]')
      .replace(/app_key=[^&\s]+/gi, 'app_key=[REDACTED]');
    throw new Error(`Adzuna API request failed for market ${request.market.code}: ${safeMsg}`);
  }
  if (!response.ok) {
    throw new Error(`Adzuna API request failed with HTTP ${response.status} for market ${request.market.code}.`);
  }

  const payload = await response.json();
  if (!payload || !Array.isArray(payload.results)) {
    throw new Error('Unexpected Adzuna API response: expected a JSON object with a results array.');
  }

  return {
    market: request.market,
    query: {
      what: request.what,
      where: request.where,
      page: request.page,
      resultsPerPage: request.resultsPerPage,
    },
    results: payload.results,
  };
}

async function upsertAdzunaJob(mapped) {
  const filter = {
    source: 'adzuna',
    externalMarket: mapped.externalMarket,
    externalId: mapped.externalId,
  };
  const update = {
    $set: {
      companyName: mapped.companyName,
      title: mapped.title,
      description: mapped.description,
      location: mapped.location,
      salaryMin: mapped.salaryMin,
      salaryMax: mapped.salaryMax,
      currency: mapped.currency,
      salaryIsPredicted: mapped.salaryIsPredicted,
      jobType: mapped.jobType,
      deadline: mapped.deadline,
      requiredSkills: mapped.requiredSkills,
      niceToHaveSkills: mapped.niceToHaveSkills,
      status: mapped.status,
      externalUrl: mapped.externalUrl,
      marketLabel: mapped.marketLabel,
      providerCreatedAt: mapped.providerCreatedAt,
      importedAt: mapped.importedAt,
      closedAt: mapped.closedAt,
    },
    $setOnInsert: {
      source: 'adzuna',
      externalMarket: mapped.externalMarket,
      externalId: mapped.externalId,
      recruiter: null,
      recruiterName: '',
    },
  };

  try {
    const result = await JobPost.findOneAndUpdate(filter, update, {
      upsert: true,
      new: true,
      includeResultMetadata: true,
      setDefaultsOnInsert: true,
      runValidators: true,
    });
    const inserted = Boolean(result.lastErrorObject && result.lastErrorObject.upserted);
    return { job: result.value, inserted };
  } catch (err) {
    // Handle concurrent upsert races hitting the unique partial index
    if (err && err.code === 11000) {
      const job = await JobPost.findOneAndUpdate(filter, { $set: update.$set }, {
        upsert: false,
        new: true,
        runValidators: true,
      });
      return { job, inserted: false };
    }
    throw err;
  }
}

async function importAdzunaJobs(options = {}) {
  await JobPost.init();

  const { market, query, results } = await fetchAdzunaJobs(options);
  const skills = await Skill.find().select('_id name slug normalizedName aliases').lean();
  const skillLookup = buildSkillLookup(skills);
  const now = options.now instanceof Date ? options.now : new Date();

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const importedJobs = [];

  for (const raw of results) {
    const mapped = mapAdzunaRecord(raw, market, skillLookup, now);
    if (!mapped) {
      skippedCount += 1;
      continue;
    }
    const { job, inserted } = await upsertAdzunaJob(mapped);
    if (inserted) {
      createdCount += 1;
    } else {
      updatedCount += 1;
    }
    importedJobs.push(job);
  }

  return {
    market: market.code,
    marketLabel: market.label,
    currency: market.currency,
    query,
    fetchedCount: results.length,
    createdCount,
    updatedCount,
    skippedCount,
    jobs: importedJobs,
  };
}

module.exports = {
  ADZUNA_MARKETS,
  DEFAULT_ADZUNA_COUNTRY,
  validateAdzunaCountry,
  buildSkillLookup,
  extractRecognizedSkillIds,
  mapAdzunaRecord,
  buildAdzunaSearchUrl,
  fetchAdzunaJobs,
  importAdzunaJobs,
};
