import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, jsonBody } from "../api";
import Notice from "../components/Notice";

export default function CheckoutPage() {
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const itemType = search.get("type") || "";
  const itemId = search.get("id") || "";
  const [courses, setCourses] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [premiumPrice, setPremiumPrice] = useState(null);
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState(null);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([api("/courses"), api("/tracks"), api("/payments/pricing")])
      .then(([courseData, trackData, pricing]) => {
        setCourses(courseData.courses);
        setTracks(trackData.tracks);
        setPremiumPrice(pricing.premiumMonthlyPrice);
      })
      .catch((reason) => setError(reason.message));
  }, []);

  const product = useMemo(() => {
    if (itemType === "premium") return { title: "SkillBridge Premium · 1 month", price: premiumPrice, isFree: false };
    if (itemType === "course") return courses.find((item) => item._id === itemId);
    if (itemType === "careerTrack") return tracks.find((item) => item._id === itemId);
    return null;
  }, [itemType, itemId, courses, tracks, premiumPrice]);

  function chooseItem(type, id = "") {
    setCoupon(null);
    setCouponCode("");
    setSearch(id ? { type, id } : { type });
  }

  async function applyCoupon() {
    setError("");
    setCoupon(null);
    try {
      const data = await api("/payments/coupon/validate", {
        method: "POST",
        body: jsonBody({ itemType, itemId, code: couponCode }),
      });
      setCoupon(data);
    } catch (reason) { setError(reason.message); }
  }

  async function pay(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await api("/payments/checkout", {
        method: "POST",
        body: jsonBody({ itemType, itemId: itemType === "premium" ? undefined : itemId, couponCode, phone }),
      });
      if (result.gatewayUrl) window.location.assign(result.gatewayUrl);
      else navigate(`/payment/success?payment=${encodeURIComponent(result.paymentId || "")}&enrolled=${Boolean(result.enrolled)}`);
    } catch (reason) {
      setError(reason.message);
      setLoading(false);
    }
  }

  const due = coupon ? coupon.amount : product?.price;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Secure checkout</p><h1 className="mt-1 text-3xl font-black">Complete your purchase</h1><p className="mt-2 text-slate-600">Prices are verified by the server. Payments are processed in BDT through SSLCommerz sandbox.</p></div>
      <Notice>{error}</Notice>
      <section className="panel space-y-4">
        <div>
          <label className="label" htmlFor="item-type">What are you purchasing?</label>
          <select id="item-type" className="field" value={itemType} onChange={(event) => chooseItem(event.target.value)}>
            <option value="">Select an item…</option><option value="course">Course</option><option value="careerTrack">Career track bundle</option><option value="premium">Premium subscription</option>
          </select>
        </div>
        {itemType === "course" && <label className="block"><span className="label">Published course</span><select className="field" value={itemId} onChange={(event) => chooseItem(itemType, event.target.value)}><option value="">Choose a course…</option>{courses.map((course) => <option key={course._id} value={course._id}>{course.title} · {course.isFree ? "Free" : `BDT ${course.price}`}</option>)}</select></label>}
        {itemType === "careerTrack" && <label className="block"><span className="label">Published career track</span><select className="field" value={itemId} onChange={(event) => chooseItem(itemType, event.target.value)}><option value="">Choose a track…</option>{tracks.map((track) => <option key={track._id} value={track._id}>{track.title} · {track.isFree ? "Free" : `BDT ${track.price}`}</option>)}</select></label>}
        {product && <div className="rounded-xl bg-indigo-50 p-4"><p className="font-bold">{product.title}</p><p className="mt-1 text-sm text-indigo-800">{product.isFree ? "Free enrollment" : `Price: BDT ${Number(product.price).toFixed(2)}`}</p></div>}
        {product && !product.isFree && itemType !== "premium" && <div className="flex flex-col gap-2 sm:flex-row">
          <input className="field" aria-label="Coupon code" placeholder="Coupon code" value={couponCode} onChange={(event) => { setCouponCode(event.target.value.toUpperCase()); setCoupon(null); }} />
          <button type="button" className="btn-secondary shrink-0" onClick={applyCoupon} disabled={!couponCode.trim()}>Apply coupon</button>
        </div>}
        {coupon && <Notice tone="success">Coupon applied: save BDT {coupon.discountAmount.toFixed(2)}. Total BDT {coupon.amount.toFixed(2)}.</Notice>}
        {product && !product.isFree && <form className="space-y-4 border-t border-slate-200 pt-4" onSubmit={pay}>
          <label className="block"><span className="label">Phone number for SSLCommerz</span><input className="field" required autoComplete="tel" placeholder="+8801XXXXXXXXX" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          <div className="flex items-center justify-between font-bold"><span>Total due</span><span>BDT {Number(due ?? product.price).toFixed(2)}</span></div>
          <button className="btn-primary w-full" disabled={loading}>{loading ? "Connecting to SSLCommerz…" : "Continue to payment"}</button>
        </form>}
        {product?.isFree && <button className="btn-primary w-full" disabled={loading} onClick={pay}>{loading ? "Enrolling…" : "Enroll for free"}</button>}
        {itemType === "premium" && premiumPrice == null && <p className="text-sm text-slate-500">Loading subscription price…</p>}
      </section>
    </div>
  );
}
