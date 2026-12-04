import { ArrowLeft, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PENDING_MODULES } from '../data/previewContent';

export default function PendingModulePage({ moduleKey }) {
  const navigate = useNavigate();
  const info = PENDING_MODULES[moduleKey] || PENDING_MODULES.cv;

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-12 md:py-16">
      <div className="max-w-2xl mx-auto rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 md:p-8 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-md">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pending Integration</span>
          </span>
          <span className="font-mono text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {info.moduleLabel}
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            {info.title}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {info.summary}
          </p>
        </div>

        <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low px-4 py-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Target branch for upcoming merge: <code className="font-mono text-coral-accent">{info.branch}</code>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Homepage</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/recruiter/jobs')}
            className="inline-flex items-center gap-2 px-5 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
          >
            <span>Open Recruiter Job Posts</span>
          </button>
        </div>
      </div>
    </main>
  );
}
