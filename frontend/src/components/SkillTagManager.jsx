// ============================================================
// FILE: components/SkillTagManager.jsx
// PURPOSE: Add, edit, and remove skills listed on a CV
// ============================================================
// HOW IT WORKS:
// 1. Displays all skills stored inside cv.skills as interactive tags
// 2. User can add a skill with a proficiency level (Beginner / Intermediate / Advanced)
// 3. User can edit any skill's name or level inline
// 4. User can remove any skill with one click
// 5. Every action sends a real API request (POST / PUT / DELETE)
//    to save changes permanently in MongoDB
//
// KEY CONCEPTS:
// - Sub-documents in MongoDB: Each skill in cv.skills gets its own _id
// - Inline Editing: Storing editingSkillId in state switches one tag to edit mode
// ============================================================

import React, { useState } from 'react';
import axios from 'axios';
import { HiPlus, HiPencil, HiTrash, HiCheck, HiX, HiTag } from 'react-icons/hi';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:1163/api/cv';

// Quick-pick skill tags to make adding common tech skills faster
const SUGGESTED_SKILLS = [
  'JavaScript',
  'React',
  'Node.js',
  'Express.js',
  'MongoDB',
  'TailwindCSS',
  'Python',
  'SQL',
  'Git',
  'HTML/CSS',
];

