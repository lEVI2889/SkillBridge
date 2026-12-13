import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";

const config = {
  success: { title: "Payment successful", message: "Your payment was verified. Purchased courses or premium access should now be active.", tone: "text-emerald-700" },
  failed: { title: "Payment failed", message: "The payment was not completed. No access was granted.", tone: "text-rose-700" },
  cancelled: { title: "Payment cancelled", message: "The payment flow was cancelled. No access was granted.", tone: "text-amber-700" },
  pending: { title: "Payment verification pending", message: "SSLCommerz could not be reached to confirm the transaction. No access has been granted yet. Check your payment history shortly.", tone: "text-amber-700" },
};

export default function PaymentResultPage() {
  const { status } = useParams();
  const [params] = useSearchParams();
  const result = config[status] || config.failed;
  const tranId = params.get("tranId") || params.get("payment") || "";
  const [payment, setPayment] = useState(null);
  useEffect(() => {
    if (status !== "success" || !tranId) return undefined;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      try {
        const data = await api(`/payments/status/${encodeURIComponent(tranId)}`);
        setPayment(data.payment);
        if (data.payment.status === "paid") window.clearInterval(timer);
      } catch {}
      if (attempts >= 30) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, tranId]);
  return (
    <section className="panel mx-auto max-w-xl py-10 text-center">
      <div className={`text-sm font-bold uppercase tracking-widest ${result.tone}`}>SkillBridge checkout</div>
      <h1 className="mt-3 text-3xl font-black">{result.title}</h1>
      <p className="mx-auto mt-3 max-w-md text-slate-600">{params.get("enrolled") === "true" ? "You’re enrolled and can access this free item." : result.message}</p>
      {tranId && <p className="mt-3 break-all text-xs text-slate-500">Transaction: {tranId}</p>}
      {payment && status === "success" && <p className="mt-2 text-sm font-semibold text-slate-700">Payment status: {payment.status}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {status === "success" && <Link className="btn-primary" to="/learner/enrollments">View my enrollments</Link>}
        {["failed", "cancelled"].includes(status) && <Link className="btn-primary" to="/checkout">Try again</Link>}
        <Link className="btn-secondary" to="/learner/payments">Payment history</Link>
      </div>
    </section>
  );
}
