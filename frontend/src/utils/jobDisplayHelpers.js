function parseFiniteNonNegative(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export function formatJobType(jobType) {
  if (typeof jobType !== 'string' || !jobType.trim()) {
    return 'Type not specified';
  }
  const trimmed = jobType.trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function formatJobSalary(job) {
  const min = parseFiniteNonNegative(job?.salaryMin);
  const max = parseFiniteNonNegative(job?.salaryMax);
  if (min === null && max === null) {
    return 'Salary not disclosed';
  }

  const isAdzuna = job?.source === 'adzuna';
  const currency =
    typeof job?.currency === 'string' && job.currency.trim()
      ? job.currency.trim().toUpperCase()
      : isAdzuna
        ? ''
        : 'BDT';

  const formatter = new Intl.NumberFormat(currency === 'BDT' ? 'en-BD' : 'en-GB');
  const formatAmount = (val) => formatter.format(val);
  const withCurrency = (formatted) => (currency ? `${currency} ${formatted}` : formatted);
  const periodSuffix = isAdzuna ? '' : ' / mo';
  const estimatedSuffix = isAdzuna && job?.salaryIsPredicted ? ' (estimated)' : '';

  if (min !== null && max !== null) {
    if (isAdzuna && min === max) {
      return `${withCurrency(formatAmount(min))}${estimatedSuffix}`;
    }
    return `${withCurrency(formatAmount(min))} – ${formatAmount(max)}${periodSuffix}${estimatedSuffix}`;
  }

  if (min !== null) {
    return `From ${withCurrency(formatAmount(min))}${periodSuffix}${estimatedSuffix}`;
  }

  return `Up to ${withCurrency(formatAmount(max))}${periodSuffix}${estimatedSuffix}`;
}

export function formatJobDeadline(deadline) {
  if (!deadline) return 'No closing date';
  const d = new Date(deadline);
  if (Number.isNaN(d.getTime())) return 'No closing date';
  const formatted = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return `Closes ${formatted}`;
}

export function getProviderMarketLabel(job) {
  if (job?.source !== 'adzuna') return null;
  const market =
    (typeof job.marketLabel === 'string' && job.marketLabel.trim()) ||
    (typeof job.externalMarket === 'string' && job.externalMarket.trim().toUpperCase()) ||
    'External Market';
  return `Adzuna • ${market}`;
}

export function getJobEmployerName(job) {
  if (job?.source === 'adzuna') {
    return (typeof job.companyName === 'string' && job.companyName.trim()) || 'Employer via Adzuna';
  }
  return (typeof job?.recruiterName === 'string' && job.recruiterName.trim()) || 'SkillBridge Hiring Partner';
}

export function getSafeExternalApplyUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isJobRemote(job) {
  if (!job) return false;
  if (job.jobType === 'remote') return true;
  return /\bremote\b/i.test(String(job.location || ''));
}

export function buildJobSearchQuery(filters = {}) {
  const params = new URLSearchParams();

  if (filters.status === 'closed') {
    params.set('status', 'closed');
  }

  const q = typeof filters.q === 'string' ? filters.q.trim() : '';
  if (q) params.set('q', q);

  const location = typeof filters.location === 'string' ? filters.location.trim() : '';
  if (location) params.set('location', location);

  const workMode = typeof filters.workMode === 'string' ? filters.workMode.trim().toLowerCase() : '';
  if (workMode === 'remote' || workMode === 'onsite') {
    params.set('workMode', workMode);
  }

  const jobType = typeof filters.jobType === 'string' ? filters.jobType.trim() : '';
  if (jobType && jobType !== 'all') {
    params.set('jobType', jobType);
  }

  const minSal = parseFiniteNonNegative(filters.minSalary);
  if (minSal !== null) params.set('minSalary', String(minSal));

  const maxSal = parseFiniteNonNegative(filters.maxSalary);
  if (maxSal !== null) params.set('maxSalary', String(maxSal));

  const minMatch = parseFiniteNonNegative(filters.minMatch);
  if (minMatch !== null && minMatch > 0) {
    params.set('minMatch', String(Math.min(100, Math.round(minMatch))));
  }

  if (filters.savedOnly === true || filters.savedOnly === 'true') {
    params.set('savedOnly', 'true');
  }

  const sort = typeof filters.sort === 'string' ? filters.sort.trim().toLowerCase() : '';
  if (sort === 'match' || sort === 'newest' || sort === 'salary') {
    params.set('sort', sort);
  }

  return params.toString();
}

export function getMatchBadgeTone(percentage, hasSkillTags = true) {
  if (!hasSkillTags) {
    return { tone: 'none', label: 'No skill tags' };
  }
  const score = Number.isFinite(Number(percentage))
    ? Math.max(0, Math.min(100, Math.round(Number(percentage))))
    : 0;

  if (score >= 75) {
    return { tone: 'high', label: `${score}% Match` };
  }
  if (score >= 45) {
    return { tone: 'medium', label: `${score}% Match` };
  }
  return { tone: 'low', label: `${score}% Match` };
}
