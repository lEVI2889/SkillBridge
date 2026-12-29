import { useCallback, useEffect, useRef, useState } from 'react';
import { Briefcase, FileText, LogOut, Mail, MessageSquare, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import CVUpload from '../components/cv/CVUpload';
import CVList from '../components/cv/CVList';
import CVDetail from '../components/cv/CVDetail';
import CVAnalysisPanel from '../components/cv/CVAnalysisPanel';
import CVTailorPanel from '../components/cv/CVTailorPanel';
import CandidateInvitesPanel from '../components/cv/CandidateInvitesPanel';
import MockInterviewPanel from '../components/cv/MockInterviewPanel';

export default function CVManagerPage({
  auth,
  devPersonas,
  onSelectPersona,
  onSignOut,
}) {
  const [activeTab, setActiveTab] = useState('manage');
  const [cvs, setCvs] = useState([]);
  const [selectedCV, setSelectedCV] = useState(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [banner, setBanner] = useState(null);

  const sessionEpochRef = useRef(0);
  const sessionKeyRef = useRef('');
  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);

  const sessionKey = `${auth.token}:${auth.user?.id || ''}`;
  sessionKeyRef.current = sessionKey;

  const abortInFlightCVRequests = useCallback(() => {
    if (listAbortRef.current) {
      listAbortRef.current.abort();
      listAbortRef.current = null;
    }
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
      detailAbortRef.current = null;
    }
  }, []);

  const notify = useCallback((type, text) => {
    setBanner({ type, text });
  }, []);

  const fetchCVDetail = useCallback(async (id, expectedEpoch = sessionEpochRef.current) => {
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
      detailAbortRef.current = null;
    }
    if (!id) {
      if (sessionEpochRef.current === expectedEpoch) {
        setSelectedCV(null);
        setLoadingDetail(false);
      }
      return;
    }

    const controller = new AbortController();
    detailAbortRef.current = controller;
    setLoadingDetail(true);

    try {
      const res = await api.getCV(id, { signal: controller.signal });
      if (controller.signal.aborted || sessionEpochRef.current !== expectedEpoch) {
        return;
      }
      setSelectedCV(res.data || null);
    } catch (err) {
      if (err?.name === 'AbortError' || sessionEpochRef.current !== expectedEpoch) {
        return;
      }
      setSelectedCV(null);
    } finally {
      if (detailAbortRef.current === controller) {
        detailAbortRef.current = null;
      }
      if (sessionEpochRef.current === expectedEpoch) {
        setLoadingDetail(false);
      }
    }
  }, []);

  const fetchCVs = useCallback(
    async (preferredId = null, expectedEpoch = sessionEpochRef.current) => {
      if (listAbortRef.current) {
        listAbortRef.current.abort();
        listAbortRef.current = null;
      }

      if (!auth.token || auth.user?.role !== 'learner') {
        if (sessionEpochRef.current === expectedEpoch) {
          setCvs([]);
          setSelectedCV(null);
          setLoadingList(false);
        }
        return;
      }

      const controller = new AbortController();
      listAbortRef.current = controller;
      setLoadingList(true);

      try {
        const res = await api.listCVs({ signal: controller.signal });
        if (controller.signal.aborted || sessionEpochRef.current !== expectedEpoch) {
          return;
        }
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

        await fetchCVDetail(targetId, expectedEpoch);
      } catch (err) {
        if (err?.name === 'AbortError' || sessionEpochRef.current !== expectedEpoch) {
          return;
        }
        setCvs([]);
        setSelectedCV(null);
        setBanner({ type: 'error', text: err.message || 'Unable to load CVs.' });
      } finally {
        if (listAbortRef.current === controller) {
          listAbortRef.current = null;
        }
        if (sessionEpochRef.current === expectedEpoch) {
          setLoadingList(false);
        }
      }
    },
    [auth.token, auth.user?.role, fetchCVDetail]
  );

  // Immediately cancel in-flight requests and clear CV state whenever auth session/persona changes
  useEffect(() => {
    sessionEpochRef.current += 1;
    const currentEpoch = sessionEpochRef.current;

    abortInFlightCVRequests();
    setCvs([]);
    setSelectedCV(null);
    setLoadingList(false);
    setLoadingDetail(false);
    setBanner(null);

    if (auth.token && auth.user?.role === 'learner') {
      fetchCVs(null, currentEpoch);
    }

    return () => {
      sessionEpochRef.current += 1;
      abortInFlightCVRequests();
    };
  }, [auth.token, auth.user?.id, auth.user?.role, abortInFlightCVRequests, fetchCVs]);

  async function handleDevSignIn(personaId) {
    sessionEpochRef.current += 1;
    abortInFlightCVRequests();
    setCvs([]);
    setSelectedCV(null);
    try {
      const user = await onSelectPersona(personaId);
      setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
    } catch (err) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  function handleSignOutClick() {
    sessionEpochRef.current += 1;
    abortInFlightCVRequests();
    onSignOut();
    setCvs([]);
    setSelectedCV(null);
    setLoadingList(false);
    setLoadingDetail(false);
    setBanner({ type: 'info', text: 'Signed out. Previous CV state cleared.' });
  }

  function handleCVUpdated(updatedCV, expectedSessionKey = sessionKey) {
    if (!updatedCV || sessionKeyRef.current !== expectedSessionKey) return;
    setSelectedCV(updatedCV);
    setCvs((prev) =>
      prev.map((item) => (item._id === updatedCV._id ? { ...item, ...updatedCV } : item))
    );
  }

  function handleGuardedRefresh(preferredId, expectedSessionKey = sessionKey) {
    if (sessionKeyRef.current !== expectedSessionKey) return;
    return fetchCVs(preferredId, sessionEpochRef.current);
  }

  function handleGuardedSelectCV(id, expectedSessionKey = sessionKey) {
    if (sessionKeyRef.current !== expectedSessionKey) return;
    return fetchCVDetail(id, sessionEpochRef.current);
  }

  function handleGuardedNotify(type, text, expectedSessionKey = sessionKey) {
    if (sessionKeyRef.current !== expectedSessionKey) return;
    notify(type, text);
  }

  async function handleSetActiveFromDetail(id) {
    const capturedEpoch = sessionEpochRef.current;
    try {
      const res = await api.setActiveCV(id);
      if (sessionEpochRef.current !== capturedEpoch) return;
      notify('success', res.message || 'Active CV updated.');
      await fetchCVs(id, capturedEpoch);
    } catch (err) {
      if (sessionEpochRef.current !== capturedEpoch) return;
      notify('error', err.message || 'Failed to set active CV.');
    }
  }

  const activeCV = cvs.find((c) => c.isActive);

  return (
    <main
      id="top"
      className="max-w-[1440px] w-full mx-auto px-4 md:px-6 lg:px-8 py-6 md:py-10 flex flex-col gap-6 md:gap-8"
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
          <p className="font-body text-base text-light-on-surface-variant dark:text-dark-on-surface-variant">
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
        <div key={sessionKey} className="flex flex-col gap-6">
          {/* Module 1 / Module 2 Workspace Tabs */}
          <div
            role="tablist"
            aria-label="CV workspace sections"
            className="flex flex-wrap items-center gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manage'}
              onClick={() => setActiveTab('manage')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg transition-colors ${
                activeTab === 'manage'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>CV &amp; Skills (Module 1)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'analyze'}
              onClick={() => setActiveTab('analyze')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg transition-colors ${
                activeTab === 'analyze'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>AI CV Analyzer (Module 2)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tailor'}
              onClick={() => setActiveTab('tailor')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg transition-colors ${
                activeTab === 'tailor'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              <span>Tailor &amp; Cover Letter (M3)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'invites'}
              onClick={() => setActiveTab('invites')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg transition-colors ${
                activeTab === 'invites'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              <span>Interview Invites (M3)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'interview'}
              onClick={() => setActiveTab('interview')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded font-label text-label-lg transition-colors ${
                activeTab === 'interview'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
              <span>AI Mock Interview (M3)</span>
            </button>
          </div>

          {activeTab === 'manage' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section className="lg:col-span-7 flex flex-col gap-6" aria-label="CV upload and versions">
                <CVUpload onUploadSuccess={(created) => handleGuardedRefresh(created?._id, sessionKey)} />
                <CVList
                  cvs={cvs}
                  selectedId={selectedCV?._id}
                  loading={loadingList}
                  onSelectCV={(id) => handleGuardedSelectCV(id, sessionKey)}
                  onRefresh={(preferredId) => handleGuardedRefresh(preferredId, sessionKey)}
                  onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
                />
              </section>

              <div className="lg:col-span-5">
                <CVDetail
                  cv={selectedCV}
                  loading={loadingDetail}
                  sessionKey={sessionKey}
                  onCVUpdated={handleCVUpdated}
                  onSetActive={handleSetActiveFromDetail}
                  onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
                />
              </div>
            </div>
          ) : activeTab === 'analyze' ? (
            <CVAnalysisPanel
              activeCV={activeCV}
              sessionKey={sessionKey}
              onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
            />
          ) : activeTab === 'tailor' ? (
            <CVTailorPanel
              activeCV={activeCV}
              sessionKey={sessionKey}
              onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
            />
          ) : activeTab === 'interview' ? (
            <MockInterviewPanel
              activeCV={activeCV}
              sessionKey={sessionKey}
              onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
            />
          ) : (
            <CandidateInvitesPanel
              sessionKey={sessionKey}
              onNotify={(type, text) => handleGuardedNotify(type, text, sessionKey)}
            />
          )}
        </div>
      )}
    </main>
  );
}
