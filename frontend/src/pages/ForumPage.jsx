import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUp,
  Award,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  Flag,
  Info,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { ThreadCard, formatRelativeTime, getCategoryLabel } from '../components/forum/ThreadCard';
import { ReplyCard } from '../components/forum/ReplyCard';
import { ThreadFormModal } from '../components/forum/ThreadFormModal';
import { ReportModal } from '../components/reviews/ReportModal';
import {
  getCourseCatalogStatus,
  getForumCourseDisplay,
} from '../utils/forumCourseHelpers';

const CATEGORY_TABS = [
  { key: 'all', label: 'All Topics' },
  { key: 'general', label: 'General' },
  { key: 'skill', label: 'Skill Q&A' },
  { key: 'course', label: 'Course Q&A' },
];

export default function ForumPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
  onOpenRoleModal,
}) {
  const { threadId: routeThreadId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [meta, setMeta] = useState({
    skills: [],
    courses: [],
    coursesAreDemo: false,
    devResetEnabled: false,
  });
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState('');
  const [threads, setThreads] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [threadsError, setThreadsError] = useState('');

  const [selectedThreadId, setSelectedThreadId] = useState(routeThreadId || '');
  const [mobileShowDetail, setMobileShowDetail] = useState(Boolean(routeThreadId));
  const [detailThread, setDetailThread] = useState(null);
  const [replies, setReplies] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [courseId, setCourseId] = useState(searchParams.get('courseId') || '');
  const [skillId, setSkillId] = useState(searchParams.get('skillId') || '');
  const [tagFilter, setTagFilter] = useState(searchParams.get('tag') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '');
  const [appliedSearch, setAppliedSearch] = useState(searchParams.get('search') || '');

  const [modalMode, setModalMode] = useState('create');
  const [isThreadModalOpen, setIsThreadModalOpen] = useState(false);
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const [replyDraft, setReplyDraft] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [banner, setBanner] = useState(null);

  const sessionEpochRef = useRef(0);
  const listAbortRef = useRef(null);
  const detailAbortRef = useRef(null);

  const authKey = `${auth.token || ''}:${auth.user?.id || ''}`;

  // Debounce search input slightly so typing stays responsive
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Keep route param synced when navigating via /forum/:threadId
  useEffect(() => {
    if (routeThreadId) {
      setSelectedThreadId(routeThreadId);
      setMobileShowDetail(true);
    }
  }, [routeThreadId]);

  // Sync active filters to query string without clobbering user navigation
  useEffect(() => {
    const next = new URLSearchParams();
    if (category && category !== 'all') next.set('category', category);
    if (category === 'course' && courseId) next.set('courseId', courseId);
    if (category === 'skill' && skillId) next.set('skillId', skillId);
    if (tagFilter) next.set('tag', tagFilter);
    if (sort && sort !== 'newest') next.set('sort', sort);
    if (appliedSearch) next.set('search', appliedSearch);

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [category, courseId, skillId, tagFilter, sort, appliedSearch, searchParams, setSearchParams]);

  // Clear stale state & abort in-flight requests whenever session changes
  useEffect(() => {
    sessionEpochRef.current += 1;
    listAbortRef.current?.abort();
    detailAbortRef.current?.abort();
    setConfirmDeleteThread(false);
  }, [authKey]);

  const loadMeta = useCallback(() => {
    const controller = new AbortController();
    setMetaLoading(true);
    setMetaError('');
    api
      .getDiscussionMeta({ signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setMeta({
          skills: Array.isArray(res.skills) ? res.skills : [],
          courses: Array.isArray(res.courses) ? res.courses : [],
          coursesAreDemo: Boolean(res.coursesAreDemo ?? false),
          devResetEnabled: Boolean(res.devResetEnabled),
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setMetaError(err.message || 'Could not load course & skill metadata.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMetaLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => loadMeta(), [loadMeta]);

  const loadThreads = useCallback(async () => {
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    const epoch = sessionEpochRef.current;

    setLoadingThreads(true);
    setThreadsError('');
    try {
      const res = await api.listThreads(
        {
          category: category === 'all' ? '' : category,
          courseId: category === 'course' ? courseId : '',
          skillId: category === 'skill' ? skillId : '',
          tag: tagFilter,
          sort,
          search: appliedSearch,
        },
        { signal: controller.signal, token: auth.token }
      );
      if (epoch !== sessionEpochRef.current) return;
      const list = Array.isArray(res.threads) ? res.threads : [];
      setThreads(list);

      if (!routeThreadId) {
        setSelectedThreadId((prev) => {
          if (prev && list.some((t) => t._id === prev)) return prev;
          return list[0]?._id || '';
        });
      }
    } catch (err) {
      if (err.name === 'AbortError' || epoch !== sessionEpochRef.current) return;
      setThreadsError(err.message || 'Could not load discussion threads.');
    } finally {
      if (epoch === sessionEpochRef.current) {
        setLoadingThreads(false);
      }
    }
  }, [category, courseId, skillId, tagFilter, sort, appliedSearch, auth.token, routeThreadId]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  const loadDetail = useCallback(
    async (id) => {
      detailAbortRef.current?.abort();
      if (!id) {
        setDetailThread(null);
        setReplies([]);
        setDetailError('');
        return;
      }

      const controller = new AbortController();
      detailAbortRef.current = controller;
      const epoch = sessionEpochRef.current;

      setLoadingDetail(true);
      setDetailError('');
      try {
        const res = await api.getThreadDetail(id, {
          signal: controller.signal,
          token: auth.token,
        });
        if (epoch !== sessionEpochRef.current) return;
        setDetailThread(res.thread || null);
        setReplies(Array.isArray(res.replies) ? res.replies : []);
      } catch (err) {
        if (err.name === 'AbortError' || epoch !== sessionEpochRef.current) return;
        setDetailThread(null);
        setReplies([]);
        setDetailError(err.message || 'Could not load thread detail.');
      } finally {
        if (epoch === sessionEpochRef.current) {
          setLoadingDetail(false);
        }
      }
    },
    [auth.token]
  );

  useEffect(() => {
    loadDetail(selectedThreadId);
  }, [selectedThreadId, loadDetail]);

  const popularSkills = useMemo(() => meta.skills.slice(0, 12), [meta.skills]);

  function requireSignedIn(actionLabel) {
    if (auth.token && auth.user) return true;
    setBanner({
      type: 'error',
      text: `Please sign in using Local Dev Auth above to ${actionLabel}.`,
    });
    if (onOpenRoleModal) onOpenRoleModal();
    return false;
  }

  function handleSelectThread(id) {
    setSelectedThreadId(id);
    setMobileShowDetail(true);
    setConfirmDeleteThread(false);
    if (routeThreadId && routeThreadId !== id) {
      navigate(`/forum/${id}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
    }
  }

  function handleCategoryChange(nextCategory) {
    setCategory(nextCategory);
    if (nextCategory !== 'course') setCourseId('');
    if (nextCategory !== 'skill') setSkillId('');
  }

  function handleOpenCreateModal() {
    if (!requireSignedIn('start a new discussion thread')) return;
    setModalMode('create');
    setModalError('');
    setIsThreadModalOpen(true);
  }

  function handleOpenEditModal() {
    if (!detailThread) return;
    setModalMode('edit');
    setModalError('');
    setIsThreadModalOpen(true);
  }

  async function handleSubmitThreadModal(payload) {
    setModalSubmitting(true);
    setModalError('');
    try {
      if (modalMode === 'edit' && detailThread) {
        await api.updateThread(detailThread._id, payload, { token: auth.token });
        setIsThreadModalOpen(false);
        setBanner({ type: 'success', text: 'Thread updated.' });
        await Promise.all([loadThreads(), loadDetail(detailThread._id)]);
      } else {
        const res = await api.createThread(payload, { token: auth.token });
        const createdId = res.thread?._id;
        setIsThreadModalOpen(false);
        setBanner({ type: 'success', text: 'New thread published.' });
        if (createdId) {
          setSelectedThreadId(createdId);
          setMobileShowDetail(true);
        }
        await loadThreads();
        if (createdId) await loadDetail(createdId);
      }
    } catch (err) {
      setModalError(err.message || 'Could not save thread.');
    } finally {
      setModalSubmitting(false);
    }
  }

  async function handleDeleteThread() {
    if (!detailThread || !requireSignedIn('delete your thread')) return;
    setActionBusy(true);
    try {
      await api.deleteThread(detailThread._id, { token: auth.token });
      setConfirmDeleteThread(false);
      setBanner({ type: 'success', text: 'Thread deleted.' });
      setDetailThread(null);
      setReplies([]);
      setSelectedThreadId('');
      setMobileShowDetail(false);
      if (routeThreadId) {
        navigate('/forum');
      }
      await loadThreads();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete thread.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleVote(targetType, targetId) {
    if (!requireSignedIn('vote on discussions')) return;
    setActionBusy(true);
    try {
      await api.toggleDiscussionVote(targetType, targetId, { token: auth.token });
      await Promise.all([
        loadThreads(),
        selectedThreadId ? loadDetail(selectedThreadId) : Promise.resolve(),
      ]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update vote.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handlePostReply(e) {
    e.preventDefault();
    if (!detailThread || !requireSignedIn('post a reply')) return;
    const trimmed = replyDraft.trim();
    if (trimmed.length < 2) {
      setBanner({ type: 'error', text: 'Reply must be at least 2 characters.' });
      return;
    }
    setActionBusy(true);
    try {
      await api.createReply(detailThread._id, trimmed, { token: auth.token });
      setReplyDraft('');
      setBanner({ type: 'success', text: 'Reply posted.' });
      await Promise.all([loadThreads(), loadDetail(detailThread._id)]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to post reply.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveReplyEdit(replyId, body) {
    if (!requireSignedIn('edit your reply')) return;
    setActionBusy(true);
    try {
      await api.updateReply(replyId, body, { token: auth.token });
      setBanner({ type: 'success', text: 'Reply updated.' });
      await loadDetail(selectedThreadId);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update reply.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteReply(replyId) {
    if (!requireSignedIn('delete your reply')) return;
    setActionBusy(true);
    try {
      await api.deleteReply(replyId, { token: auth.token });
      setBanner({ type: 'success', text: 'Reply deleted.' });
      await Promise.all([loadThreads(), loadDetail(selectedThreadId)]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to delete reply.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleAcceptAnswer(replyId) {
    if (!detailThread || !requireSignedIn('mark an accepted answer')) return;
    setActionBusy(true);
    try {
      const res = await api.toggleAcceptedAnswer(detailThread._id, replyId, { token: auth.token });
      setBanner({
        type: 'success',
        text: res.acceptedReplyId ? 'Marked as accepted answer.' : 'Accepted answer cleared.',
      });
      await Promise.all([loadThreads(), loadDetail(detailThread._id)]);
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to update accepted answer.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResetDemo() {
    if (!requireSignedIn('reset demo forum data')) return;
    setActionBusy(true);
    try {
      await api.resetDiscussionDemo({ token: auth.token });
      setBanner({ type: 'success', text: 'Forum demo threads reset to initial state.' });
      if (routeThreadId) navigate('/forum');
      await loadThreads();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Failed to reset demo data.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDevSignIn(personaId) {
    try {
      const user = await onSelectPersona(personaId);
      if (user) {
        setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
      }
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Sign-in failed.' });
    }
  }

  const isThreadAuthor = Boolean(auth.user?.id && detailThread && auth.user.id === detailThread.authorId);

  return (
    <main className="max-w-[1200px] mx-auto px-4 md:px-6 py-8 flex flex-col gap-6">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant dark:border-dark-outline-variant pb-5">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-md uppercase tracking-wider text-coral-accent dark:text-dark-primary">
            SkillBridge · Module 1
          </span>
          <h1 className="font-headline text-headline-md md:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Discussion Forum
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Ask skill-specific career questions, discuss courses with peers, and read verified instructor answers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {auth.user && (
            <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2">
              <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                {auth.user.name}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm uppercase">
                {auth.user.role}
              </span>
            </div>
          )}

          <div className="px-3.5 py-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-2.5">
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Threads
            </span>
            <span className="font-mono text-title-md tabular-nums text-coral-accent dark:text-dark-primary">
              {threads.length}
            </span>
          </div>

          {meta.devResetEnabled && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Demo</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Thread</span>
          </button>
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
                Switch personas via <code className="font-mono text-xs">/api/auth/dev-login</code> to test author permissions, instructor badges, and voting.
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
                  onClick={() => {
                    onSignOut();
                    setBanner({ type: 'success', text: 'Signed out.' });
                  }}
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

      {metaError ? (
        <div
          role="alert"
          className="rounded-md border border-error/50 bg-light-error-container px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-light-on-error-container"
        >
          <div className="flex items-center gap-2 text-body-sm">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Failed to load Forum course &amp; skill catalog: {metaError}</span>
          </div>
          <button
            type="button"
            onClick={loadMeta}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Catalog</span>
          </button>
        </div>
      ) : (
        meta.coursesAreDemo && (
          <div className="flex items-start gap-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-4 py-3 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <Info className="w-4 h-4 text-electric-teal shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Course tags and course filters marked <strong className="text-light-on-surface dark:text-dark-on-surface">Demo</strong> use placeholder course metadata.
            </span>
          </div>
        )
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

      {/* Filter & Search Toolbar */}
      <section
        aria-label="Filter discussions"
        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 flex flex-col gap-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Forum categories">
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChange(tab.key)}
                  className={
                    active
                      ? 'px-3.5 py-1.5 rounded-full bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md'
                      : 'px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md hover:border-coral-accent/60'
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {category === 'course' &&
              (getCourseCatalogStatus({
                loading: metaLoading,
                error: metaError,
                courses: meta.courses,
              }) === 'ready' ? (
                <select
                  aria-label="Filter by course"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  <option value="">All Courses</option>
                  {meta.courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              ) : !metaLoading && !metaError ? (
                <span className="px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-body text-body-sm text-light-on-surface-variant">
                  No published courses yet
                </span>
              ) : null)}

            {category === 'skill' && meta.skills.length > 0 && (
              <select
                aria-label="Filter by primary skill"
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
              >
                <option value="">All Skills</option>
                {meta.skills.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-4 h-4 text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="forum-search"
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search threads..."
                aria-label="Search discussion threads"
                className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high pl-9 pr-3 py-1.5 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
              />
            </div>

            <select
              aria-label="Sort threads"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="newest">Newest</option>
              <option value="upvotes">Most Upvoted</option>
              <option value="unanswered">Unanswered</option>
            </select>
          </div>
        </div>

        {popularSkills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
              Skill Tags:
            </span>
            {popularSkills.map((skill) => {
              const active = tagFilter === skill._id;
              return (
                <button
                  key={skill._id}
                  type="button"
                  onClick={() => setTagFilter((prev) => (prev === skill._id ? '' : skill._id))}
                  className={`px-2.5 py-0.5 rounded-full font-label text-[11px] transition-colors ${
                    active
                      ? 'bg-coral-accent text-white'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60'
                  }`}
                >
                  #{skill.name}
                </button>
              );
            })}
            {(tagFilter || category !== 'all' || appliedSearch) && (
              <button
                type="button"
                onClick={() => {
                  setCategory('all');
                  setCourseId('');
                  setSkillId('');
                  setTagFilter('');
                  setSearchInput('');
                  setAppliedSearch('');
                }}
                className="ml-auto font-label text-label-sm text-coral-accent hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Split Thread Feed + Detail Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Thread Feed */}
        <section
          aria-label="Discussion thread feed"
          className={`lg:col-span-7 flex flex-col gap-3 ${
            mobileShowDetail && selectedThreadId ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {loadingThreads ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center font-body text-body-md text-light-on-surface-variant">
              Loading discussion threads...
            </div>
          ) : threadsError ? (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container p-5 flex items-center justify-between gap-4 text-light-on-error-container"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="font-body text-body-sm">{threadsError}</span>
              </div>
              <button
                type="button"
                onClick={loadThreads}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : threads.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-8 text-center flex flex-col items-center gap-3">
              <MessageSquare
                className="w-8 h-8 text-light-on-surface-variant opacity-70"
                aria-hidden="true"
              />
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                No discussions match your filters
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                Try clearing filters or start a new thread to ask peers and instructors.
              </p>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md"
              >
                Start a Thread
              </button>
            </div>
          ) : (
            threads.map((thread) => (
              <ThreadCard
                key={thread._id}
                thread={thread}
                isSelected={selectedThreadId === thread._id}
                voting={actionBusy}
                onSelect={handleSelectThread}
                onToggleVote={(id) => handleToggleVote('thread', id)}
              />
            ))
          )}
        </section>

        {/* Right: Thread Detail & Replies */}
        <section
          aria-label="Selected thread detail"
          className={`lg:col-span-5 lg:sticky lg:top-24 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col gap-4 ${
            mobileShowDetail && selectedThreadId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {mobileShowDetail && (
            <button
              type="button"
              onClick={() => setMobileShowDetail(false)}
              className="lg:hidden inline-flex items-center gap-1 self-start font-label text-label-md text-coral-accent"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to Threads</span>
            </button>
          )}

          {!selectedThreadId ? (
            <div className="py-10 text-center flex flex-col items-center gap-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <MessageSquare className="w-7 h-7 opacity-60" aria-hidden="true" />
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Select a thread to read replies
              </p>
              <p className="font-body text-body-sm max-w-xs">
                Choose any topic from the feed to view the full discussion, instructor highlights, and accepted solutions.
              </p>
            </div>
          ) : loadingDetail ? (
            <div className="py-10 text-center font-body text-body-md text-light-on-surface-variant">
              Loading thread details...
            </div>
          ) : detailError ? (
            <div
              role="alert"
              className="rounded border border-error/50 bg-light-error-container text-light-on-error-container p-4 flex flex-col gap-3"
            >
              <p className="font-body text-body-sm">{detailError}</p>
              <button
                type="button"
                onClick={() => loadDetail(selectedThreadId)}
                className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : detailThread ? (
            <>
              <header className="flex flex-col gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-label text-label-sm">
                      {getCategoryLabel(detailThread)}
                    </span>
                    {detailThread.course &&
                      (() => {
                        const display = getForumCourseDisplay(detailThread.course);
                        if (!display) return null;
                        return display.isLinkable ? (
                          <Link
                            to={display.to}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high font-label text-[11px] text-coral-accent dark:text-dark-primary hover:underline"
                          >
                            <span>{display.label}</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </Link>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-warning/15 font-label text-[11px] text-warning dark:text-amber-300">
                            {display.label}
                          </span>
                        );
                      })()}
                    {detailThread.skill && (
                      <span className="px-2 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container font-label text-label-sm">
                        {detailThread.skill.name}
                      </span>
                    )}
                    {detailThread.acceptedReplyId && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-teal/15 text-electric-teal font-label text-label-sm">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Solved</span>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleToggleVote('thread', detailThread._id)}
                    aria-pressed={Boolean(detailThread.hasUpvoted)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border font-mono text-label-md tabular-nums ${
                      detailThread.hasUpvoted
                        ? 'border-coral-accent bg-coral-accent/15 text-coral-accent'
                        : 'border-light-outline-variant text-light-on-surface-variant hover:border-coral-accent/60'
                    }`}
                  >
                    <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{detailThread.upvoteCount ?? 0}</span>
                  </button>
                </div>

                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-snug">
                  {detailThread.title}
                </h2>

                <div className="flex flex-wrap items-center gap-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="font-medium text-light-on-surface dark:text-dark-on-surface">
                    {detailThread.author?.name || 'SkillBridge Member'}
                  </span>
                  {detailThread.author?.isInstructor && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-electric-teal/15 text-electric-teal font-label text-[11px] uppercase tracking-wide">
                      <Award className="w-3 h-3" aria-hidden="true" />
                      <span>Instructor</span>
                    </span>
                  )}
                  <span>· {formatRelativeTime(detailThread.createdAt)}</span>
                  {detailThread.isEdited && <span className="italic">(edited)</span>}
                </div>

                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
                  {detailThread.body}
                </p>

                {Array.isArray(detailThread.skillTagDetails) &&
                  detailThread.skillTagDetails.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {detailThread.skillTagDetails.map((tag) => (
                        <span
                          key={tag._id}
                          className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        >
                          #{tag.name}
                        </span>
                      ))}
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {isThreadAuthor && (
                    <>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={handleOpenEditModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit Thread</span>
                      </button>

                      {confirmDeleteThread ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={handleDeleteThread}
                            className="px-3 py-1.5 rounded bg-error text-white font-label text-label-sm"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => setConfirmDeleteThread(false)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => setConfirmDeleteThread(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-error hover:border-error/60"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete Thread</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => {
                      if (requireSignedIn('report a forum post')) {
                        setIsReportModalOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant hover:text-coral-accent"
                  >
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Report Thread</span>
                  </button>
                </div>
              </header>

              {/* Replies Feed */}
              <div className="flex flex-col gap-3 max-h-[420px] overflow-y-auto pr-1">
                <div className="flex items-center justify-between">
                  <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                    Replies ({replies.length})
                  </h3>
                </div>

                {replies.length === 0 ? (
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-3">
                    No replies yet. Be the first to share a helpful answer.
                  </p>
                ) : (
                  replies.map((reply) => (
                    <ReplyCard
                      key={reply._id}
                      reply={reply}
                      authUserId={auth.user?.id}
                      canAcceptAnswer={isThreadAuthor}
                      busy={actionBusy}
                      onToggleVote={(id) => handleToggleVote('reply', id)}
                      onToggleAccept={handleToggleAcceptAnswer}
                      onSaveEdit={handleSaveReplyEdit}
                      onDelete={handleDeleteReply}
                    />
                  ))
                )}
              </div>

              {/* Reply Composer */}
              {auth.token && auth.user ? (
                <form
                  onSubmit={handlePostReply}
                  className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5"
                >
                  <label
                    htmlFor="forum-reply-input"
                    className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    Reply as {auth.user.name}
                    {auth.user.role === 'instructor' ? ' (Instructor)' : ''}
                  </label>
                  <textarea
                    id="forum-reply-input"
                    rows={3}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Write a helpful, constructive reply..."
                    className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={actionBusy || replyDraft.trim().length < 2}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Post Reply</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3">
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    Sign in above to post replies or vote.
                  </span>
                  {onOpenRoleModal && (
                    <button
                      type="button"
                      onClick={onOpenRoleModal}
                      className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm"
                    >
                      Sign In
                    </button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>

      <ThreadFormModal
        isOpen={isThreadModalOpen}
        mode={modalMode}
        initialThread={modalMode === 'edit' ? detailThread : null}
        skills={meta.skills}
        courses={meta.courses}
        metaLoading={metaLoading}
        metaError={metaError}
        submitting={modalSubmitting}
        error={modalError}
        onClose={() => !modalSubmitting && setIsThreadModalOpen(false)}
        onSubmit={handleSubmitThreadModal}
      />

      <ReportModal
        isOpen={isReportModalOpen}
        targetType="forum_post"
        targetId={detailThread?._id || ''}
        targetTitle={detailThread?.title || ''}
        auth={auth}
        onClose={() => setIsReportModalOpen(false)}
        onSubmitted={() =>
          setBanner({ type: 'success', text: 'Report submitted for admin moderation review.' })
        }
      />
    </main>
  );
}