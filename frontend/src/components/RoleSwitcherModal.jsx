import { useEffect } from 'react';
import {
  ArrowRight,
  Award,
  Briefcase,
  FileUser,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';

export function RoleSwitcherModal({
  isOpen,
  authUser,
  devPersonas,
  devAuthError,
  signingIn,
  onClose,
  onSelectPersona,
  onSignOut,
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-midnight-navy/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
              Local Dev Authentication
            </span>
            <h2
              id="role-modal-title"
              className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
            >
              Sign in with a verified dev persona
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Calls <code className="font-mono text-xs">/api/auth/dev-login</code> to issue a real JWT. Role and post ownership are enforced on the server.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {devAuthError && (
          <div
            role="alert"
            className="rounded border border-error/50 bg-light-error-container text-light-on-error-container px-3.5 py-2.5 text-body-sm"
          >
            {devAuthError}
          </div>
        )}

        {devPersonas.length === 0 ? (
          <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-4 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-coral-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-body-sm text-light-on-surface-variant">
              <p className="font-title text-title-md text-light-on-surface">
                Local dev sign-in is unavailable
              </p>
              <p className="mt-1">
                Ensure the backend is running in local development with{' '}
                <code className="font-mono text-xs">ENABLE_DEV_AUTH=true</code>. Access is never granted from frontend state.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {devPersonas.map((persona) => {
              const isSelected = authUser?.id === persona.id;
              const Icon =
                persona.role === 'recruiter'
                  ? Briefcase
                  : persona.role === 'instructor'
                  ? Award
                  : persona.role === 'admin'
                  ? ShieldCheck
                  : FileUser;

              return (
                <button
                  key={persona.id}
                  type="button"
                  disabled={signingIn}
                  onClick={() => onSelectPersona(persona.id)}
                  className={`text-left p-4 rounded-md border transition-colors duration-state-change flex items-center justify-between gap-3 hover:border-coral-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-teal disabled:opacity-60 ${
                    isSelected
                      ? 'bg-light-secondary-container/40 dark:bg-dark-secondary-container/40 border-light-secondary dark:border-dark-primary'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-high/50 border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container shrink-0">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {persona.name}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {persona.company ? `${persona.company} • ` : ''}
                        Role: <span className="uppercase font-label">{persona.role}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isSelected && (
                      <span className="px-2 py-0.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-sm">
                        Active
                      </span>
                    )}
                    <ArrowRight className="w-4 h-4 text-coral-accent dark:text-dark-primary" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          {authUser ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
