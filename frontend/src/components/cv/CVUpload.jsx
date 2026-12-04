import { useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { api } from '../../api/client';

export default function CVUpload({ onUploadSuccess }) {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [message, setMessage] = useState(null);

  function selectFile(selected) {
    if (!selected) return;
    const ext = selected.name.split('.').pop().toLowerCase();
    if (ext !== 'pdf' && ext !== 'docx') {
      setMessage({ type: 'error', text: 'Only PDF and DOCX files are allowed!' });
      return;
    }
    setMessage(null);
    setFile(selected);
    if (!fileName) {
      setFileName(selected.name.replace(/\.(pdf|docx)$/i, ''));
    }
  }

  function handleFileChange(e) {
    selectFile(e.target.files?.[0]);
  }

  function handleDrag(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }

  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    selectFile(e.dataTransfer.files?.[0]);
  }

  function clearFile() {
    setFile(null);
    setFileName('');
    setMessage(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) {
      setMessage({ type: 'error', text: 'Please select a PDF or DOCX file first.' });
      return;
    }

    setUploading(true);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append('cvFile', file);
      formData.append('fileName', fileName.trim() || file.name);
      formData.append('targetRole', targetRole.trim());

      const res = await api.uploadCV(formData);
      const extractionFailed = res.data?.extractionStatus === 'failed';
      setMessage({
        type: extractionFailed ? 'error' : 'success',
        text: res.message || 'CV uploaded successfully!',
      });
      setFile(null);
      setFileName('');
      setTargetRole('');
      if (inputRef.current) inputRef.current.value = '';
      if (onUploadSuccess) onUploadSuccess(res.data);
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Upload failed. Please try again.' });
    } finally {
      setUploading(false);
    }
  }

  return (
    <article className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-4">
      <header className="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex items-center gap-2.5">
          <Upload className="w-5 h-5 text-coral-accent dark:text-dark-primary" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
            Upload CV (PDF / DOCX)
          </h2>
        </div>
        <span className="font-mono text-label-sm text-light-on-surface-variant">Max 5 MB</span>
      </header>

      <form onSubmit={handleUpload} className="flex flex-col gap-4">
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={`rounded-md border-2 border-dashed p-5 text-center transition-colors duration-state-change ${
            dragActive
              ? 'border-light-secondary bg-light-secondary-container/30'
              : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low'
          }`}
        >
          <input
            ref={inputRef}
            id="cv-file-input"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={handleFileChange}
            className="sr-only"
          />

          {file ? (
            <div className="flex items-center justify-between gap-3 text-left">
              <div className="min-w-0">
                <p className="font-title text-title-md text-light-on-surface truncate">
                  {file.name}
                </p>
                <p className="font-mono text-body-sm text-light-on-surface-variant">
                  {(file.size / 1024).toFixed(1)} KB
                </p>
              </div>
              <button
                type="button"
                onClick={clearFile}
                aria-label="Clear selected file"
                className="inline-flex items-center justify-center w-8 h-8 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                Drag and drop your resume here, or
              </p>
              <label
                htmlFor="cv-file-input"
                className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:opacity-90"
              >
                Choose PDF or DOCX
              </label>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5" htmlFor="cv-display-name">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              CV display name
            </span>
            <input
              id="cv-display-name"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g., Frontend_Resume_2026"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:outline-none"
            />
          </label>

          <label className="flex flex-col gap-1.5" htmlFor="cv-upload-target-role">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Target role (optional)
            </span>
            <input
              id="cv-upload-target-role"
              type="text"
              list="cv-upload-role-options"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., Junior Frontend Developer"
              className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2 focus:border-light-secondary dark:focus:border-dark-primary focus:outline-none"
            />
            <datalist id="cv-upload-role-options">
              <option value="Junior Frontend Developer" />
              <option value="Full Stack Developer" />
              <option value="Backend Developer" />
              <option value="Data Analyst" />
              <option value="Software Engineer" />
              <option value="UI/UX Designer" />
            </datalist>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={uploading || !file}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>{uploading ? 'Uploading & Extracting...' : 'Upload CV'}</span>
          </button>
        </div>

        {message && (
          <div
            role={message.type === 'error' ? 'alert' : 'status'}
            className={`rounded border px-4 py-2.5 font-body text-body-sm ${
              message.type === 'error'
                ? 'border-error/50 bg-light-error-container text-light-on-error-container'
                : 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container'
            }`}
          >
            {message.text}
          </div>
        )}
      </form>
    </article>
  );
}