// Color styles for each skill proficiency level
const LEVEL_BADGE_STYLES = {
  Beginner: 'bg-slate-100 text-slate-700 border-slate-200',
  Intermediate: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Advanced: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function SkillTagManager({ cv, onCVUpdated }) {
  // --- State for adding a new skill ---
  const [skillName, setSkillName] = useState('');
  const [skillLevel, setSkillLevel] = useState('Intermediate');
  const [saving, setSaving] = useState(false);

  // --- State for editing an existing skill ---
  const [editingSkillId, setEditingSkillId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editLevel, setEditLevel] = useState('Beginner');

  // --- Feedback message ---
  const [feedback, setFeedback] = useState(null);

  const showFeedback = (type, text) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3000);
  };

  // ===== ACTION 1: ADD SKILL — POST /api/cv/:id/skills =====
  const handleAddSkill = async (e) => {
    if (e) e.preventDefault();
    if (!skillName.trim()) {
      showFeedback('error', 'Please enter a skill name.');
      return;
    }

    setSaving(true);
    try {
      const res = await axios.post(`${API_URL}/${cv._id}/skills`, {
        name: skillName.trim(),
        level: skillLevel,
      });
      setSkillName('');
      showFeedback('success', res.data.message);
      if (onCVUpdated) onCVUpdated(res.data.data);
    } catch (error) {
      showFeedback('error', error.response?.data?.message || 'Failed to add skill.');
    } finally {
      setSaving(false);
    }
  };

  // ===== Quick-add a suggested skill chip =====
  const handleQuickAdd = async (name) => {
    setSaving(true);
    try {
      const res = await axios.post(`${API_URL}/${cv._id}/skills`, {
        name,
        level: 'Intermediate',
      });
      showFeedback('success', res.data.message);
      if (onCVUpdated) onCVUpdated(res.data.data);
    } catch (error) {
      showFeedback('error', error.response?.data?.message || 'Failed to add skill.');
    } finally {
      setSaving(false);
    }
  };

  // ===== Start inline editing for a skill =====
  const startEdit = (skill) => {
    setEditingSkillId(skill._id);
    setEditName(skill.name);
    setEditLevel(skill.level);
  };

  // ===== ACTION 2: EDIT SKILL — PUT /api/cv/:id/skills/:skillId =====
  const handleSaveEdit = async (skillId) => {
    if (!editName.trim()) {
      showFeedback('error', 'Skill name cannot be empty.');
      return;
    }

    setSaving(true);
    try {
      const res = await axios.put(`${API_URL}/${cv._id}/skills/${skillId}`, {
        name: editName.trim(),
        level: editLevel,
      });
      setEditingSkillId(null);
      showFeedback('success', res.data.message);
      if (onCVUpdated) onCVUpdated(res.data.data);
    } catch (error) {
      showFeedback('error', error.response?.data?.message || 'Failed to update skill.');
    } finally {
      setSaving(false);
    }
  };

  // ===== ACTION 3: DELETE SKILL — DELETE /api/cv/:id/skills/:skillId =====
  const handleDeleteSkill = async (skillId) => {
    setSaving(true);
    try {
      const res = await axios.delete(`${API_URL}/${cv._id}/skills/${skillId}`);
      showFeedback('success', res.data.message);
      if (onCVUpdated) onCVUpdated(res.data.data);
    } catch (error) {
      showFeedback('error', error.response?.data?.message || 'Failed to remove skill.');
    } finally {
      setSaving(false);
    }
  };

  // Filter out suggestions that are already listed on this CV
  const existingNames = new Set((cv.skills || []).map((s) => s.name.toLowerCase()));
  const availableSuggestions = SUGGESTED_SKILLS.filter(
    (name) => !existingNames.has(name.toLowerCase())
  );

  return (
    <div className="border-t border-slate-200 pt-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
          <HiTag className="w-4 h-4 text-primary-600" />
          Skill Tags ({cv.skills?.length || 0})
        </h3>
        <span className="text-xs text-slate-400">
          Add, edit, or remove skills listed on this CV
        </span>
      </div>

      {/* ===== Add New Skill Form ===== */}
      <form onSubmit={handleAddSkill} className="flex flex-col sm:flex-row gap-2 mb-3">
        <input
          type="text"
          value={skillName}
          onChange={(e) => setSkillName(e.target.value)}
          placeholder="Add a skill (e.g., React, Node.js)"
          className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
        />
        <select
          value={skillLevel}
          onChange={(e) => setSkillLevel(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-primary-500 focus:border-primary-500 outline-none"
        >
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1 px-4 py-2 bg-primary-600 hover:bg-primary-700 disabled:bg-slate-400 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <HiPlus className="w-4 h-4" />
          Add
        </button>
      </form>

      {/* ===== Quick-Add Common Skills ===== */}
      {availableSuggestions.length > 0 && (
        <div className="mb-4">
          <p className="text-xs text-slate-400 mb-1.5">Quick add:</p>
          <div className="flex flex-wrap gap-1.5">
            {availableSuggestions.slice(0, 6).map((name) => (
              <button
                key={name}
                type="button"
                disabled={saving}
                onClick={() => handleQuickAdd(name)}
                className="px-2.5 py-1 text-xs rounded-full border border-dashed border-slate-300 text-slate-600 hover:border-primary-400 hover:text-primary-600 hover:bg-primary-50 transition-colors"
              >
                + {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===== Feedback Alert ===== */}
      {feedback && (
        <div
          className={`mb-3 px-3 py-2 rounded-lg text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* ===== Listed Skills ===== */}
      {!cv.skills || cv.skills.length === 0 ? (
        <p className="text-sm text-slate-400 italic py-2">
          No skills added yet. Add skills above to tag this CV.
        </p>
      ) : (
        <div className="space-y-2">
          {cv.skills.map((skill) => (
            <div
              key={skill._id}
              className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70"
            >
              {editingSkillId === skill._id ? (
                // --- Inline Edit Mode ---
                <div className="flex flex-1 flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(skill._id)}
                    className="flex-1 min-w-[120px] px-2.5 py-1 text-sm border border-primary-400 rounded bg-white outline-none focus:ring-2 focus:ring-primary-500"
                    autoFocus
                  />
                  <select
                    value={editLevel}
                    onChange={(e) => setEditLevel(e.target.value)}
                    className="px-2 py-1 text-xs border border-slate-300 rounded bg-white outline-none"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(skill._id)}
                    className="p-1.5 text-emerald-600 hover:bg-emerald-100 rounded"
                    title="Save"
                  >
                    <HiCheck className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSkillId(null)}
                    className="p-1.5 text-slate-500 hover:bg-slate-200 rounded"
                    title="Cancel"
                  >
                    <HiX className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                // --- Normal Skill Tag Display ---
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-sm text-slate-800 truncate">
                      {skill.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded-full border ${
                        LEVEL_BADGE_STYLES[skill.level] || LEVEL_BADGE_STYLES.Beginner
                      }`}
                    >
                      {skill.level}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(skill)}
                      className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
                      title="Edit Skill"
                    >
                      <HiPencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSkill(skill._id)}
                      className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                      title="Remove Skill"
                    >
                      <HiTrash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SkillTagManager;
