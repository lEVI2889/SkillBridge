import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { formatBdtPrice } from '../../utils/courseValidation';
import { buildRoleScopeKey } from '../../utils/paymentSessionScope';

export default function CheckoutPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const itemType = searchParams.get('type') || '';
  const itemId = searchParams.get('id') || '';
  const plan = searchParams.get('plan') === 'yearly' ? 'yearly' : 'monthly';

  const [courses, setCourses] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [premiumPrice, setPremiumPrice] = useState(null);
  const [premiumYearlyPrice, setPremiumYearlyPrice] = useState(null);
  const [premiumConfigured, setPremiumConfigured] = useState(null);
  const [paymentMode, setPaymentMode] = useState('stripe');
  const [stripeCurrency, setStripeCurrency] = useState(null);
  const [bdtPerUsd, setBdtPerUsd] = useState(null);
  const [pricingError, setPricingError] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState({ scopeKey: '', code: '', result: null });
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isLearner = Boolean(auth.token && auth.user?.role === 'learner');
  const scopeKey = useMemo(
    () =>
      buildRoleScopeKey(
        { userId: auth.user?.id, role: auth.user?.role, token: auth.token },
        'learner'
      ),
    [auth.user?.id, auth.user?.role, auth.token]
  );
  const fullScope = `${scopeKey}:${itemType}:${itemId}`;
  const activeFullScopeRef = useRef(fullScope);
  activeFullScopeRef.current = fullScope;
  const abortRef = useRef(null);

  const loadCatalogAndPricing = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setCatalogLoading(true);
    setError('');
    setPricingError('');
    setPremiumConfigured(null);
    try {
      const requests = [];
      if (itemType === 'course') {
        requests.push(['courses', api.listPublishedCourses({ signal: controller.signal })]);
      } else if (itemType === 'careerTrack') {
        requests.push(['tracks', api.listPublishedTracks({ signal: controller.signal })]);
      } else if (itemType === 'premium') {
        requests.push(['pricing', api.getPaymentPricing({ signal: controller.signal })]);
      }
      const results = await Promise.allSettled(requests.map(([, request]) => request));

      if (controller.signal.aborted) return;

      results.forEach((result, index) => {
        const [kind] = requests[index];
        if (result.status === 'rejected') {
          if (result.reason?.name === 'AbortError') return;
          if (kind === 'pricing') {
            setPricingError(result.reason?.message || 'Could not load Premium pricing.');
          } else {
            setError(result.reason?.message || `Could not load published ${kind}.`);
          }
          return;
        }
        if (kind === 'courses') {
          setCourses(Array.isArray(result.value?.courses) ? result.value.courses : []);
          return;
        }
        if (kind === 'tracks') {
          setTracks(Array.isArray(result.value?.tracks) ? result.value.tracks : []);
          return;
        }

        const data = result.value;
        const premium = data?.premium;
        const configured = premium?.configured ?? (
          data?.premiumMonthlyPrice != null && data?.premiumYearlyPrice != null
        );
        setPremiumConfigured(configured);
        setPremiumPrice(premium?.monthly ?? data?.premiumMonthlyPrice ?? null);
        setPremiumYearlyPrice(premium?.yearly ?? data?.premiumYearlyPrice ?? null);
        setPaymentMode(data?.mode || data?.provider || 'stripe');
        setStripeCurrency(data?.stripeCurrency || null);
        setBdtPerUsd(data?.bdtPerUsd || null);
      });
    } finally {
      if (!controller.signal.aborted) {
        setCatalogLoading(false);
      }
    }
  }, [itemType]);

  useEffect(() => {
    loadCatalogAndPricing();
    return () => abortRef.current?.abort();
  }, [loadCatalogAndPricing]);

  // Reset user-entered coupon & error state immediately when learner session or selected item changes.
  useEffect(() => {
    setCouponCode('');
    setAppliedCoupon({ scopeKey: '', code: '', result: null });
    setError('');
  }, [scopeKey, itemType, itemId]);

  const product = useMemo(() => {
    if (itemType === 'premium') {
      return {
        _id: 'premium',
        title:
          plan === 'yearly'
            ? 'SkillBridge Premium (1 Year)'
            : 'SkillBridge Premium (1 Month)',
        price: plan === 'yearly' ? premiumYearlyPrice : premiumPrice,
        isFree: false,
      };
    }
    if (itemType === 'course') {
      return courses.find((c) => String(c._id) === itemId) || null;
    }
    if (itemType === 'careerTrack') {
      return tracks.find((t) => String(t._id) === itemId) || null;
    }
    return null;
  }, [itemType, itemId, plan, courses, tracks, premiumPrice, premiumYearlyPrice]);

  const activeCoupon = appliedCoupon.scopeKey === fullScope ? appliedCoupon.result : null;
  const activeCouponCode = appliedCoupon.scopeKey === fullScope ? appliedCoupon.code : '';
  const dueAmount = useMemo(() => {
    if (!product) return null;
    if (product.isFree && itemType !== 'premium') return 0;
    if (activeCoupon) return Number(activeCoupon.amount ?? 0);
    return product.price != null ? Number(product.price) : null;
  }, [product, itemType, activeCoupon]);

  const needsGateway = Boolean(product && dueAmount != null && dueAmount > 0);
  const stripeMinimumError = paymentMode === 'stripe' && dueAmount > 0 && stripeCurrency
    ? stripeCurrency === 'bdt'
      ? dueAmount < 1
      : bdtPerUsd && Math.round((Number(dueAmount) / Number(bdtPerUsd) + Number.EPSILON) * 100) < 50
        ? `Payment is below Stripe's minimum charge for ${stripeCurrency.toUpperCase()} (approximately USD 0.50).`
        : ''
    : '';

  function chooseItem(nextType, nextId = '', nextPlan = plan) {
    setError('');
    if (nextType === 'premium') {
      setSearchParams({ type: 'premium', plan: nextPlan === 'yearly' ? 'yearly' : 'monthly' });
      return;
    }
    setSearchParams(nextId ? { type: nextType, id: nextId } : nextType ? { type: nextType } : {});
  }

  async function handleApplyCoupon() {
    if (!isLearner) return;
    const trimmed = couponCode.trim().toUpperCase();
    if (!trimmed) {
      setError('Enter a coupon code to apply.');
      return;
    }
    setError('');
    const reqScope = activeFullScopeRef.current;
    try {
      const res = await api.validateCoupon(
        {
          code: trimmed,
          itemType,
          itemId: itemType === 'premium' ? undefined : itemId,
          plan: itemType === 'premium' ? plan : undefined,
        },
        { token: auth.token }
      );
      if (activeFullScopeRef.current !== reqScope) return;
      setAppliedCoupon({ scopeKey: reqScope, code: trimmed, result: res });
    } catch (err) {
      if (activeFullScopeRef.current !== reqScope) return;
      setAppliedCoupon({ scopeKey: '', code: '', result: null });
      setError(err.message || 'Could not validate coupon code.');
    }
  }

  async function handleCheckout(e) {
    e.preventDefault();
    if (!isLearner || !product) return;
    setError('');

    if (stripeMinimumError) {
      setError(stripeMinimumError);
      return;
    }
    if (
      needsGateway &&
      paymentMode === 'sslcommerz' &&
      !/^[0-9+()\-\s]{8,20}$/.test(String(phone || ''))
    ) {
      setError('Enter a valid phone number for the selected legacy payment provider.');
      return;
    }

    setSubmitting(true);
    const reqScope = activeFullScopeRef.current;
    try {
      const res = await api.checkout(
        {
          itemType,
          itemId: itemType === 'premium' ? undefined : itemId,
          plan: itemType === 'premium' ? plan : undefined,
          couponCode: activeCouponCode || undefined,
          phone: needsGateway ? phone.trim() : undefined,
        },
        { token: auth.token }
      );
      if (activeFullScopeRef.current !== reqScope) return;
      if (res.gatewayUrl) {
        window.location.assign(res.gatewayUrl);
        return;
      }
      if (res.enrolled) {
        const destination = itemType === 'premium' ? '/payments' : '/my-learning';
        navigate(destination, {
          replace: true,
          state: {
            notice:
              itemType === 'premium'
                ? 'Your Premium purchase completed successfully.'
                : `${product.title} enrollment completed successfully.`,
          },
        });
        return;
      }
      navigate(
        `/payment/success?payment=${encodeURIComponent(res.paymentId || '')}&enrolled=${Boolean(
          res.enrolled
        )}`
      );
    } catch (err) {
      if (activeFullScopeRef.current !== reqScope) return;
      setError(err.message || 'Checkout failed.');
    } finally {
      if (activeFullScopeRef.current === reqScope) {
        setSubmitting(false);
      }
    }
  }

  return (
    <main className="max-w-[920px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
        <div className="flex flex-col gap-1">
          <Link
            to="/courses"
            className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Catalog</span>
          </Link>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface mt-1">
            Secure Checkout
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Prices, coupon discounts, and bundle contents are verified on the server in BDT.
          </p>
        </div>

        <Link
          to="/payments"
          className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
        >
          Payment History
        </Link>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to complete checkout"
          signInPrompt="Select a learner persona above to enroll or pay securely by card."
          wrongRoleMessage="Only learner accounts can purchase courses, career tracks, or premium subscriptions."
        />
      ) : (
        <form
          onSubmit={handleCheckout}
          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5"
        >
          {paymentMode === 'mock' && (
            <div
              role="status"
              className="rounded border border-warning/40 bg-warning/10 px-4 py-3 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <strong>Local test payment is enabled by configuration.</strong> The next page simulates a test card payment.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded border border-error/50 bg-light-error-container px-4 py-3 flex items-start gap-2.5 text-light-on-error-container"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-body text-body-sm">{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="checkout-item-type"
                className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
              >
                Purchase Type
              </label>
              <select
                id="checkout-item-type"
                value={itemType}
                onChange={(e) => chooseItem(e.target.value)}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
              >
                <option value="">Select item type...</option>
                <option value="course">Published Course</option>
                <option value="careerTrack">Published Career Track</option>
                <option value="premium">Premium Subscription</option>
              </select>
            </div>

            {itemType === 'premium' && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="checkout-premium-plan"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Subscription Plan
                </label>
                <select
                  id="checkout-premium-plan"
                  value={plan}
                  onChange={(e) => chooseItem('premium', '', e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                >
                  <option value="monthly">
                    Monthly (30 days) ·{' '}
                    {premiumPrice != null ? `BDT ${Number(premiumPrice).toFixed(2)}` : '...'}
                  </option>
                  <option value="yearly">
                    Yearly (365 days) ·{' '}
                    {premiumYearlyPrice != null
                      ? `BDT ${Number(premiumYearlyPrice).toFixed(2)}`
                      : '...'}
                  </option>
                </select>
              </div>
            )}

            {itemType === 'course' && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="checkout-course-id"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Select Course
                </label>
                <select
                  id="checkout-course-id"
                  value={itemId}
                  onChange={(e) => chooseItem('course', e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                >
                  <option value="">Choose a published course...</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.title} · {formatBdtPrice(c.price, c.isFree)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {itemType === 'careerTrack' && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="checkout-track-id"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Select Career Track
                </label>
                <select
                  id="checkout-track-id"
                  value={itemId}
                  onChange={(e) => chooseItem('careerTrack', e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                >
                  <option value="">Choose a published career track...</option>
                  {tracks.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.title} · {formatBdtPrice(t.price, t.isFree)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {itemType === 'premium' && pricingError && (
            <div
              role="alert"
              className="rounded border border-error/50 bg-light-error-container px-4 py-3 font-body text-body-sm text-light-on-error-container"
            >
              {pricingError}
            </div>
          )}
          {itemType === 'premium' && premiumConfigured === false && (
            <p role="status" className="rounded border border-warning/50 bg-warning/10 px-4 py-3 font-body text-body-sm">
              Premium is not available right now
            </p>
          )}

          {catalogLoading ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Loading checkout details...
            </p>
          ) : (
            product &&
            (itemType !== 'premium' || premiumPrice != null) && (
              <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4 flex flex-col gap-3">
                {stripeMinimumError && (
                  <p role="alert" className="rounded border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
                    {stripeMinimumError}
                  </p>
                )}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-label text-label-sm uppercase tracking-wide text-coral-accent">
                      Order Summary
                    </p>
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {product.title}
                    </h2>
                  </div>
                  <div className="text-right">
                    {activeCoupon && (
                      <p className="font-body text-body-sm text-light-on-surface-variant line-through">
                        Original: BDT {Number(activeCoupon.originalAmount).toFixed(2)}
                      </p>
                    )}
                    <p className="font-mono text-headline-sm text-coral-accent dark:text-dark-primary">
                      {dueAmount === 0
                        ? 'Free'
                        : `BDT ${Number(dueAmount ?? 0).toFixed(2)}`}
                    </p>
                    {activeCoupon && (
                      <p className="font-body text-body-sm text-success">
                        Coupon saved BDT {Number(activeCoupon.discountAmount).toFixed(2)}
                      </p>
                    )}
                    {paymentMode === 'stripe' && dueAmount > 0 && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {stripeCurrency === 'bdt'
                          ? `Stripe charge: BDT ${Number(dueAmount).toFixed(2)}`
                          : bdtPerUsd
                            ? `About ${String(stripeCurrency || 'usd').toUpperCase()} ${(
                                Number(dueAmount) / Number(bdtPerUsd)
                              ).toFixed(2)} at BDT ${Number(bdtPerUsd).toFixed(2)} per USD`
                            : null}
                      </p>
                    )}
                  </div>
                </div>

                {itemType === 'careerTrack' && Array.isArray(product.courses) && (
                  <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <p className="font-label text-label-sm text-light-on-surface-variant mb-1">
                      Bundled courses locked at checkout ({product.courses.length}):
                    </p>
                    <ol className="list-decimal pl-5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface space-y-0.5">
                      {product.courses.map((c, idx) => (
                        <li key={c._id || idx}>{c.title}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {!product.isFree && (
                  <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Tag
                        className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        placeholder="Coupon code (optional)"
                        aria-label="Coupon code"
                        className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container pl-9 pr-3 py-2 font-mono text-body-sm uppercase"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
                    >
                      Apply Coupon
                    </button>
                  </div>
                )}

                {needsGateway && paymentMode === 'sslcommerz' && (
                  <div className="pt-2 flex flex-col gap-1.5">
                    <label
                      htmlFor="checkout-phone-input"
                      className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                    >
                      Phone Number (required by selected legacy provider)
                    </label>
                    <input
                      id="checkout-phone-input"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+8801711000001"
                      className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 font-mono text-body-sm"
                    />
                  </div>
                )}
              </div>
            )
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
            <span className="inline-flex items-center gap-1.5 font-body text-body-sm text-light-on-surface-variant">
              <ShieldCheck className="w-4 h-4 text-success" aria-hidden="true" />
              <span>
                {paymentMode === 'stripe'
                  ? 'Stripe secure card checkout · BDT converted at checkout'
                  : paymentMode === 'mock'
                    ? 'Explicit local test payment mode'
                    : 'Card checkout via selected legacy provider'}
              </span>
            </span>

            <button
              type="submit"
              disabled={catalogLoading || submitting || !product || (itemType === 'premium' && Boolean(pricingError)) || Boolean(stripeMinimumError) || (itemType === 'premium' && premiumConfigured !== true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-45"
            >
              {needsGateway ? (
                <CreditCard className="w-4 h-4" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Processing...'
                  : needsGateway
                  ? paymentMode === 'stripe'
                    ? 'Continue to Stripe card checkout'
                    : paymentMode === 'mock'
                      ? 'Continue to test card checkout'
                      : 'Continue to card checkout'
                  : 'Complete Free Enrollment'}
              </span>
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
