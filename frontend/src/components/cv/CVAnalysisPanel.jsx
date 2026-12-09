// ============================================================
// FILE: components/cv/CVAnalysisPanel.jsx
// PURPOSE: Module 2 — AI CV Analyzer UI (OpenAI + English/Bangla)
// ============================================================
// HOW IT WORKS:
// 1. Fetches the learner's monthly scan quota (Free vs. Premium) and
//    past scan history across CV versions when opened
// 2. Lets the learner choose English (en) or Bangla (bn) feedback
// 3. Sends POST /api/cv-analysis/analyze for the Active CV
// 4. Displays overall score (0-100), 5-category breakdown, suggested
//    skills (each linking to /skills/:slug), line-by-line suggestions,
//    and score history across CV versions
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Crown,
  History,
  Languages,
  Lock,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { api } from '../../api/client';

const BREAKDOWN_LABELS = [
  { key: 'formatting', label: 'Formatting' },
  { key: 'clarity', label: 'Clarity' },
  { key: 'impact', label: 'Impact' },
  { key: 'skills', label: 'Skills' },
  { key: 'atsFriendliness', label: 'ATS-Friendliness' },
];

const SEVERITY_BADGE = {
  high: 'bg-light-error-container text-light-on-error-container border-error/40',
  medium: 'bg-warning/20 text-amber-300 border-warning/40',
  low: 'bg-success/20 text-emerald-300 border-success/40',
};

function getScoreColor(score) {
  if (score >= 80) return 'text-emerald-300';
  if (score >= 60) return 'text-amber-300';
  return 'text-coral-accent';
}

function getScoreBarColor(score) {
  if (score >= 80) return 'bg-success';
  if (score >= 60) return 'bg-warning';
  return 'bg-light-secondary';
}

