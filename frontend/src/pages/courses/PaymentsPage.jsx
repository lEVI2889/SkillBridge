import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertCircle, Download, Receipt, RefreshCw } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import {
  buildRoleScopeKey,
  formatPaymentItemType,
  getScopedSlice,
} from '../../utils/paymentSessionScope';

const STATUS_BADGE = {
  success: 'bg-success/20 text-success dark:text-emerald-300',
  pending: 'bg-warning/20 text-warning dark:text-amber-300',
  failed: 'bg-light-error-container text-light-on-error-container',
  refunded: 'bg-warning/20 text-warning dark:text-amber-300',
  cancelled:
    'bg-light-surface-container-highest dark:bg-dark-surface-container-highest text-light-on-surface-variant',
};

export default function PaymentsPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const location = useLocation();
  const notice = typeof location.state?.notice === 'string' ? location.state.notice : '';
  const [loadedState, setLoadedState] = useState({ scopeKey: '', data: [] });
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState({ scopeKey: '', message: '' });
  const [downloadingId, setDownloadingId] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const receiptAbortRef = useRef(null);

  const isSignedIn = Boolean(auth.token && auth.user?.id);
  const scopeKey = useMemo(
    () =>
      buildRoleScopeKey({
        userId: auth.user?.id,
        role: auth.user?.role,
        token: auth.token,
      }),
    [auth.user?.id, auth.user?.role, auth.token]
  );
  const activeScopeRef = useRef(scopeKey);
  activeScopeRef.current = scopeKey;

  const payments = useMemo(
    () => getScopedSlice(loadedState, scopeKey, []),
    [loadedState, scopeKey]
  );
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';

  const loadPayments = useCallback(async () => {
    abortRef.current?.abort();
    receiptAbortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState({ scopeKey: '', data: [] });
    setErrorState({ scopeKey: requestScopeKey, message: '' });

    if (!isSignedIn || !requestScopeKey) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const epoch = epochRef.current;

    setLoading(true);
    try {
      const res = await api.getMyPayments({
        signal: controller.signal,
        token: auth.token,
      });
      if (
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setLoadedState({
        scopeKey: requestScopeKey,
        data: Array.isArray(res.payments) ? res.payments : [],
      });
    } catch (err) {
      if (
        err.name === 'AbortError' ||
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setErrorState({
        scopeKey: requestScopeKey,
        message: err.message || 'Could not load payment history.',
      });
    } finally {
      if (epoch === epochRef.current && activeScopeRef.current === requestScopeKey) {
        setLoading(false);
      }
    }
  }, [isSignedIn, auth.token, scopeKey]);

  useEffect(() => {
    epochRef.current += 1;
    setDownloadingId('');
    loadPayments();
    return () => {
      abortRef.current?.abort();
      receiptAbortRef.current?.abort();
    };
  }, [loadPayments]);

  async function handleDownloadReceipt(payment) {
    receiptAbortRef.current?.abort();
    const controller = new AbortController();
    receiptAbortRef.current = controller;
    const reqScope = activeScopeRef.current;

    setDownloadingId(payment._id);
    setErrorState({ scopeKey: reqScope, message: '' });
    try {
      const blob = await api.downloadReceiptBlob(payment._id, {
        token: auth.token,
        signal: controller.signal,
      });
      if (controller.signal.aborted || activeScopeRef.current !== reqScope) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `skillbridge-receipt-${payment.transactionId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (err.name === 'AbortError' || activeScopeRef.current !== reqScope) return;
      setErrorState({
        scopeKey: reqScope,
        message: err.message || 'Could not download payment receipt.',
      });
    } finally {
      if (activeScopeRef.current === reqScope) {
        setDownloadingId('');
      }
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Billing & Receipts
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Payment History
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Review verified transactions and download BDT PDF receipts for completed purchases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/my-learning"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
          >
            My Learning
          </Link>
          <Link
            to="/checkout?type=premium"
            className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
          >
            Get Premium
          </Link>
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {notice && (
        <p
          role="status"
          className="rounded-md border border-success/40 bg-success/10 px-4 py-3 font-body text-body-sm text-success"
        >
          {notice}
        </p>
      )}

      {!isSignedIn ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in to view your payment history"
          signInPrompt="Select Arif Hasan (Learner) or Nusrat Jahan (Learner) in Local Dev Auth above to inspect your transactions and download receipts."
          wrongRoleMessage="Select a learner account to manage course, track, and subscription receipts."
        />
      ) : loading ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading payment records...
        </div>
      ) : error ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-5 flex items-center justify-between gap-4 text-light-on-error-container"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-body text-body-sm">{error}</span>
          </div>
          <button
            type="button"
            onClick={loadPayments}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : payments.length === 0 ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
          <Receipt className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
            No payments recorded yet
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            Completed paid checkouts and 100% coupon redemptions appear here with downloadable PDF receipts.
          </p>
        </div>
      ) : (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden">
          {payments.map((payment) => {
            const badgeClass = STATUS_BADGE[payment.status] || STATUS_BADGE.pending;
            const snapshotCount = Array.isArray(payment.bundleCourseSnapshots)
              ? payment.bundleCourseSnapshots.length
              : 0;
            return (
              <article
                key={payment._id}
                className="p-5 border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high font-label text-[11px] uppercase">
                      {formatPaymentItemType(payment.itemType)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-[11px] uppercase ${badgeClass}`}
                    >
                      {payment.status === 'success' ? 'Paid / Successful' : payment.status}
                    </span>
                  </div>
                  <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {payment.itemName}
                  </h2>
                  <p className="font-mono text-label-sm text-light-on-surface-variant break-all">
                    TX: {payment.transactionId} · {new Date(payment.createdAt).toLocaleString()}
                  </p>
                  {payment.itemType === 'careerTrack' && snapshotCount > 0 && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Includes {snapshotCount} locked bundle course
                      {snapshotCount === 1 ? '' : 's'}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap md:flex-col md:items-end justify-between gap-2 shrink-0">
                  <div className="md:text-right">
                    <p className="font-mono text-title-sm text-coral-accent dark:text-dark-primary">
                      BDT {Number(payment.amount || 0).toFixed(2)}
                    </p>
                    {Number(payment.discountAmount) > 0 && (
                      <p className="font-body text-body-sm text-success">
                        Discount: BDT {Number(payment.discountAmount).toFixed(2)}
                      </p>
                    )}
                  </div>

                  {payment.status === 'success' && (
                    <button
                      type="button"
                      disabled={downloadingId === payment._id}
                      onClick={() => handleDownloadReceipt(payment)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm hover:border-coral-accent/60 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {downloadingId === payment._id
                          ? 'Downloading...'
                          : 'Download Receipt (PDF)'}
                      </span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
