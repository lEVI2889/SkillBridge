import { useState } from 'react';
import { ArrowUp, Award, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { formatRelativeTime } from './ThreadCard';

export function ReplyCard({
  reply,
  authUserId,
  canAcceptAnswer,
  busy = false,
  onToggleVote,
  onToggleAccept,
  onSaveEdit,
  onDelete,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reply.body || '');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const isAuthor = Boolean(authUserId && authUserId === reply.authorId);
  const isInstructor = Boolean(reply.author?.isInstructor);
  const isAccepted = Boolean(reply.isAccepted);

  async function handleSave(e) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (trimmed.length < 2) return;
    await onSaveEdit(reply._id, trimmed);
    setEditing(false);
  }

  return (
    <article
      className={`rounded-md border p-4 flex flex-col gap-3 transition-colors ${
        isAccepted
          ? 'border-electric-teal bg-electric-teal/5 dark:bg-electric-teal/10'
          : isInstructor
          ? 'border-light-outline-variant dark:border-dark-outline-variant border-l-4 border-l-coral-accent bg-light-surface-container-low dark:bg-dark-surface-container-high/50'
          : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/70 dark:bg-dark-surface-container-high/30'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
            {reply.author?.name || 'SkillBridge Member'}
          </span>

          {isInstructor && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-teal/15 text-electric-teal font-label text-[11px] uppercase tracking-wide">
              <Award className="w-3 h-3" aria-hidden="true" />
              <span>Instructor Reply</span>
            </span>
          )}

          {isAccepted && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-teal text-light-on-secondary font-label text-[11px] uppercase tracking-wide">
              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
              <span>Accepted Answer</span>
            </span>
          )}

          <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {formatRelativeTime(reply.createdAt)}
            {reply.isEdited ? ' (edited)' : ''}
          </span>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleVote(reply._id)}
          aria-label={reply.hasUpvoted ? 'Remove reply upvote' : 'Upvote reply'}
          aria-pressed={Boolean(reply.hasUpvoted)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border font-mono text-label-sm tabular-nums ${
            reply.hasUpvoted
              ? 'border-coral-accent bg-coral-accent/15 text-coral-accent dark:border-dark-primary dark:text-dark-primary'
              : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60'
          }`}
        >
          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{reply.upvoteCount ?? 0}</span>
        </button>
      </div>

      {editing ? (
        <form onSubmit={handleSave} className="flex flex-col gap-2">
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Edit reply text"
            className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setDraft(reply.body || '');
              }}
              className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || draft.trim().length < 2}
              className="px-3 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </form>
      ) : (
        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
          {reply.body}
        </p>
      )}

      {(canAcceptAnswer || isAuthor) && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <div>
            {canAcceptAnswer && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onToggleAccept(reply._id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-label text-label-sm border transition-colors ${
                  isAccepted
                    ? 'border-electric-teal bg-electric-teal/15 text-electric-teal'
                    : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant hover:border-electric-teal hover:text-electric-teal'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isAccepted ? 'Unmark Accepted' : 'Mark Accepted Answer'}</span>
              </button>
            )}
          </div>

          {isAuthor && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft(reply.body || '');
                  setEditing(true);
                  setConfirmingDelete(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
                <span>Edit</span>
              </button>

              {confirmingDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDelete(reply._id)}
                    className="px-2.5 py-1 rounded bg-error text-white font-label text-label-sm"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmingDelete(false)}
                    className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-error hover:border-error/60"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
