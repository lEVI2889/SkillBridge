import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Star,
} from 'lucide-react';
import { api } from '../../api/client';
import SkillTagManager from './SkillTagManager';

const PRESET_ROLES = [
  'Junior Frontend Developer',
  'Full Stack Developer',
  'Backend Developer',
  'Data Analyst',
  'UI/UX Designer',
  'QA Engineer',
];

export default function CVDetail({
  cv,
  loading,
  sessionKey,
  onCVUpdated,
  onSetActive,
  onNotify,
}) {
  const [targetRole, setTargetRole] = useState('');
  const [savingRole, setSavingRole] = useState(false);
  const [roleSavedMsg, setRoleSavedMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const fileAbortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  useEffect(() => {
    setTargetRole(cv?.targetRole || '');
    setRoleSavedMsg('');
  }, [cv?._id, cv?.targetRole]);

  // Abort any in-flight private file fetch when the selected CV or auth session changes
  useEffect(() => {
    return () => {
      if (fileAbortRef.current) {
        fileAbortRef.current.abort();
        fileAbortRef.current = null;
      }
      setDownloading(false);
    };
  }, [cv?._id, sessionKey]);

  async function handleSaveRole(roleOverride) {
    if (!cv) return;
    const capturedSession = activeSessionRef.current;
    const roleToSave = typeof roleOverride === 'string' ? roleOverride : targetRole;
    setSavingRole(true);
    setRoleSavedMsg('');
    try {
      const res = await api.setTargetRole(cv._id, roleToSave);
      if (activeSessionRef.current !== capturedSession) return;
      setRoleSavedMsg('Target role saved!');
      if (onCVUpdated) onCVUpdated(res.data, capturedSession);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to update target role.');
    } finally {
      if (activeSessionRef.current === capturedSession) {
        setSavingRole(false);
      }
    }
  }

  async function handleOpenOrDownload(download = false) {
    if (!cv) return;
    if (fileAbortRef.current) {
      fileAbortRef.current.abort();
    }
    const controller = new AbortController();
    fileAbortRef.current = controller;
    const capturedSession = activeSessionRef.current;
    const capturedCvId = cv._id;

    setDownloading(true);
    try {
      const blob = await api.getCVFileBlob(capturedCvId, download, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || activeSessionRef.current !== capturedSession) {
        return;
      }
      const blobUrl = URL.createObjectURL(blob);
      if (download) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = cv.originalName || `${cv.fileName}.${cv.fileType || 'pdf'}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(blobUrl, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    } catch (err) {
      if (err?.name === 'AbortError' || activeSessionRef.current !== capturedSession) {
        return;
      }
      if (onNotify) onNotify('error', err.message || 'Unable to load CV file.');
    } finally {
      if (fileAbortRef.current === controller) {
        fileAbortRef.current = null;
      }
      if (activeSessionRef.current === capturedSession) {
        setDownloading(false);
      }
    }
  }

  async function handleCopyText() {
    if (!cv?.extractedText) return;
    try {
      await navigator.clipboard.writeText(cv.extractedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  if (loading) {
    return (
      <aside className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 text-center">
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Loading CV details...
        </p>
      </aside>
    );
  }

  if (!cv) {
    return (
      <aside className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-8 text-center flex flex-col items-center gap-2">
        <FileText className="w-10 h-10 text-light-outline" aria-hidden="true" />
        <h2 className="font-title text-title-md text-light-on-surface">Select a CV to inspect</h2>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Upload or click a CV on the left to edit target role, tag skills, view extracted text, or download the private file.
        </p>
      </aside>
    );
  }

  const wordCount = cv.extractedText
    ? cv.extractedText.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const extractionFailed = cv.extractionStatus === 'failed';
  const extractionEmpty = cv.extractionStatus === 'empty';

  return (
    <aside className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-5">
      <header className="flex flex-col gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface break-words">
              {cv.fileName}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Original: {cv.originalName} ({cv.fileType?.toUpperCase()}) • v{cv.version || 1}
            </p>
          </div>
          {cv.isActive ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success/20 text-emerald-300 border border-success/40 font-label text-label-sm uppercase shrink-0">
              <Star className="w-3 h-3" aria-hidden="true" />
              <span>Active</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onSetActive && onSetActive(cv._id)}
              className="px-2.5 py-1 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm shrink-0 hover:opacity-90"
            >
              Set Active
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={() => handleOpenOrDownload(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high disabled:opacity-50"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open File</span>
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => handleOpenOrDownload(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download</span>
          </button>
        </div>
      </header>

      {/* Target Job Role */}
      <div className="flex flex-col gap-2.5">
        <label className="inline-flex items-center gap-1.5 font-title text-title-md text-light-on-surface">
          <Briefcase className="w-4 h-4 text-coral-accent" aria-hidden="true" />
          <span>Target Job Role</span>
        </label>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_ROLES.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => {
                setTargetRole(role);
                handleSaveRole(role);
              }}
              className={`px-2.5 py-1 rounded-full border font-label text-label-sm transition-colors ${
                targetRole === role
                  ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                  : 'border-light-outline-variant text-light-on-surface-variant hover:border-coral-accent/60'
              }`}
            >
              {role}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            placeholder="Or enter a custom target role..."
            aria-label="Target job role"
            className="flex-1 rounded border border-light-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-1.5 focus:border-light-secondary focus:outline-none"
          />
          <button
            type="button"
            disabled={savingRole}
            onClick={() => handleSaveRole()}
            className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50"
          >
            {savingRole ? 'Saving...' : 'Save Role'}
          </button>
        </div>
        {roleSavedMsg && (
          <p className="font-body text-body-sm text-emerald-300">{roleSavedMsg}</p>
        )}
      </div>

      {/* Skill Tag Manager */}
      <SkillTagManager cv={cv} onCVUpdated={(updated) => onCVUpdated(updated, sessionKey)} />

      {/* Extracted Text Preview */}
      <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-title text-title-md text-light-on-surface">Extracted CV Text</h3>
            <p className="font-mono text-label-sm text-light-on-surface-variant">
              {extractionFailed
                ? `Extraction failed (${cv.fileType?.toUpperCase()})`
                : `${wordCount} words extracted from ${cv.fileType?.toUpperCase()}`}
            </p>
          </div>
          {!extractionFailed && cv.extractedText && (
            <button
              type="button"
              onClick={handleCopyText}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}
        </div>

        {extractionFailed ? (
          <div
            role="alert"
            className="rounded border border-error/50 bg-light-error-container p-3.5 flex items-start gap-2.5 text-light-on-error-container"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="font-body text-body-sm">
              <p className="font-title text-label-lg">Text extraction failed</p>
              <p className="mt-0.5 opacity-90">
                {cv.extractionError || 'This file could not be parsed. Try replacing it with a valid text-based PDF or DOCX.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 max-h-60 overflow-y-auto">
            {cv.extractedText && cv.extractedText.trim() !== '' ? (
              <pre className="whitespace-pre-wrap font-body text-body-sm text-light-on-surface-variant leading-relaxed">
                {cv.extractedText}
              </pre>
            ) : (
              <p className="font-body text-body-sm text-light-on-surface-variant italic">
                {extractionEmpty
                  ? 'No selectable text was found in this file (it may be an image-only scan).'
                  : 'No text extracted from this file.'}
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
