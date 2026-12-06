import { LogOut, ShieldAlert } from 'lucide-react';

export function LocalDevAuthBar({
  devPersonas = [],
  authUser = null,
  onSelectPersona,
  onSignOut,
  description = 'Switch personas via /api/auth/dev-login to test role permissions and course workflows.',
}) {
  if (!devPersonas.length) return null;

  return (
    <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-label text-label-md uppercase tracking-wide text-coral-accent dark:text-dark-primary">
            Local Dev Auth (Disabled in Production)
          </p>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {devPersonas.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPersona(p.id)}
              className={`rounded border px-3 py-1.5 font-label text-label-md transition-colors duration-state-change ${
                authUser?.id === p.id
                  ? 'border-light-secondary bg-light-secondary text-light-on-secondary'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60'
              }`}
            >
              {p.name}
            </button>
          ))}
          {authUser && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-label text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function RoleGateNotice({
  auth,
  requiredRole,
  title,
  signInPrompt,
  wrongRoleMessage,
  action = null,
}) {
  if (!auth?.token || !auth?.user) {
    return (
      <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
        <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
          {title}
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
          {signInPrompt}
        </p>
        {action}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="rounded-md border border-error/50 bg-light-error-container p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-light-on-error-container"
    >
      <div className="flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <h2 className="font-title text-title-md capitalize">{requiredRole} Role Required</h2>
          <p className="font-body text-body-sm mt-1">
            You are signed in as <strong className="uppercase">{auth.user.role}</strong>.{' '}
            {wrongRoleMessage}
          </p>
        </div>
      </div>
      {action}
    </div>
  );
}
