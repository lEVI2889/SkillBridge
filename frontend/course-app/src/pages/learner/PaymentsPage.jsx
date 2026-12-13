import { useEffect, useState } from "react";
import { api } from "../../api";
import Notice from "../../components/Notice";

export default function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1 });
  useEffect(() => {
    const params = new URLSearchParams({ page, limit: 10 });
    if (status) params.set("status", status);
    if (search) params.set("search", search);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    api(`/payments/mine?${params}`).then((data) => { setPayments(data.payments); setPagination(data.pagination); })
      .catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, [status, search, from, to, page]);

  async function download(payment) {
    setError("");
    try {
      const blob = await api(`/payments/${payment._id}/receipt`, { responseType: "blob" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `skillbridge-receipt-${payment.receiptNumber || payment.tranId || payment._id}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (reason) { setError(reason.message); }
  }

  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Learner</p><h1 className="mt-1 text-3xl font-black">Payment history</h1></div>
      <Notice>{error}</Notice>
      <div className="grid gap-2 md:grid-cols-[1fr_150px_150px_150px]"><input className="field" placeholder="Search transaction ID" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /><select className="field" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{["pending", "paid", "failed", "cancelled", "expired", "refunded"].map((item) => <option key={item}>{item}</option>)}</select><input className="field" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /><input className="field" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></div>
      {loading ? <div className="panel text-slate-500">Loading payments…</div> : !payments.length ? <div className="panel text-slate-600">No payments yet.</div> : <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 md:grid"><span>Item</span><span>Transaction</span><span>Date</span><span>Status</span><span>Amount</span></div>
        {payments.map((payment) => <article key={payment._id} className="grid gap-2 border-t border-slate-100 px-5 py-4 md:grid-cols-[1.4fr_1fr_1fr_1fr_auto] md:items-center">
          <div><p className="font-semibold">{payment.itemName}</p><p className="text-xs text-slate-500 capitalize">{payment.itemType}</p></div>
          <p className="break-all text-xs text-slate-600">{payment.tranId || payment.transactionId || "N/A"}</p><p className="text-sm text-slate-600">{new Date(payment.createdAt).toLocaleDateString()}</p>
          <span className="w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize">{payment.status}</span>
          <div className="flex items-center justify-between gap-3 md:block"><p className="font-bold">BDT {Number(payment.amount || 0).toFixed(2)}</p>{["paid", "refunded"].includes(payment.status) && <button className="btn-secondary mt-2" onClick={() => download(payment)}>Download receipt</button>}</div>
        </article>)}
      </div>}
      {!loading && pagination.pages > 1 && <div className="flex justify-center gap-2"><button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span className="px-3 py-2 text-sm">Page {page} of {pagination.pages}</span><button className="btn-secondary" disabled={page >= pagination.pages} onClick={() => setPage((value) => value + 1)}>Next</button></div>}
    </div>
  );
}
