import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  findCompatibleSiblingActivities,
  formatMetricNumber,
  getOccurrenceStatusPresentation,
  type AgendaSessionItem,
} from '../lib/execution-engine';
import {
  formatShortDayMonth,
  getAreaLabel,
  shiftDateByDays,
  type ActivityLog,
  type Challenge,
  type UserCategory,
} from '../types/conquo';
import './ActionExecutionSheet.css';

export type ExecutionSheetInitialTab = 'log' | 'reschedule' | 'skip';

interface ActionExecutionSheetProps {
  item: AgendaSessionItem;
  initialTab?: ExecutionSheetInitialTab;
  todayDateStr: string;
  allChallenges: Challenge[];
  allLogs: ActivityLog[];
  customCategories?: UserCategory[];
  onSaveLog: (payload: {
    challengeId: string;
    activityId: string;
    realDate: string;
    previousLogDate?: string | null;
    existingSessionGroupId?: string | null;
    wasAlreadyCompleted: boolean;
    actualQuantity: number | null;
    quantityUnit: string | null;
    metricKey: string;
    notes: string;
    originalScheduledDate?: string | null;
    linkedTargets: {
      challengeId: string;
      activityId: string;
      metricKey?: string;
      quantityUnit?: string | null;
    }[];
  }) => Promise<void>;
  onReschedule: (payload: {
    challengeId: string;
    activityId: string;
    fromDate: string;
    toDate: string;
    originalScheduledDate?: string | null;
    notes?: string;
  }) => Promise<void>;
  onSkipOrClear: (payload: {
    challengeId: string;
    activityId: string;
    logDate: string;
    action: 'skip' | 'clear';
    wasCompleted: boolean;
    existingSessionGroupId?: string | null;
    notes?: string;
  }) => Promise<void>;
  onOpenObjective?: (objectiveId: string) => void;
  onOpenChallenge?: (challengeId: string) => void;
  onClose: () => void;
}

