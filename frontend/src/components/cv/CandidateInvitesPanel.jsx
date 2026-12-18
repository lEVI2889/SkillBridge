// ============================================================
// FILE: components/cv/CandidateInvitesPanel.jsx
// PURPOSE: Module 3 Tier B (Learner side) — View hiring partner
//          interview invites and accept/decline sharing contact info
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, Calendar, CheckCircle2, Lock, Mail, XCircle } from 'lucide-react';
import { api } from '../../api/client';

const RESPONSE_BADGE = {
  pending: 'bg-warning/20 text-amber-300 border-warning/40',
  accepted: 'bg-success/20 text-emerald-300 border-success/40',
  declined: 'bg-light-error-container text-light-on-error-container border-error/40',
};

export default function CandidateInvitesPanel({ sessionKey, onNotify }) {
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState(null);

  const abortRef = useRef(null);
  const activeSessionRef = useRef(sessionKey);
  activeSessionRef.current = sessionKey;

  const loadInvites = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const capturedSession = activeSessionRef.current;

    setLoading(true);
    try {
      const res = await api.getMyInterviewInvites({ signal: controller.signal });
      if (controller.signal.aborted || activeSessionRef.current !== capturedSession) return;
      setInvites(res.invites || []);
    } catch (err) {
      if (err?.name === 'AbortError' || activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Unable to load interview invites.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (activeSessionRef.current === capturedSession) setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    setInvites([]);
    loadInvites();
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [sessionKey, loadInvites]);

  async function handleRespond(inviteId, decision) {
    const capturedSession = activeSessionRef.current;
    setActingId(inviteId);
    try {
      const res = await api.respondToInterviewInvite(inviteId, decision);
      if (activeSessionRef.current !== capturedSession) return;
      setInvites((prev) =>
        prev.map((item) => (item._id === inviteId ? res.invite : item))
      );
      if (onNotify) onNotify('success', res.message || `Invite ${decision}.`);
    } catch (err) {
      if (activeSessionRef.current !== capturedSession) return;
      if (onNotify) onNotify('error', err.message || 'Failed to respond to invite.');
    } finally {
      if (activeSessionRef.current === capturedSession) setActingId(null);
    }
  }

  return (
    <section className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 md:p-6 flex flex-col gap-5">
      <div className="space-y-1 pb-3 border-b border-light-outline-variant">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-coral-accent" aria-hidden="true" />
          <h2 className="font-headline text-headline-md text-light-on-surface">
            Hiring Partner Interview Invites
          </h2>
        </div>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Your identity stays anonymous to hiring partners until you accept an interview invite. Accepting reveals your name and email only to that inviting company.
        </p>
      </div>

      {loading ? (
        <p className="font-body text-body-sm text-light-on-surface-variant py-6 text-center">
          Loading interview invites...
        </p>
      ) : invites.length === 0 ? (
        <div className="py-8 text-center flex flex-col items-center gap-2">
          <Lock className="w-9 h-9 text-light-outline" aria-hidden="true" />
          <h3 className="font-title text-title-md text-light-on-surface">
            No interview invites yet
          </h3>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            Keep your Active CV and skills updated! When a hiring partner shortlists your anonymized profile and sends an invite, it will appear here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {invites.map((inv) => (
            <article
              key={inv._id}
              className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Building2 className="w-4 h-4 text-coral-accent" aria-hidden="true" />
                    <h3 className="font-title text-title-md text-light-on-surface">
                      {inv.companyName || inv.recruiterName || 'Hiring Partner'}
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full border font-label text-label-sm uppercase ${
                        RESPONSE_BADGE[inv.candidateResponse] || RESPONSE_BADGE.pending
                      }`}
                    >
                      {inv.candidateResponse}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                    Role: <strong>{inv.jobTitle || 'General Talent Pool'}</strong> • Hiring Stage:{' '}
                    <span className="uppercase font-mono text-xs text-coral-accent">
                      {inv.stage}
                    </span>
                  </p>
                </div>

                {inv.interviewScheduledAt && (
                  <span className="inline-flex items-center gap-1.5 font-mono text-label-sm text-light-on-surface-variant">
                    <Calendar className="w-3.5 h-3.5 text-coral-accent" aria-hidden="true" />
                    <span>{new Date(inv.interviewScheduledAt).toLocaleString()}</span>
                  </span>
                )}
              </div>

              {inv.inviteMessage && (
                <p className="font-body text-body-sm text-light-on-surface bg-light-surface-container-lowest rounded border border-light-outline-variant p-3">
                  {inv.inviteMessage}
                </p>
              )}

              {inv.outcomeNotes && (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  <strong>Outcome Notes:</strong> {inv.outcomeNotes}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant">
                <p className="font-body text-xs text-light-on-surface-variant flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  {inv.candidateResponse === 'accepted'
                    ? 'You accepted — your contact details are visible to this company.'
                    : 'Your name and email are currently hidden from this company.'}
                </p>

                {inv.candidateResponse === 'pending' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actingId === inv._id}
                      onClick={() => handleRespond(inv._id, 'accepted')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-success text-on-success font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Accept &amp; Share Contact</span>
                    </button>
                    <button
                      type="button"
                      disabled={actingId === inv._id}
                      onClick={() => handleRespond(inv._id, 'declined')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Decline</span>
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
