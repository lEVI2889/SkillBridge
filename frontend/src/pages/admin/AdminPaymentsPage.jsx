import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CreditCard, RotateCcw, Search, X } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';

export default function AdminPaymentsPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const isAdmin = Boolean(auth?.token && auth?.user?.role === 'admin');

  const [payments, setPayments] = useState([]);
  const [selected, setSelected] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refunding, setRefunding] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  const loadPayments = useCallback(
    async (signal) => {
      if (!isAdmin) {
        setPayments([]);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await api.getAdminPayments(
          { page, limit: 10, search: search.trim(), status },
          { signal, token: auth.token }
        );
        if (signal?.aborted) return;
        setPayments(res.payments || []);
        setPagination(res.pagination || { page: 1, pages: 1, total: 0 });
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Unable to load payment records.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [isAdmin, page, search, status, auth?.token]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadPayments(controller.signal);
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadPayments, auth?.user?.id]);

  async function handleManualRefund(e) {
    e.preventDefault();
    if (!selected || !refundReason.trim() || refunding) return;
    setRefunding(true);
    setError('');
    setBanner('');
    try {
      const res = await api.refundAdminPayment(selected._id, refundReason.trim(), {
        token: auth.token,
      });
      setBanner(res.warning || 'Manual refund recorded and linked access revoked.');
      setRefundReason('');
      setSelected(null);
      loadPayments(new AbortController().signal);
    } catch (err) {
      setError(err.message || 'Could not record manual refund.');
    } finally {
      setRefunding(false);
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
          Admin · Billing Audit
        </span>
        <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          Payment Records &amp; Refunds
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Search platform transactions, inspect redacted gateway logs, and issue manual refund revocations.
        </p>
      </header>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isAdmin ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="admin"
          title="Admin access required"
          signInPrompt="Select Samira Tasnim (Admin) in Local Dev Auth above to audit payments and process manual refunds."
          wrongRoleMessage="Only admin accounts can view platform payment logs and record refunds."
        />
      ) : (
        <>
          {banner && (
            <div className="rounded-md border border-electric-teal/50 bg-light-secondary-container/60 dark:bg-dark-secondary-container/60 px-4 py-3 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
              {banner}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 flex items-center gap-2 text-light-on-error-container font-body text-body-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative md:col-span-2">
              <Search
                className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search by transaction ID, item name, or buyer email..."
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container pl-9 pr-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
              />
            </div>

            <select
              aria-label="Filter by payment status"
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="">All statuses</option>
              <option value="success">Success</option>
              <option value="pending">Pending</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
              <option value="refunded">Refunded</option>
            </select>
          </div>

          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-x-auto">
            {loading ? (
              <p className="p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                Loading platform payments...
              </p>
            ) : payments.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center gap-2">
                <CreditCard className="w-8 h-8 text-light-on-surface-variant opacity-60" aria-hidden="true" />
                <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  No matching payment records
                </p>
              </div>
            ) : (
              <table className="w-full text-left font-body text-body-sm">
                <thead className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <tr>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Transaction ID</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr
                      key={payment._id}
                      className="border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <td className="px-4 py-3 text-light-on-surface dark:text-dark-on-surface">
                        {payment.user?.name || payment.user?.email || 'User'}
                      </td>
                      <td className="px-4 py-3 text-light-on-surface dark:text-dark-on-surface">
                        {payment.itemName}
                      </td>
                      <td className="px-4 py-3 font-mono text-label-sm max-w-[180px] truncate">
                        {payment.transactionId}
                      </td>
                      <td className="px-4 py-3 font-mono text-coral-accent dark:text-dark-primary tabular-nums">
                        BDT {Number(payment.amount || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 uppercase font-label text-label-sm">
                        {payment.provider}
                      </td>
                      <td className="px-4 py-3 uppercase font-label text-label-sm">
                        {payment.status}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(payment);
                            setRefundReason('');
                          }}
                          className="font-label text-label-sm text-coral-accent hover:underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {pagination.pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md disabled:opacity-40"
              >
                Previous
              </button>
              <span className="font-mono text-label-md">
                Page {pagination.page} of {pagination.pages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.pages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3.5 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}

          {selected && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <div className="w-full max-w-lg rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {selected.itemName}
                    </h2>
                    <p className="font-mono text-label-sm text-light-on-surface-variant break-all">
                      {selected.transactionId}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close payment detail"
                    onClick={() => setSelected(null)}
                    className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <p className="font-label text-label-sm uppercase text-light-on-surface-variant mb-1">
                    Redacted Gateway Payload
                  </p>
                  <pre className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high p-3 text-xs font-mono overflow-x-auto">
                    {JSON.stringify(selected.gatewayResponse || {}, null, 2)}
                  </pre>
                </div>

                {selected.status === 'success' && (
                  <form
                    onSubmit={handleManualRefund}
                    className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3"
                  >
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                        Manual Refund Reason (revokes enrollments/subscription)
                      </span>
                      <input
                        type="text"
                        required
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="e.g., Duplicate payment or learner withdrawal"
                        className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 font-body text-body-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={refunding || !refundReason.trim()}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-error text-white font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      <span>{refunding ? 'Recording Refund...' : 'Record Manual Refund'}</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}
