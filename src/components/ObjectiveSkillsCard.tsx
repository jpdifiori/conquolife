import { useState, useMemo } from 'react';
import { Icon } from './Icon';
import { suggestSkillsForObjective } from '../services/conqui-agent';
import {
  createObjectiveSkill,
  normalizeObjectiveSkills,
  type AreaSlug,
  type ObjectiveSkill,
} from '../types/conquo';

interface ObjectiveSkillsCardProps {
  variant: 'detail' | 'creator';
  firstName: string;
  area: AreaSlug;
  topic?: string;
  title: string;
  statement: string;
  motivation?: string | null;
  skills: ObjectiveSkill[];
  onChangeSkills: (nextSkills: ObjectiveSkill[]) => void;
}

export function ObjectiveSkillsCard({
  variant,
  firstName,
  area,
  topic,
  title,
  statement,
  motivation,
  skills,
  onChangeSkills,
}: ObjectiveSkillsCardProps) {
  const [newSkillName, setNewSkillName] = useState<string>('');
  const [loadingAI, setLoadingAI] = useState<boolean>(false);
  const [suggestions, setSuggestions] = useState<{ name: string; why: string }[]>([]);

  const existingKeys = useMemo(
    () => new Set(skills.map(s => s.name.trim().toLowerCase())),
    [skills]
  );

  const learnedCount = useMemo(() => skills.filter(s => s.learned).length, [skills]);

  const handleAddSkill = (name: string, why?: string | null) => {
    const clean = name.trim();
    if (!clean) return;
    if (existingKeys.has(clean.toLowerCase())) {
      setNewSkillName('');
      return;
    }
    const next = normalizeObjectiveSkills([...skills, createObjectiveSkill(clean, why)]);
    onChangeSkills(next);
    setNewSkillName('');
    setSuggestions(prev => prev.filter(s => s.name.trim().toLowerCase() !== clean.toLowerCase()));
  };

  const handleAddAllSuggestions = () => {
    if (suggestions.length === 0) return;
    const additions = suggestions
      .filter(s => !existingKeys.has(s.name.trim().toLowerCase()))
      .map(s => createObjectiveSkill(s.name, s.why));
    if (additions.length > 0) {
      onChangeSkills(normalizeObjectiveSkills([...skills, ...additions]));
    }
    setSuggestions([]);
  };

  const handleToggleLearned = (skillId: string) => {
    onChangeSkills(
      skills.map(s => (s.id === skillId ? { ...s, learned: !s.learned } : s))
    );
  };

  const handleRemoveSkill = (skillId: string) => {
    onChangeSkills(skills.filter(s => s.id !== skillId));
  };

  const handleIdentifyWithConqui = async () => {
    if (loadingAI) return;
    setLoadingAI(true);
    try {
      const found = await suggestSkillsForObjective({
        firstName: firstName || 'vos',
        area,
        topic,
        title: title || topic || 'Objetivo',
        statement: statement || title || '',
        motivation,
        existingSkills: skills.map(s => s.name),
      });
      setSuggestions(found);
    } finally {
      setLoadingAI(false);
    }
  };

  const visibleSuggestions = suggestions.filter(
    s => !existingKeys.has(s.name.trim().toLowerCase())
  );

  const suggestionsTray = visibleSuggestions.length > 0 && (
    <div className="fig-skills-suggestions" aria-live="polite">
      <div className="fig-skills-suggestions__top">
        <span className="fig-skills-suggestions__label">Sugeridas por Conqui</span>
        <div className="fig-skills-suggestions__actions">
          <button
            type="button"
            className="fig-skills-suggestions__add-all"
            onClick={handleAddAllSuggestions}
          >
            Sumar todas
          </button>
          <button
            type="button"
            className="fig-skills-suggestions__dismiss"
            onClick={() => setSuggestions([])}
            aria-label="Cerrar sugerencias"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>

      <div className="fig-skills-suggestions__list">
        {visibleSuggestions.map(s => (
          <button
            key={s.name}
            type="button"
            className="fig-skill-suggestion-chip"
            onClick={() => handleAddSkill(s.name, s.why)}
          >
            <span className="fig-skill-suggestion-chip__plus" aria-hidden="true">
              +
            </span>
            <span className="fig-skill-suggestion-chip__body">
              <strong>{s.name}</strong>
              {s.why && <span>{s.why}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );

  const addRow = (
    <div className={variant === 'creator' ? 'obj-ready-add-act' : 'fig-skills-add-row'}>
      <input
        type="text"
        placeholder="Sumá una skill (ej: Negociación, Excel...)"
        value={newSkillName}
        onChange={e => setNewSkillName(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            handleAddSkill(newSkillName);
          }
        }}
        aria-label="Agregar skill a aprender"
      />
      <button
        type="button"
        onClick={() => handleAddSkill(newSkillName)}
        disabled={!newSkillName.trim()}
      >
        + Sumar
      </button>
    </div>
  );

  if (variant === 'creator') {
    return (
      <div className="obj-ready-card obj-ready-skills-card" id="creator-objective-skills-card">
        <div className="fig-skills-card__creator-head">
          <span className="obj-ready-card__label">SKILLS A APRENDER</span>
          <button
            type="button"
            className="fig-skills-ai-btn"
            onClick={() => void handleIdentifyWithConqui()}
            disabled={loadingAI}
          >
            {loadingAI ? 'Analizando...' : '✨ Sugerir con Conqui'}
          </button>
        </div>
        <span className="obj-ready-card__underline" />

        {suggestionsTray}

        {skills.length > 0 ? (
          <div className="fig-skills-list">
            {skills.map(skill => (
              <div key={skill.id} className="fig-skill-row fig-skill-row--creator">
                <div className="fig-skill-row__content">
                  <strong>{skill.name}</strong>
                  {skill.why && <p>{skill.why}</p>}
                </div>
                <button
                  type="button"
                  className="fig-skill-row__remove"
                  onClick={() => handleRemoveSkill(skill.id)}
                  aria-label={`Quitar skill ${skill.name}`}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="fig-skills-empty">
            Identificá qué habilidades te conviene aprender para alcanzar este objetivo.
          </p>
        )}

        {addRow}
      </div>
    );
  }

  return (
    <section className="fig-motivation-card fig-skills-card" id="objective-skills-card">
      <div className="fig-skills-card__header">
        <div className="fig-lime-pill-brush">
          <svg viewBox="0 0 210 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M8 10C38 5 174 5 202 10C207 13 206 26 199 34C191 38 148 37 104 37C56 37 16 38 10 32C4 26 3 13 8 10Z"
              fill="#D1FF74"
            />
          </svg>
          <span>SKILLS A APRENDER</span>
        </div>

        <button
          type="button"
          id="btn-identify-skills-ai"
          className="fig-skills-ai-btn"
          onClick={() => void handleIdentifyWithConqui()}
          disabled={loadingAI}
        >
          {loadingAI ? 'Analizando...' : '✨ Identificar con Conqui'}
        </button>
      </div>

      {skills.length > 0 && (
        <span className="fig-skills-card__meta">
          {learnedCount}/{skills.length} aprendidas
        </span>
      )}

      {suggestionsTray}

      {skills.length > 0 ? (
        <div className="fig-skills-list">
          {skills.map(skill => {
            const checkboxId = `skill-check-${skill.id}`;
            return (
              <div
                key={skill.id}
                className={`fig-skill-row ${skill.learned ? 'fig-skill-row--learned' : ''}`}
              >
                <input
                  id={checkboxId}
                  type="checkbox"
                  className="fig-resource-checkbox"
                  checked={skill.learned}
                  onChange={() => handleToggleLearned(skill.id)}
                />
                <label htmlFor={checkboxId} className="fig-skill-row__content">
                  <strong>{skill.name}</strong>
                  {skill.why && <p>{skill.why}</p>}
                </label>
                <button
                  type="button"
                  className="fig-skill-row__remove"
                  onClick={() => handleRemoveSkill(skill.id)}
                  aria-label={`Quitar skill ${skill.name}`}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="fig-skills-empty">
          ¿No sabés qué aprender primero? Tocá <strong>Identificar con Conqui</strong> o sumá una skill a mano.
        </p>
      )}

      {addRow}
    </section>
  );
}

interface ObjectiveSkillsPreviewPillsProps {
  skills?: ObjectiveSkill[];
  max?: number;
}

export function ObjectiveSkillsPreviewPills({
  skills,
  max = 3,
}: ObjectiveSkillsPreviewPillsProps) {
  if (!skills || skills.length === 0) return null;
  const visible = skills.slice(0, max);
  const remaining = skills.length - visible.length;

  return (
    <div className="fig-objective-skills-pills" aria-label="Skills a aprender">
      {visible.map(skill => (
        <span
          key={skill.id}
          className={`fig-objective-skill-pill ${
            skill.learned ? 'fig-objective-skill-pill--learned' : ''
          }`}
        >
          {skill.learned ? `✓ ${skill.name}` : skill.name}
        </span>
      ))}
      {remaining > 0 && (
        <span className="fig-objective-skill-pill fig-objective-skill-pill--more">
          +{remaining}
        </span>
      )}
    </div>
  );
}
