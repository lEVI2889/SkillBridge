import { useCallback, useEffect, useState } from "react";
import { api, jsonBody } from "../../api";
import Notice from "../../components/Notice";

export default function CouponsPage() {
  const [coupons, setCoupons] = useState([]);
  const [courses, setCourses] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ code: "", discountType: "percent", discountValue: "", expiresAt: "", usageLimit: "", perUserLimit: 1, applicableCourses: [], applicableTracks: [] });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [couponData, courseData, trackData] = await Promise.all([api("/coupons/mine"), api("/courses/mine"), api("/tracks/mine")]);
      setCoupons(couponData.coupons); setCourses(courseData.courses); setTracks(trackData.tracks); setError("");
    } catch (reason) { setError(reason.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function create(event) {
    event.preventDefault();
    try {
      await api("/coupons", { method: "POST", body: jsonBody({
        ...form, discountValue: Number(form.discountValue), expiresAt: new Date(form.expiresAt).toISOString(),
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null, perUserLimit: Number(form.perUserLimit), isActive: true,
      }) });
      setForm({ code: "", discountType: "percent", discountValue: "", expiresAt: "", usageLimit: "", perUserLimit: 1, applicableCourses: [], applicableTracks: [] });
      await load();
    } catch (reason) { setError(reason.message); }
  }

  async function deactivate(coupon) {
    if (!window.confirm(`Deactivate coupon ${coupon.code}?`)) return;
    try { await api(`/coupons/${coupon._id}`, { method: "DELETE" }); await load(); }
    catch (reason) { setError(reason.message); }
  }

  function toggle(key, id, checked) {
    setForm((current) => ({ ...current, [key]: checked ? [...current[key], id] : current[key].filter((value) => value !== id) }));
  }

  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Instructor studio</p><h1 className="mt-1 text-3xl font-black">Discount coupons</h1><p className="mt-2 text-slate-600">Create BDT fixed or percentage discounts with expiry and redemption limits.</p></div>
      <Notice>{error}</Notice>
      <form className="panel space-y-4" onSubmit={create}>
        <h2 className="text-lg font-bold">Create coupon</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label><span className="label">Code</span><input className="field uppercase" required minLength="3" maxLength="32" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></label>
          <label><span className="label">Discount type</span><select className="field" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })}><option value="percent">Percent</option><option value="fixed">Fixed BDT</option></select></label>
          <label><span className="label">Discount value</span><input className="field" type="number" min="0.01" step="0.01" max={form.discountType === "percent" ? 100 : undefined} required value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} /></label>
          <label><span className="label">Expiry</span><input className="field" type="datetime-local" required value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></label>
          <label><span className="label">Total use limit (optional)</span><input className="field" type="number" min="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} /></label>
          <label><span className="label">Uses per learner</span><input className="field" type="number" min="1" required value={form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })} /></label>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Selectable title="Applicable courses" items={courses} selected={form.applicableCourses} onToggle={(id, checked) => toggle("applicableCourses", id, checked)} />
          <Selectable title="Applicable tracks" items={tracks} selected={form.applicableTracks} onToggle={(id, checked) => toggle("applicableTracks", id, checked)} />
        </div>
        <p className="text-xs text-slate-500">Leave both item lists empty to let the coupon apply to any of your courses or tracks.</p>
        <button className="btn-primary">Create coupon</button>
      </form>
      {loading ? <div className="panel text-slate-500">Loading coupons…</div> : <div className="grid gap-3 md:grid-cols-2">{coupons.map((coupon) => <article className="panel" key={coupon._id}>
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-bold">{coupon.code}</h2><p className="mt-1 text-sm text-slate-600">{coupon.discountType === "percent" ? `${coupon.discountValue}% off` : `BDT ${coupon.discountValue} off`}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${coupon.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{coupon.isActive ? "Active" : "Inactive"}</span></div>
        <p className="mt-3 text-sm text-slate-600">Expires {new Date(coupon.expiresAt).toLocaleString()} · {coupon.usageCount}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ""} redeemed</p>
        {coupon.isActive && <button className="btn-danger mt-3" onClick={() => deactivate(coupon)}>Deactivate</button>}
      </article>)}</div>}
    </div>
  );
}

function Selectable({ title, items, selected, onToggle }) {
  return <div><p className="label">{title}</p><div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2">{items.map((item) => <label key={item._id} className="flex items-center gap-2 p-1.5 text-sm"><input type="checkbox" checked={selected.includes(item._id)} onChange={(e) => onToggle(item._id, e.target.checked)} />{item.title}</label>)}{!items.length && <p className="p-2 text-sm text-slate-500">No items yet.</p>}</div></div>;
}
