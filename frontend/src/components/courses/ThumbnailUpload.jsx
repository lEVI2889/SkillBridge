import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Trash2, UploadCloud } from 'lucide-react';
import { api } from '../../api/client';

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024;

export default function ThumbnailUpload({
  value = '',
  token = '',
  onChange,
  label = 'Course Thumbnail',
}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function handleFileSelect(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError('');
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setError('Unsupported file format. Please choose a JPEG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size <= 0 || file.size > MAX_THUMBNAIL_BYTES) {
      setError('Thumbnail must be smaller than 5 MB.');
      event.target.value = '';
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const formData = new FormData();
    formData.append('thumbnail', file);

    setUploading(true);
    setProgress(5);
    try {
      const result = await api.uploadCourseThumbnail(formData, {
        token,
        signal: controller.signal,
        onProgress: (pct) => setProgress(pct),
      });
      if (result?.url) {
        onChange(result.url);
      }
      setProgress(100);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Thumbnail upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="course-thumbnail-url"
          className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
        >
          {label}
        </label>
        <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
          JPG / PNG / WebP · Max 5 MB · Server-enforced
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          id="course-thumbnail-url"
          type="url"
          value={value || ''}
          onChange={(e) => {
            setError('');
            onChange(e.target.value);
          }}
          placeholder="Upload below or paste https://... image URL"
          className="flex-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
        />

        <label className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md cursor-pointer hover:opacity-90 shrink-0">
          <UploadCloud className="w-4 h-4" aria-hidden="true" />
          <span>{uploading ? `Uploading ${progress}%` : 'Upload Image'}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading}
            onChange={handleFileSelect}
            className="sr-only"
          />
        </label>

        {value && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => onChange('')}
            aria-label="Clear thumbnail URL"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-error"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {uploading && (
        <div className="w-full h-2 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
          <div
            className="h-full bg-coral-accent transition-all duration-150"
            style={{ width: `${progress}%` }}
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="font-body text-body-sm text-coral-accent">
          {error}
        </p>
      )}

      {value ? (
        <div className="flex items-center gap-3 pt-1">
          <img
            src={value}
            alt="Course thumbnail preview"
            className="h-20 w-36 rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest"
          />
          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant break-all line-clamp-2">
            {value}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant opacity-80">
          <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Optional thumbnail uploaded safely via /api/uploads/thumbnail.</span>
        </div>
      )}
    </div>
  );
}
