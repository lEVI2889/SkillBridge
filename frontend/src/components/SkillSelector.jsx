import { useMemo, useState } from 'react';

export default function SkillSelector({
  label,
  helperText,
  skills,
  selectedIds,
  disabledIds = [],
  onChange,
  error,
  testIdPrefix,
}) {
  const [query, setQuery] = useState('');

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const disabledSet = useMemo(() => new Set(disabledIds), [disabledIds]);

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        (s.aliases || []).some((a) => a.toLowerCase().includes(q))
    );
  }, [skills, query]);

  const selectedSkills = useMemo(
    () => skills.filter((s) => selectedSet.has(s._id)),
    [skills, selectedSet]
  );

  function toggleSkill(id) {
    if (disabledSet.has(id)) return;
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label className="block text-sm font-medium text-slate-800">{label}</label>
        <span className="text-xs text-slate-500">{selectedIds.length} selected</span>
      </div>
      {helperText && <p className="text-xs text-slate-500">{helperText}</p>}

      {selectedSkills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2">
          {selectedSkills.map((skill) => (
            <button
              key={skill._id}
              type="button"
              onClick={() => toggleSkill(skill._id)}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800 hover:bg-indigo-200"
              title="Click to remove"
            >
              <span>{skill.name}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      )}

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter skills (e.g., React, Node.js, Backend)..."
        data-testid={`${testIdPrefix}-search`}
        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />

      <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
        {filteredSkills.length === 0 ? (
          <p className="py-2 text-center text-xs text-slate-400">No matching skills found.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {filteredSkills.map((skill) => {
              const isSelected = selectedSet.has(skill._id);
              const isDisabled = disabledSet.has(skill._id);
              return (
                <button
                  key={skill._id}
                  type="button"
                  disabled={isDisabled}
                  data-testid={`${testIdPrefix}-option-${skill.slug}`}
                  onClick={() => toggleSkill(skill._id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : isDisabled
                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50'
                  }`}
                >
                  {skill.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}
