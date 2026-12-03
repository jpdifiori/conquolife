import { useState, useRef } from 'react';
import { Icon } from './Icon';
import { ConquoActionMenu } from './ConquoEntityActions';
import { resolveTaskLineage } from '../lib/execution-engine';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../lib/speech';
import {
  formatShortDayMonth,
  getAreaLabel,
  type AreaSlug,
  type Challenge,
  type ConquoTask,
  type Objective,
  type UserCategory,
} from '../types/conquo';
import './Tasks.css';

interface TaskQuickAddBarProps {
  placeholder?: string;
  onQuickCreate: (title: string) => Promise<void> | void;
  onOpenFullModal: (draftTitle: string) => void;
  idPrefix?: string;
}

export function TaskQuickAddBar({
  placeholder = 'Agregar tarea rápida...',
  onQuickCreate,
  onOpenFullModal,
  idPrefix = 'inicio',
}: TaskQuickAddBarProps) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [dictating, setDictating] = useState(false);
  const recRef = useRef<SpeechSessionHandle | null>(null);

  const handleToggleMic = () => {
    if (dictating) {
      recRef.current?.stop();
      setDictating(false);
      return;
    }
    const session = startSpanishSpeechDictation({
      onTranscript: chunk => setText(prev => (prev ? `${prev} ${chunk}` : chunk)),
      onEnd: () => setDictating(false),
    });
    if (session) {
      recRef.current = session;
      setDictating(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || saving) return;
    recRef.current?.stop();
    setDictating(false);
    setSaving(true);
    await onQuickCreate(cleaned);
    setText('');
    setSaving(false);
  };

  return (
    <form className="task-quick-bar" onSubmit={handleSubmit}>
      <button
        type="button"
        className={`task-quick-bar__mic ${dictating ? 'task-quick-bar__mic--active' : ''}`}
        onClick={handleToggleMic}
        aria-label={dictating ? 'Detener dictado' : 'Dictar tarea por voz'}
      >
        <Icon name="mic" size={16} />
      </button>

      <label htmlFor={`input-quick-task-${idPrefix}`} className="sr-only">
        Nueva tarea rápida
      </label>
      <input
        id={`input-quick-task-${idPrefix}`}
        type="text"
        className="task-quick-bar__input"
        placeholder={dictating ? 'Escuchando...' : placeholder}
        value={text}
        disabled={saving}
        onChange={e => setText(e.target.value)}
      />

      <button
        type="button"
        id={`btn-task-options-${idPrefix}`}
        className="task-quick-bar__options"
        onClick={() => {
          const draft = text.trim();
          setText('');
          onOpenFullModal(draft);
        }}
      >
        + Opciones
      </button>

      <button
        type="submit"
        id={`btn-quick-task-submit-${idPrefix}`}
        className="task-quick-bar__send"
        disabled={!text.trim() || saving}
        aria-label="Guardar tarea rápida"
      >
        <Icon name="send" size={16} />
      </button>
    </form>
  );
}

interface TaskCardItemProps {
  task: ConquoTask;
  objectives: Objective[];
  challenges: Challenge[];
  customCategories?: UserCategory[];
  hideObjectiveContext?: boolean;
  onToggleComplete: (task: ConquoTask) => void;
  onEdit: (task: ConquoTask) => void;
  onPauseOrResume: (task: ConquoTask) => void;
  onDelete: (task: ConquoTask) => void;
}

export function TaskCardItem({
  task,
  objectives,
  challenges,
  customCategories = [],
  hideObjectiveContext = false,
  onToggleComplete,
  onEdit,
  onPauseOrResume,
  onDelete,
}: TaskCardItemProps) {
  const isCompleted = task.status === 'completed';
  const isPaused = task.status === 'paused';

  const lineage = resolveTaskLineage(task, objectives, challenges);
  const linkedChallenge = lineage.challenge;
  const linkedObjective = lineage.objective;

  const linkLabel = lineage.hasObjective
    ? hideObjectiveContext
      ? lineage.frontLabel && lineage.frontLabel !== lineage.objectiveTitle
        ? `🗓️ ${lineage.frontLabel}`
        : null
      : lineage.objectiveTitle && lineage.frontLabel && lineage.frontLabel !== lineage.objectiveTitle
        ? `🎯 ${lineage.objectiveTitle} · 🗓️ ${lineage.frontLabel}`
        : lineage.objectiveTitle
          ? `🎯 ${lineage.objectiveTitle}`
          : `🚀 ${lineage.frontLabel}`
    : null;

  const dateLabel = isPaused
    ? '⏸ Pausada'
    : task.due_date
      ? `${formatShortDayMonth(task.due_date)}${
          task.scheduled_time ? ` · ${task.scheduled_time}` : ''
        }`
      : null;

  const effectiveArea: AreaSlug | null = hideObjectiveContext
    ? null
    : task.area || linkedChallenge?.area || linkedObjective?.area || null;
  const areaLabel = effectiveArea ? getAreaLabel(effectiveArea, customCategories) : null;
  const customCat = effectiveArea
    ? customCategories.find(c => c.slug === effectiveArea)
    : undefined;

  const builtinAreaClass =
    effectiveArea === 'bienestar' || effectiveArea === 'finanzas' || effectiveArea === 'relaciones'
      ? `conquo-task-card__area-pill--${effectiveArea}`
      : '';

  const hasMeta = Boolean(linkLabel || dateLabel || areaLabel);

  return (
    <div
      className={`conquo-task-card ${isCompleted ? 'conquo-task-card--completed' : ''} ${
        isPaused ? 'conquo-task-card--paused' : ''
      }`}
    >
      <button
        type="button"
        className={`conquo-task-card__check ${isCompleted ? 'conquo-task-card__check--done' : ''}`}
        disabled={isPaused}
        aria-pressed={isCompleted}
        aria-label={isCompleted ? `Desmarcar ${task.title}` : `Completar ${task.title}`}
        onClick={() => onToggleComplete(task)}
      >
        ✓
      </button>

      <div className="conquo-task-card__body">
        <div className="conquo-task-card__text">
          <span className="conquo-task-card__title" title={task.title}>
            {task.title}
          </span>
          {task.description && (
            <span className="conquo-task-card__desc" title={task.description}>
              {task.description}
            </span>
          )}
        </div>

        {hasMeta && (
          <div className="conquo-task-card__meta">
            {linkLabel && <span className="conquo-task-card__link-badge">{linkLabel}</span>}
            {linkLabel && dateLabel && <span aria-hidden="true">·</span>}
            {dateLabel && <span>{dateLabel}</span>}
            {areaLabel && (
              <span
                className={`conquo-task-card__area-pill ${builtinAreaClass}`}
                style={
                  customCat?.color
                    ? {
                        background: `${customCat.color}1F`,
                        color: customCat.color,
                      }
                    : undefined
                }
              >
                {areaLabel}
              </span>
            )}
          </div>
        )}
      </div>

      {isCompleted && <span className="conquo-task-card__xp">+25 XP</span>}

      <ConquoActionMenu
        ariaLabel={`Opciones de tarea ${task.title}`}
        isPaused={isPaused}
        onEdit={() => onEdit(task)}
        onPauseOrResume={() => onPauseOrResume(task)}
        onDelete={() => onDelete(task)}
      />
    </div>
  );
}
