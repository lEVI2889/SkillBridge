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
  variant = 'required',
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

  const activePillClass =
    variant === 'required'
      ? 'border-light-secondary bg-light-secondary-container text-light-on-secondary-container'
      : 'border-light-tertiary bg-light-tertiary-container text-light-on-tertiary-container';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
          {label}
        </span>
        <span className="font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          {selectedIds.length} selected
        </span>
      </div>

      {helperText && (
        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {helperText}
        </p>
      )}

      {selectedSkills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-2">
          {selectedSkills.map((skill) => (
            <button
              key={skill._id}
              type="button"
              onClick={() => toggleSkill(skill._id)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-label text-label-sm ${activePillClass}`}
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
        placeholder="Filter skills (e.g., React, Node.js)..."
        data-testid={`${testIdPrefix}-search`}
        className="w-full rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface font-body text-body-sm px-3 py-1.5 focus:border-light-secondary dark:focus:border-dark-primary focus:ring-2 focus:ring-light-secondary/25 focus:outline-none"
      />

      <div className="max-h-36 overflow-y-auto rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-2">
        {filteredSkills.length === 0 ? (
          <p className="py-2 text-center font-body text-body-sm text-light-on-surface-variant">
            No matching skills found.
          </p>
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
                  aria-pressed={isSelected}
                  data-testid={`${testIdPrefix}-option-${skill.slug}`}
                  onClick={() => toggleSkill(skill._id)}
                  className={`rounded-full border px-2.5 py-1 font-label text-label-sm transition-colors duration-state-change ${
                    isSelected
                      ? activePillClass
                      : isDisabled
                        ? 'cursor-not-allowed border-light-outline-variant/40 bg-light-surface-dim text-light-outline/50 line-through'
                        : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-coral-accent/60 hover:text-light-on-surface'
                  }`}
                >
                  {skill.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="font-body text-body-sm text-coral-accent">{error}</p>}
    </div>
  );
}
