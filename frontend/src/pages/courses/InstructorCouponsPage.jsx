import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import { buildRoleScopeKey, validateCouponForm } from '../../utils/paymentSessionScope';

const INITIAL_FORM = {
  code: '',
  discountType: 'percent',
  discountValue: '20',
  expiresAt: '',
  usageLimit: '',
  perUserLimit: '1',
  applicableCourses: [],
  applicableTracks: [],
};

const EMPTY_COUPON_DATA = Object.freeze({
  coupons: [],
  courses: [],
  tracks: [],
});

export default function InstructorCouponsPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [loadedState, setLoadedState] = useState({ scopeKey: '', data: EMPTY_COUPON_DATA });
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState({ scopeKey: '', message: '' });
  const [banner, setBanner] = useState(null);

  const [form, setForm] = useState(INITIAL_FORM);
  const [formIssues, setFormIssues] = useState([]);
  const [saving, setSaving] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState('');
  const [busyId, setBusyId] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const isInstructor = Boolean(auth.token && auth.user?.role === 'instructor');
  const scopeKey = useMemo(
    () =>
      buildRoleScopeKey(
        { userId: auth.user?.id, role: auth.user?.role, token: auth.token },
        'instructor'
      ),
    [auth.user?.id, auth.user?.role, auth.token]
  );
  const activeScopeRef = useRef(scopeKey);
  activeScopeRef.current = scopeKey;

  const { coupons, courses, tracks } = useMemo(() => {
    if (!scopeKey || loadedState.scopeKey !== scopeKey) return EMPTY_COUPON_DATA;
    return loadedState.data;
  }, [loadedState, scopeKey]);
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';

  const loadWorkspace = useCallback(async () => {
    abortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState({ scopeKey: '', data: EMPTY_COUPON_DATA });
    setErrorState({ scopeKey: requestScopeKey, message: '' });

    if (!isInstructor || !requestScopeKey) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const epoch = epochRef.current;

    setLoading(true);
    try {
      const [couponRes, courseRes, trackRes] = await Promise.all([
        api.getMyCoupons({ signal: controller.signal, token: auth.token }),
        api.getMyCourses({ signal: controller.signal, token: auth.token }),
        api.getMyTracks({ signal: controller.signal, token: auth.token }),
      ]);
      if (
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setLoadedState({
        scopeKey: requestScopeKey,
        data: {
          coupons: Array.isArray(couponRes.coupons) ? couponRes.coupons : [],
          courses: Array.isArray(courseRes.courses) ? courseRes.courses : [],
          tracks: Array.isArray(trackRes.tracks) ? trackRes.tracks : [],
        },
      });
    } catch (err) {
      if (
        err.name === 'AbortError' ||
        controller.signal.aborted ||
        epoch !== epochRef.current ||
        activeScopeRef.current !== requestScopeKey
      ) {
        return;
      }
      setErrorState({
        scopeKey: requestScopeKey,
        message: err.message || 'Could not load instructor coupons.',
      });
    } finally {
      if (epoch === epochRef.current && activeScopeRef.current === requestScopeKey) {
        setLoading(false);
      }
    }
  }, [isInstructor, auth.token, scopeKey]);

  useEffect(() => {
    epochRef.current += 1;
    setForm(INITIAL_FORM);
    setFormIssues([]);
    setConfirmDeactivateId('');
    setBanner(null);
    loadWorkspace();
    return () => abortRef.current?.abort();
  }, [loadWorkspace]);

  function toggleTarget(field, id, checked) {
    setForm((prev) => ({
      ...prev,
      [field]: checked
        ? [...prev[field], id]
        : prev[field].filter((existing) => existing !== id),
    }));
  }

  async function handleCreateCoupon(e) {
    e.preventDefault();
    const issues = validateCouponForm(form);
    if (issues.length > 0) {
      setFormIssues(issues);
      return;
    }

    setSaving(true);
    setFormIssues([]);
    setBanner(null);
    try {
      const payload = {
        code: form.code.trim().toUpperCase(),
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        expiresAt: new Date(form.expiresAt).toISOString(),
        usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
        perUserLimit: Number(form.perUserLimit),
        applicableCourses: form.applicableCourses,
        applicableTracks: form.applicableTracks,
        isActive: true,
      };
      const res = await api.createCoupon(payload, { token: auth.token });
      setBanner({
        type: 'success',
        text: `Coupon "${res.coupon?.code || payload.code}" created.`,
      });
      setForm(INITIAL_FORM);
      await loadWorkspace();
    } catch (err) {
      setFormIssues([err.message || 'Could not create coupon.']);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(coupon) {
    setBusyId(coupon._id);
    setBanner(null);
    try {
      await api.deleteCoupon(coupon._id, { token: auth.token });
      setConfirmDeactivateId('');
      setBanner({ type: 'success', text: `Coupon "${coupon.code}" deactivated.` });
      await loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not deactivate coupon.' });
    } finally {
      setBusyId('');
    }
  }

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Instructor Studio
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Discount Coupons
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Create percentage or BDT fixed discounts scoped strictly to your own courses and career tracks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/instructor/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
          >
            Your Courses
          </Link>
          <Link
            to="/instructor/tracks"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
          >
            Career Tracks
          </Link>
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={onSelectPersona}
        onSignOut={onSignOut}
      />

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded border px-4 py-3 font-body text-body-sm ${
            banner.type === 'error'
              ? 'border-error/50 bg-light-error-container text-light-on-error-container'
              : 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="font-label text-label-md">
            Dismiss
          </button>
        </div>
      )}

      {!isInstructor ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="instructor"
          title="Sign in as an Instructor to manage coupons"
          signInPrompt="Select Farhan Chowdhury (Instructor) in Local Dev Auth above to create and manage discount codes."
          wrongRoleMessage="Only instructor accounts can create or deactivate instructor coupons."
        />
      ) : (
        <>
          <form
            onSubmit={handleCreateCoupon}
            noValidate
            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5"
          >
            <div className="flex items-center gap-2">
              <Plus className="w-4 h-4 text-coral-accent" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                Create Coupon
              </h2>
            </div>

            {formIssues.length > 0 && (
              <div
                role="alert"
                className="rounded border border-error/50 bg-light-error-container px-4 py-3 text-light-on-error-container"
              >
                <ul className="list-disc pl-5 font-body text-body-sm space-y-0.5">
                  {formIssues.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-code-input" className="font-label text-label-md">
                  Coupon Code
                </label>
                <input
                  id="coupon-code-input"
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="SAVE20"
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-mono text-body-sm uppercase"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-type-select" className="font-label text-label-md">
                  Discount Type
                </label>
                <select
                  id="coupon-type-select"
                  value={form.discountType}
                  onChange={(e) => setForm({ ...form, discountType: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm"
                >
                  <option value="percent">Percent (%)</option>
                  <option value="fixed">Fixed BDT</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-value-input" className="font-label text-label-md">
                  Discount Value
                </label>
                <input
                  id="coupon-value-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={form.discountValue}
                  onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-mono text-body-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-expiry-input" className="font-label text-label-md">
                  Expires At
                </label>
                <input
                  id="coupon-expiry-input"
                  type="datetime-local"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-total-limit" className="font-label text-label-md">
                  Total Limit (optional)
                </label>
                <input
                  id="coupon-total-limit"
                  type="number"
                  min="1"
                  value={form.usageLimit}
                  onChange={(e) => setForm({ ...form, usageLimit: e.target.value })}
                  placeholder="Unlimited"
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-mono text-body-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="coupon-per-user" className="font-label text-label-md">
                  Uses Per Learner
                </label>
                <input
                  id="coupon-per-user"
                  type="number"
                  min="1"
                  value={form.perUserLimit}
                  onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-mono text-body-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-3.5">
                <p className="font-label text-label-md mb-2">
                  Scope to Courses (optional — leave empty for all your courses)
                </p>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {courses.map((c) => (
                    <label key={c._id} className="flex items-center gap-2 font-body text-body-sm">
                      <input
                        type="checkbox"
                        checked={form.applicableCourses.includes(c._id)}
                        onChange={(e) =>
                          toggleTarget('applicableCourses', c._id, e.target.checked)
                        }
                      />
                      <span className="truncate">{c.title}</span>
                    </label>
                  ))}
                  {courses.length === 0 && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      No courses yet.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-3.5">
                <p className="font-label text-label-md mb-2">
                  Scope to Career Tracks (optional — leave empty for all your tracks)
                </p>
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {tracks.map((t) => (
                    <label key={t._id} className="flex items-center gap-2 font-body text-body-sm">
                      <input
                        type="checkbox"
                        checked={form.applicableTracks.includes(t._id)}
                        onChange={(e) =>
                          toggleTarget('applicableTracks', t._id, e.target.checked)
                        }
                      />
                      <span className="truncate">{t.title}</span>
                    </label>
                  ))}
                  {tracks.length === 0 && (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      No career tracks yet.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
              >
                {saving ? 'Creating...' : 'Create Coupon'}
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between gap-3">
            <h2 className="font-title text-title-lg">Your Coupons ({coupons.length})</h2>
            <button
              type="button"
              onClick={loadWorkspace}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded border border-error/50 bg-light-error-container px-4 py-3 flex items-center gap-2 text-light-on-error-container font-body text-body-sm"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <p className="font-body text-body-md text-light-on-surface-variant">
              Loading coupons...
            </p>
          ) : coupons.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-2">
              <Tag className="w-8 h-8 text-light-on-surface-variant opacity-70" aria-hidden="true" />
              <p className="font-title text-title-md">No coupons created yet</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {coupons.map((coupon) => (
                <article
                  key={coupon._id}
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-mono text-title-md font-bold text-light-on-surface dark:text-dark-on-surface">
                        {coupon.code}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-label text-[11px] uppercase ${
                          coupon.isActive
                            ? 'bg-success/20 text-success dark:text-emerald-300'
                            : 'bg-light-surface-container-high text-light-on-surface-variant'
                        }`}
                      >
                        {coupon.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-coral-accent dark:text-dark-primary font-semibold">
                      {coupon.discountType === 'percent'
                        ? `${coupon.discountValue}% off`
                        : `BDT ${coupon.discountValue} off`}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Expires {new Date(coupon.expiresAt).toLocaleString()} · {coupon.usageCount}
                      {coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''} redeemed (
                      {coupon.reservedCount || 0} pending) · {coupon.perUserLimit}/learner
                    </p>
                  </div>

                  {coupon.isActive && (
                    <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-end gap-2">
                      {confirmDeactivateId === coupon._id ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === coupon._id}
                            onClick={() => handleDeactivate(coupon)}
                            className="px-3 py-1.5 rounded bg-error text-white font-label text-label-sm"
                          >
                            Confirm Deactivate
                          </button>
                          <button
                            type="button"
                            disabled={busyId === coupon._id}
                            onClick={() => setConfirmDeactivateId('')}
                            className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeactivateId(coupon._id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-error/40 text-error font-label text-label-sm hover:bg-light-error-container/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Deactivate</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}
