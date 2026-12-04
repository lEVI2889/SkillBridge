import { useCallback, useEffect, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import CVUpload from '../components/cv/CVUpload';
import CVList from '../components/cv/CVList';
import CVDetail from '../components/cv/CVDetail';

export default function CVManagerPage({
  auth,
  devPersonas,
  onSelectPersona,
  onSignOut,
}) {
  const [cvs, setCvs] = useState([]);
  const [selectedCV, setSelectedCV] = useState(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [banner, setBanner] = useState(null);

  const notify = useCallback((type, text) => {
    setBanner({ type, text });
  }, []);

  const fetchCVDetail = useCallback(async (id) => {
    if (!id) {
      setSelectedCV(null);
      return;
    }
    setLoadingDetail(true);
    try {
      const res = await api.getCV(id);
      setSelectedCV(res.data || null);
    } catch {
      setSelectedCV(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const fetchCVs = useCallback(
    async (preferredId = null) => {
      if (!auth.token || auth.user?.role !== 'learner') {
        setCvs([]);
        setSelectedCV(null);
        return;
      }
      setLoadingList(true);
      try {
        const res = await api.listCVs();
        const list = res.data || [];
        setCvs(list);

        if (list.length === 0) {
          setSelectedCV(null);
          return;
        }

        const targetId =
          preferredId ||
          list.find((c) => c.isActive)?._id ||
          list[0]._id;

        await fetchCVDetail(targetId);
      } catch (err) {
        setCvs([]);
        setSelectedCV(null);
        setBanner({ type: 'error', text: err.message || 'Unable to load CVs.' });
      } finally {
        setLoadingList(false);
      }
    },
    [auth.token, auth.user?.role, fetchCVDetail]
  );

  // Clear previous learner's CV state immediately whenever auth session/persona changes
  useEffect(() => {
    setCvs([]);
    setSelectedCV(null);
    setBanner(null);
    if (auth.token && auth.user?.role === 'learner') {
      fetchCVs();
    }
  }, [auth.token, auth.user?.id, auth.user?.role, fetchCVs]);

  async function handleDevSignIn(personaId) {
    try {
      const user = await onSelectPersona(personaId);
      setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  function handleSignOutClick() {
    onSignOut();
    setCvs([]);
    setSelectedCV(null);
    setBanner({ type: 'info', text: 'Signed out. Previous CV state cleared.' });
  }

  function handleCVUpdated(updatedCV) {
    if (!updatedCV) return;
    setSelectedCV(updatedCV);
    setCvs((prev) =>
      prev.map((item) => (item._id === updatedCV._id ? { ...item, ...updatedCV } : item))
    );
  }

  async function handleSetActiveFromDetail(id) {
    try {
      const res = await api.setActiveCV(id);
      notify('success', res.message || 'Active CV updated.');
      await fetchCVs(id);
    } catch (err) {
      notify('error', err.message || 'Failed to set active CV.');
    }
  }

  const activeCV = cvs.find((c) => c.isActive);

  return (
    <main
      id="top"
      className="max-w-[1200px] mx-auto px-4 md:px-6 py-6 md:py-10 flex flex-col gap-6 md:gap-8"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase text-coral-accent dark:text-dark-primary">
            Learner Workspace
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            CV Management
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Upload PDF or DOCX resumes, extract text, manage versions, set your active CV, and tag skills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          {auth.user && (
            <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2.5">
              <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                {auth.user.name}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                {auth.user.role}
              </span>
            </div>
          )}
          <div className="px-4 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-3">
            <span className="font-body text-body-sm text-light-on-surface-variant">
              Active Skills
            </span>
            <span className="font-mono text-title-md tabular-nums text-coral-accent dark:text-dark-primary">
              {activeCV?.skills?.length || 0}
            </span>
          </div>
        </div>
      </div>

      {/* Local Dev Auth Bar */}
      {devPersonas.length > 0 && (
        <section className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-label text-label-md uppercase tracking-wide text-coral-accent dark:text-dark-primary">
                Local Dev Auth (Disabled in Production)
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Switch personas via <code className="font-mono text-xs">/api/auth/dev-login</code> to test learner isolation and role protection.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {devPersonas.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleDevSignIn(p.id)}
                  className={`rounded border px-3 py-1.5 font-label text-label-md transition-colors duration-state-change ${
                    auth.user?.id === p.id
                      ? 'border-light-secondary bg-light-secondary text-light-on-secondary'
                      : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-coral-accent/60'
                  }`}
                >
                  {p.name}
                </button>
              ))}
              {auth.user && (
                <button
                  type="button"
                  onClick={handleSignOutClick}
                  className="inline-flex items-center gap-1.5 rounded border border-light-outline-variant px-3 py-1.5 font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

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
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-label text-label-md opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {!auth.token ? (
        <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-2">
          <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
            Sign in as a learner to manage your CVs
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
            Use the Local Dev Auth buttons above (or the navbar switcher) to sign in as a learner persona.
          </p>
        </div>
      ) : auth.user?.role !== 'learner' ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container p-6 flex items-start gap-3 text-light-on-error-container"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="font-title text-title-md">Learner Role Required</h2>
            <p className="font-body text-body-sm mt-1">
              You are signed in as <strong className="uppercase">{auth.user?.role}</strong>. Switch to a learner persona to upload and manage CVs.
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 flex flex-col gap-6" aria-label="CV upload and versions">
            <CVUpload onUploadSuccess={(created) => fetchCVs(created?._id)} />
            <CVList
              cvs={cvs}
              selectedId={selectedCV?._id}
              loading={loadingList}
              onSelectCV={(id) => fetchCVDetail(id)}
              onRefresh={fetchCVs}
              onNotify={notify}
            />
          </section>

          <div className="lg:col-span-5">
            <CVDetail
              cv={selectedCV}
              loading={loadingDetail}
              onCVUpdated={handleCVUpdated}
              onSetActive={handleSetActiveFromDetail}
              onNotify={notify}
            />
          </div>
        </div>
      )}
    </main>
  );
}
