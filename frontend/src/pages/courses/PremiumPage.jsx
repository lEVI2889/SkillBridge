import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Crown, Sparkles } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';

export default function PremiumPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const isLearner = Boolean(auth?.token && auth?.user?.role === 'learner');

  const [pricing, setPricing] = useState({ premiumMonthlyPrice: null, premiumYearlyPrice: null });
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const prices = await api.getPaymentPricing({ signal });
        if (signal?.aborted) return;
        setPricing(prices || {});

        if (isLearner) {
          const subRes = await api.getMySubscription({ signal, token: auth.token });
          if (!signal?.aborted) setSubscription(subRes?.subscription || null);
        } else {
          setSubscription(null);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Unable to load SkillBridge Premium pricing.');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [isLearner, auth?.token]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadData(controller.signal);
    return () => controller.abort();
  }, [loadData, auth?.user?.id]);

  const plans = [
    {
      id: 'monthly',
      label: 'Monthly Plan',
      period: '30 days access',
      price: pricing.premiumMonthlyPrice,
      perks: [
        'Unlimited AI CV scans in English & Bangla',
        'Detailed line-by-line rewrite & ATS suggestions',
        'Priority access to career track tools',
      ],
    },
    {
      id: 'yearly',
      label: 'Yearly Plan',
      period: '365 days access (best value)',
      price: pricing.premiumYearlyPrice,
      perks: [
        'Everything in Monthly for a full year',
        'Save vs. 12 monthly renewals',
        'Downloadable BDT PDF receipt',
      ],
    },
  ];

  return (
    <main className="max-w-[1000px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <header className="flex flex-col gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
          SkillBridge · Membership
        </span>
        <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
          SkillBridge Premium
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Unlock unlimited AI CV analysis and detailed career readiness insights in BDT.
        </p>
      </header>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth?.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {!isLearner ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="learner"
          title="Sign in as a Learner to manage Premium"
          signInPrompt="Select Arif Hasan (Learner) or Nusrat Jahan (Learner) above to view your subscription status or upgrade."
          wrongRoleMessage="Premium subscriptions are available for learner accounts."
        />
      ) : loading ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-sm text-light-on-surface-variant">
          Loading subscription plans...
        </div>
      ) : (
        <>
          {error && (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 text-body-sm font-body text-light-on-error-container"
            >
              {error}
            </div>
          )}

          {subscription?.status === 'active' && (
            <section className="rounded-md border border-electric-teal/50 bg-light-secondary-container/50 dark:bg-dark-secondary-container/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Crown className="w-5 h-5 text-electric-teal shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface capitalize">
                    Active Plan: {subscription.plan || 'monthly'}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Started {new Date(subscription.startsAt).toLocaleDateString()} • Expires{' '}
                    {new Date(subscription.expiresAt).toLocaleDateString()} ({subscription.daysLeft} days left)
                  </p>
                </div>
              </div>
              <Link
                to="/payments"
                className="font-label text-label-md text-coral-accent dark:text-dark-primary hover:underline shrink-0"
              >
                View Receipts
              </Link>
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {plans.map((plan) => (
              <section
                key={plan.id}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      {plan.label}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant">
                      {plan.period}
                    </span>
                  </div>
                  <p className="font-mono text-headline-md text-coral-accent dark:text-dark-primary tabular-nums">
                    {plan.price != null ? `BDT ${Number(plan.price).toFixed(2)}` : 'Unavailable'}
                  </p>
                  <ul className="space-y-2 pt-2">
                    {plan.perks.map((perk) => (
                      <li
                        key={perk}
                        className="flex items-start gap-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-electric-teal shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{perk}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={`/checkout?type=premium&plan=${plan.id}`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{subscription ? `Extend (${plan.label})` : `Choose ${plan.label}`}</span>
                </Link>
              </section>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
