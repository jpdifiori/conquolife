import { useMemo, useRef, useState } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import { buildAllAreas } from '../data/areas';
import { useSheetExit } from '../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../lib/speech';
import {
  getLocalDateStr,
  resolveObjectiveDisplayTitle,
  shiftDateByDays,
  type AreaSlug,
  type Challenge,
  type Objective,
  type TaskCreatorLaunchConfig,
  type TaskLinkMode,
  type TaskPriority,
  type UserCategory,
} from '../types/conquo';
import './Tasks.css';

interface TaskCreatorSheetProps {
  launch: TaskCreatorLaunchConfig;
  objectives: Objective[];
  challenges: Challenge[];
  customCategories?: UserCategory[];
  selectedDate: string;
  onSaveTask: (payload: {
    editingTaskId?: string;
    title: string;
    description: string | null;
    objective_id: string | null;
    challenge_id: string | null;
    area: AreaSlug | null;
    due_date: string | null;
    scheduled_time: string | null;
    priority: TaskPriority;
  }) => Promise<void>;
  onOpenCreateCategory?: () => void;
  onClose: () => void;
}

export function TaskCreatorSheet({
  launch,
  objectives,
  challenges,
  customCategories = [],
  selectedDate,
  onSaveTask,
  onOpenCreateCategory,
  onClose,
}: TaskCreatorSheetProps) {
  const { backdropRef, requestClose } = useSheetExit(onClose);
  const editing = launch.editingTask || null;

  const activeObjectives = useMemo(
    () => objectives.filter(o => o.status !== 'archived'),
    [objectives]
  );
  const activeChallenges = useMemo(
    () => challenges.filter(c => c.status !== 'completed'),
    [challenges]
  );
  const allAreas = useMemo(() => buildAllAreas(customCategories), [customCategories]);

  const initialMode: TaskLinkMode = editing
    ? editing.challenge_id
      ? 'challenge'
      : editing.objective_id
        ? 'objective'
        : 'free'
    : launch.mode ||
      (launch.challengeId ? 'challenge' : launch.objectiveId ? 'objective' : 'free');

  const [title, setTitle] = useState<string>(editing?.title || launch.initialTitle || '');
  const [description, setDescription] = useState<string>(editing?.description || '');
  const [linkMode, setLinkMode] = useState<TaskLinkMode>(initialMode);
  const [freeArea, setFreeArea] = useState<string>(
    editing && !editing.objective_id && !editing.challenge_id
      ? editing.area || ''
      : launch.initialArea || ''
  );
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string>(
    editing?.objective_id || launch.objectiveId || activeObjectives[0]?.id || ''
  );
  const [selectedChallengeId, setSelectedChallengeId] = useState<string>(
    editing?.challenge_id || launch.challengeId || activeChallenges[0]?.id || ''
  );

  const initialDue = editing ? editing.due_date : launch.initialDueDate ?? null;
  const [dateMode, setDateMode] = useState<'none' | 'specific'>(
    initialDue ? 'specific' : 'none'
  );
  const [dueDate, setDueDate] = useState<string>(initialDue || selectedDate || getLocalDateStr());
  const [scheduledTime, setScheduledTime] = useState<string>(editing?.scheduled_time || '');
  const [priority, setPriority] = useState<TaskPriority>(editing?.priority || 'medium');
  const [saving, setSaving] = useState<boolean>(false);

  const [dictating, setDictating] = useState<boolean>(false);
  const recRef = useRef<SpeechSessionHandle | null>(null);

  const todayStr = getLocalDateStr();
  const tomorrowStr = shiftDateByDays(todayStr, 1);

  const handleToggleMic = () => {
    if (dictating) {
      recRef.current?.stop();
      setDictating(false);
      return;
    }
    const session = startSpanishSpeechDictation({
      onTranscript: chunk => setTitle(prev => (prev ? `${prev} ${chunk}` : chunk)),
      onEnd: () => setDictating(false),
    });
    if (session) {
      recRef.current = session;
      setDictating(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || saving) return;

    recRef.current?.stop();
    setDictating(false);

    let objective_id: string | null = null;
    let challenge_id: string | null = null;
    let area: AreaSlug | null = null;

    if (linkMode === 'challenge' && selectedChallengeId) {
      const ch = challenges.find(c => c.id === selectedChallengeId);
      if (ch) {
        challenge_id = ch.id;
        objective_id = ch.objective_id;
        area = ch.area;
      }
    } else if (linkMode === 'objective' && selectedObjectiveId) {
      const obj = objectives.find(o => o.id === selectedObjectiveId);
      if (obj) {
        objective_id = obj.id;
        area = obj.area;
      }
    } else {
      area = freeArea ? (freeArea as AreaSlug) : null;
    }

    setSaving(true);
    await onSaveTask({
      editingTaskId: editing?.id,
      title: cleanTitle,
      description: description.trim() || null,
      objective_id,
      challenge_id,
      area,
      due_date: dateMode === 'specific' ? dueDate : null,
      scheduled_time: dateMode === 'specific' && scheduledTime ? scheduledTime : null,
      priority,
    });
    setSaving(false);
    requestClose();
  };

  return (
    <div className="obj-sheet-backdrop" ref={backdropRef} onClick={requestClose}>
      <div className="obj-sheet" onClick={e => e.stopPropagation()}>
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <div className="obj-sheet__topbar">
          <span />
          <button
            type="button"
            className="obj-sheet__close-btn"
            onClick={requestClose}
            aria-label="Cerrar creador de tareas"
          >
            <Icon name="close" size={15} />
          </button>
        </div>

        <div className="obj-sheet__body">
          <div className="fig-lime-pill-brush">
            <svg viewBox="0 0 180 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M8 10C38 5 144 5 172 10C177 13 176 26 169 34C161 38 122 37 88 37C48 37 16 38 10 32C4 26 3 13 8 10Z"
                fill="#D1FF74"
              />
            </svg>
            <span>{editing ? 'EDITAR TAREA' : 'NUEVA TAREA'}</span>
          </div>

          <h2 className="obj-sheet__serif-heading">
            {editing ? (
              <>
                Ajustá los detalles de <strong>tu tarea.</strong>
              </>
            ) : (
              <>
                ¿Qué acción concreta <strong>querés ejecutar?</strong>
              </>
            )}
          </h2>

          <form className="task-sheet-form" onSubmit={handleSubmit}>
            {/* 1. Título + Dictado por voz */}
            <div className="task-sheet-field">
              <label htmlFor="input-task-creator-title" className="task-sheet-label">
                Tarea *
              </label>
              <div className="task-sheet-title-box">
                <input
                  id="input-task-creator-title"
                  type="text"
                  required
                  placeholder={
                    dictating
                      ? 'Escuchando...'
                      : 'Ej: Abrir cuenta comitente / Sacar turno médico'
                  }
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  className={`task-quick-bar__mic ${dictating ? 'task-quick-bar__mic--active' : ''}`}
                  onClick={handleToggleMic}
                  aria-label={dictating ? 'Detener dictado' : 'Dictar título'}
                >
                  <Icon name="mic" size={16} />
                </button>
              </div>
            </div>

            {/* Notas opcionales */}
            <div className="task-sheet-field">
              <label htmlFor="input-task-creator-desc" className="task-sheet-label">
                Detalle opcional
              </label>
              <textarea
                id="input-task-creator-desc"
                className="task-sheet-desc"
                rows={2}
                placeholder="Pasos breves, link o recordatorio útil..."
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </div>

            {/* 2. ¿Dónde querés asociarla? */}
            <div className="task-sheet-field">
              <span className="task-sheet-label">¿Dónde querés asociarla?</span>
              <div className="task-mode-grid" role="group" aria-label="Asociación de la tarea">
                <button
                  type="button"
                  id="btn-task-mode-free"
                  className={`task-mode-pill ${linkMode === 'free' ? 'task-mode-pill--active' : ''}`}
                  onClick={() => setLinkMode('free')}
                >
                  ⚡ Solo tarea
                </button>
                <button
                  type="button"
                  id="btn-task-mode-objective"
                  className={`task-mode-pill ${
                    linkMode === 'objective' ? 'task-mode-pill--active' : ''
                  }`}
                  disabled={activeObjectives.length === 0}
                  onClick={() => {
                    setLinkMode('objective');
                    if (!selectedObjectiveId && activeObjectives[0]) {
                      setSelectedObjectiveId(activeObjectives[0].id);
                    }
                  }}
                >
                  🎯 Objetivo
                </button>
                <button
                  type="button"
                  id="btn-task-mode-challenge"
                  className={`task-mode-pill ${
                    linkMode === 'challenge' ? 'task-mode-pill--active' : ''
                  }`}
                  disabled={activeChallenges.length === 0}
                  onClick={() => {
                    setLinkMode('challenge');
                    if (!selectedChallengeId && activeChallenges[0]) {
                      setSelectedChallengeId(activeChallenges[0].id);
                    }
                  }}
                >
                  🚀 Desafío
                </button>
              </div>

              {linkMode === 'free' && (
                <div className="task-sheet-field">
                  <div className="task-status-filter-row">
                    <label htmlFor="select-task-free-area" className="conquo-tasks-block__sub">
                      Categoría opcional (suma a tus anillos semanales):
                    </label>
                    {onOpenCreateCategory && (
                      <button
                        type="button"
                        className="conquo-tasks-block__link"
                        onClick={onOpenCreateCategory}
                      >
                        + Categoría
                      </button>
                    )}
                  </div>
                  <select
                    id="select-task-free-area"
                    className="task-sheet-select"
                    value={freeArea}
                    onChange={e => setFreeArea(e.target.value)}
                  >
                    <option value="">Sin categoría específica</option>
                    {allAreas.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {linkMode === 'objective' && activeObjectives.length > 0 && (
                <select
                  id="select-task-objective"
                  className="task-sheet-select"
                  value={selectedObjectiveId}
                  onChange={e => setSelectedObjectiveId(e.target.value)}
                >
                  {activeObjectives.map(obj => {
                    const linkedCh = challenges.find(c => c.objective_id === obj.id);
                    return (
                      <option key={obj.id} value={obj.id}>
                        🎯 {resolveObjectiveDisplayTitle(obj, linkedCh)}
                      </option>
                    );
                  })}
                </select>
              )}

              {linkMode === 'challenge' && activeChallenges.length > 0 && (
                <select
                  id="select-task-challenge"
                  className="task-sheet-select"
                  value={selectedChallengeId}
                  onChange={e => setSelectedChallengeId(e.target.value)}
                >
                  {activeChallenges.map(ch => (
                    <option key={ch.id} value={ch.id}>
                      🚀 {ch.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 3. ¿Cuándo mostrarla en Inicio? */}
            <div className="task-sheet-field">
              <span className="task-sheet-label">¿Cuándo mostrarla en Inicio?</span>
              <div className="task-date-mode-grid">
                <button
                  type="button"
                  id="btn-task-date-none"
                  className={`task-date-mode-btn ${
                    dateMode === 'none' ? 'task-date-mode-btn--active' : ''
                  }`}
                  onClick={() => setDateMode('none')}
                >
                  ♾️ Sin fecha (siempre visible)
                </button>
                <button
                  type="button"
                  id="btn-task-date-specific"
                  className={`task-date-mode-btn ${
                    dateMode === 'specific' ? 'task-date-mode-btn--active' : ''
                  }`}
                  onClick={() => setDateMode('specific')}
                >
                  📅 Día específico
                </button>
              </div>

              {dateMode === 'specific' && (
                <>
                  <div className="task-date-quick-row">
                    <button
                      type="button"
                      className={`task-date-chip ${dueDate === todayStr ? 'task-date-chip--active' : ''}`}
                      onClick={() => setDueDate(todayStr)}
                    >
                      Hoy
                    </button>
                    <button
                      type="button"
                      className={`task-date-chip ${
                        dueDate === tomorrowStr ? 'task-date-chip--active' : ''
                      }`}
                      onClick={() => setDueDate(tomorrowStr)}
                    >
                      Mañana
                    </button>
                  </div>

                  <div className="task-date-inputs-row">
                    <input
                      type="date"
                      id="input-task-due-date"
                      value={dueDate}
                      onChange={e => {
                        if (e.target.value) setDueDate(e.target.value);
                      }}
                      aria-label="Fecha de la tarea"
                    />
                    <input
                      type="time"
                      id="input-task-scheduled-time"
                      value={scheduledTime}
                      onChange={e => setScheduledTime(e.target.value)}
                      aria-label="Hora opcional"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Prioridad */}
            <div className="task-sheet-field">
              <span className="task-sheet-label">Prioridad</span>
              <div className="task-mode-grid">
                {(['low', 'medium', 'high'] as TaskPriority[]).map(p => (
                  <button
                    key={p}
                    type="button"
                    className={`task-mode-pill ${priority === p ? 'task-mode-pill--active' : ''}`}
                    onClick={() => setPriority(p)}
                  >
                    {p === 'low' ? 'Suave' : p === 'medium' ? 'Normal' : '🔥 Alta'}
                  </button>
                ))}
              </div>
            </div>

            <div className="obj-sheet__footer">
              <Button type="submit" disabled={!title.trim() || saving} id="btn-save-task">
                {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Guardar tarea'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
