import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { RoleGateNotice } from '../../components/LocalDevAuthBar';

const blankForm = () => {
  const later = new Date(Date.now() + 30 * 86400000);
  return {
    code: '',
    discountType: 'percent',
    discountValue: '20',
    applicablePlans: ['monthly', 'yearly'],
    maxUses: '',
    perUserLimit: '1',
    minPurchase: '0',
    startsAt: new Date().toISOString().slice(0, 16),
    expiresAt: later.toISOString().slice(0, 16),
    isActive: true,
  };
};
const money = (value) => `BDT ${Number(value || 0).toFixed(2)}`;

function localDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function couponStatus(coupon) {
  const now = Date.now();
  if (!coupon.isActive) return 'Inactive';
  if (coupon.startsAt && new Date(coupon.startsAt).getTime() > now) return 'Scheduled';
  if (new Date(coupon.expiresAt).getTime() <= now) return 'Expired';
  const maxUses = coupon.maxUses ?? coupon.usageLimit;
  if (maxUses != null && Number(coupon.usageCount || 0) + Number(coupon.reservedCount || 0) >= maxUses) return 'Exhausted';
  return 'Active';
}

function toPayload(form) {
  return {
    ...form,
    scope: 'platform',
    code: form.code.trim().toUpperCase(),
    discountValue: Number(form.discountValue),
    minPurchase: Number(form.minPurchase || 0),
    maxUses: form.maxUses === '' ? null : Number(form.maxUses),
    perUserLimit: Number(form.perUserLimit),
    startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : new Date(0).toISOString(),
    expiresAt: new Date(form.expiresAt).toISOString(),
    applicableCourses: [],
    applicableTracks: [],
  };
}

