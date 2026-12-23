import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Copy, ShieldAlert, XCircle } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar } from '../../components/LocalDevAuthBar';

const API_BASE = import.meta.env?.VITE_API_BASE_URL || '';

export default function MockGatewayPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const tranId = searchParams.get('tranId') || '';

  const [method, setMethod] = useState('Card');
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [providerAllowed, setProviderAllowed] = useState(false);

  useEffect(() => {
    if (import.meta.env.PROD) {
      navigate('/courses', { replace: true });
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    api.getPaymentPricing({ signal: controller.signal })
      .then((pricing) => {
        if (controller.signal.aborted) return;
        if (pricing.mode !== 'mock') {
          navigate('/courses', { replace: true });
          return;
        }
        setProviderAllowed(true);
        if (!tranId) {
          setLoading(false);
          return;
        }
        api.getPaymentStatus(tranId, { signal: controller.signal, token: auth?.token })
          .then((res) => {
            if (!controller.signal.aborted) setPayment(res.payment || null);
          })
          .catch((err) => {
            if (err?.name !== 'AbortError') setError(err.message || 'Could not load transaction details.');
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Could not load payment settings.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [tranId, auth?.token, navigate]);

  if (import.meta.env.PROD) {
    return (
      <main className="max-w-[700px] mx-auto px-4 py-12">
        <div className="rounded-md border border-error/50 bg-light-error-container p-6 text-light-on-error-container">
          This card checkout is unavailable in this environment.
        </div>
      </main>
    );
  }

  if (!providerAllowed && !error) {
    return <main className="max-w-[760px] mx-auto px-4 py-12" aria-label="Loading payment settings" />;
  }

  if (!providerAllowed && error) {
    return (
      <main className="max-w-[760px] mx-auto px-4 py-12">
        <p role="alert" className="rounded border border-error/50 bg-light-error-container px-4 py-3 text-light-on-error-container">
          {error}
        </p>
      </main>
    );
  }

  function triggerCallback(type) {
    if (import.meta.env.PROD) {
      setError('This card checkout is unavailable in this environment.');
      return;
    }
    if (!payment) return;

    const query =
      type === 'tamper'
        ? { tran_id: tranId, amount: '0.01', currency: 'BDT', tamper: 'true', method }
        : {
            tran_id: tranId,
            amount: String(payment.amount),
            currency: 'BDT',
            method,
            status: type === 'success' ? 'VALID' : type.toUpperCase(),
          };

    const endpoint =
      type === 'fail' ? 'fail' : type === 'cancel' ? 'cancel' : 'success';

    window.location.assign(
      `${API_BASE}/api/payments/callback/${endpoint}?${new URLSearchParams(query).toString()}`
    );
  }

  return (
    <main className="max-w-[760px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/checkout"
          className="inline-flex items-center gap-1.5 font-label text-label-md text-coral-accent hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Checkout</span>
        </Link>
        <span className="px-3 py-1 rounded-full bg-warning/20 text-warning dark:text-amber-300 font-label text-label-sm uppercase">
          Local Dev Mock Gateway
        </span>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      <section className="rounded-md border border-warning/40 bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5">
        <div>
          <p className="font-label text-label-sm uppercase tracking-wide text-warning dark:text-amber-300">
            Explicit local card test simulation
          </p>
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface mt-1">
            Local Test Card Payment
          </h1>
          <p className="font-mono text-label-sm text-light-on-surface-variant break-all mt-1">
            Transaction ID: {tranId || 'Missing'}
          </p>
        </div>

        {loading ? (
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Loading payment details...
          </p>
        ) : error ? (
          <div
            role="alert"
            className="rounded border border-error/50 bg-light-error-container px-4 py-3 flex items-start gap-2.5 text-light-on-error-container"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="font-body text-body-sm">{error}</span>
          </div>
        ) : payment ? (
          <>
            <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                  {payment.itemName}
                </p>
                <p className="font-body text-body-sm text-light-on-surface-variant capitalize">
                  Status: {payment.status}
                </p>
              </div>
              <p className="font-mono text-headline-sm text-coral-accent dark:text-dark-primary">
                BDT {Number(payment.amount || 0).toFixed(2)}
              </p>
            </div>

            <label className="flex flex-col gap-1.5 max-w-xs">
              <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                Payment Method
              </span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
              >
                <option value="Card">Visa / Mastercard</option>
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => triggerCallback('success')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Pay (Success)</span>
              </button>

              <button
                type="button"
                onClick={() => triggerCallback('fail')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-error text-white font-label text-label-lg hover:opacity-90"
              >
                <XCircle className="w-4 h-4" aria-hidden="true" />
                <span>Fail Payment</span>
              </button>

              <button
                type="button"
                onClick={() => triggerCallback('cancel')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent"
              >
                <span>Cancel Checkout</span>
              </button>

              <button
                type="button"
                onClick={() => triggerCallback('success')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface hover:border-electric-teal"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Fire Duplicate Callback</span>
              </button>

              <button
                type="button"
                onClick={() => triggerCallback('tamper')}
                className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-warning/50 text-warning dark:text-amber-300 font-label text-label-md hover:bg-warning/10"
              >
                <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                <span>Test Tampered Amount (BDT 0.01)</span>
              </button>
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}
