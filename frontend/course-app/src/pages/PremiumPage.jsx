import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

export default function PremiumPage() {
  const [pricing, setPricing] = useState({ premiumMonthlyPrice: 0, premiumYearlyPrice: 0 });
  const [subscription, setSubscription] = useState(null);
  useEffect(() => {
    Promise.all([api("/payments/pricing"), api("/subscription/me")])
      .then(([prices, current]) => { setPricing(prices); setSubscription(current.subscription); })
      .catch(() => {});
  }, []);
  const daysLeft = subscription?.expiresAt ? Math.max(0, Math.ceil((new Date(subscription.expiresAt).getTime() - Date.now()) / 86400000)) : 0;
  return (
    <div className="space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Premium</p><h1 className="mt-1 text-3xl font-black">SkillBridge Premium</h1></div>
      {subscription?.status === "active" && <div className="panel"><p className="font-bold">Current plan: {subscription.plan}</p><p className="mt-1 text-sm text-slate-600">Started: {new Date(subscription.startsAt).toLocaleDate()} · Expires: {new Date(subscription.expiresAt).toLocaleDate()} · {daysLeft} days left</p></div>}
      <div className="grid gap-4 md:grid-cols-2">
        {[["monthly", "Monthly", pricing.premiumMonthlyPrice], ["yearly", "Yearly", pricing.premiumYearlyPrice]].map(([plan, label, price]) => (
          <section key={plan} className="panel"><h2 className="text-xl font-bold">{label}</h2><p className="mt-2 text-3xl font-black">BDT {Number(price || 0).toFixed(2)}</p><ul className="mt-4 space-y-2 text-sm text-slate-700"><li>Premium CV scan access</li><li>Priority learning benefits</li><li>All published courses remain accessible</li></ul><Link className="btn-primary mt-5 inline-block" to={`/checkout?type=premium&plan=${plan}`}>{subscription ? "Renew" : "Subscribe"}</Link></section>
        ))}
      </div>
    </div>
  );
}
