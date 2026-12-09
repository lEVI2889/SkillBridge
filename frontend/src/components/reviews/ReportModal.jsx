import { useState } from 'react';
import { AlertCircle, Flag, ImagePlus, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';

const REPORT_CATEGORY_OPTIONS = [
  { value: 'spam', label: 'Spam or Misleading Promotion' },
  { value: 'fraud_or_scam', label: 'Fraud, Fake Job, or Scam' },
  { value: 'harassment', label: 'Harassment or Hate Speech' },
  { value: 'misinformation', label: 'Inaccurate or Misleading Information' },
  { value: 'inappropriate_content', label: 'Inappropriate or Offensive Content' },
  { value: 'copyright', label: 'Copyright or Plagiarism Violation' },
  { value: 'other', label: 'Other Policy Concern' },
];

export function ReportModal({ isOpen, targetType, targetId, targetTitle, auth, onClose, onSubmitted }) {
  const [category, setCategory] = useState('spam');
  const [description, setDescription] = useState('');
  const [evidence, setEvidence] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (evidence.length >= 4) {
      setError('You can attach up to 4 screenshots per report.');
      return;
    }

    setError('');
    setUploading(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('screenshot', file);
      const uploaded = await api.uploadReportEvidence(formData, {
        token: auth?.token,
        onProgress: setUploadProgress,
      });
      setEvidence((prev) => [...prev, uploaded]);
    } catch (err) {
      setError(err.message || 'Screenshot upload failed.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  function handleRemoveEvidence(index) {
    setEvidence((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!auth?.token) {
      setError('Please sign in first to submit a report.');
      return;
    }
    if (description.trim().length < 10) {
      setError('Please provide at least 10 characters explaining the issue.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await api.createReport(
        {
          targetType,
          targetId,
          category,
          description: description.trim(),
          evidence,
        },
        { token: auth.token }
      );
      setDescription('');
      setEvidence([]);
      setCategory('spam');
      if (onSubmitted) onSubmitted(res.report);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report content"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-lg rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 shadow-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-coral-accent dark:text-dark-primary" aria-hidden="true" />
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Report {targetType.replace('_', ' ')}
              </h2>
              {targetTitle && (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-1">
                  {targetTitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1 rounded text-light-on-surface-variant hover:text-light-on-surface"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded border border-error/50 bg-light-error-container px-3 py-2 text-body-sm text-light-on-error-container flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Category
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
            >
              {REPORT_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Description
            </span>
            <textarea
              rows={4}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what happened and why this violates SkillBridge guidelines..."
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
            />
          </label>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Evidence Screenshots (Cloudinary • Max 4)
              </span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm cursor-pointer hover:border-coral-accent">
                <ImagePlus className="w-4 h-4" />
                <span>{uploading ? `Uploading ${uploadProgress}%...` : 'Attach Screenshot'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading || evidence.length >= 4}
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
            </div>

            {evidence.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {evidence.map((item, idx) => (
                  <div
                    key={item.publicId || item.url}
                    className="relative rounded border border-light-outline-variant overflow-hidden bg-light-surface-container-low"
                  >
                    <img
                      src={item.url}
                      alt={`Evidence screenshot ${idx + 1}`}
                      className="h-24 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveEvidence(idx)}
                      aria-label={`Remove screenshot ${idx + 1}`}
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-black/70 text-white hover:bg-black"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}