export default function CVAnalysisPanel({ activeCV, sessionKey, onNotify }) {
  const [language, setLanguage] = useState('en');
  const [quota, setQuota] = useState(null);
  const [history, setHistory] = useState([]);
  const [report, setReport] = useState(null);
  const [loadingInit, setLoadingInit] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState(null);

  const abortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  const loadQuotaAndHistory = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const capturedSession = activeSessionRef.current;

    setLoadingInit(true);
    try {
      const [quotaRes, historyRes] = await Promise.all([
        api.getCVAnalysisQuota({ signal: controller.signal }),
        api.getCVAnalysisHistory({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted || activeSessionRef.current !== capturedSession) return;

      setQuota(quotaRes.quota || null);
      const list = historyRes.data || [];
      setHistory(list);

      // Load most recent analysis automatically if available
      if (list.length > 0) {
        const latestRes = await api.getCVAnalysisById(list[0]._id, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted && activeSessionRef.current === capturedSession) {
          setReport(latestRes.data || null);
        }
      } else {
        setReport(null);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Unable to load AI CV analysis status.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (activeSessionRef.current === capturedSession) setLoadingInit(false);
    }
  }, [onNotify]);

  useEffect(() => {
    setQuota(null);
    setHistory([]);
    setReport(null);
    loadQuotaAndHistory();

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [sessionKey, loadQuotaAndHistory]);

  async function handleRunAnalysis() {
    if (!activeCV) {
      if (onNotify) {
        onNotify('error', 'Please upload a CV and mark one version as Active first.');
      }
      return;
    }

    const capturedSession = activeSessionRef.current;
    setAnalyzing(true);
    try {
      const res = await api.analyzeCV({ language, cvId: activeCV._id });
      if (activeSessionRef.current !== capturedSession) return;

      setReport(res.data || null);
      if (res.quota) setQuota(res.quota);

      // Refresh history list so new version score appears immediately
      const histRes = await api.getCVAnalysisHistory();
      if (activeSessionRef.current === capturedSession) {
        setHistory(histRes.data || []);
      }
      if (onNotify) onNotify('success', res.message || 'AI CV analysis complete!');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'AI CV analysis failed.');
    } finally {
      if (activeSessionRef.current === capturedSession) setAnalyzing(false);
    }
  }

  async function handleViewHistoricalReport(analysisId) {
    const capturedSession = activeSessionRef.current;
    setLoadingReportId(analysisId);
    try {
      const res = await api.getCVAnalysisById(analysisId);
      if (activeSessionRef.current !== capturedSession) return;
      setReport(res.data || null);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Could not load saved analysis report.');
    } finally {
      if (activeSessionRef.current === capturedSession) setLoadingReportId(null);
    }
  }

  const limitReached = quota && !quota.isPremium && quota.remaining <= 0;

  return (
    <div className="flex flex-col gap-6">
      {/* ===== Top Control & Quota Banner ===== */}
      <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-5 h-5 text-coral-accent" aria-hidden="true" />
              <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
                AI CV Analyzer &amp; ATS Scorer
              </h2>
              {quota && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-sm uppercase border ${
                    quota.isPremium
                      ? 'bg-success/20 text-emerald-300 border-success/40'
                      : 'bg-light-secondary-container text-light-on-secondary-container border-light-outline-variant'
                  }`}
                >
                  <Crown className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {quota.isPremium
                      ? 'Premium • Unlimited Scans'
                      : `Free • ${quota.remaining}/${quota.monthlyLimit} scans left this month`}
                  </span>
                </span>
              )}
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Analyze your active CV using OpenAI in English or Bangla for an ATS score, line-by-line fixes, and skill suggestions.
            </p>
          </div>

          {quota && !quota.isPremium && (
            <Link
              to="/payments"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded border border-coral-accent/60 bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:opacity-90 shrink-0"
            >
              <Crown className="w-4 h-4" aria-hidden="true" />
              <span>Upgrade to Premium</span>
            </Link>
          )}
        </div>

        {/* Active CV + Language Switcher + Run Button */}
        <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-label text-label-sm uppercase text-light-on-surface-variant">
              Active CV Target
            </p>
            {activeCV ? (
              <p className="font-body text-body-md text-light-on-surface">
                <strong>{activeCV.fileName}</strong>{' '}
                <span className="font-mono text-xs text-coral-accent">v{activeCV.version || 1}</span>
                {activeCV.targetRole ? ` • ${activeCV.targetRole}` : ''}
              </p>
            ) : (
              <p className="font-body text-body-sm text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>No active CV selected yet. Upload a CV or click the Star icon in Module 1.</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* English / Bangla selector */}
            <div
              className="inline-flex items-center rounded border border-light-outline-variant bg-light-surface-container-lowest p-1"
              role="group"
              aria-label="Feedback language"
            >
              <Languages className="w-4 h-4 mx-2 text-light-on-surface-variant" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-3 py-1 rounded font-label text-label-md transition-colors ${
                  language === 'en'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`px-3 py-1 rounded font-label text-label-md transition-colors ${
                  language === 'bn'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                বাংলা (Bangla)
              </button>
            </div>

            <button
              type="button"
              disabled={!activeCV || analyzing || limitReached}
              onClick={handleRunAnalysis}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{analyzing ? 'Analyzing with OpenAI...' : 'Analyze Active CV'}</span>
            </button>
          </div>
        </div>

        {limitReached && (
          <div
            role="alert"
            className="rounded border border-warning/40 bg-warning/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-body-sm text-amber-200"
          >
            <span>
              You have used all {quota.monthlyLimit} free AI CV scans for this month. Upgrade to SkillBridge Premium for unlimited scans and full line-by-line rewrites.
            </span>
            <Link
              to="/payments"
              className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90"
            >
              Unlock Unlimited Scans
            </Link>
          </div>
        )}
      </section>

      {/* ===== Main Analysis Report + Score History Grid ===== */}
      {loadingInit ? (
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
          Loading AI analysis reports...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 columns: Current Analysis Report */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            {!report ? (
              <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center flex flex-col items-center gap-2">
                <Award className="w-10 h-10 text-light-outline" aria-hidden="true" />
                <h3 className="font-title text-title-md text-light-on-surface">
                  No AI CV analysis run yet
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                  Pick English or বাংলা above and click <strong>Analyze Active CV</strong> to get your ATS score, breakdown, suggested skills, and line-by-line feedback.
                </p>
              </div>
            ) : (
              <>
                {/* Score & 5-Category Breakdown */}
                <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6 flex flex-col gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant">
                    <div>
                      <span className="font-label text-label-sm uppercase text-coral-accent">
                        {report.language === 'bn' ? 'Bangla Feedback (বাংলা)' : 'English Feedback'} •{' '}
                        {report.cvName} (v{report.cvVersion})
                      </span>
                      <h3 className="font-headline text-headline-md text-light-on-surface mt-0.5">
                        CV Readiness Score
                      </h3>
                      {report.targetRole && (
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Evaluated for: {report.targetRole}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <span className={`font-mono text-4xl font-bold ${getScoreColor(report.overallScore)}`}>
                        {report.overallScore}
                      </span>
                      <span className="font-mono text-title-md text-light-on-surface-variant">
                        /100
                      </span>
                    </div>
                  </div>

                  {report.summary && (
                    <p className="font-body text-body-md text-light-on-surface leading-relaxed bg-light-surface-container-low rounded border border-light-outline-variant p-3.5">
                      {report.summary}
                    </p>
                  )}

                  {/* 5 Category Bars */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {BREAKDOWN_LABELS.map(({ key, label }) => {
                      const val = report.breakdown?.[key] ?? 0;
                      return (
                        <div
                          key={key}
                          className="rounded border border-light-outline-variant bg-light-surface-container-low p-3"
                        >
                          <div className="flex items-center justify-between text-body-sm mb-1.5">
                            <span className="font-label text-label-md text-light-on-surface">
                              {label}
                            </span>
                            <span className={`font-mono font-semibold ${getScoreColor(val)}`}>
                              {val}/100
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-light-surface-container-highest overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${getScoreBarColor(val)}`}
                              style={{ width: `${Math.min(100, Math.max(0, val))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Suggested Skills (linking to each Skill Page) */}
                <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6 flex flex-col gap-3">
                  <div>
                    <h3 className="font-title text-title-md text-light-on-surface">
                      Suggested Skills to Add
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Click any suggested skill to open its SkillBridge skill page, matching jobs, and courses.
                    </p>
                  </div>

                  {!report.suggestedSkills || report.suggestedSkills.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant italic">
                      No additional skills suggested for this scan.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {report.suggestedSkills.map((skill) => (
                        <Link
                          key={skill.slug}
                          to={`/skills/${skill.slug}`}
                          className="group rounded border border-light-outline-variant bg-light-surface-container-low hover:border-coral-accent/70 p-3 flex flex-col gap-1 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-label text-label-lg text-coral-accent group-hover:underline">
                              {skill.name}
                            </span>
                            <ArrowUpRight
                              className="w-4 h-4 text-light-on-surface-variant group-hover:text-coral-accent shrink-0"
                              aria-hidden="true"
                            />
                          </div>
                          {skill.reason && (
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {skill.reason}
                            </p>
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </section>

                {/* Line-by-Line Improvement Suggestions */}
                <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6 flex flex-col gap-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-title text-title-md text-light-on-surface">
                      Line-by-Line Improvement Suggestions ({report.suggestions?.length || 0}
                      {report.totalSuggestionsCount > (report.suggestions?.length || 0)
                        ? ` of ${report.totalSuggestionsCount}`
                        : ''}
                      )
                    </h3>
                    {report.detailedSuggestionsLocked && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Free Preview</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-3">
                    {(report.suggestions || []).map((item, index) => (
                      <article
                        key={`${index}-${item.lineNumber || 'line'}`}
                        className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-label-sm text-coral-accent">
                            {item.lineNumber ? `Line ${item.lineNumber}` : `Suggestion #${index + 1}`}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full border font-label text-label-sm uppercase ${
                              SEVERITY_BADGE[item.severity] || SEVERITY_BADGE.medium
                            }`}
                          >
                            {item.severity || 'medium'}
                          </span>
                        </div>

                        {item.originalLine && (
                          <p className="font-mono text-xs text-light-on-surface-variant bg-light-surface-container-lowest rounded px-2.5 py-1.5 border border-light-outline-variant">
                            “{item.originalLine}”
                          </p>
                        )}

                        <p className="font-body text-body-sm text-light-on-surface">
                          <strong>Issue:</strong> {item.issue}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          <strong>How to improve:</strong> {item.recommendation}
                        </p>

                        {item.suggestedRewrite && (
                          <div className="mt-1 rounded border border-success/40 bg-success/10 px-3 py-2 text-body-sm text-emerald-200 flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <span className="font-label text-label-sm uppercase block">
                                Suggested Rewrite (Premium)
                              </span>
                              <span>{item.suggestedRewrite}</span>
                            </div>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>

                  {report.detailedSuggestionsLocked && (
                    <div className="rounded border border-coral-accent/40 bg-light-secondary-container/60 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-body-sm text-light-on-secondary-container">
                        <strong>Unlock detailed suggestions:</strong>{' '}
                        {report.lockedSuggestionsCount > 0
                          ? `${report.lockedSuggestionsCount} more line suggestions and exact bullet rewrites are available with SkillBridge Premium.`
                          : 'Exact line-by-line rewrite examples are unlocked with SkillBridge Premium.'}
                      </div>
                      <Link
                        to="/payments"
                        className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 shrink-0"
                      >
                        Upgrade to Premium
                      </Link>
                    </div>
                  )}
                </section>
              </>
            )}
          </div>

          {/* Right 5 columns: Score History Across CV Versions */}
          <aside className="lg:col-span-5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                <h3 className="font-title text-title-md text-light-on-surface">
                  Score History Across Versions
                </h3>
              </div>
              <span className="font-mono text-label-sm text-light-on-surface-variant">
                {history.length} scans
              </span>
            </div>

            {history.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
                Your CV score progression across v1, v2, v3 will appear here after your first scan.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {history.map((item, idx) => {
                  const isSelected = report?._id === item._id;
                  const previousSameCv = history[idx + 1];
                  const delta =
                    previousSameCv !== undefined
                      ? item.overallScore - previousSameCv.overallScore
                      : null;

                  return (
                    <button
                      key={item._id}
                      type="button"
                      disabled={loadingReportId === item._id}
                      onClick={() => handleViewHistoricalReport(item._id)}
                      className={`w-full text-left rounded border p-3.5 transition-colors ${
                        isSelected
                          ? 'border-light-secondary bg-light-secondary-container/40'
                          : 'border-light-outline-variant bg-light-surface-container-low hover:border-coral-accent/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-body text-body-sm font-semibold text-light-on-surface truncate">
                            {item.cvName}
                          </p>
                          <p className="font-mono text-label-sm text-light-on-surface-variant">
                            v{item.cvVersion} • {item.language === 'bn' ? 'BN' : 'EN'} •{' '}
                            {new Date(item.createdAt).toLocaleDateString()}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`font-mono text-title-md font-bold ${getScoreColor(item.overallScore)}`}>
                            {item.overallScore}/100
                          </span>
                          {delta !== null && delta !== 0 && (
                            <p
                              className={`font-mono text-label-sm flex items-center justify-end gap-0.5 ${
                                delta > 0 ? 'text-emerald-300' : 'text-coral-accent'
                              }`}
                            >
                              <TrendingUp className="w-3 h-3" aria-hidden="true" />
                              <span>{delta > 0 ? `+${delta}` : delta}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
