import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { LocalDevAuthBar, RoleGateNotice } from '../../components/LocalDevAuthBar';
import ThumbnailUpload from '../../components/courses/ThumbnailUpload';
import { COURSE_STATUS_META, formatBdtPrice } from '../../utils/courseValidation';
import {
  EMPTY_TRACK_LIST_STATE,
  addTrackCourse,
  buildInstructorScopeKey,
  getScopedTrackListState,
  getTrackPublishBlockers,
  moveTrackCourse,
  removeTrackCourse,
  validateTrackForm,
} from '../../utils/trackValidation';

const INITIAL_FORM = {
  title: '',
  description: '',
  targetRole: '',
  courses: [],
  thumbnailUrl: '',
  price: '0',
  isFree: true,
};

const TRACK_STATUS_TABS = [
  { key: 'all', label: 'All Tracks' },
  { key: 'draft', label: 'Drafts' },
  { key: 'approved', label: 'Published' },
  { key: 'archived', label: 'Archived' },
];

export default function InstructorTracksPage({
  auth,
  devPersonas = [],
  onSelectPersona,
  onSignOut,
}) {
  const [loadedState, setLoadedState] = useState(EMPTY_TRACK_LIST_STATE);
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState({ scopeKey: '', message: '' });
  const [statusFilter, setStatusFilter] = useState('all');
  const [banner, setBanner] = useState(null);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState('');
  const [editingTrackStatus, setEditingTrackStatus] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);
  const [formIssues, setFormIssues] = useState([]);
  const [saving, setSaving] = useState(false);
  const [busyTrackId, setBusyTrackId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const epochRef = useRef(0);
  const abortRef = useRef(null);
  const isInstructor = Boolean(auth.token && auth.user?.role === 'instructor');
  const scopeKey = useMemo(
    () =>
      buildInstructorScopeKey({
        userId: auth.user?.id,
        token: auth.token,
        role: auth.user?.role,
      }),
    [auth.user?.id, auth.token, auth.user?.role]
  );
  const activeScopeRef = useRef(scopeKey);
  activeScopeRef.current = scopeKey;

  const { tracks, courses } = useMemo(
    () => getScopedTrackListState(loadedState, scopeKey),
    [loadedState, scopeKey]
  );
  const error = errorState.scopeKey === scopeKey ? errorState.message : '';

  const courseById = useMemo(
    () => new Map(courses.map((c) => [String(c._id), c])),
    [courses]
  );

  const loadWorkspace = useCallback(async () => {
    abortRef.current?.abort();
    const requestScopeKey = scopeKey;
    setLoadedState(EMPTY_TRACK_LIST_STATE);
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
      const [tracksRes, coursesRes] = await Promise.all([
        api.getMyTracks({ signal: controller.signal, token: auth.token }),
        api.getMyCourses({ signal: controller.signal, token: auth.token }),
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
        tracks: Array.isArray(tracksRes.tracks) ? tracksRes.tracks : [],
        courses: Array.isArray(coursesRes.courses) ? coursesRes.courses : [],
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
        message: err.message || 'Could not load your career tracks.',
      });
    } finally {
      if (epoch === epochRef.current && activeScopeRef.current === requestScopeKey) {
        setLoading(false);
      }
    }
  }, [isInstructor, auth.token, scopeKey]);

  useEffect(() => {
    epochRef.current += 1;
    setBuilderOpen(false);
    setEditingTrackId('');
    setEditingTrackStatus('');
    setForm(INITIAL_FORM);
    setFormIssues([]);
    setConfirmDeleteId('');
    loadWorkspace();
    return () => abortRef.current?.abort();
  }, [loadWorkspace]);

  const counts = useMemo(() => {
    const map = {};
    for (const track of tracks) {
      map[track.status] = (map[track.status] || 0) + 1;
    }
    return map;
  }, [tracks]);

  const visibleTracks = useMemo(
    () => (statusFilter === 'all' ? tracks : tracks.filter((t) => t.status === statusFilter)),
    [tracks, statusFilter]
  );

  const selectedCourseObjects = useMemo(
    () =>
      (form.courses || [])
        .map((id) => courseById.get(String(id)))
        .filter(Boolean),
    [form.courses, courseById]
  );

  const selectableCourses = useMemo(
    () =>
      courses.filter(
        (course) =>
          course.status !== 'archived' || form.courses.includes(String(course._id))
      ),
    [courses, form.courses]
  );

  const builderUnapprovedCourses = useMemo(
    () => selectedCourseObjects.filter((c) => c.status !== 'approved'),
    [selectedCourseObjects]
  );

  function openNewBuilder() {
    setEditingTrackId('');
    setEditingTrackStatus('');
    setForm(INITIAL_FORM);
    setFormIssues([]);
    setBanner(null);
    setBuilderOpen(true);
  }

  function openEditBuilder(track) {
    setEditingTrackId(track._id);
    setEditingTrackStatus(track.status);
    setForm({
      title: track.title || '',
      description: track.description || '',
      targetRole: track.targetRole || '',
      courses: (track.courses || []).map((c) => String(c._id || c)),
      thumbnailUrl: track.thumbnailUrl || '',
      price: track.isFree ? '0' : String(track.price ?? ''),
      isFree: Boolean(track.isFree),
    });
    setFormIssues([]);
    setBanner(null);
    setBuilderOpen(true);
  }

  function closeBuilder() {
    setBuilderOpen(false);
    setEditingTrackId('');
    setEditingTrackStatus('');
    setForm(INITIAL_FORM);
    setFormIssues([]);
  }

  async function handleSaveTrack(e) {
    e.preventDefault();
    const issues = validateTrackForm(form);
    if (issues.length > 0) {
      setFormIssues(issues);
      return;
    }

    setSaving(true);
    setFormIssues([]);
    setBanner(null);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        targetRole: form.targetRole.trim(),
        courses: form.courses,
        thumbnailUrl: form.thumbnailUrl.trim(),
        isFree: Boolean(form.isFree),
        price: form.isFree ? 0 : Number(form.price),
      };

      if (editingTrackId) {
        await api.updateTrack(editingTrackId, payload, { token: auth.token });
        setBanner({
          type: 'success',
          text:
            editingTrackStatus === 'approved'
              ? `"${payload.title}" updated and returned to Draft until republished.`
              : `"${payload.title}" saved as Draft.`,
        });
      } else {
        await api.createTrack(payload, { token: auth.token });
        setBanner({
          type: 'success',
          text: `"${payload.title}" saved as Draft.`,
        });
      }
      closeBuilder();
      await loadWorkspace();
    } catch (err) {
      setFormIssues([err.message || 'Could not save career track.']);
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishTrack(track) {
    setBusyTrackId(track._id);
    setBanner(null);
    try {
      await api.publishTrack(track._id, { token: auth.token });
      setBanner({
        type: 'success',
        text: `"${track.title}" published to public Career Tracks.`,
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not publish track.' });
    } finally {
      setBusyTrackId('');
    }
  }

  async function handleDeleteOrArchive(track) {
    setBusyTrackId(track._id);
    setBanner(null);
    try {
      const res = await api.deleteTrack(track._id, { token: auth.token });
      setConfirmDeleteId('');
      setBanner({
        type: 'success',
        text: res.message || `"${track.title}" updated.`,
      });
      await loadWorkspace();
    } catch (err) {
      setBanner({ type: 'error', text: err.message || 'Could not update track.' });
    } finally {
      setBusyTrackId('');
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
            Career Tracks
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Bundle your courses into ordered learning tracks with unified BDT pricing, clear publish checks, and safe archival.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/instructor/courses"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Your Courses
          </Link>
          <Link
            to="/instructor/coupons"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Coupons
          </Link>
          <Link
            to="/tracks"
            className="px-3.5 py-2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
          >
            Public Tracks
          </Link>
          {isInstructor && (
            <button
              type="button"
              onClick={() => (builderOpen ? closeBuilder() : openNewBuilder())}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{builderOpen ? 'Close Builder' : 'Build Track'}</span>
            </button>
          )}
        </div>
      </div>

      <LocalDevAuthBar
        devPersonas={devPersonas}
        authUser={auth.user}
        onSelectPersona={async (id) => {
          const user = await onSelectPersona(id);
          if (user) {
            setBanner({ type: 'success', text: `Signed in as ${user.name} (${user.role}).` });
          }
        }}
        onSignOut={() => {
          onSignOut();
          setBanner({ type: 'success', text: 'Signed out.' });
        }}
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
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-label text-label-md opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {!isInstructor ? (
        <RoleGateNotice
          auth={auth}
          requiredRole="instructor"
          title="Sign in as an Instructor to manage Career Tracks"
          signInPrompt="Select Farhan Chowdhury (Instructor) in Local Dev Auth above to bundle courses into ordered career tracks."
          wrongRoleMessage="Only instructor accounts can create, edit, publish, delete, or archive career tracks (enforced on the server)."
        />
      ) : (
        <>
          {builderOpen && (
            <form
              onSubmit={handleSaveTrack}
              noValidate
              aria-label={editingTrackId ? 'Edit career track form' : 'Create career track form'}
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-6 flex flex-col gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-4">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                    {editingTrackId ? 'Edit Career Track' : 'New Career Track'}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Arrange your courses in learning order. All component courses must be approved before publishing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeBuilder}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>

              {editingTrackStatus === 'approved' && (
                <div
                  role="status"
                  className="rounded border border-warning/40 bg-warning/10 px-4 py-3 flex items-start gap-2.5 text-body-sm text-light-on-surface dark:text-dark-on-surface"
                >
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong>Republication required:</strong> Saving edits to a published career track will return it to Draft status and hide it from public view until you click Publish again.
                  </span>
                </div>
              )}

              {formIssues.length > 0 && (
                <div
                  role="alert"
                  className="rounded border border-error/50 bg-light-error-container px-4 py-3 text-light-on-error-container"
                >
                  <p className="font-title text-title-sm mb-1">Please review the following:</p>
                  <ul className="list-disc pl-5 font-body text-body-sm space-y-0.5">
                    {formIssues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="track-title-input"
                    className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                  >
                    Track Title
                  </label>
                  <input
                    id="track-title-input"
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g., Fullstack MERN Career Path"
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Bundle Pricing
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-label text-label-md cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isFree}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            isFree: e.target.checked,
                            price: e.target.checked
                              ? '0'
                              : Number(prev.price) > 0
                              ? prev.price
                              : '1500',
                          }))
                        }
                      />
                      <span>Free bundle</span>
                    </label>

                    {!form.isFree && (
                      <div className="flex-1 min-w-[160px]">
                        <label htmlFor="track-price-input" className="sr-only">
                          Bundle price in BDT
                        </label>
                        <input
                          id="track-price-input"
                          type="number"
                          min="1"
                          step="0.01"
                          value={form.price}
                          onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
                          placeholder="Bundle price (BDT)"
                          className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-mono text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="track-description-input"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Track Description
                </label>
                <textarea
                  id="track-description-input"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Describe who this bundle is designed for and what skills the sequence builds (at least 20 characters)."
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-electric-teal"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="track-target-role-input"
                  className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface"
                >
                  Target Role
                </label>
                <input
                  id="track-target-role-input"
                  type="text"
                  value={form.targetRole}
                  onChange={(e) => setForm((prev) => ({ ...prev, targetRole: e.target.value }))}
                  placeholder="e.g. Frontend Developer"
                  className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-2"
                />
              </div>

              <ThumbnailUpload
                label="Track Thumbnail"
                value={form.thumbnailUrl}
                token={auth.token}
                onChange={(thumbnailUrl) => setForm((prev) => ({ ...prev, thumbnailUrl }))}
              />

              {/* Ordered Course Selector */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                      Selected Bundle Sequence ({form.courses.length})
                    </h3>
                    <span className="font-mono text-label-sm text-light-on-surface-variant">
                      Order matters
                    </span>
                  </div>

                  {builderUnapprovedCourses.length > 0 && (
                    <div
                      role="status"
                      className="rounded border border-warning/40 bg-warning/10 px-3 py-2 font-body text-body-sm text-light-on-surface dark:text-dark-on-surface"
                    >
                      <strong>Draft only until approved:</strong>{' '}
                      {builderUnapprovedCourses
                        .map(
                          (c) =>
                            `"${c.title}" (${COURSE_STATUS_META[c.status]?.label || c.status})`
                        )
                        .join(', ')}{' '}
                      must be admin-approved before publishing this track.
                    </div>
                  )}

                  {form.courses.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-4 text-center">
                      Select courses from your catalog on the right to build your ordered track.
                    </p>
                  ) : (
                    <ol className="flex flex-col gap-2">
                      {form.courses.map((courseId, index) => {
                        const courseObj = courseById.get(String(courseId));
                        const statusMeta =
                          COURSE_STATUS_META[courseObj?.status] || COURSE_STATUS_META.draft;
                        return (
                          <li
                            key={courseId}
                            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container font-mono text-label-sm shrink-0">
                                {index + 1}
                              </span>
                              <div className="min-w-0">
                                <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">
                                  {courseObj?.title || courseId}
                                </p>
                                <span
                                  className={`inline-block mt-0.5 px-2 py-0.5 rounded-full font-label text-[10px] uppercase ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    courses: moveTrackCourse(prev.courses, index, 'up'),
                                  }))
                                }
                                aria-label={`Move ${courseObj?.title || 'course'} up`}
                                className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40"
                              >
                                <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={index === form.courses.length - 1}
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    courses: moveTrackCourse(prev.courses, index, 'down'),
                                  }))
                                }
                                aria-label={`Move ${courseObj?.title || 'course'} down`}
                                className="p-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-40"
                              >
                                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    courses: removeTrackCourse(prev.courses, courseId),
                                  }))
                                }
                                aria-label={`Remove ${courseObj?.title || 'course'}`}
                                className="p-1.5 rounded border border-error/40 text-error"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high/40 p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-title text-title-sm text-light-on-surface dark:text-dark-on-surface">
                      Your Courses ({selectableCourses.length})
                    </h3>
                    <Link
                      to="/instructor/courses/new"
                      className="font-label text-label-sm text-coral-accent hover:underline"
                    >
                      + Create Course
                    </Link>
                  </div>

                  {selectableCourses.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant py-4 text-center">
                      Create at least one course in Course Studio before building a career track.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                      {selectableCourses.map((course) => {
                        const courseId = String(course._id);
                        const selectedPos = form.courses.indexOf(courseId);
                        const isSelected = selectedPos >= 0;
                        const statusMeta =
                          COURSE_STATUS_META[course.status] || COURSE_STATUS_META.draft;

                        return (
                          <div
                            key={courseId}
                            className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">
                                {course.title}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-label text-[10px] uppercase ${statusMeta.badgeClass}`}
                                >
                                  {statusMeta.label}
                                </span>
                                <span className="font-mono text-[11px] text-light-on-surface-variant">
                                  {formatBdtPrice(course.price, course.isFree)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={isSelected}
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  courses: addTrackCourse(prev.courses, courseId),
                                }))
                              }
                              className={
                                isSelected
                                  ? 'px-2.5 py-1 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant shrink-0'
                                  : 'px-3 py-1 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 shrink-0'
                              }
                            >
                              {isSelected ? `Step ${selectedPos + 1}` : 'Add Course'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 disabled:opacity-50"
                >
                  {saving
                    ? 'Saving Track...'
                    : editingTrackId
                    ? 'Save Track as Draft'
                    : 'Create Draft Track'}
                </button>
                <button
                  type="button"
                  onClick={closeBuilder}
                  className="px-4 py-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Track status filter"
            >
              {TRACK_STATUS_TABS.map((tab) => {
                const count = tab.key === 'all' ? tracks.length : counts[tab.key] || 0;
                const active = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.key)}
                    className={
                      active
                        ? 'px-3.5 py-1.5 rounded-full bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md'
                        : 'px-3.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-md'
                    }
                  >
                    {tab.label} ({count})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={loadWorkspace}
              disabled={loading}
              aria-label="Refresh career tracks"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>

          {loading ? (
            <div
              role="status"
              aria-label="Loading instructor tracks"
              className="grid grid-cols-1 md:grid-cols-2 gap-5"
            >
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-56 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-md border border-error/50 bg-light-error-container p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-light-on-error-container"
            >
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-title text-title-md">Could not load career tracks</p>
                  <p className="font-body text-body-sm mt-0.5">{error}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={loadWorkspace}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md shrink-0"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : visibleTracks.length === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-10 text-center flex flex-col items-center gap-3">
              <Layers className="w-9 h-9 text-light-on-surface-variant opacity-70" aria-hidden="true" />
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                {tracks.length === 0
                  ? 'No career tracks created yet'
                  : 'No tracks match this filter'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
                {tracks.length === 0
                  ? 'Bundle two or more complementary courses into a guided career track.'
                  : 'Switch tabs or create a new draft track.'}
              </p>
              {tracks.length === 0 && (
                <button
                  type="button"
                  onClick={openNewBuilder}
                  className="px-4 py-2 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-md"
                >
                  Build Your First Track
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleTracks.map((track) => {
                const statusMeta =
                  COURSE_STATUS_META[track.status] || COURSE_STATUS_META.draft;
                const isBusy = busyTrackId === track._id;
                const canEdit = ['draft', 'rejected', 'approved'].includes(track.status);
                const canAttemptPublish = ['draft', 'rejected'].includes(track.status);
                const eligibility = getTrackPublishBlockers(track);
                const canDeleteOrArchive = track.status !== 'archived';
                const trackCourses = Array.isArray(track.courses) ? track.courses : [];

                return (
                  <article
                    key={track._id}
                    className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start gap-4">
                        {track.thumbnailUrl && (
                          <img
                            src={track.thumbnailUrl}
                            alt=""
                            className="w-24 h-20 rounded object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface leading-snug">
                              {track.title}
                            </h2>
                            <span
                              className={`shrink-0 px-2.5 py-0.5 rounded-full font-label text-[11px] uppercase tracking-wide ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2">
                            {track.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <span className="text-coral-accent dark:text-dark-primary">
                              {formatBdtPrice(track.price, track.isFree)}
                            </span>
                            <span>·</span>
                            <span>
                              {trackCourses.length}{' '}
                              {trackCourses.length === 1 ? 'course' : 'courses'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <ol className="flex flex-col gap-1.5">
                        {trackCourses.map((course, idx) => {
                          const cMeta =
                            COURSE_STATUS_META[course?.status] || COURSE_STATUS_META.draft;
                          return (
                            <li
                              key={course?._id || idx}
                              className="flex items-center justify-between gap-2 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high/50 px-3 py-1.5 font-body text-body-sm"
                            >
                              <span className="truncate">
                                <strong>{idx + 1}.</strong> {course?.title || 'Unavailable course'}
                              </span>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-full font-label text-[10px] uppercase ${cMeta.badgeClass}`}
                              >
                                {cMeta.label}
                              </span>
                            </li>
                          );
                        })}
                      </ol>

                      {canAttemptPublish && !eligibility.eligible && (
                        <div
                          role="status"
                          className="rounded border border-warning/40 bg-warning/10 px-3 py-2.5 text-body-sm text-light-on-surface dark:text-dark-on-surface"
                        >
                          <p className="font-label text-label-sm uppercase tracking-wide text-warning mb-1">
                            Cannot publish yet
                          </p>
                          <ul className="list-disc pl-4 space-y-0.5">
                            {eligibility.reasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-2">
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditBuilder(track)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface hover:border-coral-accent/60"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                      )}

                      {canAttemptPublish && (
                        <button
                          type="button"
                          disabled={isBusy || !eligibility.eligible}
                          title={!eligibility.eligible ? eligibility.reasons.join(' ') : undefined}
                          onClick={() => handlePublishTrack(track)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-secondary dark:bg-dark-primary text-light-on-secondary dark:text-dark-on-primary font-label text-label-sm hover:opacity-90 disabled:opacity-45"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Publish Track</span>
                        </button>
                      )}

                      {track.status === 'approved' && (
                        <Link
                          to="/tracks"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-coral-accent hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View Live</span>
                        </Link>
                      )}

                      {canDeleteOrArchive &&
                        (confirmDeleteId === track._id ? (
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteOrArchive(track)}
                              className="px-3 py-1.5 rounded bg-error text-white font-label text-label-sm"
                            >
                              {track.status === 'approved' ? 'Confirm Archive' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId('')}
                              className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(track._id)}
                            className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded border border-error/40 text-error font-label text-label-sm hover:bg-light-error-container/50"
                          >
                            {track.status === 'approved' ? (
                              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{track.status === 'approved' ? 'Archive' : 'Delete'}</span>
                          </button>
                        ))}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </main>
  );
}
