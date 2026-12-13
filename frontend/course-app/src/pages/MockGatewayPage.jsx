import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";

export default function MockGatewayPage() {
  const [search] = useSearchParams();
  const tranId = search.get("tranId") || "";
  const [method, setMethod] = useState("bKash");
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (import.meta.env.PROD) return;
    api(`/payments/status/${tranId}`).then((data) => setPayment(data.payment)).catch((reason) => setError(reason.message));
  }, [tranId]);

  async function action(type) {
    setError("");
    if (import.meta.env.PROD) { setError("Mock payments are disabled in production."); return; }
    const callback = type === "tamper"
      ? { tranId, amount: 0.01, currency: "BDT", tamper: true, method }
      : { tranId, amount: payment?.amount, currency: "BDT", method, status: type === "success" ? "VALID" : type };
    const statusPath = type === "success" ? "success" : type === "fail" ? "fail" : type === "cancel" ? "cancel" : "success";
    window.location.assign(`${import.meta.env.VITE_API_BASE_URL || "http://localhost:5001/api"}/payments/${statusPath}?${new URLSearchParams(callback).toString()}`);
  }

  if (import.meta.env.PROD) return <div className="panel">Mock payments are disabled in production.</div>;
  return (
    <div className="mx-auto max-w-xl space-y-5 rounded-xl border border-amber-300 bg-white p-6">
      <div className="rounded-lg bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900">MOCK PAYMENT MODE</div>
      <h1 className="text-2xl font-black">Mock payment gateway</h1>
      <p className="text-sm text-slate-600">Transaction: <span className="break-all font-mono">{tranId}</span></p>
      <label className="block"><span className="label">Payment method</span><select className="field" value={method} onChange={(event) => setMethod(event.target.value)}><option>bKash</option><option>Nagad</option><option>Card</option></select></label>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2"><button className="btn-primary" disabled={!payment} onClick={() => action("success")}>{payment ? "Pay (success)" : "Loading payment…"}</button><button className="btn-danger" disabled={!payment} onClick={() => action("fail")}>Fail</button><button className="btn-secondary" disabled={!payment} onClick={() => action("cancel")}>Cancel</button><button className="btn-secondary" disabled={!payment} onClick={() => action("success")}>Fire duplicate callback</button><button className="btn-secondary" disabled={!payment} onClick={() => action("tamper")}>Tamper amount</button></div>
    </div>
  );
}
