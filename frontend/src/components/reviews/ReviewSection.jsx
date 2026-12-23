import { useCallback, useEffect, useState } from 'react';
import { CornerDownRight, Flag, MessageSquareReply, Star, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { ReportModal } from './ReportModal';

function StarDisplay({ rating }) {
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`w-4 h-4 ${
            star <= Math.round(rating)
              ? 'fill-coral-accent text-coral-accent dark:fill-dark-primary dark:text-dark-primary'
              : 'text-light-outline-variant dark:text-dark-outline-variant'
          }`}
        />
      ))}
    </div>
  );
}

export function ReviewSection({ targetType, targetId, targetTitle, auth }) {
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ totalReviews: 0, averageRating: 0, breakdown: {} });
  const [isTargetOwner, setIsTargetOwner] = useState(false);
  const [isExternalTarget, setIsExternalTarget] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // New review state
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Single owner reply state
  const [activeReplyId, setActiveReplyId] = useState('');
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);

  // Report modal state
  const [reportTarget, setReportTarget] = useState(null);

  const loadReviews = useCallback(async () => {
    if (!targetType || !targetId) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.listReviews(targetType, targetId, { token: auth?.token });
      setReviews(res.reviews || []);
      setSummary(res.summary || { totalReviews: 0, averageRating: 0, breakdown: {} });
      setIsTargetOwner(Boolean(res.isTargetOwner));
      setIsExternalTarget(Boolean(res.target?.isExternal));
    } catch (err) {
      setError(err.message || 'Could not load reviews.');
    } finally {
      setLoading(false);
    }
  }, [targetType, targetId, auth?.token]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  async function handleCreateReview(e) {
    e.preventDefault();
    if (!auth?.token) {
      setError('Sign in first to write a review.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.createReview(
        targetType,
        targetId,
        { rating, title, comment },
        { token: auth.token }
      );
      setTitle('');
      setComment('');
      setRating(5);
      setBanner('Your review has been published.');
      await loadReviews();
    } catch (err) {
      setError(err.message || 'Failed to publish review.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendOwnerReply(reviewId) {
    if (!replyDraft.trim()) return;
    setReplyBusy(true);
    setError('');
    try {
      await api.replyToReview(reviewId, replyDraft.trim(), { token: auth?.token });
      setActiveReplyId('');
      setReplyDraft('');
      setBanner('Owner reply posted.');
      await loadReviews();
    } catch (err) {
      setError(err.message || 'Failed to post owner reply.');
    } finally {
      setReplyBusy(false);
    }
  }

  async function handleDeleteReview(reviewId) {
    try {
      await api.deleteReview(reviewId, { token: auth?.token });
      setBanner('Review deleted.');
      await loadReviews();
    } catch (err) {
      setError(err.message || 'Could not delete review.');
    }
  }

  const viewerHasReviewed = Boolean(
    auth?.user?.id && reviews.some((r) => String(r.reviewer) === String(auth.user.id))
  );

  return (
    <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 md:p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <div>
          <h3 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Ratings &amp; Reviews
          </h3>
          <div className="flex items-center gap-2.5 mt-1">
            <span className="font-mono text-title-lg tabular-nums text-coral-accent dark:text-dark-primary">
              {summary.totalReviews > 0 ? summary.averageRating.toFixed(1) : 'New'}
            </span>
            <StarDisplay rating={summary.averageRating || 0} />
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              ({summary.totalReviews} {summary.totalReviews === 1 ? 'review' : 'reviews'})
            </span>
          </div>
          {summary.isDemo && (
            <p className="mt-2 font-body text-body-sm text-amber-700 dark:text-amber-300">
              Sample demonstration ratings — not verified learner reviews.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            setReportTarget({
              targetType: targetType === 'instructor' ? 'course' : targetType,
              targetId,
              targetTitle,
            })
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-coral-accent"
        >
          <Flag className="w-4 h-4" />
          <span>Report {targetType}</span>
        </button>
      </div>

      {banner && (
        <div className="rounded bg-light-secondary-container text-light-on-secondary-container px-3 py-2 font-body text-body-sm">
          {banner}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded bg-light-error-container text-light-on-error-container px-3 py-2 font-body text-body-sm">
          {error}
        </div>
      )}

      {isExternalTarget && (
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          External Adzuna job listing — community reviews are enabled; verified owner replies do not apply to external listings.
        </p>
      )}

      {/* Write Review Form (hidden for owners and users who already reviewed) */}
      {auth?.user && !isTargetOwner && !viewerHasReviewed && (
        <form
          onSubmit={handleCreateReview}
          className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
              Leave a rating as {auth.user.name}
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Select star rating">
              {[1, 2, 3, 4, 5].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setRating(num)}
                  aria-label={`${num} star${num > 1 ? 's' : ''}`}
                  className="p-1"
                >
                  <Star
                    className={`w-5 h-5 ${
                      num <= rating
                        ? 'fill-coral-accent text-coral-accent dark:fill-dark-primary dark:text-dark-primary'
                        : 'text-light-outline-variant'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Headline (optional)"
            maxLength={140}
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm"
          />

          <textarea
            rows={3}
            required
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Share your honest experience (at least 10 characters)..."
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Publishing...' : 'Publish Review'}
            </button>
          </div>
        </form>
      )}

      {/* Reviews List */}
      {loading ? (
        <p className="font-body text-body-sm text-light-on-surface-variant">Loading reviews...</p>
      ) : reviews.length === 0 ? (
        <p className="font-body text-body-sm text-light-on-surface-variant">
          No reviews yet. Be the first to share feedback.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {reviews.map((rev) => (
            <article
              key={rev._id}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <StarDisplay rating={rev.rating} />
                    <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                      {rev.reviewerName}
                    </span>
                    {rev.isDemo && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-label text-[10px] text-amber-900">
                        Sample review
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-container-high font-label text-label-sm uppercase">
                      {rev.reviewerRole}
                    </span>
                  </div>
                  {rev.title && (
                    <h4 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mt-1">
                      {rev.title}
                    </h4>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {rev.canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDeleteReview(rev._id)}
                      aria-label="Delete review"
                      className="p-1 text-light-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        targetType: 'review',
                        targetId: rev._id,
                        targetTitle: rev.title || `${rev.rating}★ review by ${rev.reviewerName}`,
                      })
                    }
                    aria-label="Report review"
                    className="p-1 text-light-on-surface-variant hover:text-coral-accent"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-pre-line">
                {rev.comment}
              </p>

              {/* Single Owner Reply Display */}
              {rev.ownerReply ? (
                <div className="ml-4 mt-1 rounded border-l-2 border-coral-accent bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 font-label text-label-sm text-coral-accent dark:text-dark-primary">
                    <CornerDownRight className="w-3.5 h-3.5" />
                    <span>Owner Response • {rev.ownerReply.repliedByName}</span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                    {rev.ownerReply.body}
                  </p>
                </div>
              ) : (
                rev.canReply && (
                  <div className="pt-1">
                    {activeReplyId === rev._id ? (
                      <div className="flex flex-col gap-2">
                        <textarea
                          rows={2}
                          value={replyDraft}
                          onChange={(e) => setReplyDraft(e.target.value)}
                          placeholder="Write your official owner response (owners can reply once)..."
                          className="rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-body text-body-sm"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={replyBusy}
                            onClick={() => handleSendOwnerReply(rev._id)}
                            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
                          >
                            {replyBusy ? 'Posting...' : 'Post One-Time Reply'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveReplyId('');
                              setReplyDraft('');
                            }}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReplyId(rev._id);
                          setReplyDraft('');
                        }}
                        className="inline-flex items-center gap-1.5 font-label text-label-sm text-coral-accent hover:underline"
                      >
                        <MessageSquareReply className="w-4 h-4" />
                        <span>Reply as Owner (1 reply allowed)</span>
                      </button>
                    )}
                  </div>
                )
              )}
            </article>
          ))}
        </div>
      )}

      <ReportModal
        isOpen={Boolean(reportTarget)}
        targetType={reportTarget?.targetType || 'review'}
        targetId={reportTarget?.targetId || ''}
        targetTitle={reportTarget?.targetTitle || ''}
        auth={auth}
        onClose={() => setReportTarget(null)}
        onSubmitted={() => setBanner('Report submitted for admin moderation review.')}
      />
    </section>
  );
}