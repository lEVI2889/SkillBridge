// ============================================================
// FILE: components/cv/CVTailorPanel.jsx
// PURPOSE: Module 3 Tier A — Job-Tailored CV Summary, Rewritten
//          Bullets & Cover Letter Studio with Save/Edit/Delete/PDF
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Download,
  FileText,
  Languages,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../api/client';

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

  const [loadingInit, setLoadingInit] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const abortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  function loadEditorFromDoc(doc) {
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

  function handleAddBullet() {
    setEditBullets((prev) => [
      ...prev,
      { originalBullet: '', rewrittenBullet: '', impactNote: '' },
    ]);
  }

  function handleRemoveBullet(idx) {
    setEditBullets((prev) => prev.filter((_, i) => i !== idx));
  }

  const activeDoc = docs.find((d) => d._id === selectedDocId) || null;

  return (
    <div className="flex flex-col gap-6">
      {/* ===== Generator Controls Card ===== */}
      <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-coral-accent" aria-hidden="true" />
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              Job-Tailored CV &amp; Cover Letter Studio
            </h2>
          </div>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Select a job listing to generate a customized CV summary, rewritten bullet points, and cover letter — then edit, save, and export as PDF.
          </p>
        </div>

        {!activeCV ? (
          <div className="rounded border border-warning/40 bg-warning/10 p-3.5 text-body-sm text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>No Active CV selected. Upload or star a CV in Module 1 before generating.</span>
          </div>
        ) : null}

        <form onSubmit={handleGenerate} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5 flex flex-col gap-1">
            <label
              htmlFor="tailor-job-select"
              className="font-label text-label-md text-light-on-surface-variant flex items-center gap-1.5"
            >
              <Briefcase className="w-3.5 h-3.5 text-coral-accent" aria-hidden="true" />
              <span>Select Target Job</span>
            </label>
            <select
              id="tailor-job-select"
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2 focus:border-light-secondary focus:outline-none"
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

          <div className="lg:col-span-2 flex flex-col gap-1">
            <label
              htmlFor="tailor-tone-select"
              className="font-label text-label-md text-light-on-surface-variant"
            >
              Tone
            </label>
            <select
              id="tailor-tone-select"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2 focus:border-light-secondary focus:outline-none"
            >
              {TONE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex flex-col gap-1">
            <span className="font-label text-label-md text-light-on-surface-variant flex items-center gap-1">
              <Languages className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Language</span>
            </span>
            <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`flex-1 py-1.5 rounded font-label text-label-sm ${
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
                className={`flex-1 py-1.5 rounded font-label text-label-sm ${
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
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>{generating ? 'Tailoring...' : 'Generate Tailored App'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* ===== Saved Documents + Editor Grid ===== */}
      {loadingInit ? (
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-8 text-center font-body text-body-sm text-light-on-surface-variant">
          Loading tailored documents...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Saved list (4 cols) */}
          <aside className="lg:col-span-4 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant">
              <h3 className="font-title text-title-md text-light-on-surface">
                Saved Packages ({docs.length})
              </h3>
            </div>

            {docs.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
                Generate your first tailored CV summary &amp; cover letter above.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {docs.map((doc) => {
                  const isSelected = doc._id === selectedDocId;
                  return (
                    <div
                      key={doc._id}
                      onClick={() => handleSelectDoc(doc)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && handleSelectDoc(doc)}
                      className={`rounded border p-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'border-light-secondary bg-light-secondary-container/40'
                          : 'border-light-outline-variant bg-light-surface-container-low hover:border-coral-accent/60'
                      }`}
                    >
                      <p className="font-body text-body-sm font-semibold text-light-on-surface truncate">
                        {doc.title}
                      </p>
                      <p className="font-mono text-label-sm text-light-on-surface-variant mt-0.5 truncate">
                        {doc.jobTitle} • {doc.tone} • {doc.language?.toUpperCase()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Editable Workspace (8 cols) */}
          <section className="lg:col-span-8 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-5 md:p-6">
            {!activeDoc ? (
              <div className="py-10 text-center flex flex-col items-center gap-2">
                <FileText className="w-10 h-10 text-light-outline" aria-hidden="true" />
                <h3 className="font-title text-title-md text-light-on-surface">
                  No tailored application selected
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                  Select a saved application on the left or generate a new one above to edit and export it as PDF.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSaveEdits} className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant">
                  <div>
                    <span className="font-label text-label-sm uppercase text-coral-accent">
                      Target Job: {activeDoc.jobTitle}
                      {activeDoc.companyName ? ` @ ${activeDoc.companyName}` : ''}
                    </span>
                    <p className="font-mono text-label-sm text-light-on-surface-variant">
                      Based on {activeDoc.cvName} (v{activeDoc.cvVersion || 1})
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={handleExportPdf}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      <span>{exporting ? 'Exporting...' : 'Export PDF'}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <Save className="w-4 h-4" aria-hidden="true" />
                      <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                    </button>

                    {confirmDeleteId === activeDoc._id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(activeDoc._id)}
                          className="px-3 py-1.5 rounded bg-error text-on-error font-label text-label-md"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeDoc._id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-md"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Title */}
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-md text-light-on-surface-variant">
                    Document Title
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2 focus:border-light-secondary focus:outline-none"
                  />
                </div>

                {/* Tailored CV Summary */}
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-md text-light-on-surface-variant">
                    Tailored CV Summary
                  </label>
                  <textarea
                    rows={4}
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2 focus:border-light-secondary focus:outline-none"
                  />
                </div>

                {/* Rewritten Bullet Points */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <label className="font-label text-label-md text-light-on-surface-variant">
                      Rewritten CV Bullet Points ({editBullets.length})
                    </label>
                    <button
                      type="button"
                      onClick={handleAddBullet}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-coral-accent hover:bg-light-surface-container-high"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Bullet</span>
                    </button>
                  </div>

                  {editBullets.map((b, idx) => (
                    <div
                      key={idx}
                      className="rounded border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-label-sm text-coral-accent">
                          Bullet #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveBullet(idx)}
                          className="text-light-on-surface-variant hover:text-coral-accent font-label text-label-sm"
                        >
                          Remove
                        </button>
                      </div>
                      <input
                        type="text"
                        value={b.originalBullet}
                        onChange={(e) => handleBulletChange(idx, 'originalBullet', e.target.value)}
                        placeholder="Original CV line (optional)"
                        className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant font-body text-xs px-2.5 py-1.5"
                      />
                      <textarea
                        rows={2}
                        value={b.rewrittenBullet}
                        onChange={(e) => handleBulletChange(idx, 'rewrittenBullet', e.target.value)}
                        placeholder="Rewritten tailored bullet point..."
                        className="rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-body text-body-sm px-2.5 py-1.5"
                      />
                      {b.impactNote && (
                        <p className="font-body text-xs text-light-on-surface-variant">
                          Alignment: {b.impactNote}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Cover Letter */}
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-md text-light-on-surface-variant">
                    Tailored Cover Letter
                  </label>
                  <textarea
                    rows={10}
                    value={editCoverLetter}
                    onChange={(e) => setEditCoverLetter(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-2 focus:border-light-secondary focus:outline-none leading-relaxed"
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
