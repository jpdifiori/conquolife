import { useState, useEffect, useMemo, useRef, useCallback, useId } from 'react';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { animateElementClose } from '../lib/motion';
import {
  formatMonthYearLabel,
  formatSlashDate,
  getLocalDateStr,
  getMonthCalendarGrid,
  parseLocalDate,
  type AreaSlug,
  type ChallengeEditPatch,
  type ObjectiveEditPatch,
  type PausePeriodPayload,
  type UserCategory,
} from '../types/conquo';

export const CONQUO_WEEK_DAYS_CHECK = [
  { day: 1, short: 'Lun', pill: 'L' },
  { day: 2, short: 'Mar', pill: 'M' },
  { day: 3, short: 'Mie', pill: 'X' },
  { day: 4, short: 'Jue', pill: 'J' },
  { day: 5, short: 'Vie', pill: 'V' },
  { day: 6, short: 'Sab', pill: 'S' },
  { day: 0, short: 'Dom', pill: 'D' },
];

export const CONQUO_DELETE_REASONS = [
  'No es el momento',
  'Me arrepentí',
  'No creo lograrlo',
  'Otro motivo',
];

export const CONQUO_AREA_OPTIONS: { id: AreaSlug; label: string }[] = [
  { id: 'relaciones', label: 'Relaciones' },
  { id: 'bienestar', label: 'Bienestar' },
  { id: 'finanzas', label: 'Finanzas' },
];

export const CONQUO_DURATION_WEEKS_OPTIONS = [2, 4, 6, 8];

const SUPPORTS_INVOKER_COMMANDS =
  typeof HTMLButtonElement !== 'undefined' &&
  'commandForElement' in HTMLButtonElement.prototype;

/* ==========================================================================
   1. Shared PAUSADO Brush Badge (Used identically on Objective & Challenge detail)
   ========================================================================== */

export function ConquoPausedBrushBadge({ id }: { id?: string }) {
  return (
    <div className="fig-paused-brush-pill" id={id}>
      <svg viewBox="0 0 164 36" fill="none" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M8 8C36 4 128 4 156 8C161 11 160 24 153 31C145 34 112 33 82 33C46 33 16 34 10 29C4 24 3 11 8 8Z"
          fill="#FFE2BE"
        />
      </svg>
      <span>PAUSADO</span>
    </div>
  );
}

/* ==========================================================================
   2. Shared ••• Top-Layer Action Menu (Editar / Pausar|Activar / Eliminar)
      Used identically on Objectives, Challenges, and Activities.
   ========================================================================== */

