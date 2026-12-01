import { useState, useEffect, useCallback, useMemo } from "react";
import { Plus, Search, SlidersHorizontal, MessageSquarePlus } from "lucide-react";
import { discussionApi } from "../api/discussionApi";
import { useDiscussionParams } from "../hooks/useDiscussionParams";
import ContextBanner from "../components/ContextBanner";
import ThreadCard from "../components/ThreadCard";
import ThreadFormModal from "../components/ThreadFormModal";

export default function DiscussionHubPage({ meta, currentUser }) {
  const {
    category,
    courseId,
    skillId,
    tags,
    tagString,
    sort,
    search,
    compose,
    returnTo,
    setCategory,
    setCourseId,
    setSkillId,
    toggleTag,
    clearTags,
    setSort,
    setSearch,
    consumeCompose,
    clearContext,
  } = useDiscussionParams();

  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState(search);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Sync local search input when URL search changes
  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  // Open modal automatically if teammate linked with ?compose=true
  useEffect(() => {
    if (compose) {
      setIsModalOpen(true);
      consumeCompose();
    }
  }, [compose, consumeCompose]);

  const fetchThreads = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await discussionApi.listThreads({
        category,
        courseId,
        skillId,
        tag: tagString,
        sort,
        search,
      });
      setThreads(data.threads || []);
    } catch (err) {
      setError(err.message || "Failed to load discussions");
    } finally {
      setLoading(false);
    }
  }, [category, courseId, skillId, tagString, sort, search, currentUser?._id]);

  useEffect(() => {
    fetchThreads();
  }, [fetchThreads]);

  const handleCreateThread = async (payload) => {
    await discussionApi.createThread(payload);
    await fetchThreads();
  };

  const handleToggleThreadVote = async (threadId) => {
    const res = await discussionApi.toggleVote("thread", threadId);
    setThreads((prev) =>
      prev.map((t) =>
        t._id === threadId
          ? { ...t, hasUpvoted: res.upvoted, upvoteCount: res.upvoteCount }
          : t
      )
    );
  };

  // Pre-fill modal defaults based on the current URL context
  const modalInitialValues = useMemo(
    () => ({
      category: category === "all" ? "general" : category,
      courseId,
      skillId,
      skillTags: tags,
    }),
    [category, courseId, skillId, tags]
  );

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Community Discussions
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Ask questions, share insights across courses &amp; skills, and learn from instructors.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm px-4 py-2.5 rounded-xl shadow-sm transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Thread
        </button>
      </div>

      {/* Option 1 Context Banner (when redirected from a Course or Skill page) */}
      <ContextBanner
        courseId={courseId}
        skillId={skillId}
        courses={meta.courses}
        skills={meta.skills}
        returnTo={returnTo}
        onClearContext={clearContext}
      />

      {/* Category Tabs + Search/Sort Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Category Tabs */}
          <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
            {[
              { id: "all", label: "All" },
              { id: "general", label: "General" },
              { id: "course", label: "Courses" },
              { id: "skill", label: "Skills" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition cursor-pointer ${
                  category === tab.id
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search & Sort */}
          <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearch(searchInput);
              }}
              className="relative flex-1 sm:w-60"
            >
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (e.target.value === "") setSearch("");
                }}
                placeholder="Search threads..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </form>

            <div className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-slate-400" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="newest">Newest</option>
                <option value="upvotes">Most Upvoted</option>
                <option value="unanswered">Unanswered</option>
              </select>
            </div>
          </div>
        </div>

        {/* Sub-selector when Courses or Skills tab is active */}
        {category === "course" && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Filter by Course:
            </span>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="text-sm rounded-xl border border-slate-200 px-3 py-1.5 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Courses</option>
              {meta.courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {category === "skill" && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">
              Filter by Skill Category:
            </span>
            <select
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              className="text-sm rounded-xl border border-slate-200 px-3 py-1.5 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">All Skill Forums</option>
              {meta.skills.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Skill Tag Filter Chips */}
        {meta.skills.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 mr-1">
              Tags:
            </span>
            {meta.skills.map((skill) => {
              const active = tags.includes(skill._id);
              return (
                <button
                  key={skill._id}
                  type="button"
                  onClick={() => toggleTag(skill._id)}
                  className={`text-xs font-medium px-2.5 py-1 rounded-full border transition cursor-pointer ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  #{skill.name}
                </button>
              );
            })}
            {tags.length > 0 && (
              <button
                type="button"
                onClick={clearTags}
                className="text-xs font-semibold text-rose-600 hover:underline ml-1 cursor-pointer"
              >
                Clear tags
              </button>
            )}
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 text-sm mb-6">
          {error}
        </div>
      )}

      {/* Feed */}
      {loading ? (
        <div className="text-center py-16 text-slate-500 text-sm">
          Loading discussions...
        </div>
      ) : threads.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center">
          <MessageSquarePlus className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">
            No discussions found
          </h3>
          <p className="text-sm text-slate-500 mt-1 mb-4">
            Be the first to start a conversation in this view.
          </p>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Thread
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {threads.map((thread) => (
            <ThreadCard
              key={thread._id}
              thread={thread}
              onToggleVote={handleToggleThreadVote}
              onTagClick={toggleTag}
            />
          ))}
        </div>
      )}

      {/* Create Thread Modal */}
      <ThreadFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateThread}
        courses={meta.courses}
        skills={meta.skills}
        initialValues={modalInitialValues}
        isEditing={false}
      />
    </div>
  );
}