import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '../../api/client';

const PRIORITY_STYLES = {
  critical: 'bg-light-error-container text-light-on-error-container border-error/50',
  high: 'bg-coral-accent/15 text-coral-accent border-coral-accent/40',
  medium: 'bg-light-tertiary-container text-light-on-tertiary-container border-light-outline-variant',
  low: 'bg-light-surface-container-high text-light-on-surface-variant border-light-outline-variant',
};

export default function AdminReportsPage({ auth }) {
  const [groups, setGroups] = useState([]);
  const [statusFilter, setStatusFilter] = useState('active');
  const [targetTypeFilter, setTargetTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [adminNotes, setAdminNotes] = useState({});
  const [busyKey, setBusyKey] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getGroupedAdminReports(
        { status: statusFilter, targetType: targetTypeFilter },
        { token: auth?.token }
      );
      setGroups(res.groups || []);
    } catch (err) {
      setError(err.message || 'Could not load admin report queue.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, targetTypeFilter, auth?.token]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  async function handleAction(group, nextStatus) {
    setBusyKey(group.groupKey);
    setError('');
    try {
      await api.resolveGroupedReports(
        group.targetType,
        group.targetId,
        {
          status: nextStatus,
          adminNote: adminNotes[group.groupKey] || '',
        },
        { token: auth?.token }
      );
      setBanner(`Marked ${group.targetSnapshot?.title || group.targetId} as ${nextStatus}.`);
      await loadQueue();
    } catch (err) {
      setError(err.message || 'Failed to update report group.');
    } finally {
      setBusyKey('');
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div>
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge Admin • Moderation Queue
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Grouped &amp; Prioritized Reports
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Reports are grouped by target item and ranked by severity, report count, screenshot evidence, and age.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by report status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-label text-label-md"
          >
            <option value="active">Active (Open &amp; In Review)</option>
            <option value="open">Open Only</option>
            <option value="under_review">Under Review</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>

          <select
            aria-label="Filter by content type"
            value={targetTypeFilter}
            onChange={(e) => setTargetTypeFilter(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 font-label text-label-md"
          >
            <option value="">All Content Types</option>
            <option value="course">Courses</option>
            <option value="job">Job Listings</option>
            <option value="review">Reviews</option>
            <option value="forum_post">Forum Posts</option>
          </select>
        </div>
      </header>

      {banner && (
        <div className="rounded bg-light-secondary-container text-light-on-secondary-container px-4 py-3 font-body text-body-sm">
          {banner}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded bg-light-error-container text-light-on-error-container px-4 py-3 font-body text-body-sm">
          {error}
        </div>
      )}

      {loading ? (
        <p className="font-body text-body-md text-light-on-surface-variant">Loading prioritized reports...</p>
      ) : groups.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant bg-light-surface-container-lowest p-8 text-center">
          <p className="font-title text-title-md">No reports match the current filter.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <article
              key={group.groupKey}
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 md:p-6 flex flex-col gap-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant pb-4">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-label-sm uppercase ${
                        PRIORITY_STYLES[group.priorityTier] || PRIORITY_STYLES.low
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>
                        {group.priorityTier} Priority ({group.priorityScore} pts)
                      </span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                      {group.targetType.replace('_', ' ')}
                    </span>
                    <span className="font-mono text-label-md tabular-nums text-light-on-surface-variant">
                      {group.totalCount} {group.totalCount === 1 ? 'report' : 'reports'} •{' '}
                      {group.evidenceCount} screenshot{group.evidenceCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface mt-1">
                    {group.targetSnapshot?.title || `${group.targetType} #${group.targetId}`}
                  </h2>
                  {group.targetSnapshot?.subtitle && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {group.targetSnapshot.subtitle} • By {group.targetSnapshot.authorName || 'Unknown'}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {group.categories.map((cat) => (
                    <span
                      key={cat}
                      className="px-2.5 py-1 rounded bg-light-surface-container-high font-label text-label-sm uppercase"
                    >
                      {cat.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              </div>

              {/* Individual Grouped Reports + Cloudinary Screenshots */}
              <div className="flex flex-col gap-3">
                {group.reports.map((rep) => (
                  <div
                    key={rep._id}
                    className="rounded border border-light-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-body-sm">
                      <span className="font-title text-title-sm">
                        {rep.reporterName} ({rep.reporterRole})
                      </span>
                      <span className="font-label text-label-sm uppercase text-coral-accent">
                        {rep.category.replace(/_/g, ' ')} • {rep.status}
                      </span>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {rep.description}
                    </p>
                    {Array.isArray(rep.evidence) && rep.evidence.length > 0 && (
                      <div className="flex flex-wrap gap-2.5 pt-1">
                        {rep.evidence.map((img, i) => (
                          <a
                            key={img.publicId || img.url}
                            href={img.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative block w-28 h-20 rounded border border-light-outline-variant overflow-hidden"
                          >
                            <img
                              src={img.url}
                              alt={`Evidence ${i + 1}`}
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] inline-flex items-center gap-0.5">
                              <span>View</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Admin Resolution Controls */}
              {group.openCount > 0 && (
                <div className="pt-3 border-t border-light-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    value={adminNotes[group.groupKey] || ''}
                    onChange={(e) =>
                      setAdminNotes((prev) => ({ ...prev, [group.groupKey]: e.target.value }))
                    }
                    placeholder="Optional admin moderation note..."
                    className="flex-1 rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-body text-body-sm"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyKey === group.groupKey}
                      onClick={() => handleAction(group, 'under_review')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant font-label text-label-md"
                    >
                      <AlertTriangle className="w-4 h-4" />
                      <span>Mark In Review</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === group.groupKey}
                      onClick={() => handleAction(group, 'resolved')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Resolve Group</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === group.groupKey}
                      onClick={() => handleAction(group, 'dismissed')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-error/50 text-error font-label text-label-md"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Dismiss</span>
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}