export function ConquoActionMenu({
  ariaLabel,
  triggerIdProp,
  isPaused,
  canDelete = true,
  onEdit,
  onPauseOrResume,
  onDelete,
}: {
  ariaLabel: string;
  triggerIdProp?: string;
  isPaused: boolean;
  canDelete?: boolean;
  onEdit: () => void;
  onPauseOrResume: () => void;
  onDelete?: () => void;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-g]/g, '');
  const triggerId = triggerIdProp || `menu-trig-${reactId}`;
  const menuId = `menu-pop-${reactId}`;
  const anchorToken = `--menu-anchor-${reactId}`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const pointerDownRef = useRef<boolean>(false);
  const enterOnOpenRef = useRef<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);

  const getEnabledItems = useCallback((): HTMLButtonElement[] => {
    const group = groupRef.current;
    if (!group) return [];
    return Array.from(group.querySelectorAll<HTMLButtonElement>('button')).filter(
      btn => !btn.disabled
    );
  }, []);

  const hideMenu = useCallback((fromPointer: boolean) => {
    const pop = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
    if (pop?.hidePopover) {
      try {
        pop.hidePopover();
      } catch {
        // Already closed
      }
    }
    if (fromPointer) {
      triggerRef.current?.blur();
    } else {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    const group = groupRef.current;
    if (!group || 'focusGroup' in HTMLElement.prototype) return;

    group.setAttribute('role', 'menu');
    group.querySelectorAll('button:not([role])').forEach(btn => {
      btn.setAttribute('role', 'menuitem');
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const items = getEnabledItems();
      if (items.length === 0) return;
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const baseIdx = current < 0 ? 0 : current;
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : (baseIdx + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
      event.preventDefault();
      event.stopImmediatePropagation();
      items[next]?.focus({ preventScroll: true });
    };

    group.addEventListener('keydown', onKeyDown, true);
    return () => group.removeEventListener('keydown', onKeyDown, true);
  }, [getEnabledItems, canDelete]);

  useEffect(() => {
    const pop = popoverRef.current;
    const trig = triggerRef.current;
    if (!pop || !trig) return;

    trig.style.setProperty('anchor-name', anchorToken);
    pop.style.setProperty('position-anchor', anchorToken);

    const onToggle = (ev: Event) => {
      const nextState = (ev as Event & { newState?: string }).newState;
      const openNow =
        nextState !== undefined
          ? nextState === 'open'
          : pop.matches(':popover-open, .\\:popover-open');
      setIsOpen(openNow);

      if (openNow) {
        if (!window.CSS?.supports?.('position-area', 'block-end')) {
          const rect = trig.getBoundingClientRect();
          const menuW = pop.offsetWidth || 196;
          const menuH = pop.offsetHeight || 150;
          const clampedLeft = Math.max(
            12,
            Math.min(window.innerWidth - menuW - 12, rect.right - menuW)
          );
          const spaceBelow = window.innerHeight - rect.bottom;
          const top =
            spaceBelow >= menuH + 16 ? rect.bottom + 6 : Math.max(12, rect.top - menuH - 6);
          pop.style.left = `${clampedLeft}px`;
          pop.style.top = `${top}px`;
        }

        if (enterOnOpenRef.current) {
          enterOnOpenRef.current = false;
          window.requestAnimationFrame(() => {
            getEnabledItems()[0]?.focus({ preventScroll: true });
          });
        }
      } else {
        enterOnOpenRef.current = false;
      }
    };

    const onFocusIn = (ev: FocusEvent) => {
      if (!pop.matches(':popover-open, .\\:popover-open')) return;
      const target = ev.target as Node | null;
      if (target && !pop.contains(target) && !trig.contains(target)) {
        hideMenu(true);
      }
    };

    pop.addEventListener('toggle', onToggle);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      pop.removeEventListener('toggle', onToggle);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [anchorToken, getEnabledItems, hideMenu]);

  const invokerAttrs: Record<string, string> = SUPPORTS_INVOKER_COMMANDS
    ? { commandfor: menuId, command: 'toggle-popover' }
    : { popovertarget: menuId };

  return (
    <div className="fig-menu-anchor" onClick={e => e.stopPropagation()}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className="fig-dots-trigger"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen ? 'true' : 'false'}
        {...invokerAttrs}
        onPointerDown={() => {
          pointerDownRef.current = true;
        }}
        onClick={() => {
          if (!pointerDownRef.current) {
            enterOnOpenRef.current = true;
          }
          pointerDownRef.current = false;
        }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            enterOnOpenRef.current = true;
            if (!isOpen) {
              triggerRef.current?.click();
            } else {
              getEnabledItems()[0]?.focus({ preventScroll: true });
            }
          }
        }}
      >
        <Icon name="dots" size={20} />
      </button>

      <div
        ref={popoverRef}
        id={menuId}
        className="fig-popover-menu"
        {...({ popover: 'auto' } as Record<string, string>)}
        onKeyDown={e => {
          if (e.key === 'Tab') {
            hideMenu(true);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            hideMenu(false);
          }
        }}
      >
        <div
          ref={groupRef}
          className="fig-popover-menu__group"
          aria-labelledby={triggerId}
          {...({ focusgroup: 'menu nomemory' } as Record<string, string>)}
        >
          <button
            type="button"
            className="fig-popover-menu__item"
            onPointerMove={e => e.currentTarget.focus({ preventScroll: true })}
            onClick={e => {
              const fromPointer = e.detail > 0;
              hideMenu(fromPointer);
              onEdit();
            }}
          >
            <span>Editar</span>
            <span className="fig-popover-menu__icon" aria-hidden="true">
              <Icon name="pencil" size={18} />
            </span>
          </button>

          <hr />

          <button
            type="button"
            className="fig-popover-menu__item"
            onPointerMove={e => e.currentTarget.focus({ preventScroll: true })}
            onClick={e => {
              const fromPointer = e.detail > 0;
              hideMenu(fromPointer);
              onPauseOrResume();
            }}
          >
            <span>{isPaused ? 'Activar' : 'Pausar'}</span>
            <span className="fig-popover-menu__icon" aria-hidden="true">
              <Icon name={isPaused ? 'play-circle' : 'pause-circle'} size={19} />
            </span>
          </button>

          {canDelete && onDelete && (
            <>
              <hr />
              <button
                type="button"
                className="fig-popover-menu__item fig-popover-menu__item--danger"
                onPointerMove={e => e.currentTarget.focus({ preventScroll: true })}
                onClick={e => {
                  const fromPointer = e.detail > 0;
                  hideMenu(fromPointer);
                  onDelete();
                }}
              >
                <span>Eliminar</span>
                <span className="fig-popover-menu__icon" aria-hidden="true">
                  <Icon name="trash" size={18} />
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   3. Shared Card Footer Status & Quick Actions Bar (Figma Flow 6)
      Used identically on BOTH Objective cards and Challenge cards!
   ========================================================================== */

export function ConquoStatusActionBar({
  entityNoun,
  statusMod,
  statusLabel,
  isPausedOrPartial,
  onEdit,
  onPauseOrResume,
  onDelete,
}: {
  entityNoun: 'objetivo' | 'desafío';
  statusMod: 'active' | 'paused' | 'partial' | 'completed';
  statusLabel: string;
  isPausedOrPartial: boolean;
  onEdit: () => void;
  onPauseOrResume: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={`fig-challenge-card__bar fig-challenge-card__bar--${statusMod}`}>
      <span className="fig-challenge-card__status">{statusLabel}</span>

      <div className="fig-challenge-card__actions" onClick={e => e.stopPropagation()}>
        <button
          type="button"
          className="fig-challenge-icon-btn"
          onClick={onEdit}
          aria-label={`Editar ${entityNoun}`}
        >
          <Icon name="pencil" size={18} />
        </button>

        <button
          type="button"
          className="fig-challenge-icon-btn"
          onClick={onPauseOrResume}
          aria-label={isPausedOrPartial ? `Reactivar ${entityNoun}` : `Pausar ${entityNoun}`}
        >
          <Icon name={isPausedOrPartial ? 'play-circle' : 'pause-circle'} size={19} />
        </button>

        <button
          type="button"
          className="fig-challenge-icon-btn"
          onClick={onDelete}
          aria-label={`Eliminar ${entityNoun}`}
        >
          <Icon name="trash" size={18} />
        </button>
      </div>
    </div>
  );
}

/* ==========================================================================
   4. Shared Edit Sheet ("Editá tu objetivo" / "Editá tu desafío" — Flow 8)
   ========================================================================== */

export function ConquoEditEntitySheet({
  entityKind,
  initialValues,
  customCategories = [],
  onOpenCreateCategory,
  onSaveObjective,
  onSaveChallenge,
  onClose,
}: {
  entityKind: 'objective' | 'challenge';
  initialValues: {
    title: string;
    statement: string;
    motivation: string;
    area: AreaSlug;
    topic: string;
    duration_weeks?: number;
    target_date?: string | null;
    target_date_tbd?: boolean;
    target_period_label?: string | null;
    success_criteria?: string | null;
    is_measurable?: boolean;
    metric_name?: string | null;
    metric_unit?: string | null;
    baseline_value?: number | null;
    target_value?: number | null;
    front_label?: string | null;
    verifiable_outcome?: string | null;
    start_date?: string | null;
    end_date?: string | null;
  };
  customCategories?: UserCategory[];
  onOpenCreateCategory?: () => void;
  onSaveObjective?: (patch: ObjectiveEditPatch) => Promise<void>;
  onSaveChallenge?: (patch: ChallengeEditPatch) => Promise<void>;
  onClose: () => void;
}) {
  const areaChoices = useMemo(() => {
    const merged = [...CONQUO_AREA_OPTIONS];
    for (const c of customCategories) {
      if (!merged.some(m => m.id === c.slug)) {
        merged.push({ id: c.slug, label: c.name });
      }
    }
    return merged;
  }, [customCategories]);
  const backdropRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState<string>(initialValues.title);
  const [statement, setStatement] = useState<string>(initialValues.statement);
  const [motivation, setMotivation] = useState<string>(initialValues.motivation);
  const [area, setArea] = useState<AreaSlug>(initialValues.area);
  const [topic, setTopic] = useState<string>(initialValues.topic);
  const [durationWeeks, setDurationWeeks] = useState<number>(initialValues.duration_weeks || 4);

  // Objective destination fields
  const [targetDate, setTargetDate] = useState<string>(initialValues.target_date || '');
  const [targetDateTbd, setTargetDateTbd] = useState<boolean>(
    Boolean(initialValues.target_date_tbd)
  );
  const [targetPeriodLabel, setTargetPeriodLabel] = useState<string>(
    initialValues.target_period_label || ''
  );
  const [successCriteria, setSuccessCriteria] = useState<string>(
    initialValues.success_criteria || ''
  );
  const [isMeasurable, setIsMeasurable] = useState<boolean>(Boolean(initialValues.is_measurable));
  const [metricName, setMetricName] = useState<string>(initialValues.metric_name || '');
  const [metricUnit, setMetricUnit] = useState<string>(initialValues.metric_unit || '');
  const [baselineValueStr, setBaselineValueStr] = useState<string>(
    initialValues.baseline_value !== null && initialValues.baseline_value !== undefined
      ? String(initialValues.baseline_value)
      : ''
  );
  const [targetValueStr, setTargetValueStr] = useState<string>(
    initialValues.target_value !== null && initialValues.target_value !== undefined
      ? String(initialValues.target_value)
      : ''
  );

  // Challenge 4-week block fields
  const [frontLabel, setFrontLabel] = useState<string>(initialValues.front_label || '');
  const [verifiableOutcome, setVerifiableOutcome] = useState<string>(
    initialValues.verifiable_outcome || ''
  );
  const [startDate, setStartDate] = useState<string>(initialValues.start_date || '');
  const [endDate, setEndDate] = useState<string>(initialValues.end_date || '');

  const [saving, setSaving] = useState<boolean>(false);

  const requestClose = useCallback(() => {
    void animateElementClose(backdropRef.current, onClose);
  }, [onClose]);

  const isObjective = entityKind === 'objective';
  const entityLabel = isObjective ? 'tu objetivo' : 'tu desafío';
  const sheetId = isObjective ? 'edit-objective-sheet' : 'edit-challenge-sheet';

  const parseOptionalNum = (raw: string): number | null => {
    const trimmed = raw.trim().replace(',', '.');
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const hasChanges =
    title.trim() !== initialValues.title.trim() ||
    statement.trim() !== initialValues.statement.trim() ||
    motivation.trim() !== initialValues.motivation.trim() ||
    area !== initialValues.area ||
    topic.trim() !== initialValues.topic.trim() ||
    (isObjective &&
      (targetDate !== (initialValues.target_date || '') ||
        targetDateTbd !== Boolean(initialValues.target_date_tbd) ||
        targetPeriodLabel.trim() !== (initialValues.target_period_label || '').trim() ||
        successCriteria.trim() !== (initialValues.success_criteria || '').trim() ||
        isMeasurable !== Boolean(initialValues.is_measurable) ||
        metricName.trim() !== (initialValues.metric_name || '').trim() ||
        metricUnit.trim() !== (initialValues.metric_unit || '').trim() ||
        parseOptionalNum(baselineValueStr) !== (initialValues.baseline_value ?? null) ||
        parseOptionalNum(targetValueStr) !== (initialValues.target_value ?? null))) ||
    (!isObjective &&
      (durationWeeks !== (initialValues.duration_weeks || 4) ||
        frontLabel.trim() !== (initialValues.front_label || '').trim() ||
        verifiableOutcome.trim() !== (initialValues.verifiable_outcome || '').trim() ||
        startDate !== (initialValues.start_date || '') ||
        endDate !== (initialValues.end_date || '')));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !hasChanges || saving) return;
    setSaving(true);
    const basePatch: ObjectiveEditPatch = {
      title: title.trim(),
      statement: statement.trim(),
      motivation: motivation.trim(),
      area,
      topic: topic.trim(),
      ...(isObjective
        ? {
            target_date: targetDateTbd ? null : targetDate || null,
            target_date_tbd: targetDateTbd,
            target_period_label: targetPeriodLabel.trim() || null,
            success_criteria: successCriteria.trim() || null,
            is_measurable: isMeasurable,
            metric_name: isMeasurable ? metricName.trim() || null : null,
            metric_unit: isMeasurable ? metricUnit.trim() || null : null,
            baseline_value: isMeasurable ? parseOptionalNum(baselineValueStr) : null,
            target_value: isMeasurable ? parseOptionalNum(targetValueStr) : null,
          }
        : {}),
    };
    if (isObjective) {
      await onSaveObjective?.(basePatch);
    } else {
      await onSaveChallenge?.({
        ...basePatch,
        duration_weeks: durationWeeks,
        front_label: frontLabel.trim() || null,
        verifiable_outcome: verifiableOutcome.trim() || null,
        start_date: startDate || null,
        end_date: endDate || null,
      });
    }
    setSaving(false);
  };

  return (
    <div className="fig-subsheet-backdrop" ref={backdropRef} onClick={requestClose}>
      <div
        className="fig-subsheet fig-edit-challenge-sheet"
        onClick={e => e.stopPropagation()}
        id={sheetId}
      >
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <h3 className="fig-subsheet__title" id="edit-entity-heading">
          Editá <strong>{entityLabel}</strong>
        </h3>

        <div className="fig-sheet-lime-line" />

        <form
          className="fig-edit-challenge-form"
          aria-labelledby="edit-entity-heading"
          onSubmit={handleSubmit}
        >
          <div className="fig-edit-field-group">
            <label
              htmlFor={isObjective ? 'input-edit-objective-title' : 'input-edit-challenge-title'}
              className="fig-delete-reasons__label"
            >
              {isObjective ? 'Nombre del objetivo (resultado deseado)' : 'Nombre del desafío'}
            </label>
            <input
              id={isObjective ? 'input-edit-objective-title' : 'input-edit-challenge-title'}
              name="entity_title"
              type="text"
              required
              className="fig-underline-input"
              placeholder={isObjective ? 'Ej: Completar El Cruce 2027' : 'Ej: Base aeróbica Carrera'}
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                  e.preventDefault();
                }
              }}
              autoFocus
            />
          </div>

          {!isObjective && (
            <>
              <div className="fig-edit-field-group">
                <label htmlFor="input-edit-challenge-front" className="fig-delete-reasons__label">
                  Frente de ejecución
                </label>
                <input
                  id="input-edit-challenge-front"
                  name="challenge_front"
                  type="text"
                  className="fig-underline-input"
                  placeholder="Ej: Carrera, Fuerza, Alimentación, Ahorro, Vínculo..."
                  value={frontLabel}
                  onChange={e => setFrontLabel(e.target.value)}
                />
              </div>

              <div className="fig-edit-field-group">
                <label htmlFor="input-edit-challenge-outcome" className="fig-delete-reasons__label">
                  Resultado verificable del bloque
                </label>
                <textarea
                  id="input-edit-challenge-outcome"
                  name="challenge_verifiable_outcome"
                  rows={2}
                  className="fig-edit-textarea"
                  placeholder="Ej: Sostener 3 salidas por semana y registrar volumen real"
                  value={verifiableOutcome}
                  onChange={e => setVerifiableOutcome(e.target.value)}
                />
              </div>

              <div className="fig-edit-dates-grid">
                <div className="fig-edit-field-group">
                  <label htmlFor="input-edit-challenge-start" className="fig-delete-reasons__label">
                    Fecha inicio
                  </label>
                  <input
                    id="input-edit-challenge-start"
                    type="date"
                    className="fig-underline-input"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                  />
                </div>
                <div className="fig-edit-field-group">
                  <label htmlFor="input-edit-challenge-end" className="fig-delete-reasons__label">
                    Fecha fin
                  </label>
                  <input
                    id="input-edit-challenge-end"
                    type="date"
                    className="fig-underline-input"
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          <div className="fig-edit-field-group">
            <label
              htmlFor={
                isObjective ? 'input-edit-objective-statement' : 'input-edit-challenge-statement'
              }
              className="fig-delete-reasons__label"
            >
              {isObjective ? 'Descripción del objetivo' : 'Descripción del objetivo asociado'}
            </label>
            <textarea
              id={
                isObjective ? 'input-edit-objective-statement' : 'input-edit-challenge-statement'
              }
              name="entity_statement"
              rows={2}
              className="fig-edit-textarea"
              placeholder={
                isObjective
                  ? 'Describí qué querés alcanzar con este objetivo...'
                  : 'Describí en qué consiste tu objetivo asociado...'
              }
              value={statement}
              onChange={e => setStatement(e.target.value)}
            />
          </div>

          {isObjective && (
            <>
              <div className="fig-edit-field-group">
                <label htmlFor="input-edit-objective-criteria" className="fig-delete-reasons__label">
                  Criterio de éxito (¿qué define que lo lograste?)
                </label>
                <textarea
                  id="input-edit-objective-criteria"
                  name="objective_success_criteria"
                  rows={2}
                  className="fig-edit-textarea"
                  placeholder="Ej: Cruzar la meta y terminar las 3 etapas de la carrera."
                  value={successCriteria}
                  onChange={e => setSuccessCriteria(e.target.value)}
                />
              </div>

              <div className="fig-edit-field-group">
                <div className="fig-edit-inline-check-row">
                  <span className="fig-delete-reasons__label">Fecha objetivo</span>
                  <label className="fig-edit-tbd-toggle">
                    <input
                      type="checkbox"
                      id="chk-edit-objective-tbd"
                      checked={targetDateTbd}
                      onChange={e => setTargetDateTbd(e.target.checked)}
                    />
                    <span>Fecha por confirmar</span>
                  </label>
                </div>

                {!targetDateTbd ? (
                  <input
                    id="input-edit-objective-target-date"
                    type="date"
                    className="fig-underline-input"
                    value={targetDate}
                    onChange={e => setTargetDate(e.target.value)}
                  />
                ) : (
                  <input
                    id="input-edit-objective-period-label"
                    type="text"
                    className="fig-underline-input"
                    placeholder="Período estimado opcional (ej: Diciembre 2027)"
                    value={targetPeriodLabel}
                    onChange={e => setTargetPeriodLabel(e.target.value)}
                  />
                )}
              </div>

              <div className="fig-edit-field-group">
                <label className="fig-edit-tbd-toggle">
                  <input
                    type="checkbox"
                    id="chk-edit-objective-measurable"
                    checked={isMeasurable}
                    onChange={e => setIsMeasurable(e.target.checked)}
                  />
                  <span>Objetivo cuantificable (métrica, punto de partida y valor meta)</span>
                </label>

                {isMeasurable && (
                  <div className="fig-edit-dates-grid" style={{ marginTop: 8 }}>
                    <input
                      type="text"
                      className="fig-underline-input"
                      placeholder="Métrica (ej: Distancia, Ahorro)"
                      value={metricName}
                      onChange={e => setMetricName(e.target.value)}
                    />
                    <input
                      type="text"
                      className="fig-underline-input"
                      placeholder="Unidad (ej: km, USD)"
                      value={metricUnit}
                      onChange={e => setMetricUnit(e.target.value)}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      className="fig-underline-input"
                      placeholder="Punto de partida (ej: 10)"
                      value={baselineValueStr}
                      onChange={e => setBaselineValueStr(e.target.value)}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      className="fig-underline-input"
                      placeholder="Valor objetivo (ej: 100)"
                      value={targetValueStr}
                      onChange={e => setTargetValueStr(e.target.value)}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          <div className="fig-edit-field-group">
            <label
              htmlFor={
                isObjective ? 'input-edit-objective-motivation' : 'input-edit-challenge-motivation'
              }
              className="fig-delete-reasons__label"
            >
              Motivación personal (opcional)
            </label>
            <textarea
              id={
                isObjective ? 'input-edit-objective-motivation' : 'input-edit-challenge-motivation'
              }
              name="entity_motivation"
              rows={2}
              className="fig-edit-textarea"
              placeholder={`¿Por qué es importante lograr ${
                isObjective ? 'este objetivo' : 'este desafío'
              } para vos?`}
              value={motivation}
              onChange={e => setMotivation(e.target.value)}
            />
          </div>

          <fieldset className="fig-edit-fieldset">
            <legend className="fig-delete-reasons__label">
              {isObjective ? 'Categoría del objetivo' : 'Categoría del desafío'}
            </legend>
            <div className="fig-edit-radio-pills">
              {areaChoices.map(opt => {
                const radioId = `edit-area-${entityKind}-${opt.id}`;
                const checked = area === opt.id;
                return (
                  <div key={opt.id} className="fig-edit-radio-item">
                    <input
                      type="radio"
                      id={radioId}
                      name="entity_area"
                      value={opt.id}
                      checked={checked}
                      onChange={() => setArea(opt.id)}
                      className="visually-hidden-input"
                    />
                    <label
                      htmlFor={radioId}
                      className={`fig-edit-choice-pill ${
                        checked ? 'fig-edit-choice-pill--active' : ''
                      }`}
                    >
                      {opt.label}
                    </label>
                  </div>
                );
              })}

              {onOpenCreateCategory && (
                <button
                  type="button"
                  className="fig-edit-choice-pill fig-edit-choice-pill--add"
                  onClick={onOpenCreateCategory}
                  aria-label="Crear nueva categoría"
                >
                  <Icon name="plus" size={14} />
                  <span>Nueva</span>
                </button>
              )}
            </div>
          </fieldset>

          <div className="fig-edit-field-group">
            <label
              htmlFor={isObjective ? 'input-edit-objective-topic' : 'input-edit-challenge-topic'}
              className="fig-delete-reasons__label"
            >
              Tema o subcategoría
            </label>
            <input
              id={isObjective ? 'input-edit-objective-topic' : 'input-edit-challenge-topic'}
              name="entity_topic"
              type="text"
              className="fig-underline-input"
              placeholder="Ej: Trail running, Ahorro e inversión, Vínculos..."
              value={topic}
              onChange={e => setTopic(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                  e.preventDefault();
                }
              }}
            />
          </div>

          {!isObjective && (
            <fieldset className="fig-edit-fieldset">
              <legend className="fig-delete-reasons__label">Duración del bloque</legend>
              <div className="fig-edit-radio-pills">
                {CONQUO_DURATION_WEEKS_OPTIONS.map(wks => {
                  const radioId = `edit-weeks-${wks}`;
                  const checked = durationWeeks === wks;
                  return (
                    <div key={wks} className="fig-edit-radio-item">
                      <input
                        type="radio"
                        id={radioId}
                        name="challenge_duration_weeks"
                        value={wks}
                        checked={checked}
                        onChange={() => setDurationWeeks(wks)}
                        className="visually-hidden-input"
                      />
                      <label
                        htmlFor={radioId}
                        className={`fig-edit-choice-pill ${
                          checked ? 'fig-edit-choice-pill--active' : ''
                        }`}
                      >
                        {wks} sem
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="fig-sheet-lime-line" />

          <div className="fig-sheet-pill-actions">
            <button
              type="submit"
              id={isObjective ? 'btn-edit-objective-apply' : 'btn-edit-challenge-apply'}
              className="fig-sheet-dark-pill"
              disabled={saving || !title.trim() || !hasChanges}
            >
              {saving ? 'Aplicando...' : 'Aplicar'}
            </button>
            <button type="button" className="fig-sheet-outline-pill" onClick={requestClose}>
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ==========================================================================
   5. Shared Pause Period Sheet ("Pausá tu objetivo" / "Pausá tu desafío" / "Pausá la actividad")
   ========================================================================== */

export function PausePeriodSheet({
  targetLabel,
  initialStart,
  initialEnd,
  onApply,
  onClose,
}: {
  targetLabel: 'tu objetivo' | 'tu desafío' | 'la actividad' | 'tu tarea';
  initialStart?: string | null;
  initialEnd?: string | null;
  onApply: (period: PausePeriodPayload) => Promise<void>;
  onClose: () => void;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const todayStr = getLocalDateStr();
  const todayDate = parseLocalDate(todayStr);

  const [pauseStart, setPauseStart] = useState<string>(initialStart || '');
  const [pauseEnd, setPauseEnd] = useState<string>(initialEnd || '');
  const [openPicker, setOpenPicker] = useState<null | 'start' | 'end'>(null);
  const [viewYear, setViewYear] = useState<number>(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(todayDate.getMonth());
  const [saving, setSaving] = useState<boolean>(false);

  const requestClose = useCallback(() => {
    void animateElementClose(backdropRef.current, onClose);
  }, [onClose]);

  const monthCells = useMemo(
    () => getMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthLabel = useMemo(
    () => formatMonthYearLabel(new Date(viewYear, viewMonth, 1, 12, 0, 0)),
    [viewYear, viewMonth]
  );

  const stepMonth = (delta: -1 | 1) => {
    const next = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const activeSelectedDate =
    openPicker === 'end' ? pauseEnd || pauseStart || todayStr : pauseStart || todayStr;

  const handleSelectDay = (dateStr: string) => {
    if (openPicker === 'start') {
      setPauseStart(dateStr);
      if (pauseEnd && pauseEnd < dateStr) {
        setPauseEnd('');
      }
      setOpenPicker(null);
    } else if (openPicker === 'end') {
      if (pauseStart && dateStr < pauseStart) {
        setPauseStart(dateStr);
      } else {
        setPauseEnd(dateStr);
      }
      setOpenPicker(null);
    }
  };

  const canApply = Boolean(pauseStart) && !saving;

  return (
    <div className="fig-subsheet-backdrop" ref={backdropRef} onClick={requestClose}>
      <div
        className="fig-subsheet fig-pause-sheet"
        onClick={e => e.stopPropagation()}
        id="pause-period-sheet"
      >
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <h3 className="fig-subsheet__title">
          Pausá <strong>{targetLabel}</strong>
        </h3>

        <div className="fig-sheet-lime-line" />

        <div className="fig-pause-period-section">
          <span className="fig-delete-reasons__label">Seleccioná el período</span>

          <div className="fig-pause-pills-grid">
            <div className="fig-pause-pill-col">
              <button
                type="button"
                id="btn-pause-start-pill"
                className={`fig-pause-select-pill ${
                  openPicker === 'start' || pauseStart ? 'fig-pause-select-pill--lime' : ''
                }`}
                onClick={() => {
                  const next = openPicker === 'start' ? null : 'start';
                  if (next && pauseStart) {
                    const d = parseLocalDate(pauseStart);
                    setViewYear(d.getFullYear());
                    setViewMonth(d.getMonth());
                  }
                  setOpenPicker(next);
                }}
                aria-expanded={openPicker === 'start'}
              >
                <span>Inicio</span>
                <Icon name="chevron-down" size={16} />
              </button>
              <span
                className={`fig-pause-date-readout ${
                  pauseStart ? 'fig-pause-date-readout--set' : ''
                }`}
                id="pause-start-readout"
              >
                {formatSlashDate(pauseStart)}
              </span>
            </div>

            <div className="fig-pause-pill-col">
              <button
                type="button"
                id="btn-pause-end-pill"
                className={`fig-pause-select-pill ${
                  openPicker === 'end' || pauseEnd ? 'fig-pause-select-pill--lime' : ''
                }`}
                onClick={() => {
                  const next = openPicker === 'end' ? null : 'end';
                  const refStr = pauseEnd || pauseStart;
                  if (next && refStr) {
                    const d = parseLocalDate(refStr);
                    setViewYear(d.getFullYear());
                    setViewMonth(d.getMonth());
                  }
                  setOpenPicker(next);
                }}
                aria-expanded={openPicker === 'end'}
              >
                <span>Final</span>
                <Icon name="chevron-down" size={16} />
              </button>
              <span
                className={`fig-pause-date-readout ${pauseEnd ? 'fig-pause-date-readout--set' : ''}`}
                id="pause-end-readout"
              >
                {formatSlashDate(pauseEnd)}
              </span>
            </div>
          </div>

          {openPicker && (
            <div className="fig-pause-calendar-card" id="pause-month-calendar">
              <div className="fig-pause-calendar__topbar">
                <button
                  type="button"
                  className="fig-pause-hoy-btn"
                  onClick={() => {
                    const now = parseLocalDate(todayStr);
                    setViewYear(now.getFullYear());
                    setViewMonth(now.getMonth());
                    handleSelectDay(todayStr);
                  }}
                >
                  Hoy
                </button>

                <div className="fig-pause-month-pill">
                  <button type="button" onClick={() => stepMonth(-1)} aria-label="Mes anterior">
                    <Icon name="arrow-left" size={14} />
                  </button>
                  <span>{monthLabel}</span>
                  <button type="button" onClick={() => stepMonth(1)} aria-label="Mes siguiente">
                    <Icon name="arrow-right" size={14} />
                  </button>
                </div>
              </div>

              <div className="fig-pause-calendar__weekdays">
                {CONQUO_WEEK_DAYS_CHECK.map(w => (
                  <span key={w.day}>{w.short}</span>
                ))}
              </div>

              <div className="fig-pause-calendar__grid">
                {monthCells.map(cell => {
                  const isPicked = cell.dateStr === activeSelectedDate;
                  const inRange =
                    Boolean(pauseStart && pauseEnd) &&
                    cell.dateStr >= pauseStart &&
                    cell.dateStr <= pauseEnd;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      className={`fig-pause-day-cell ${
                        !cell.inCurrentMonth ? 'fig-pause-day-cell--muted' : ''
                      } ${isPicked ? 'fig-pause-day-cell--picked' : ''} ${
                        inRange && !isPicked ? 'fig-pause-day-cell--range' : ''
                      }`}
                      onClick={() => handleSelectDay(cell.dateStr)}
                    >
                      {isPicked && (
                        <svg
                          className="fig-pause-day-brush"
                          viewBox="0 0 36 42"
                          fill="none"
                          aria-hidden="true"
                        >
                          <path
                            d="M6 5C12 2 24 2 30 5C33 7 33 16 32 25C31 34 32 39 29 40C24 41 12 41 7 39C4 37 4 26 4 17C4 10 4 6 6 5Z"
                            fill="#D1FF74"
                          />
                        </svg>
                      )}
                      <span>{cell.dayNumber}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="fig-sheet-lime-line" />

        <div className="fig-sheet-pill-actions">
          <button
            type="button"
            id="btn-pause-apply"
            className="fig-sheet-dark-pill"
            disabled={!canApply}
            onClick={async () => {
              if (!pauseStart || saving) return;
              setSaving(true);
              await onApply({
                pause_start: pauseStart,
                paused_until: pauseEnd || null,
              });
              setSaving(false);
              onClose();
            }}
          >
            {saving ? 'Aplicando...' : 'Aplicar'}
          </button>

          <button
            type="button"
            id="btn-pause-clear"
            className="fig-sheet-outline-pill"
            onClick={() => {
              setPauseStart('');
              setPauseEnd('');
              setOpenPicker(null);
            }}
          >
            Borrar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   6. Shared Delete Reason Sheet ("¿Por qué querés quitar este objetivo / este desafío?" — Flow 9)
   ========================================================================== */

export function ConquoDeleteReasonSheet({
  entityKind,
  onSelectReasonAndProceed,
  onClose,
}: {
  entityKind: 'objective' | 'challenge';
  onSelectReasonAndProceed: (finalReason: string) => void;
  onClose: () => void;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const [reason, setReason] = useState<string>('');
  const [customText, setCustomText] = useState<string>('');

  const requestClose = useCallback(() => {
    void animateElementClose(backdropRef.current, onClose);
  }, [onClose]);

  const canSubmit =
    Boolean(reason) && (reason !== 'Otro motivo' || customText.trim().length >= 2);

  const isObjective = entityKind === 'objective';

  return (
    <div className="fig-subsheet-backdrop" ref={backdropRef} onClick={requestClose}>
      <div
        className="fig-subsheet"
        onClick={e => e.stopPropagation()}
        id={isObjective ? 'delete-objective-sheet' : 'delete-challenge-sheet'}
      >
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <h3 className="fig-subsheet__title">
          ¿Por qué querés quitar<br />
          <strong>{isObjective ? 'este objetivo?' : 'este desafío?'}</strong>
        </h3>

        <div className="fig-sheet-lime-line" />

        <div className="fig-delete-reasons fig-delete-reasons--clean">
          <span className="fig-delete-reasons__label">Danos tus razones</span>

          {(reason === 'Otro motivo' ? ['Otro motivo'] : CONQUO_DELETE_REASONS).map(opt => (
            <button
              key={opt}
              type="button"
              className={`fig-reason-pill ${reason === opt ? 'fig-reason-pill--active' : ''}`}
              onClick={() =>
                setReason(prev => (prev === opt && opt === 'Otro motivo' ? '' : opt))
              }
            >
              {opt}
            </button>
          ))}

          {reason === 'Otro motivo' && (
            <input
              id="input-delete-other-reason"
              type="text"
              className="fig-underline-input"
              placeholder="Escribe aquí"
              value={customText}
              onChange={e => setCustomText(e.target.value)}
              autoFocus
            />
          )}
        </div>

        <div className="fig-sheet-lime-line" />

        <div className="fig-sheet-pill-actions">
          <button
            type="button"
            id="btn-submit-delete-reason"
            className="fig-sheet-dark-pill"
            disabled={!canSubmit}
            onClick={() => {
              const finalReason =
                reason === 'Otro motivo' ? `Otro motivo: ${customText.trim()}` : reason;
              onSelectReasonAndProceed(finalReason);
            }}
          >
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   7. Shared Feedback & Confirmation Modals (Objective / Challenge / Activity)
   ========================================================================== */

export function ConquoEntityFeedbackModals({
  editedKind,
  onCloseEdited,
  confirmDelete,
  onCancelConfirmDelete,
  deletedKind,
  onCloseDeleted,
}: {
  editedKind?: 'objective' | 'challenge' | null;
  onCloseEdited?: () => void;
  confirmDelete?: {
    kind: 'objective' | 'challenge' | 'activity';
    onConfirm: () => Promise<void>;
  } | null;
  onCancelConfirmDelete?: () => void;
  deletedKind?: 'objective' | 'challenge' | null;
  onCloseDeleted?: () => void;
}) {
  return (
    <>
      {editedKind && onCloseEdited && (
        <Modal
          title={editedKind === 'objective' ? 'Objetivo Editado' : 'Desafío Editado'}
          icon="pencil"
          accentColor="#08B84F"
          autoCloseMs={2200}
          onClose={onCloseEdited}
          message={
            <>
              Modificaste{' '}
              <strong>{editedKind === 'objective' ? 'tu objetivo' : 'tu desafío'}</strong>,<br />
              ahora sí está como vos querés
            </>
          }
        />
      )}

      {confirmDelete && onCancelConfirmDelete && (
        <Modal
          title={
            confirmDelete.kind === 'objective'
              ? 'Eliminar Objetivo'
              : confirmDelete.kind === 'challenge'
                ? 'Eliminar Desafío'
                : 'Eliminar Actividad'
          }
          icon="warning-triangle"
          accentColor="#F59342"
          autoCloseMs={0}
          onClose={onCancelConfirmDelete}
          message={
            <>
              ¿Estás seguro que quieres<br />
              eliminar{' '}
              {confirmDelete.kind === 'activity' ? (
                <>
                  esta <strong>actividad</strong>?
                </>
              ) : confirmDelete.kind === 'objective' ? (
                <>
                  este <strong>objetivo</strong>?
                </>
              ) : (
                <>
                  este <strong>desafío</strong>?
                </>
              )}
            </>
          }
          actions={
            <>
              <button
                type="button"
                id="btn-confirm-delete-yes"
                className="modal-pill-btn"
                onClick={() => void confirmDelete.onConfirm()}
              >
                Si
              </button>
              <button
                type="button"
                id="btn-confirm-delete-no"
                className="modal-pill-btn modal-pill-btn--ghost"
                onClick={onCancelConfirmDelete}
              >
                No
              </button>
            </>
          }
        />
      )}

      {deletedKind && onCloseDeleted && (
        <Modal
          title={deletedKind === 'objective' ? 'Objetivo Eliminado' : 'Desafío Eliminado'}
          icon="trash"
          accentColor="#FF5A52"
          autoCloseMs={2300}
          onClose={onCloseDeleted}
          message={
            <>
              Acabas de eliminar el{' '}
              <strong>{deletedKind === 'objective' ? 'objetivo' : 'desafío'}</strong>,<br />
              comenzá con otro
            </>
          }
        />
      )}
    </>
  );
}
