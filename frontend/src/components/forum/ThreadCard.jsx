import { ArrowUp, Award, CheckCircle2, MessageSquare } from 'lucide-react';
import {
  getForumCategoryLabel,
  getForumCourseDisplay,
} from '../../utils/forumCourseHelpers';

export function formatRelativeTime(isoString) {
  if (!isoString) return '';
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function getCategoryLabel(thread) {
  return getForumCategoryLabel(thread);
}

export function ThreadCard({ thread, isSelected, onSelect, onToggleVote, voting }) {
  const tags = thread.skillTagDetails || [];
  const courseDisplay = getForumCourseDisplay(thread.course);

  return (
    <article
      onClick={() => onSelect(thread._id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(thread._id);
        }
      }}
      tabIndex={0}
      role="button"
      aria-pressed={isSelected}
      className={`rounded-md border p-4 transition-colors duration-state-change cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal ${
        isSelected
          ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container border-coral-accent dark:border-dark-primary ring-1 ring-coral-accent/40'
          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant hover:border-coral-accent/60'
      }`}
    >
      <div className="flex items-start gap-3.5">
        <button
          type="button"
          disabled={voting}
          onClick={(e) => {
            e.stopPropagation();
            onToggleVote(thread._id);
          }}
          aria-label={thread.hasUpvoted ? 'Remove thread upvote' : 'Upvote thread'}
          aria-pressed={Boolean(thread.hasUpvoted)}
          className={`shrink-0 flex flex-col items-center justify-center min-w-[46px] px-2 py-2 rounded border font-mono text-label-md tabular-nums transition-colors ${
            thread.hasUpvoted
              ? 'border-coral-accent bg-coral-accent/15 text-coral-accent dark:border-dark-primary dark:bg-dark-primary/20 dark:text-dark-primary'
              : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60'
          }`}
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
          <span>{thread.upvoteCount ?? 0}</span>
        </button>

        <div className="min-w-0 flex-1 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm">
              {getCategoryLabel(thread)}
            </span>

            {courseDisplay && (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full font-label text-[11px] ${
                  courseDisplay.isLinkable
                    ? 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface'
                    : 'bg-warning/15 text-warning dark:text-amber-300'
                }`}
              >
                {courseDisplay.label}
              </span>
            )}

            {thread.skill && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-light-tertiary-container dark:bg-dark-tertiary-container text-light-on-tertiary-container dark:text-dark-on-tertiary-container font-label text-label-sm">
                {thread.skill.name}
              </span>
            )}

            {thread.acceptedReplyId && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-electric-teal/15 text-electric-teal dark:bg-electric-teal/20 font-label text-label-sm">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Solved</span>
              </span>
            )}
          </div>

          <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface leading-snug">
            {thread.title}
          </h3>

          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
            {thread.body}
          </p>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {tags.map((tag) => (
                <span
                  key={tag._id}
                  className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-[11px]"
                >
                  #{tag.name}
                </span>
              ))}
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-light-on-surface dark:text-dark-on-surface">
                {thread.author?.name || 'SkillBridge Member'}
              </span>
              {thread.author?.isInstructor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-teal/15 text-electric-teal font-label text-[11px] uppercase tracking-wide">
                  <Award className="w-3 h-3" aria-hidden="true" />
                  <span>Instructor</span>
                </span>
              )}
              <span>· {formatRelativeTime(thread.createdAt)}</span>
              {thread.isEdited && <span className="italic opacity-75">(edited)</span>}
            </div>

            <span className="inline-flex items-center gap-1 font-mono text-label-md tabular-nums">
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{thread.replyCount ?? 0} replies</span>
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