export function ActionExecutionSheet({
  item,
  initialTab = 'log',
  todayDateStr,
  allChallenges,
  allLogs,
  customCategories,
  onSaveLog,
  onReschedule,
  onSkipOrClear,
  onOpenObjective,
  onOpenChallenge,
  onClose,
}: ActionExecutionSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const isCompleted = item.status === 'completed';
  const defaultRealDate = item.dateStr <= todayDateStr ? item.dateStr : todayDateStr;

  const [tab, setTab] = useState<ExecutionSheetInitialTab>(initialTab);
  const [realDate, setRealDate] = useState<string>(
    isCompleted && item.log?.log_date ? item.log.log_date : defaultRealDate
  );
  const [qtyInput, setQtyInput] = useState<string>(
    item.actualQuantity != null ? String(item.actualQuantity) : ''
  );
  const [notes, setNotes] = useState<string>(item.notes || '');

  // Default reschedule target: tomorrow (or next non-scheduled day)
  const suggestedNextDate = useMemo(() => {
    for (let offset = 1; offset <= 10; offset++) {
      const cand = shiftDateByDays(item.dateStr, offset);
      const dow = new Date(`${cand}T12:00:00`).getDay();
      if (!item.activity.days_of_week.includes(dow)) return cand;
    }
    return shiftDateByDays(item.dateStr, 1);
  }, [item.dateStr, item.activity.days_of_week]);

  const [targetRescheduleDate, setTargetRescheduleDate] = useState<string>(
    item.rescheduledToDate || suggestedNextDate
  );
  const [saving, setSaving] = useState<boolean>(false);
  const logSaveInFlight = useRef(false);
  const [logSaveError, setLogSaveError] = useState(false);
  const logSaveErrorId = useId();
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  const compatibleSiblings = useMemo(
    () =>
      findCompatibleSiblingActivities({
        activity: item.activity,
        challenge: item.challenge,
        challenges: allChallenges,
      }),
    [item.activity, item.challenge, allChallenges]
  );

  const [selectedSiblingActIds, setSelectedSiblingActIds] = useState<string[]>(() => {
    if (!item.sessionGroupId) return [];
    return allLogs
      .filter(
        l =>
          l.session_group_id === item.sessionGroupId && l.activity_id !== item.activity.id
      )
      .map(l => l.activity_id);
  });

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  }, []);

  const statusMeta = getOccurrenceStatusPresentation(item.status);
  const unit = item.quantityUnit || item.discipline.quantityUnit;
  const isFutureSelectedForCompletion = realDate > todayDateStr;

  const targetDateHasSameActivity = useMemo(() => {
    if (!targetRescheduleDate || targetRescheduleDate === item.dateStr) return false;
    const dow = new Date(`${targetRescheduleDate}T12:00:00`).getDay();
    return item.activity.days_of_week.includes(dow);
  }, [targetRescheduleDate, item.dateStr, item.activity.days_of_week]);

  const handleSubmitLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || logSaveInFlight.current) return;
    if (realDate > todayDateStr) {
      setValidationMsg('Solo podés registrar como hechas sesiones hasta la fecha de hoy. Si querés pasarla a futuro, usá Reprogramar.');
      return;
    }

    let parsedQty: number | null = null;
    const trimmedQty = qtyInput.trim().replace(',', '.');
    if (trimmedQty !== '') {
      const num = Number(trimmedQty);
      if (!Number.isFinite(num) || num < 0) {
        setValidationMsg('Ingresá un valor numérico válido o dejalo vacío ("sin registrar").');
        return;
      }
      parsedQty = num;
    }

    setValidationMsg(null);
    setLogSaveError(false);
    logSaveInFlight.current = true;
    setSaving(true);
    const linkedTargets = compatibleSiblings
      .filter(s => selectedSiblingActIds.includes(s.activity.id))
      .map(s => ({
        challengeId: s.challenge.id,
        activityId: s.activity.id,
        metricKey: s.discipline.metricKey,
        quantityUnit: s.discipline.quantityUnit,
      }));

    try {
      await onSaveLog({
        challengeId: item.challenge.id,
        activityId: item.activity.id,
        realDate,
        previousLogDate: item.log?.log_date || item.dateStr,
        existingSessionGroupId: item.sessionGroupId,
        wasAlreadyCompleted: isCompleted,
        actualQuantity: parsedQty,
        quantityUnit: unit,
        metricKey: item.discipline.metricKey,
        notes,
        originalScheduledDate: item.originalScheduledDate,
        linkedTargets,
      });
      onClose();
    } catch {
      setLogSaveError(true);
    } finally {
      logSaveInFlight.current = false;
      setSaving(false);
    }
  };

  const handleSubmitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!targetRescheduleDate || targetRescheduleDate === item.dateStr) {
      setValidationMsg('Elegí una fecha distinta para mover esta acción.');
      return;
    }
    setValidationMsg(null);
    setSaving(true);
    await onReschedule({
      challengeId: item.challenge.id,
      activityId: item.activity.id,
      fromDate: item.dateStr,
      toDate: targetRescheduleDate,
      originalScheduledDate: item.originalScheduledDate || item.dateStr,
      notes,
    });
    setSaving(false);
    onClose();
  };

  const handleSkip = async () => {
    if (saving) return;
    setSaving(true);
    await onSkipOrClear({
      challengeId: item.challenge.id,
      activityId: item.activity.id,
      logDate: item.originalScheduledDate && item.status === 'rescheduled'
        ? item.originalScheduledDate
        : item.dateStr,
      action: 'skip',
      wasCompleted: isCompleted,
      existingSessionGroupId: item.sessionGroupId,
      notes,
    });
    setSaving(false);
    onClose();
  };

  const handleRevertToScheduled = async () => {
    if (saving) return;
    setSaving(true);
    const targetClearDate =
      item.status === 'rescheduled'
        ? item.log?.log_date || item.dateStr
        : item.isMovedIn && item.originalScheduledDate && !isCompleted
          ? item.originalScheduledDate
          : item.log?.log_date || item.dateStr;

    await onSkipOrClear({
      challengeId: item.challenge.id,
      activityId: item.activity.id,
      logDate: targetClearDate,
      action: 'clear',
      wasCompleted: isCompleted,
      existingSessionGroupId: item.sessionGroupId,
    });
    setSaving(false);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="exec-sheet-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={e => {
        if (logSaveInFlight.current) e.preventDefault();
      }}
      onClick={e => {
        if (e.target === dialogRef.current && !logSaveInFlight.current) onClose();
      }}
    >
      <div className="exec-sheet">
        <div className="exec-sheet__top">
          <span
            className={`exec-status-pill exec-status-pill--${statusMeta.cssModifier}`}
          >
            <span aria-hidden="true">{statusMeta.shortSymbol}</span>
            <span>{statusMeta.label}</span>
          </span>

          <button
            type="button"
            className="exec-sheet__close"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
          >
            ✕
          </button>
        </div>

        {/* Lineage Breadcrumb: Objective (Destino) -> Challenge (Bloque 4 sem) */}
        <div className="exec-lineage">
          {item.objective && onOpenObjective ? (
            <button
              type="button"
              className="exec-lineage__chip exec-lineage__chip--objective"
              disabled={saving}
              onClick={() => {
                onClose();
                onOpenObjective(item.objective!.id);
              }}
            >
              <span className="exec-lineage__lvl">OBJETIVO</span>
              <strong>{item.objectiveTitle}</strong>
              <span aria-hidden="true">↗</span>
            </button>
          ) : (
            <span className="exec-lineage__chip exec-lineage__chip--objective">
              <span className="exec-lineage__lvl">
                {getAreaLabel(item.challenge.area, customCategories).toUpperCase()}
              </span>
              <strong>{item.objectiveTitle}</strong>
            </span>
          )}

          {onOpenChallenge ? (
            <button
              type="button"
              className="exec-lineage__chip exec-lineage__chip--challenge"
              disabled={saving}
              onClick={() => {
                onClose();
                onOpenChallenge(item.challenge.id);
              }}
            >
              <span className="exec-lineage__lvl">DESAFÍO · {item.frontLabel.toUpperCase()}</span>
              <strong>{item.challenge.title}</strong>
              <span aria-hidden="true">↗</span>
            </button>
          ) : (
            <span className="exec-lineage__chip exec-lineage__chip--challenge">
              <span className="exec-lineage__lvl">DESAFÍO · {item.frontLabel.toUpperCase()}</span>
              <strong>{item.challenge.title}</strong>
            </span>
          )}
        </div>

        <h2 id={titleId} className="exec-sheet__title">
          {item.activity.title}
        </h2>

        {item.activity.description && (
          <p className="exec-sheet__desc">{item.activity.description}</p>
        )}

        <div className="exec-sheet__meta-strip">
          <span>📅 {formatShortDayMonth(item.dateStr)}</span>
          {item.scheduledTime && <span>⏰ {item.scheduledTime} h</span>}
          {unit && (
            <span>
              🎯 Previsto:{' '}
              {item.plannedQuantity != null
                ? `${formatMetricNumber(item.plannedQuantity)} ${unit}`
                : `${unit} por definir`}
            </span>
          )}
          {item.originalScheduledDate && (
            <span className="exec-sheet__origin-tag">
              Fecha original: {formatShortDayMonth(item.originalScheduledDate)}
            </span>
          )}
        </div>

        <div className="exec-sheet__tabs" role="tablist" aria-label="Acción a realizar">
          <button
            type="button"
            role="tab"
            disabled={saving}
            aria-selected={tab === 'log'}
            className={`exec-sheet__tab ${tab === 'log' ? 'is-active' : ''}`}
            onClick={() => {
              setValidationMsg(null);
              setTab('log');
            }}
            id="tab-exec-log"
          >
            {isCompleted ? '✓ Editar registro' : '✓ Registrar'}
          </button>
          <button
            type="button"
            role="tab"
            disabled={saving}
            aria-selected={tab === 'reschedule'}
            className={`exec-sheet__tab ${tab === 'reschedule' ? 'is-active' : ''}`}
            onClick={() => {
              setValidationMsg(null);
              setTab('reschedule');
            }}
            id="tab-exec-reschedule"
          >
            ↪ Reprogramar
          </button>
          <button
            type="button"
            role="tab"
            disabled={saving}
            aria-selected={tab === 'skip'}
            className={`exec-sheet__tab ${tab === 'skip' ? 'is-active' : ''}`}
            onClick={() => {
              setValidationMsg(null);
              setTab('skip');
            }}
            id="tab-exec-skip"
          >
            — Omitir
          </button>
        </div>

        {validationMsg && (
          <p className="exec-sheet__alert" role="alert">
            {validationMsg}
          </p>
        )}

        {tab === 'log' && (
          <form className="exec-sheet__form" onSubmit={handleSubmitLog}>
            <div className="exec-sheet__row-2col">
              <label className="exec-field">
                <span className="exec-field__label">Fecha real realizada</span>
                <input
                  type="date"
                  value={realDate}
                  max={todayDateStr}
                  onChange={e => setRealDate(e.target.value)}
                  id="input-exec-real-date"
                  required
                />
              </label>

              {unit && (
                <label className="exec-field">
                  <span className="exec-field__label">
                    Realizado ({unit}) · opcional
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Sin registrar"
                    value={qtyInput}
                    onChange={e => setQtyInput(e.target.value)}
                    id="input-exec-actual-qty"
                  />
                </label>
              )}
            </div>

            {unit && (
              <p className="exec-field__hint">
                Los {unit} previstos nunca se suman solos. Si dejás este campo vacío, se mostrará
                como <strong>«sin registrar»</strong> (no cero).
              </p>
            )}

            {compatibleSiblings.length > 0 && (
              <fieldset className="exec-shared-group">
                <legend className="exec-shared-group__legend">
                  Sesión única compartida (no duplica {item.discipline.metricLabel} ni {unit || 'volumen'})
                </legend>
                {compatibleSiblings.map(sib => {
                  const checked = selectedSiblingActIds.includes(sib.activity.id);
                  return (
                    <label key={sib.activity.id} className="exec-shared-group__item">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={e => {
                          const nextChecked = e.currentTarget.checked;
                          setSelectedSiblingActIds(prev =>
                            nextChecked
                              ? [...prev, sib.activity.id]
                              : prev.filter(id => id !== sib.activity.id)
                          );
                        }}
                      />
                      <span>
                        <strong>{sib.activity.title}</strong>
                        <small>
                          Desafío: {sib.challenge.front_label || sib.challenge.title}
                        </small>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}

            <label className="exec-field">
              <span className="exec-field__label">Nota o resultado (opcional)</span>
              <textarea
                rows={2}
                placeholder="Ej. Ritmo cómodo, probé hidratación y gel sin molestias..."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                id="input-exec-notes"
              />
            </label>

            {logSaveError && (
              <p id={logSaveErrorId} className="exec-sheet__alert" role="alert">
                No pudimos confirmar el guardado. Tus datos siguen en este formulario. Reintentá cuando tengas conexión.
              </p>
            )}
            <div className="exec-sheet__actions">
              <button
                type="submit"
                className="exec-btn exec-btn--primary"
                disabled={saving || isFutureSelectedForCompletion}
                aria-describedby={logSaveError ? logSaveErrorId : undefined}
                id="btn-exec-save-log"
              >
                {saving
                  ? 'Guardando…'
                  : logSaveError
                    ? 'Reintentar guardado'
                    : isCompleted
                      ? 'Guardar corrección'
                      : 'Registrar como hecha'}
              </button>

              {(isCompleted || item.status !== 'scheduled' || item.isMovedIn) && (
                <button
                  type="button"
                  className="exec-btn exec-btn--ghost"
                  disabled={saving}
                  onClick={handleRevertToScheduled}
                  id="btn-exec-revert"
                >
                  Volver a estado Programada
                </button>
              )}
            </div>
          </form>
        )}

        {tab === 'reschedule' && (
          <form className="exec-sheet__form" onSubmit={handleSubmitReschedule}>
            <label className="exec-field">
              <span className="exec-field__label">Mover esta sesión al día</span>
              <input
                type="date"
                value={targetRescheduleDate}
                onChange={e => setTargetRescheduleDate(e.target.value)}
                id="input-exec-reschedule-date"
                required
              />
            </label>

            {targetDateHasSameActivity && (
              <p className="exec-sheet__warn">
                Atención: el {formatShortDayMonth(targetRescheduleDate)} ya tenés programada esta
                misma acción recurrente. Elegí un día libre para no juntarlas.
              </p>
            )}

            <p className="exec-field__hint">
              Se moverá sin duplicarse ni marcarse hecha. La fecha original (
              <strong>
                {formatShortDayMonth(item.originalScheduledDate || item.dateStr)}
              </strong>
              ) quedará registrada en el historial.
            </p>

            <label className="exec-field">
              <span className="exec-field__label">Motivo o nota (opcional)</span>
              <input
                type="text"
                placeholder="Ej. Lluvia fuerte / paso el fondo al domingo"
                value={notes}
                onChange={e => setNotes(e.target.value)}
              />
            </label>

            <div className="exec-sheet__actions">
              <button
                type="submit"
                className="exec-btn exec-btn--primary"
                disabled={saving || targetDateHasSameActivity}
                id="btn-exec-confirm-reschedule"
              >
                {saving
                  ? 'Moviendo...'
                  : `Reprogramar al ${formatShortDayMonth(targetRescheduleDate)}`}
              </button>
            </div>
          </form>
        )}

        {tab === 'skip' && (
          <div className="exec-sheet__form">
            <p className="exec-field__hint">
              Marcar como <strong>Omitida</strong> deja asentado que hoy decidiste saltear esta
              sesión, sin borrar tu plan semanal ni contarla como realizada.
            </p>

            <label className="exec-field">
              <span className="exec-field__label">Motivo opcional</span>
              <input
                type="text"
                placeholder="Ej. Prioricé descanso por sobrecarga muscular"
                value={notes}
                onChange={e => setNotes(e.target.value)}
              />
            </label>

            <div className="exec-sheet__actions">
              <button
                type="button"
                className="exec-btn exec-btn--secondary"
                disabled={saving}
                onClick={handleSkip}
                id="btn-exec-confirm-skip"
              >
                {saving ? 'Guardando...' : 'Marcar sesión como Omitida'}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
