import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { api } from '../../api/client';

const STATUS_CONFIG = {
  success: {
    title: 'Checkout Complete',
    description:
      'Server-verified enrollment or purchase is complete. Open My Learning or Payment History to confirm your active access and download your PDF receipt.',
    icon: CheckCircle2,
    toneClass: 'text-success',
  },
  failed: {
    title: 'Payment Not Verified',
    description:
      'The gateway transaction failed or could not be verified on the server. No course, track, or premium access was granted.',
    icon: XCircle,
    toneClass: 'text-error',
  },
  cancelled: {
    title: 'Payment Cancelled',
    description:
      'Checkout was cancelled before payment completion. No access was granted and any reserved coupon was released.',
    icon: AlertTriangle,
    toneClass: 'text-warning',
  },
  pending: {
    title: 'Verification Pending',
    description:
      'The gateway return has not finalized server verification yet. Access activates only after a verified callback or server-side gateway reconciliation; keep this page open or check Payment History shortly.',
    icon: Clock,
    toneClass: 'text-warning',
  },
};

export default function PaymentResultPage({ auth }) {
  const { status } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const paymentId = params.get('payment');
  const transactionId = params.get('tranId');
  const freeEnrolled = params.get('enrolled') === 'true';
  const [polledStatus, setPolledStatus] = useState(
    status === 'success' ? 'pending' : status
  );
  const cfg = STATUS_CONFIG[polledStatus] || STATUS_CONFIG.failed;
  const Icon = cfg.icon;

  useEffect(() => {
    if (freeEnrolled) {
      navigate('/my-learning', {
        replace: true,
        state: { notice: 'Your free course enrollment completed successfully.' },
      });
      return undefined;
    }
    if (status === 'cancelled' && transactionId && auth.token) {
      api.cancelStripeCheckout(transactionId, { token: auth.token }).catch(() => {});
      return undefined;
    }
    if (!['success', 'pending'].includes(status) || !transactionId || !auth.token) {
      return undefined;
    }

    let cancelled = false;
    let attempts = 0;
    let timer;
    const checkStatus = async () => {
      attempts += 1;
      try {
        const result = await api.getPaymentStatus(transactionId, { token: auth.token });
        if (cancelled) return;
        const next = result?.payment?.status;
        if (next === 'success') {
          setPolledStatus('success');
          navigate('/payments', {
            replace: true,
            state: { notice: 'Payment completed successfully. Your receipt is ready to download.' },
          });
          return;
        } else if (next === 'failed' || next === 'cancelled') {
          setPolledStatus(next);
          return;
        } else if (attempts >= 15) {
          setPolledStatus('pending');
          return;
        }
      } catch {
        if (attempts >= 15) {
          setPolledStatus('pending');
          return;
        }
      }
      if (!cancelled) timer = setTimeout(checkStatus, 2000);
    };
    checkStatus();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [status, transactionId, auth.token, freeEnrolled, navigate]);

  return (
    <main className="max-w-[720px] mx-auto px-4 md:px-6 py-12">
      <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-4">
        <Icon className={`w-12 h-12 ${cfg.toneClass}`} aria-hidden="true" />
        <span className="font-label text-label-md uppercase tracking-widest text-light-on-surface-variant">
          SkillBridge Checkout Status
        </span>
        <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
          {cfg.title}
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
          {freeEnrolled
            ? 'Free enrollment (or 100% coupon redemption) succeeded on the server and your access is active.'
            : cfg.description}
        </p>

        <p className="rounded bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 font-body text-body-sm text-light-on-surface-variant">
          Status page display only — access is always enforced by server-side database verification.
        </p>

        {paymentId && (
          <p className="font-mono text-label-sm text-light-on-surface-variant break-all">
            Reference: {paymentId}
          </p>
        )}

        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <Link
            to="/my-learning"
            className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90"
          >
            Go to My Learning
          </Link>
          <Link
            to="/payments"
            className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
          >
            Payment History
          </Link>
          <Link
            to="/courses"
            className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-coral-accent"
          >
            Browse Courses
          </Link>
        </div>
      </section>
    </main>
  );
}
