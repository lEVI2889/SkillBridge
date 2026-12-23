import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { RoleGateNotice } from '../../components/LocalDevAuthBar';

const money = (value) => `৳${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT`;

export default function AdminPayoutsPage({ auth }) {
  const admin = Boolean(auth?.token && auth?.user?.role === 'admin');
  const [status, setStatus] = useState('');
  const [scope, setScope] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [payouts, setPayouts] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const selected = useMemo(() => payouts.find((row) => row._id === selectedId) || null, [payouts, selectedId]);
  const canManageSelected = Boolean(selected && !(selected.demo && import.meta.env.PROD));
  const load = useCallback(async () => {
    if (!admin) return;
    setLoading(true);
    setError('');
    try {
      const response = await api.getAdminPayouts({ status, search, scope, from, to }, { token: auth.token });
      const rows = response.payouts || [];
      setPayouts(rows);
      setSelectedId((current) => rows.some((row) => row._id === current) ? current : (rows[0]?._id || ''));
    } catch (err) {
      setError(err.message || 'Could not load payout requests.');
    } finally {
      setLoading(false);
    }
  }, [admin, auth?.token, status, search, scope, from, to]);

  useEffect(() => { load(); }, [load]);

  async function action(callback, success) {
    if (!selected) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await callback(selected._id, { token: auth.token });
      setMessage(success);
      await load();
    } catch (err) {
      setError(err.message || 'Could not update payout.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="max-w-[1240px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <p className="text-xs uppercase tracking-wider text-coral-accent">Admin · Module 3</p>
        <h1 className="mt-1 text-3xl font-semibold">Payout requests</h1>
        <p className="mt-2 text-sm text-light-on-surface-variant">Review and record instructor payout requests.</p>
      </header>
      {!admin ? (
        <RoleGateNotice auth={auth} requiredRole="admin" title="Admin sign-in required" signInPrompt="Select the admin persona from the workspace menu." wrongRoleMessage="Only admins can manage payout requests." />
      ) : (
        <>
          <p className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
            Manual record only: marking a payout paid records an external transfer reference. No money moves through any gateway.
          </p>
          <p className={`rounded-lg border p-3 text-sm ${scope === 'demo' ? 'border-amber-400 bg-amber-50 text-amber-950' : 'border-light-outline-variant dark:border-dark-outline-variant'}`}>
            {scope === 'demo' ? 'DEMO DATA — seeded payout requests are not real transfers.' : scope === 'all' ? 'Combined view — demo payout requests are visibly labeled and kept separate from real requests.' : 'REAL RECORDS — demo payout requests are excluded.'}
          </p>
          {error && <p role="alert" className="rounded border border-red-400 p-3 text-red-700">{error}</p>}
          {message && <p role="status" className="rounded border border-green-500 p-3 text-green-800">{message}</p>}
          <section className="flex flex-wrap gap-3">
            <label className="text-sm">Data source
              <select value={scope} onChange={(event) => setScope(event.target.value)} className="ml-2 rounded border px-3 py-2 bg-transparent">
                <option value="all">All records (demo labeled)</option><option value="real">Real records</option><option value="demo">Demo records</option>
              </select>
            </label>
            <label className="text-sm">Status
              <select value={status} onChange={(event) => setStatus(event.target.value)} className="ml-2 rounded border px-3 py-2 bg-transparent">
                <option value="">All statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="cancelled">Cancelled</option><option value="paid">Paid</option>
              </select>
            </label>
            <label className="text-sm">Search instructor
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" className="ml-2 rounded border px-3 py-2 bg-transparent" />
            </label>
            <label className="text-sm">From<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="ml-2 rounded border px-2 py-2 bg-transparent" /></label>
            <label className="text-sm">To<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="ml-2 rounded border px-2 py-2 bg-transparent" /></label>
          </section>
          <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-5 items-start">
            <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
              <h2 className="p-4 font-semibold">Requests ({payouts.length})</h2>
              {loading ? <div className="h-36 animate-pulse bg-light-surface-container-high" /> : !payouts.length ? <p className="p-4 text-sm">No payout requests found.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-light-surface-container-high dark:bg-dark-surface-container"><tr>{['Instructor', 'Amount', 'Method', 'Status'].map((title) => <th key={title} className="p-3">{title}</th>)}</tr></thead>
                    <tbody>{payouts.map((row) => <tr key={row._id} onClick={() => setSelectedId(row._id)} className={`cursor-pointer border-t border-light-outline-variant dark:border-dark-outline-variant ${row._id === selectedId ? 'bg-light-primary/10' : ''}`}>
                      <td className="p-3">{row.instructor?.name || row.instructor?.email || 'Instructor'}</td><td className="p-3">{money(row.amount)}{row.demo && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Demo</span>}</td><td className="p-3">{row.method}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs capitalize ${row.status === 'paid' ? 'bg-green-100 text-green-800' : row.status === 'rejected' || row.status === 'cancelled' ? 'bg-red-100 text-red-800' : row.status === 'approved' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900'}`}>{row.status}</span></td>
                    </tr>)}</tbody>
                  </table>
                </div>
              )}
            </section>
            {selected && (
              <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-5">
                <h2 className="text-xl font-semibold">Request details</h2>
                <dl className="mt-4 grid grid-cols-2 gap-y-3 text-sm">
                  <dt>Instructor</dt><dd>{selected.instructor?.name || selected.instructor?.email || 'Instructor'}</dd>
                  <dt>Amount</dt><dd>{money(selected.amount)}</dd>
                  <dt>Method</dt><dd>{selected.method}</dd>
                  <dt>Account</dt><dd>{selected.accountDetails}</dd>
                  <dt>Status</dt><dd><span className={`rounded-full px-2 py-1 text-xs capitalize ${selected.status === 'paid' ? 'bg-green-100 text-green-800' : selected.status === 'rejected' || selected.status === 'cancelled' ? 'bg-red-100 text-red-800' : selected.status === 'approved' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900'}`}>{selected.status}</span>{selected.demo && <span className="ml-2 rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-900">Demo record</span>}</dd>
                  <dt>Note</dt><dd>{selected.note || '—'}</dd>
                  {selected.payoutReference && <><dt>Reference</dt><dd>{selected.payoutReference}</dd></>}
                  {selected.adminNote && <><dt>Admin note</dt><dd>{selected.adminNote}</dd></>}
                </dl>
                {selected.status === 'pending' && (
                  <div className="mt-5 flex flex-col gap-3">
                    {!canManageSelected && <p className="text-sm text-amber-800">Demo payout actions are disabled in production.</p>}
                    <button type="button" disabled={busy || !canManageSelected} onClick={() => action((id, opts) => api.approvePayout(id, opts), 'Payout approved.')} className="rounded bg-light-primary text-light-on-primary px-4 py-2 disabled:opacity-50">Approve</button>
                    <label className="text-sm">Rejection reason
                      <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} rows="2" className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" />
                    </label>
                    <button type="button" disabled={busy || !canManageSelected || !reason.trim()} onClick={() => action((id, opts) => api.rejectPayout(id, reason.trim(), opts), 'Payout rejected.')} className="rounded border border-red-500 px-4 py-2 text-red-700 disabled:opacity-50">Reject</button>
                  </div>
                )}
                {selected.status === 'approved' && (
                  <div className="mt-5 flex flex-col gap-3">
                    {!canManageSelected && <p className="text-sm text-amber-800">Demo payout actions are disabled in production.</p>}
                    <label className="text-sm">Manual transfer reference (required)
                      <input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={200} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" />
                    </label>
                    <button type="button" disabled={busy || !canManageSelected || !reference.trim()} onClick={() => action((id, opts) => api.markPayoutPaid(id, reference.trim(), opts), 'Manual payout recorded as paid.')} className="rounded bg-light-primary text-light-on-primary px-4 py-2 disabled:opacity-50">Mark as paid</button>
                  </div>
                )}
              </section>
            )}
          </div>
        </>
      )}
    </main>
  );
}
