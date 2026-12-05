import { useEffect, useState } from "react";
import { api } from "../../api";
import Notice from "../../components/Notice";

export default function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api("/payments/mine").then((data) => setPayments(data.payments))
      .catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, []);

  async function download(payment) {
    setError("");
    try {
      const blob = await api(`/payments/${payment._id}/receipt`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `skillbridge-receipt-${payment.transactionId}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (reason) { setError(reason.message); }
  }

  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Learner</p><h1 className="mt-1 text-3xl font-black">Payment history</h1></div>
      <Notice>{error}</Notice>
      {loading ? <div className="panel text-slate-500">Loading payments…</div> : !payments.length ? <div className="panel text-slate-600">No payments yet.</div> : <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="hidden grid-cols-[1.4fr_1fr_1fr_1fr_auto] gap-3 bg-slate-50 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 md:grid"><span>Item</span><span>Transaction</span><span>Date</span><span>Status</span><span>Amount</span></div>
        {payments.map((payment) => <article key={payment._id} className="grid gap-2 border-t border-slate-100 px-5 py-4 md:grid-cols-[1.4fr_1fr_1fr_1fr_auto] md:items-center">
          <div><p className="font-semibold">{payment.itemName}</p><p className="text-xs text-slate-500 capitalize">{payment.itemType}</p></div>
          <p className="break-all text-xs text-slate-600">{payment.transactionId}</p><p className="text-sm text-slate-600">{new Date(payment.createdAt).toLocaleDateString()}</p>
          <span className="w-fit rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold capitalize">{payment.status}</span>
          <div className="flex items-center justify-between gap-3 md:block"><p className="font-bold">BDT {payment.amount.toFixed(2)}</p>{payment.status === "success" && <button className="btn-secondary mt-2" onClick={() => download(payment)}>Download receipt</button>}</div>
        </article>)}
      </div>}
    </div>
  );
}
