import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { RoleGateNotice } from '../../components/LocalDevAuthBar';

const money = (value) => `৳${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT`;

export default function EarningsPage({ auth }) {
  const instructor = Boolean(auth?.token && auth?.user?.role === 'instructor');
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [status, setStatus] = useState('');
  const [scope, setScope] = useState(import.meta.env.DEV ? 'demo' : 'real');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!instructor) return;
    setLoading(true);
    setError('');
    try {
      const [summaryData, historyData] = await Promise.all([
        api.getEarningsSummary(scope, { token: auth.token }),
        api.getMyEarnings({ page, limit: 10, status, scope }, { token: auth.token }),
      ]);
      setSummary(summaryData);
      setHistory(historyData.earnings || []);
      setPagination(historyData.pagination || { page: 1, pages: 1, total: 0 });
    } catch (err) {
      setError(err.message || 'Could not load earnings.');
    } finally {
      setLoading(false);
    }
  }, [auth?.token, instructor, page, scope, status]);

  useEffect(() => { load(); }, [load]);

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div>
        <p className="text-xs uppercase tracking-wider text-coral-accent">Instructor · Module 3</p>
        <h1 className="mt-1 text-3xl font-semibold">Earnings</h1>
        <p className="mt-2 text-sm text-light-on-surface-variant">Your BDT ledger and payout balance. Refunded earnings are reversed.</p>
        </div>
        {instructor && <div className="flex items-end gap-3"><label className="text-sm">Data source
          <select value={scope} onChange={(event) => setScope(event.target.value)} className="ml-2 rounded border px-3 py-2 bg-transparent">
            <option value="demo" disabled={import.meta.env.PROD}>Demo data</option><option value="real">Real records</option><option value="all">All records (includes demo)</option>
          </select>
        </label><Link to="/instructor/payouts" className="rounded bg-light-primary text-light-on-primary px-4 py-2 text-sm">Request payout</Link></div>}
      </header>
      {!instructor ? (
        <RoleGateNotice auth={auth} requiredRole="instructor" title="Instructor sign-in required" signInPrompt="Select the instructor persona from the workspace menu." wrongRoleMessage="Only instructors can access earnings." />
      ) : error ? <p role="alert" className="rounded border border-red-400 p-4 text-red-700">{error}</p> : (
        <>
          <p className={`rounded-lg border p-3 text-sm ${scope === 'demo' ? 'border-amber-400 bg-amber-50 text-amber-950' : 'border-light-outline-variant dark:border-dark-outline-variant'}`}>
            {scope === 'demo' ? 'DEMO DATA — seeded sample earnings only; these are not real payments.' : scope === 'all' ? 'Combined view — includes clearly identified demo records.' : 'REAL RECORDS — demo earnings are excluded.'}
          </p>
          <section className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3" aria-label="Earnings balance">
            {loading && !summary ? Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-xl bg-light-surface-container-high animate-pulse" />) : [
              ['Total earned', summary?.totalEarned], ['Available balance', summary?.availableBalance],
              ['Pending payouts', summary?.pendingPayouts], ['Paid out', summary?.paidOut],
            ].map(([label, value]) => <article key={label} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-4"><p className="text-sm text-light-on-surface-variant">{label}</p><p className="mt-2 text-2xl font-semibold">{money(value)}</p></article>)}
          </section>
          <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-4">
            <h2 className="font-semibold">Monthly summary</h2>
            <div className="mt-3 flex gap-3 overflow-x-auto">
              {(summary?.monthlySummary || []).map((month) => <div key={month.month} className="min-w-36 rounded-lg bg-light-surface-container-high dark:bg-dark-surface-container p-3"><p className="text-xs text-light-on-surface-variant">{month.month}</p><p className="font-semibold mt-1">{money(month.amount)}</p></div>)}
              {!summary?.monthlySummary?.length && <p className="text-sm text-light-on-surface-variant">No monthly earnings yet.</p>}
            </div>
          </section>
          <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
            <div className="p-4 flex flex-wrap justify-between items-center gap-3">
              <h2 className="font-semibold">Earning history</h2>
              <label className="text-sm">Status
                <select value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }} className="ml-2 rounded border px-2 py-1 bg-transparent">
                  <option value="">All ledger entries</option><option value="available">Available</option><option value="reversed">Reversed</option>
                </select>
              </label>
            </div>
            {loading ? <div className="h-36 animate-pulse bg-light-surface-container-high" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-light-surface-container-high dark:bg-dark-surface-container"><tr>{['Date', 'Course', 'Gross', 'Platform fee', 'Net', 'Status'].map((title) => <th key={title} className="p-3">{title}</th>)}</tr></thead>
                  <tbody>{history.map((row) => <tr key={row._id} className="border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <td className="p-3">{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}</td>
                    <td className="p-3">{row.course?.title || 'Course'}{row.demo && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Demo</span>}</td><td className="p-3">{money(row.gross)}</td>
                    <td className="p-3">{money(row.platformFee)}</td><td className="p-3">{money(row.net)}</td>
                    <td className="p-3 capitalize">{row.status}</td>
                  </tr>)}</tbody>
                </table>
                {!history.length && <p className="p-5 text-sm">No earnings match this filter.</p>}
              </div>
            )}
            <footer className="p-3 border-t border-light-outline-variant flex items-center justify-between text-sm">
              <span>{pagination.total} entries · Page {pagination.page} of {Math.max(1, pagination.pages)}</span>
              <div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded border px-3 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)} className="rounded border px-3 py-1 disabled:opacity-40">Next</button></div>
            </footer>
          </section>
        </>
      )}
    </main>
  );
}
