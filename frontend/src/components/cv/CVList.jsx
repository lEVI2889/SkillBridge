import { useState } from 'react';
import { Check, Eye, FileText, Pencil, RefreshCw, Star, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';

function formatSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function CVList({
  cvs,
  selectedId,
  loading,
  onSelectCV,
  onRefresh,
  onNotify,
}) {
  const [renamingId, setRenamingId] = useState(null);
  const [newName, setNewName] = useState('');
  const [replacingId, setReplacingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  async function handleRename(id) {
    if (!newName.trim()) return;
    try {
      const res = await api.renameCV(id, newName.trim());
      setRenamingId(null);
      setNewName('');
      if (onNotify) onNotify('success', res.message || 'CV renamed.');
      await onRefresh(id);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to rename CV.');
    }
  }

  async function handleSetActive(id) {
    try {
      const res = await api.setActiveCV(id);
      if (onNotify) onNotify('success', res.message || 'Active CV updated.');
      await onRefresh(id);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to set active CV.');
    }
  }

  async function handleReplace(id, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setReplacingId(id);
    try {
      const formData = new FormData();
      formData.append('cvFile', file);
      const res = await api.replaceCV(id, formData);
      const extractionFailed = res.data?.extractionStatus === 'failed';
      if (onNotify) {
        onNotify(
          extractionFailed ? 'error' : 'success',
          res.message || 'CV file replaced.'
        );
      }
      await onRefresh(id);
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to replace CV.');
    } finally {
      setReplacingId(null);
    }
  }

  async function handleDelete(cv) {
    try {
      const res = await api.deleteCV(cv._id);
      setConfirmDeleteId(null);
      if (onNotify) onNotify('info', res.message || `Deleted "${cv.fileName}".`);
      await onRefresh();
    } catch (err) {
      if (onNotify) onNotify('error', err.message || 'Failed to delete CV.');
    }
  }

  return (
    <article className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-2.5">
          <FileText className="w-5 h-5 text-coral-accent dark:text-dark-primary" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            My CVs ({cvs.length})
          </h2>
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          Private owner-scoped storage
        </span>
      </header>

      {loading ? (
        <div className="py-6 text-center font-body text-body-sm text-light-on-surface-variant">
          Loading your CVs...
        </div>
      ) : cvs.length === 0 ? (
        <div className="rounded border border-dashed border-light-outline-variant p-8 text-center">
          <p className="font-title text-title-md text-light-on-surface">No CVs uploaded yet</p>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
            Upload a PDF or DOCX resume above to extract text and tag your skills.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {cvs.map((cv) => {
            const isSelected = selectedId === cv._id;
            const isRenaming = renamingId === cv._id;
            return (
              <div
                key={cv._id}
                className={`rounded p-4 border flex flex-col gap-3 transition-colors duration-state-change ${
                  isSelected
                    ? 'bg-light-surface-container-low dark:bg-dark-surface-container-high/50 border-coral-accent/70'
                    : 'bg-light-surface-container-low/60 dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleRename(cv._id)}
                          aria-label="New CV display name"
                          className="flex-1 min-w-[180px] rounded border border-coral-accent bg-light-surface-container-lowest px-3 py-1 font-body text-body-md text-light-on-surface focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRename(cv._id)}
                          aria-label="Save rename"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(null);
                            setNewName('');
                          }}
                          aria-label="Cancel rename"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectCV(cv._id)}
                          className="text-left font-title text-title-md text-light-on-surface hover:text-coral-accent break-all"
                        >
                          {cv.fileName}
                        </button>
                        {cv.isActive && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success/20 text-emerald-300 border border-success/40 font-label text-label-sm uppercase">
                            <Star className="w-3 h-3" aria-hidden="true" />
                            <span>Active</span>
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-light-surface-container-high font-mono text-label-sm text-light-on-surface-variant">
                          v{cv.version || 1}
                        </span>
                        {cv.extractionStatus === 'failed' && (
                          <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            Extraction failed
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1 font-body text-body-sm text-light-on-surface-variant">
                      <span className="uppercase font-mono">{cv.fileType}</span>
                      <span>{formatSize(cv.fileSize)}</span>
                      <span>{formatDate(cv.updatedAt)}</span>
                      {cv.targetRole && <span>Role: {cv.targetRole}</span>}
                      <span>{(cv.skills || []).length} skills</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant/60">
                  <button
                    type="button"
                    onClick={() => onSelectCV(cv._id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isSelected ? 'Viewing' : 'View'}</span>
                  </button>

                  {!cv.isActive && (
                    <button
                      type="button"
                      onClick={() => handleSetActive(cv._id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:opacity-90"
                    >
                      <Star className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Set Active</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(cv._id);
                      setNewName(cv.fileName);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rename</span>
                  </button>

                  <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-high">
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${replacingId === cv._id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{replacingId === cv._id ? 'Replacing...' : 'Replace'}</span>
                    <input
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={(e) => handleReplace(cv._id, e)}
                      className="sr-only"
                    />
                  </label>

                  {confirmDeleteId === cv._id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDelete(cv)}
                        className="px-2.5 py-1 rounded bg-error text-on-error font-label text-label-md hover:opacity-90"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(cv._id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-error-container text-light-on-error-container font-label text-label-md hover:opacity-90"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