export default function AdminCouponsPage({ auth }) {
  const admin = Boolean(auth?.token && auth?.user?.role === 'admin');
  const [coupons, setCoupons] = useState([]);
  const [scopeFilter, setScopeFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [form, setForm] = useState(blankForm);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const owners = useMemo(() => {
    const byId = new Map();
    coupons.forEach((coupon) => {
      const owner = coupon.scope === 'platform' ? coupon.createdBy : coupon.instructor;
      if (owner?._id) byId.set(String(owner._id), owner);
    });
    return [...byId.values()];
  }, [coupons]);

  const load = useCallback(async () => {
    if (!admin) return;
    setLoading(true);
    setError('');
    try {
      const response = await api.getAdminCoupons(
        { scope: scopeFilter, ownerId: ownerFilter },
        { token: auth.token }
      );
      setCoupons(response.coupons || []);
    } catch (err) {
      setError(err.message || 'Unable to load coupons.');
    } finally {
      setLoading(false);
    }
  }, [admin, auth?.token, scopeFilter, ownerFilter]);

  useEffect(() => { load(); }, [load]);

  function setField(event) {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }));
  }

  function togglePlan(plan) {
    setForm((current) => ({
      ...current,
      applicablePlans: current.applicablePlans.includes(plan)
        ? current.applicablePlans.filter((item) => item !== plan)
        : [...current.applicablePlans, plan],
    }));
  }

  function edit(coupon) {
    setEditingId(coupon._id);
    setForm({
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: String(coupon.discountValue),
      applicablePlans: coupon.applicablePlans?.length ? coupon.applicablePlans : ['monthly', 'yearly'],
      maxUses: String(coupon.maxUses ?? coupon.usageLimit ?? ''),
      perUserLimit: String(coupon.perUserLimit || 1),
      minPurchase: String(coupon.minPurchase || 0),
      startsAt: localDate(coupon.startsAt),
      expiresAt: localDate(coupon.expiresAt),
      isActive: Boolean(coupon.isActive),
    });
    setMessage('');
  }

  function reset() {
    setEditingId('');
    setForm(blankForm());
  }

  function generateCode() {
    const token = globalThis.crypto?.randomUUID?.().replaceAll('-', '').slice(0, 8) ||
      Math.random().toString(36).slice(2, 10);
    setForm((current) => ({ ...current, code: `PREM-${token}`.toUpperCase() }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!form.applicablePlans.length) {
      setError('Select monthly, yearly, or both Premium plans.');
      return;
    }
    if (!form.startsAt || !form.expiresAt) {
      setError('Start date and expiry date are required.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await api.updatePlatformCoupon(editingId, toPayload(form), { token: auth.token });
        setMessage(`Updated platform coupon ${form.code}.`);
      } else {
        await api.createPlatformCoupon(toPayload(form), { token: auth.token });
        setMessage(`Created platform coupon ${form.code}.`);
      }
      reset();
      await load();
    } catch (err) {
      setError(err.message || 'Unable to save platform coupon.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(coupon) {
    const next = {
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      applicablePlans: coupon.applicablePlans,
      maxUses: coupon.maxUses ?? coupon.usageLimit ?? null,
      perUserLimit: coupon.perUserLimit,
      minPurchase: coupon.minPurchase || 0,
      startsAt: coupon.startsAt || new Date(0),
      expiresAt: coupon.expiresAt,
      isActive: !coupon.isActive,
      scope: 'platform',
      applicableCourses: [],
      applicableTracks: [],
    };
    setError('');
    try {
      await api.updatePlatformCoupon(coupon._id, next, { token: auth.token });
      setMessage(`Coupon ${coupon.code} ${next.isActive ? 'activated' : 'deactivated'}.`);
      await load();
    } catch (err) {
      setError(err.message || 'Unable to update coupon.');
    }
  }

  async function remove(coupon) {
    setError('');
    try {
      const response = await api.deletePlatformCoupon(coupon._id, { token: auth.token });
      setMessage(response.message || 'Coupon removed.');
      await load();
    } catch (err) {
      setError(err.message || 'Unable to remove coupon.');
    }
  }

  return (
    <main className="max-w-[1240px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <p className="text-xs uppercase tracking-wider text-coral-accent">Admin · Platform</p>
        <h1 className="mt-1 text-3xl font-semibold">Coupons</h1>
        <p className="mt-2 text-sm text-light-on-surface-variant">Platform coupons apply only to selected Premium plans. Instructor coupons are visible here but read-only.</p>
      </header>
      {!admin ? (
        <RoleGateNotice auth={auth} requiredRole="admin" title="Admin sign-in required" signInPrompt="Choose the Admin persona from the workspace menu." wrongRoleMessage="Only admins can manage platform coupons." />
      ) : <>
        {error && <p role="alert" className="rounded border border-red-400 p-3 text-red-700">{error}</p>}
        {message && <p role="status" className="rounded border border-green-500 p-3 text-green-800">{message}</p>}
        <form onSubmit={submit} className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{editingId ? 'Edit platform coupon' : 'Create platform coupon'}</h2>
            {editingId && <button type="button" onClick={reset} className="text-sm underline">Cancel edit</button>}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="text-sm">Code
              <div className="mt-1 flex gap-2"><input name="code" value={form.code} onChange={setField} required minLength="3" maxLength="32" pattern="[A-Za-z0-9_-]+" className="min-w-0 flex-1 rounded border px-3 py-2 uppercase bg-transparent" /><button type="button" onClick={generateCode} className="rounded border px-3 py-2">Generate</button></div>
            </label>
            <label className="text-sm">Discount type<select name="discountType" value={form.discountType} onChange={setField} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent"><option value="percent">Percent</option><option value="fixed">Fixed BDT</option></select></label>
            <label className="text-sm">Discount value<input name="discountValue" type="number" min="0.01" max={form.discountType === 'percent' ? 100 : undefined} step="0.01" value={form.discountValue} onChange={setField} required className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <label className="text-sm">Max uses<input name="maxUses" type="number" min="1" value={form.maxUses} onChange={setField} placeholder="Unlimited" className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <label className="text-sm">Per-user limit<input name="perUserLimit" type="number" min="1" step="1" value={form.perUserLimit} onChange={setField} required className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <label className="text-sm">Minimum purchase (BDT)<input name="minPurchase" type="number" min="0" step="0.01" value={form.minPurchase} onChange={setField} className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <label className="text-sm">Starts at<input name="startsAt" type="datetime-local" value={form.startsAt} onChange={setField} required className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <label className="text-sm">Expires at<input name="expiresAt" type="datetime-local" value={form.expiresAt} onChange={setField} required className="mt-1 block w-full rounded border px-3 py-2 bg-transparent" /></label>
            <fieldset className="text-sm">
              <legend>Premium plans</legend>
              <div className="mt-2 flex gap-4">{['monthly', 'yearly'].map((plan) => <label key={plan} className="inline-flex items-center gap-2 capitalize"><input type="checkbox" checked={form.applicablePlans.includes(plan)} onChange={() => togglePlan(plan)} />{plan}</label>)}</div>
            </fieldset>
          </div>
          <label className="inline-flex items-center gap-2 text-sm"><input name="isActive" type="checkbox" checked={form.isActive} onChange={setField} />Active</label>
          <button type="submit" disabled={saving} className="self-start rounded bg-light-primary text-light-on-primary px-4 py-2 disabled:opacity-50">{saving ? 'Saving...' : editingId ? 'Save changes' : 'Create coupon'}</button>
        </form>
        <section className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 p-4">
            <h2 className="font-semibold mr-auto">All coupons</h2>
            <label className="text-sm">Scope<select value={scopeFilter} onChange={(event) => setScopeFilter(event.target.value)} className="ml-2 rounded border px-2 py-1 bg-transparent"><option value="">All scopes</option><option value="platform">Platform</option><option value="instructor">Instructor</option></select></label>
            <label className="text-sm">Owner<select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} className="ml-2 rounded border px-2 py-1 bg-transparent"><option value="">All owners</option>{owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name || owner.email}</option>)}</select></label>
          </div>
          {loading ? <div className="h-36 animate-pulse bg-light-surface-container-high" /> : !coupons.length ? <p className="p-4 text-sm">No coupons found.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1050px] text-left text-sm">
                <thead className="bg-light-surface-container-high dark:bg-dark-surface-container"><tr>{['Code', 'Scope', 'Owner', 'Discount', 'Plans / Items', 'Usage', 'Dates', 'Status', 'Used by', 'Actions'].map((label) => <th key={label} className="p-3">{label}</th>)}</tr></thead>
                <tbody>{coupons.map((coupon) => {
                  const status = couponStatus(coupon);
                  const platform = coupon.scope === 'platform';
                  const owner = platform ? coupon.createdBy : coupon.instructor;
                  return <tr key={coupon._id} className="align-top border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <td className="p-3 font-mono font-semibold">{coupon.code}</td><td className="p-3 capitalize">{coupon.scope || 'instructor'}</td><td className="p-3">{owner?.name || owner?.email || '—'}</td>
                    <td className="p-3">{coupon.discountType === 'percent' ? `${coupon.discountValue}%` : money(coupon.discountValue)}<div className="text-xs text-light-on-surface-variant">Min {money(coupon.minPurchase)}</div></td>
                    <td className="p-3">{platform ? (coupon.applicablePlans || []).join(', ') : `${coupon.applicableCourses?.length || 0} courses · ${coupon.applicableTracks?.length || 0} tracks`}</td>
                    <td className="p-3">{coupon.usedCount ?? coupon.usageCount ?? 0} / {coupon.maxUses ?? coupon.usageLimit ?? '∞'}<div className="text-xs">per user {coupon.perUserLimit}</div></td>
                    <td className="p-3 whitespace-nowrap">{coupon.startsAt ? new Date(coupon.startsAt).toLocaleDateString() : 'Now'} – {new Date(coupon.expiresAt).toLocaleDateString()}</td>
                    <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs ${status === 'Active' ? 'bg-green-100 text-green-800' : 'bg-light-surface-container-high text-light-on-surface-variant'}`}>{status}</span></td>
                    <td className="p-3">{coupon.usedBy?.length ? <details><summary>{coupon.usedBy.length} learners</summary><ul className="mt-1 min-w-48">{coupon.usedBy.map((user, index) => <li key={`${user.userId}-${index}`}>{user.name}{user.email && <span className="block text-xs">{user.email}</span>}</li>)}</ul></details> : '—'}</td>
                    <td className="p-3">{platform ? <div className="flex flex-col gap-2"><button type="button" onClick={() => edit(coupon)} className="text-left underline">Edit</button><button type="button" onClick={() => toggleActive(coupon)} className="text-left underline">{coupon.isActive ? 'Deactivate' : 'Activate'}</button><button type="button" onClick={() => remove(coupon)} className="text-left underline text-red-700">Delete / deactivate</button></div> : <span className="text-xs">Read-only</span>}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          )}
        </section>
      </>}
    </main>
  );
}
