import { useState } from 'react';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';

const SUGGESTED_SKILLS = [
  'JavaScript',
  'React',
  'Node.js',
  'Express.js',
  'MongoDB',
  'Tailwind CSS',
  'Python',
  'SQL',
  'Git',
];

const LEVEL_STYLES = {
  Beginner: 'bg-light-surface-container-high text-light-on-surface-variant border-light-outline-variant',
  Intermediate:
    'bg-light-tertiary-container text-light-on-tertiary-container border-light-outline-variant',
  Advanced:
    'bg-light-secondary-container text-light-on-secondary-container border-light-secondary/40',
};

export default function SkillTagManager({ cv, onCVUpdated }) {
  const [skillName, setSkillName] = useState('');
  const [skillLevel, setSkillLevel] = useState('Intermediate');
  const [saving, setSaving] = useState(false);

  const [editingSkillId, setEditingSkillId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editLevel, setEditLevel] = useState('Beginner');

  const [feedback, setFeedback] = useState(null);

  function showFeedback(type, text) {
    setFeedback({ type, text });
  }

  async function handleAddSkill(e) {
    e.preventDefault();
    if (!skillName.trim()) {
      showFeedback('error', 'Please enter a skill name.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.addCVSkill(cv._id, {
        name: skillName.trim(),
        level: skillLevel,
      });
      setSkillName('');
      showFeedback('success', res.message || 'Skill added.');
      if (onCVUpdated) onCVUpdated(res.data);
    } catch (err) {
      showFeedback('error', err.message || 'Failed to add skill.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickAdd(name) {
    setSaving(true);
    try {
      const res = await api.addCVSkill(cv._id, { name, level: 'Intermediate' });
      showFeedback('success', res.message || `Added "${name}".`);
      if (onCVUpdated) onCVUpdated(res.data);
    } catch (err) {
      showFeedback('error', err.message || 'Failed to add skill.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(skillId) {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      const res = await api.editCVSkill(cv._id, skillId, {
        name: editName.trim(),
        level: editLevel,
      });
      setEditingSkillId(null);
      showFeedback('success', res.message || 'Skill updated.');
      if (onCVUpdated) onCVUpdated(res.data);
    } catch (err) {
      showFeedback('error', err.message || 'Failed to update skill.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSkill(skillId) {
    setSaving(true);
    try {
      const res = await api.deleteCVSkill(cv._id, skillId);
      showFeedback('info', res.message || 'Skill removed.');
      if (onCVUpdated) onCVUpdated(res.data);
    } catch (err) {
      showFeedback('error', err.message || 'Failed to delete skill.');
    } finally {
      setSaving(false);
    }
  }

  const existingNames = new Set((cv.skills || []).map((s) => s.name.toLowerCase()));
  const availableQuickAdds = SUGGESTED_SKILLS.filter((n) => !existingNames.has(n.toLowerCase()));

  return (
    <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Tag className="w-4 h-4 text-coral-accent dark:text-dark-primary" aria-hidden="true" />
        <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
          Skills Tagged on This CV ({(cv.skills || []).length})
        </h3>
      </div>

      <form onSubmit={handleAddSkill} className="flex flex-wrap sm:flex-nowrap gap-2">
        <input
          type="text"
          value={skillName}
          onChange={(e) => setSkillName(e.target.value)}
          placeholder="Add skill (e.g., React)"
          aria-label="CV skill name"
          className="flex-1 min-w-[140px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-3 py-1.5 focus:border-light-secondary focus:outline-none"
        />
        <select
          value={skillLevel}
          onChange={(e) => setSkillLevel(e.target.value)}
          aria-label="CV skill level"
          className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low text-light-on-surface font-body text-body-sm px-2.5 py-1.5 focus:outline-none"
        >
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add</span>
        </button>
      </form>

      {availableQuickAdds.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {availableQuickAdds.slice(0, 6).map((name) => (
            <button
              key={name}
              type="button"
              disabled={saving}
              onClick={() => handleQuickAdd(name)}
              className="px-2.5 py-0.5 rounded-full border border-dashed border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:border-coral-accent hover:text-light-on-surface"
            >
              + {name}
            </button>
          ))}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded border px-3 py-1.5 font-body text-body-sm ${
            feedback.type === 'error'
              ? 'border-error/50 bg-light-error-container text-light-on-error-container'
              : 'border-light-outline-variant bg-light-secondary-container text-light-on-secondary-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!cv.skills || cv.skills.length === 0 ? (
        <p className="font-body text-body-sm text-light-on-surface-variant italic">
          No skills added yet. Add skills above to tag this CV.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {cv.skills.map((skill) => (
            <div
              key={skill._id}
              className="flex items-center justify-between gap-2 p-2.5 rounded border border-light-outline-variant bg-light-surface-container-low"
            >
              {editingSkillId === skill._id ? (
                <div className="flex flex-1 flex-wrap sm:flex-nowrap items-center gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(skill._id)}
                    aria-label="Edit skill name"
                    className="flex-1 min-w-[110px] rounded border border-coral-accent bg-light-surface-container-lowest px-2.5 py-1 font-body text-body-sm text-light-on-surface focus:outline-none"
                    autoFocus
                  />
                  <select
                    value={editLevel}
                    onChange={(e) => setEditLevel(e.target.value)}
                    aria-label="Edit skill level"
                    className="rounded border border-light-outline-variant bg-light-surface-container-lowest px-2 py-1 font-body text-body-sm text-light-on-surface"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSaveEdit(skill._id)}
                    aria-label="Save skill edit"
                    className="p-1.5 rounded bg-light-secondary text-light-on-secondary"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSkillId(null)}
                    aria-label="Cancel skill edit"
                    className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-title text-body-md text-light-on-surface truncate">
                      {skill.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full border font-label text-label-sm ${
                        LEVEL_STYLES[skill.level] || LEVEL_STYLES.Beginner
                      }`}
                    >
                      {skill.level}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSkillId(skill._id);
                        setEditName(skill.name);
                        setEditLevel(skill.level || 'Beginner');
                      }}
                      aria-label={`Edit ${skill.name}`}
                      className="p-1.5 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSkill(skill._id)}
                      aria-label={`Remove ${skill.name}`}
                      className="p-1.5 rounded bg-light-error-container text-light-on-error-container hover:opacity-90"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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
