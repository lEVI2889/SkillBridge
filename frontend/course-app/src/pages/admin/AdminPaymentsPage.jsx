import { useEffect, useState } from "react";
import { api, jsonBody } from "../../api";

export default function AdminPaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ pages: 1 });
  useEffect(() => {
    const params = new URLSearchParams({ page, limit: 10 });
    if (search) params.set("search", search); if (status) params.set("status", status);
    api(`/admin/payments?${params}`).then((data) => { setPayments(data.payments); setPagination(data.pagination); }).catch((reason) => setError(reason.message));
  }, [search, status, page]);
  async function refund(payment) {
    const reason = window.prompt("Manual refund reason (no gateway money will be sent):");
    if (!reason?.trim()) return;
    try { await api(`/admin/payments/${payment._id}/refund`, { method: "POST", body: jsonBody({ reason }) }); setSelected(null); setPage(1); }
    catch (reasonError) { setError(reasonError.message); }
  }
  return <div className="space-y-5"><h1 className="text-3xl font-black">All payments</h1>{error && <p className="text-sm text-rose-700">{error}</p>}<div className="grid gap-2 md:grid-cols-2"><input className="field" placeholder="Search tranId, email, receipt" value={search} onChange={(event) => setSearch(event.target.value)} /><select className="field" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["pending", "paid", "failed", "cancelled", "expired", "refunded"].map((item) => <option key={item}>{item}</option>)}</select></div><div className="panel overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th>Buyer</th><th>Item</th><th>Tran ID</th><th>Amount</th><th>Status</th><th>Provider</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment._id} className="cursor-pointer border-t" onClick={() => setSelected(payment)}><td className="py-3">{payment.user?.name || payment.user?.email}</td><td>{payment.itemName}</td><td className="max-w-32 truncate">{payment.tranId}</td><td>BDT {Number(payment.amount).toFixed(2)}</td><td>{payment.status}</td><td>{payment.provider}</td></tr>)}</tbody></table></div>{selected && <aside className="fixed right-0 top-0 z-50 h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-2xl"><div className="flex justify-between"><h2 className="text-xl font-black">Payment detail</h2><button className="btn-secondary" onClick={() => setSelected(null)}>Close</button></div><p className="mt-4 font-bold">{selected.itemName}</p><pre className="mt-4 whitespace-pre-wrap rounded-lg bg-slate-100 p-3 text-xs">{JSON.stringify(selected.gatewayResponse, null, 2)}</pre>{selected.status === "paid" && <button className="btn-danger mt-4" onClick={() => refund(selected)}>Manual refund record</button>}</aside>}</div>;
}
