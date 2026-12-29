// ============================================================
// FILE: components/cv/CVTailorPanel.jsx
// PURPOSE: Module 3 Tier A — Job-Tailored CV Summary, Rewritten
//          Bullets & Cover Letter Studio with Save/Edit/Delete/PDF
//          (Full-width layout, larger typography & Quick-Skim cards)
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Check,
  Download,
  Eye,
  FileText,
  Languages,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  extractBulletKeywords,
  formatSkimAlignment,
  formatSkimBullet,
} from '../../utils/tailorDisplayHelpers';

const TONE_OPTIONS = [
  { value: 'professional', label: 'Professional' },
  { value: 'enthusiastic', label: 'Enthusiastic' },
  { value: 'concise', label: 'Concise' },
];

export default function CVTailorPanel({ activeCV, sessionKey, onNotify }) {
  const [jobs, setJobs] = useState([]);
  const [docs, setDocs] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(null);

  // Generator controls
  const [selectedJobId, setSelectedJobId] = useState('');
  const [tone, setTone] = useState('professional');
  const [language, setLanguage] = useState('en');

  // Editable fields for the selected saved document
  const [editTitle, setEditTitle] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editBullets, setEditBullets] = useState([]);
  const [editCoverLetter, setEditCoverLetter] = useState('');

  // Quick-Skim vs Edit toggles for bullet cards
  const [editingBulletIndices, setEditingBulletIndices] = useState({});
  const [editAllBullets, setEditAllBullets] = useState(false);

  const [loadingInit, setLoadingInit] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const abortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  function loadEditorFromDoc(doc) {
    setEditingBulletIndices({});
    setEditAllBullets(false);
    if (!doc) {
      setEditTitle('');
      setEditSummary('');
      setEditBullets([]);
      setEditCoverLetter('');
      return;
    }
    setEditTitle(doc.title || '');
    setEditSummary(doc.tailoredSummary || '');
    setEditBullets(
      Array.isArray(doc.rewrittenBullets)
        ? doc.rewrittenBullets.map((b) => ({
            originalBullet: b.originalBullet || '',
            rewrittenBullet: b.rewrittenBullet || '',
            impactNote: b.impactNote || '',
          }))
        : []
    );
    setEditCoverLetter(doc.coverLetter || '');
  }

  const loadJobsAndDocs = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const capturedSession = activeSessionRef.current;

    setLoadingInit(true);
    try {
      const [jobsRes, docsRes] = await Promise.all([
        api.getPublicJobs('open'),
        api.listTailoredDocs({ signal: controller.signal }),
      ]);
      if (controller.signal.aborted || activeSessionRef.current !== capturedSession) return;

      const openJobs = jobsRes.jobs || [];
      setJobs(openJobs);
      if (openJobs.length > 0 && !selectedJobId) {
        setSelectedJobId(openJobs[0]._id);
      }

      const savedDocs = docsRes.data || [];
      setDocs(savedDocs);
      if (savedDocs.length > 0) {
        setSelectedDocId(savedDocs[0]._id);
        loadEditorFromDoc(savedDocs[0]);
      } else {
        setSelectedDocId(null);
        loadEditorFromDoc(null);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Unable to load Tailor Studio.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (activeSessionRef.current === capturedSession) setLoadingInit(false);
    }
  }, [onNotify, selectedJobId]);

  useEffect(() => {
    setDocs([]);
    setSelectedDocId(null);
    setConfirmDeleteId(null);
    loadEditorFromDoc(null);
    loadJobsAndDocs();

    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [sessionKey, loadJobsAndDocs]);

  function handleSelectDoc(doc) {
    setSelectedDocId(doc._id);
    setConfirmDeleteId(null);
    loadEditorFromDoc(doc);
  }

  async function handleGenerate(e) {
    e.preventDefault();
    if (!activeCV) {
      if (onNotify) onNotify('error', 'Upload and mark an Active CV in Module 1 first.');
      return;
    }
    if (!selectedJobId) {
      if (onNotify) onNotify('error', 'Please select a job listing first.');
      return;
    }

    const capturedSession = activeSessionRef.current;
    setGenerating(true);
    try {
      const res = await api.generateTailoredDoc({
        jobId: selectedJobId,
        cvId: activeCV._id,
        tone,
        language,
      });
      if (activeSessionRef.current !== capturedSession) return;

      const created = res.data;
      setDocs((prev) => [created, ...prev]);
      setSelectedDocId(created._id);
      loadEditorFromDoc(created);
      if (onNotify) onNotify('success', res.message || 'Tailored application generated!');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to generate tailored application.');
    } finally {
      if (activeSessionRef.current === capturedSession) setGenerating(false);
    }
  }

  async function handleSaveEdits(e) {
    e.preventDefault();
    if (!selectedDocId) return;

    const capturedSession = activeSessionRef.current;
    setSaving(true);
    try {
      const res = await api.updateTailoredDoc(selectedDocId, {
        title: editTitle,
        tailoredSummary: editSummary,
        rewrittenBullets: editBullets,
        coverLetter: editCoverLetter,
      });
      if (activeSessionRef.current !== capturedSession) return;

      const updated = res.data;
      setDocs((prev) => prev.map((d) => (d._id === updated._id ? updated : d)));
      loadEditorFromDoc(updated);
      if (onNotify) onNotify('success', res.message || 'Changes saved.');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to save changes.');
    } finally {
      if (activeSessionRef.current === capturedSession) setSaving(false);
    }
  }

  async function handleDeleteDoc(id) {
    const capturedSession = activeSessionRef.current;
    try {
      await api.deleteTailoredDoc(id);
      if (activeSessionRef.current !== capturedSession) return;

      const remaining = docs.filter((d) => d._id !== id);
      setDocs(remaining);
      setConfirmDeleteId(null);
      if (selectedDocId === id) {
        const nextDoc = remaining[0] || null;
        setSelectedDocId(nextDoc?._id || null);
        loadEditorFromDoc(nextDoc);
      }
      if (onNotify) onNotify('info', 'Tailored application deleted.');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to delete document.');
    }
  }

  async function handleExportPdf() {
    if (!selectedDocId) return;
    const capturedSession = activeSessionRef.current;
    setExporting(true);
    try {
      const blob = await api.downloadTailoredDocPdfBlob(selectedDocId);
      if (activeSessionRef.current !== capturedSession) return;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = (editTitle || 'tailored-application')
        .replace(/[^a-zA-Z0-9._-]+/g, '_')
        .slice(0, 60);
      a.download = `${safeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      if (onNotify) onNotify('success', 'PDF downloaded!');
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to export PDF.');
    } finally {
      if (activeSessionRef.current === capturedSession) setExporting(false);
    }
  }

  function handleBulletChange(idx, field, value) {
    setEditBullets((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  }

  function handleToggleBulletEdit(idx) {
    setEditingBulletIndices((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  function handleAddBullet() {
    setEditBullets((prev) => {
      const newIndex = prev.length;
      setEditingBulletIndices((map) => ({ ...map, [newIndex]: true }));
      return [...prev, { originalBullet: '', rewrittenBullet: '', impactNote: '' }];
    });
  }

  function handleRemoveBullet(idx) {
    setEditBullets((prev) => prev.filter((_, i) => i !== idx));
    setEditingBulletIndices({});
  }

  const activeDoc = docs.find((d) => d._id === selectedDocId) || null;

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* ===== Generator Controls Card ===== */}
      <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-7 flex flex-col gap-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-coral-accent shrink-0" aria-hidden="true" />
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Job-Tailored CV &amp; Cover Letter Studio
            </h2>
          </div>
          <p className="font-body text-base text-light-on-surface-variant">
            Select a job listing to generate a customized CV summary, quick-skim bullet highlights, and cover letter — then edit, save, and export as PDF.
          </p>
        </div>

        {!activeCV ? (
          <div className="rounded border border-warning/40 bg-warning/10 p-4 text-base text-amber-200 flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>No Active CV selected. Upload or star a CV in Module 1 before generating.</span>
          </div>
        ) : null}

        <form onSubmit={handleGenerate} className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5 flex flex-col gap-1.5">
            <label
              htmlFor="tailor-job-select"
              className="font-label text-sm md:text-base font-semibold text-light-on-surface-variant flex items-center gap-1.5"
            >
              <Briefcase className="w-4 h-4 text-coral-accent" aria-hidden="true" />
              <span>Select Target Job</span>
            </label>
            <select
              id="tailor-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-base px-4 py-2.5 focus:border-light-secondary focus:outline-none"
            >
              {jobs.length === 0 ? (
                <option value="">No open jobs available yet</option>
              ) : (
                jobs.map((job) => (
                  <option key={job._id} value={job._id}>
                    {job.title} — {job.companyName || job.recruiterName || 'SkillBridge Employer'}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="lg:col-span-2 flex flex-col gap-1.5">
            <label
              htmlFor="tailor-tone-select"
              className="font-label text-sm md:text-base font-semibold text-light-on-surface-variant"
            >
              Tone
            </label>
            <select
              id="tailor-tone-select"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-base px-4 py-2.5 focus:border-light-secondary focus:outline-none"
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex flex-col gap-1.5">
            <span className="font-label text-sm md:text-base font-semibold text-light-on-surface-variant flex items-center gap-1.5">
              <Languages className="w-4 h-4" aria-hidden="true" />
              <span>Language</span>
            </span>
            <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`flex-1 py-2 rounded font-label text-sm font-semibold ${
                  language === 'en'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('bn')}
                className={`flex-1 py-2 rounded font-label text-sm font-semibold ${
                  language === 'bn'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <div className="lg:col-span-3">
            <button
              type="submit"
              disabled={!activeCV || !selectedJobId || generating}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-base font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{generating ? 'Tailoring...' : 'Generate Tailored App'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* ===== Saved Documents Horizontal Bar + Full-Width Workspace ===== */}
      {loadingInit ? (
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-base text-light-on-surface-variant">
          Loading tailored documents...
        </div>
      ) : (
        <div className="flex flex-col gap-6 w-full">
          {/* Full-width horizontal Saved Packages bar (eliminates tall empty left sidebar) */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-light-outline-variant">
              <h3 className="font-title text-lg font-semibold text-light-on-surface">
                Saved Packages ({docs.length})
              </h3>
            </div>

            {docs.length === 0 ? (
              <p className="font-body text-base text-light-on-surface-variant py-3 text-center">
                Generate your first tailored CV summary &amp; cover letter above.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {docs.map((doc) => {
                  const isSelected = doc._id === selectedDocId;
                  return (
                    <div
                      key={doc._id}
                      onClick={() => handleSelectDoc(doc)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && handleSelectDoc(doc)}
                      className={`rounded border p-3.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-light-secondary bg-light-secondary-container/40'
                          : 'border-light-outline-variant bg-light-surface-container-low hover:border-coral-accent/60'
                      }`}
                    >
                      <p className="font-body text-base font-semibold text-light-on-surface truncate">
                        {doc.title}
                      </p>
                      <p className="font-mono text-sm text-light-on-surface-variant mt-1 truncate">
                        {doc.jobTitle} • {doc.tone} • {doc.language?.toUpperCase()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Full-Width Editable Workspace */}
          <section className="w-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-7">
            {!activeDoc ? (
              <div className="py-12 text-center flex flex-col items-center gap-2.5">
                <FileText className="w-11 h-11 text-light-outline" aria-hidden="true" />
                <h3 className="font-title text-lg font-semibold text-light-on-surface">
                  No tailored application selected
                </h3>
                <p className="font-body text-base text-light-on-surface-variant max-w-lg">
                  Select a saved application above or generate a new one to view quick-skim bullets, edit, and export as PDF.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSaveEdits} className="flex flex-col gap-6">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-light-outline-variant">
                  <div className="space-y-1">
                    <span className="font-label text-base font-semibold uppercase tracking-wide text-coral-accent">
                      Target Job: {activeDoc.jobTitle}
                      {activeDoc.companyName ? ` @ ${activeDoc.companyName}` : ''}
                    </span>
                    <p className="font-mono text-sm text-light-on-surface-variant">
                      Based on {activeDoc.cvName} (v{activeDoc.cvVersion || 1})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={handleExportPdf}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant font-label text-sm md:text-base font-semibold text-light-on-surface hover:bg-light-surface-container-high disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>{exporting ? 'Exporting...' : 'Export PDF'}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-sm md:text-base font-semibold hover:opacity-90 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                    </button>

                    {confirmDeleteId === activeDoc._id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(activeDoc._id)}
                          className="px-3.5 py-2 rounded bg-error text-on-error font-label text-sm md:text-base font-semibold"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-2 rounded border border-light-outline-variant font-label text-sm md:text-base"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeDoc._id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-error-container text-light-on-error-container font-label text-sm md:text-base font-semibold"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Title */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-base font-semibold text-light-on-surface">
                    Document Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-base px-4 py-2.5 focus:border-light-secondary focus:outline-none"
                  />
                </div>

                {/* Tailored CV Summary */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-base font-semibold text-light-on-surface">
                    Tailored CV Summary
                  </label>
                  <textarea
                    rows={4}
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-base leading-relaxed px-4 py-3 focus:border-light-secondary focus:outline-none"
                  />
                </div>

                {/* Rewritten Bullet Points (Quick-Skim 2-Column Grid) */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="font-label text-base md:text-lg font-semibold text-light-on-surface">
                      Rewritten CV Bullet Points ({editBullets.length})
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditAllBullets((prev) => !prev);
                          setEditingBulletIndices({});
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-sm font-semibold text-light-on-surface hover:bg-light-surface-container-high"
                      >
                        {editAllBullets ? (
                          <>
                            <Eye className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                            <span>Quick-Skim</span>
                          </>
                        ) : (
                          <>
                            <Pencil className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                            <span>Edit All</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleAddBullet}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-sm font-semibold text-coral-accent hover:bg-light-surface-container-high"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>Add Bullet</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {editBullets.map((b, idx) => {
                      const isEditing = editAllBullets || Boolean(editingBulletIndices[idx]);
                      const keywords = extractBulletKeywords(b.rewrittenBullet, b.impactNote);
                      const skimBullet = formatSkimBullet(b.rewrittenBullet);
                      const skimMatch = formatSkimAlignment(b.impactNote);

                      return (
                        <div
                          key={idx}
                          className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-mono text-sm font-bold text-coral-accent shrink-0">
                                #{idx + 1}
                              </span>
                              {keywords.map((kw) => (
                                <span
                                  key={kw}
                                  className="px-2.5 py-0.5 rounded-full text-xs md:text-sm font-medium bg-light-secondary-container/70 text-light-on-secondary-container"
                                >
                                  {kw}
                                </span>
                              ))}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              {!editAllBullets && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleBulletEdit(idx)}
                                  className="inline-flex items-center gap-1 text-light-on-surface hover:text-coral-accent font-label text-sm font-semibold"
                                >
                                  {isEditing ? (
                                    <>
                                      <Check className="w-4 h-4" aria-hidden="true" />
                                      <span>Done</span>
                                    </>
                                  ) : (
                                    <>
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Edit</span>
                                    </>
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveBullet(idx)}
                                className="text-light-on-surface-variant hover:text-coral-accent font-label text-sm"
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          {!isEditing ? (
                            <div className="flex flex-col gap-1.5">
                              <p className="text-base md:text-[17px] font-medium text-light-on-surface leading-snug flex items-start gap-2">
                                <span className="text-coral-accent font-bold shrink-0" aria-hidden="true">
                                  •
                                </span>
                                <span>{skimBullet || '(Empty bullet — click Edit to add text)'}</span>
                              </p>
                              {skimMatch && (
                                <p className="font-body text-sm text-light-on-surface-variant pl-4">
                                  Match: {skimMatch}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2.5">
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-xs uppercase text-light-on-surface-variant">
                                  Rewritten Bullet
                                </label>
                                <textarea
                                  rows={2}
                                  value={b.rewrittenBullet}
                                  onChange={(e) =>
                                    handleBulletChange(idx, 'rewrittenBullet', e.target.value)
                                  }
                                  placeholder="Short, punchy tailored bullet point..."
                                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-base leading-relaxed px-3.5 py-2.5"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label className="font-label text-xs uppercase text-light-on-surface-variant">
                                  Original CV Line (optional)
                                </label>
                                <input
                                  type="text"
                                  value={b.originalBullet}
                                  onChange={(e) =>
                                    handleBulletChange(idx, 'originalBullet', e.target.value)
                                  }
                                  placeholder="Original CV line (optional)"
                                  className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant font-body text-sm px-3.5 py-2"
                                />
                              </div>
                              {skimMatch && (
                                <p className="font-body text-sm text-light-on-surface-variant">
                                  Match: {skimMatch}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cover Letter */}
                <div className="flex flex-col gap-1.5">
                  <label className="font-label text-base md:text-lg font-semibold text-light-on-surface">
                    Tailored Cover Letter
                  </label>
                  <textarea
                    rows={11}
                    value={editCoverLetter}
                    onChange={(e) => setEditCoverLetter(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-base leading-relaxed px-4 py-3 focus:border-light-secondary focus:outline-none"
                  />
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
