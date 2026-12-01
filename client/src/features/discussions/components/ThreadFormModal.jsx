import { useState, useEffect } from "react";
import { X, Tag } from "lucide-react";

export default function ThreadFormModal({
  isOpen,
  onClose,
  onSubmit,
  courses = [],
  skills = [],
  initialValues = null,
  isEditing = false,
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("general");
  const [courseId, setCourseId] = useState("");
  const [skillId, setSkillId] = useState("");
  const [skillTags, setSkillTags] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    setTitle(initialValues?.title || "");
    setBody(initialValues?.body || "");
    setCategory(initialValues?.category || "general");
    setCourseId(initialValues?.courseId || "");
    setSkillId(initialValues?.skillId || "");
    setSkillTags(initialValues?.skillTags || []);
  }, [isOpen, initialValues]);

  if (!isOpen) return null;

  const toggleSkillTag = (id) => {
    setSkillTags((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!title.trim() || !body.trim()) {
      setError("Please fill in both the title and description.");
      return;
    }
    if (!isEditing && category === "course" && !courseId) {
      setError("Please select a course.");
      return;
    }
    if (!isEditing && category === "skill" && !skillId) {
      setError("Please select a skill.");
      return;
    }

    try {
      setSubmitting(true);
      await onSubmit({
        title: title.trim(),
        body: body.trim(),
        category,
        courseId: category === "course" ? courseId : null,
        skillId: category === "skill" ? skillId : null,
        skillTags,
      });
      onClose();
    } catch (err) {
      setError(err.message || "Failed to save thread");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">
            {isEditing ? "Edit Discussion Thread" : "Start a New Discussion"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm px-4 py-3">
              {error}
            </div>
          )}

          {/* Category Selector (shown on Create) */}
          {!isEditing && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-2">
                Category
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[
                  { value: "general", label: "General" },
                  { value: "course", label: "Course" },
                  { value: "skill", label: "Skill" },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCategory(opt.value)}
                    className={`py-2 px-3 rounded-xl text-sm font-semibold border transition cursor-pointer ${
                      category === opt.value
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Course Dropdown */}
          {!isEditing && category === "course" && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Select Course
              </label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Choose a course --</option>
                {courses.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Skill Dropdown */}
          {!isEditing && category === "skill" && (
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Select Skill Forum
              </label>
              <select
                value={skillId}
                onChange={(e) => setSkillId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">-- Choose a skill --</option>
                {skills.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Summarize your question or topic..."
              maxLength={200}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Body */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">
              Details
            </label>
            <textarea
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Provide context, code snippets, or what you have tried so far..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Multi-Select Skill Tags */}
          <div>
            <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-2">
              <Tag className="w-4 h-4 text-slate-500" />
              Tag with Skills (optional)
            </label>
            <div className="flex flex-wrap gap-2">
              {skills.map((skill) => {
                const selected = skillTags.includes(skill._id);
                return (
                  <button
                    key={skill._id}
                    type="button"
                    onClick={() => toggleSkillTag(skill._id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                      selected
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300"
                    }`}
                  >
                    {selected ? "✓ " : "+ "}
                    {skill.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : isEditing
                ? "Save Changes"
                : "Post Discussion"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}