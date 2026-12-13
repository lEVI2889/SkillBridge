import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, TrendingUp } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';

export default function InstructorSalesPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const isInstructor = Boolean(auth?.token && auth?.user?.role === 'instructor');

  const [data, setData] = useState(null);
  const [statusFilter, setStatusFilter] = useState('success');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadSales = useCallback(
    async (signal) => {
      if (!isInstructor) {
        setData(null);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const res = await api.getInstructorSales(
          { page, limit: 10, status: statusFilter },
          { signal, token: auth.token }
        );
        if (!signal?.aborted) setData(res);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Unable to load instructor sales.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [isInstructor, page, statusFilter, auth?.token]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSales(controller.signal);
    return () => controller.abort();
  }, [loadSales, auth?.user?.id]);

  const summary = data?.summary || {
    totalSales: 0,
    thisMonth: 0,
    numberOfOrders: 0,
    couponDiscountedOrders: 0,
  };
  const sales = data?.sales || [];
  const pagination = data?.pagination || { page: 1, pages: 1 };

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            Instructor · Revenue
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Sales &amp; Orders
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Track paid enrollments, monthly BDT revenue, and coupon redemptions across your courses and tracks.
          </p>
        </div>

        {isInstructor && (
          <select
            aria-label="Filter order status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            <option value="success">Successful Orders</option>
            <option value="refunded">Refunded</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        )}
      </header>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isInstructor ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="instructor"
          title="Sign in as an Instructor to view sales"
          signInPrompt="Select Farhan Chowdhury (Instructor) in Local Dev Auth above to inspect your course and career track sales."
          wrongRoleMessage="Only instructor accounts can access instructor sales analytics."
        />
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
            onClick={() => loadSales(new AbortController().signal)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Sales', value: `BDT ${Number(summary.totalSales).toFixed(2)}` },
              { label: 'This Month', value: `BDT ${Number(summary.thisMonth).toFixed(2)}` },
              { label: 'Paid Orders', value: String(summary.numberOfOrders) },
              { label: 'Coupon Orders', value: String(summary.couponDiscountedOrders) },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-1"
              >
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  {card.label}
                </span>
                <span className="font-mono text-title-lg text-coral-accent dark:text-dark-primary tabular-nums">
                  {card.value}
                </span>
              </div>
            ))}
          </section>

          <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-x-auto">
            {loading ? (
              <p className="p-8 text-center font-body text-body-sm text-light-on-surface-variant">
                Loading sales records...
              </p>
            ) : sales.length === 0 ? (
              <div className="p-10 text-center flex flex-col items-center gap-2">
                <TrendingUp className="w-8 h-8 text-light-on-surface-variant opacity-60" aria-hidden="true" />
                <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  No {statusFilter} orders found
                </p>
              </div>
            ) : (
              <table className="w-full text-left font-body text-body-sm">
                <thead className="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 font-label text-label-sm uppercase text-light-on-surface-variant">
                  <tr>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Coupon</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr
                      key={sale._id}
                      className="border-b last:border-b-0 border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <td className="px-4 py-3 text-light-on-surface dark:text-dark-on-surface">
                        {sale.buyer?.name || sale.buyer?.email || 'Learner'}
                      </td>
                      <td className="px-4 py-3 text-light-on-surface dark:text-dark-on-surface">
                        {sale.itemName}
                      </td>
                      <td className="px-4 py-3 font-mono text-coral-accent dark:text-dark-primary tabular-nums">
                        BDT {Number(sale.amount || 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 font-mono text-label-sm">
                        {sale.couponCode || '—'}
                      </td>
                      <td className="px-4 py-3 text-light-on-surface-variant">
                        {new Date(sale.paidAt || sale.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 uppercase font-label text-label-sm">
                        {sale.status}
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
        </>
      )}
    </main>
  );
}
