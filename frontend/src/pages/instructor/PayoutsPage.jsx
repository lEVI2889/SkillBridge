import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { RoleGateNotice } from '../../components/LocalDevAuthBar';

const MINIMUM = 500;
const money = (value) => `৳${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT`;

export default function PayoutsPage({ auth }) {
  const instructor = Boolean(auth?.token && auth?.user?.role === 'instructor');
  const [summary, setSummary] = useState(null);
  const [payouts, setPayouts] = useState([]);
  const [scope, setScope] = useState(import.meta.env.DEV ? 'demo' : 'real');
  const [form, setForm] = useState({ method: 'bKash', amount: '', accountDetails: '', note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!instructor) return;
    setLoading(true);
    try {
      const [summaryData, payoutData] = await Promise.all([
        api.getEarningsSummary(scope, { token: auth.token }),
        api.getMyPayouts(scope, { token: auth.token }),
      ]);
      setSummary(summaryData);
      setPayouts(payoutData.payouts || []);
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load payout requests.');
    } finally {
      setLoading(false);
    }
  }, [auth?.token, instructor, scope]);

  useEffect(() => { load(); }, [load]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: '' }));
  }

  async function submit(event) {
    event.preventDefault();
    const nextErrors = {};
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) nextErrors.amount = 'Enter a valid positive amount.';
    else if (amount < MINIMUM) nextErrors.amount = `Minimum payout is BDT ${MINIMUM}.`;
    else if (amount > Number(summary?.availableBalance || 0)) nextErrors.amount = 'Amount exceeds your available balance.';
    if (!['bKash', 'Nagad', 'Bank'].includes(form.method)) nextErrors.method = 'Choose a supported payout method.';
    if (!form.accountDetails.trim()) nextErrors.accountDetails = 'Account details are required.';
    else if (form.accountDetails.trim().length > 500) nextErrors.accountDetails = 'Account details must be 500 characters or fewer.';
    if (form.note.length > 1000) nextErrors.note = 'Note must be 1000 characters or fewer.';
    setErrors(nextErrors);
    setError('');
    setMessage('');
    if (Object.values(nextErrors).some(Boolean)) return;
    try {
      await api.createPayout({
        method: form.method,
        amount,
        accountDetails: form.accountDetails.trim(),
        note: form.note.trim(),
        scope,
      }, { token: auth.token });
      setForm({ method: 'bKash', amount: '', accountDetails: '', note: '' });
      setMessage('Payout request submitted. An administrator will review it.');
      await load();
    } catch (err) {
      setError(err.message || 'Could not submit payout request.');
    }
  }

  async function cancel(id) {
    setError('');
    try {
      await api.cancelPayout(id, { token: auth.token });
      setMessage('Pending payout cancelled; the amount is available again.');
      await load();
    } catch (err) {
      setError(err.message || 'Could not cancel payout.');
    }
  }

  return (
    <main className="max-w-[1100px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <p className="text-xs uppercase tracking-wider text-coral-accent">Instructor · Module 3</p>
        <h1 className="mt-1 text-3xl font-semibold">Payouts</h1>
        <p className="mt-2 text-sm text-light-on-surface-variant">Requests are manual records. No money moves through a payment gateway.</p>
        {instructor && <label className="mt-3 inline-block text-sm">Data source
          <select value={scope} onChange={(event) => setScope(event.target.value)} className="ml-2 rounded border px-3 py-2 bg-transparent">
            <option value="demo" disabled={import.meta.env.PROD}>Demo data</option><option value="real">Real records</option>
          </select>
        </label>}
      </header>
      {!instructor ? (
        <RoleGateNotice auth={auth} requiredRole="instructor" title="Instructor sign-in required" signInPrompt="Select the instructor persona from the workspace menu." wrongRoleMessage="Only instructors can request payouts." />
      ) : (
        <>
          <p className={`rounded-lg border p-3 text-sm ${scope === 'demo' ? 'border-amber-400 bg-amber-50 text-amber-950' : 'border-light-outline-variant dark:border-dark-outline-variant'}`}>
            {scope === 'demo' ? 'DEMO DATA — requests use seeded sample earnings and do not represent real transfers.' : scope === 'all' ? 'Combined view — demo payout records are labeled in the table.' : 'REAL RECORDS — demo earnings and payout requests are excluded.'}
          </p>
          {error && <p role="alert" className="rounded border border-red-400 p-3 text-red-700">{error}</p>}
          {message && <p role="status" className="rounded border border-green-500 p-3 text-green-800">{message}</p>}
          <section className="grid sm:grid-cols-2 gap-3">
            <article className="rounded-xl border p-4 border-light-outline-variant"><p className="text-sm text-light-on-surface-variant">Available balance</p><p className="mt-2 text-2xl font-semibold">{money(summary?.availableBalance)}</p></article>
            <article className="rounded-xl border p-4 border-light-outline-variant"><p className="text-sm text-light-on-surface-variant">Pending payouts</p><p className="mt-2 text-2xl font-semibold">{money(summary?.pendingPayouts)}</p></article>
          </section>
          <form onSubmit={submit} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-4">
            <h2 className="text-xl font-semibold">Request a payout</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="text-sm">Method
                <select name="method" value={form.method} onChange={updateField} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent">
                  <option value="bKash">bKash</option><option value="Nagad">Nagad</option><option value="Bank">Bank transfer</option>
                </select>{errors.method && <span className="text-red-700">{errors.method}</span>}
              </label>
              <label className="text-sm">Amount (BDT)
                <input name="amount" type="number" min={MINIMUM} step="0.01" value={form.amount} onChange={updateField} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" />
                {errors.amount && <span className="text-red-700">{errors.amount}</span>}
              </label>
            </div>
            <label className="text-sm">Account details
              <input name="accountDetails" value={form.accountDetails} onChange={updateField} maxLength={500} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" placeholder="Mobile wallet number or bank account" />
              {errors.accountDetails && <span className="text-red-700">{errors.accountDetails}</span>}
            </label>
            <label className="text-sm">Note (optional)
              <textarea name="note" value={form.note} onChange={updateField} maxLength={1000} rows="3" className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" />
              {errors.note && <span className="text-red-700">{errors.note}</span>}
            </label>
            <button type="submit" disabled={loading} className="self-start rounded bg-light-primary text-light-on-primary px-4 py-2 disabled:opacity-50">Submit request</button>
          </form>
          <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
            <h2 className="p-4 font-semibold">Your payout requests</h2>
            {loading ? <div className="h-32 animate-pulse bg-light-surface-container-high" /> : !payouts.length ? <p className="px-4 pb-4 text-sm">No payout requests yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="bg-light-surface-container-high dark:bg-dark-surface-container"><tr>{['Requested', 'Amount', 'Method', 'Account', 'Status', 'Action'].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead>
                  <tbody>{payouts.map((row) => <tr key={row._id} className="border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <td className="p-3">{new Date(row.requestedAt).toLocaleDateString()}</td><td className="p-3">{money(row.amount)}{row.demo && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Demo</span>}</td><td className="p-3">{row.method}</td><td className="p-3">{row.accountDetails}</td><td className="p-3"><span className={`rounded-full px-2 py-1 text-xs capitalize ${row.status === 'paid' ? 'bg-green-100 text-green-800' : row.status === 'rejected' || row.status === 'cancelled' ? 'bg-red-100 text-red-800' : row.status === 'approved' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-900'}`}>{row.status}</span></td>
                    <td className="p-3">{row.status === 'pending' && <button type="button" onClick={() => cancel(row._id)} className="rounded border border-red-500 px-2 py-1 text-red-700">Cancel</button>}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
