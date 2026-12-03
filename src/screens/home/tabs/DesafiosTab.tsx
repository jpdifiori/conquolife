import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '../../../components/Icon';
import { EmptyObjectiveState } from '../../../components/EmptyObjectiveState';
import { Button } from '../../../components/Button';
import { CategoryFilterStrip } from '../../../components/CreateCategorySheet';
import { TaskCardItem, TaskQuickAddBar } from '../../../components/TaskCardItem';
import type { ExecutionSheetInitialTab } from '../../../components/ActionExecutionSheet';
import {
  CONQUO_WEEK_DAYS_CHECK,
  ConquoActionMenu,
  ConquoDeleteReasonSheet,
  ConquoEditEntitySheet,
  ConquoEntityFeedbackModals,
  ConquoPausedBrushBadge,
  ConquoStatusActionBar,
  PausePeriodSheet,
} from '../../../components/ConquoEntityActions';
import {
  computeWeeklyExecutionReport,
  formatMetricNumber,
  getOccurrenceStatusPresentation,
  inferActivityDiscipline,
  resolveActivitySlotOnDate,
  resolveChallengeBlockTimeline,
  type AgendaSessionItem,
} from '../../../lib/execution-engine';
import { animateElementClose, useHorizontalCarousel } from '../../../lib/motion';
import {
  formatDayMonthYear,
  formatShortDayMonth,
  formatSlashDate,
  getAreaLabel,
  getLocalDateStr,
  getWeekRangeForDate,
  isTaskVisibleInActiveList,
  resolveObjectiveDisplayTitle,
  type ActionKind,
  type ActionLogMode,
  type Activity,
  type ActivityLog,
  type AreaSlug,
  type Challenge,
  type ChallengeEditPatch,
  type ConquoTask,
  type Objective,
  type ObjectiveEditPatch,
  type ObjectiveMilestone,
  type PausePeriodPayload,
  type TaskCreatorLaunchConfig,
  type UserCategory,
} from '../../../types/conquo';

export { resolveObjectiveDisplayTitle };
export type DesafiosViewMode = 'challenges' | 'objectives' | 'tasks';

const ACTIVITY_KIND_PRESETS: {
  kind: ActionKind;
  label: string;
  metricKey: string;
  metricLabel: string;
  defaultUnit: string;
  logMode: ActionLogMode;
}[] = [
  {
    kind: 'run',
    label: 'Carrera / Salida',
    metricKey: 'carrera',
    metricLabel: 'salidas',
    defaultUnit: 'km',
    logMode: 'distance_note',
  },
  {
    kind: 'strength',
    label: 'Fuerza',
    metricKey: 'fuerza',
    metricLabel: 'sesiones de fuerza',
    defaultUnit: '',
    logMode: 'check_note',
  },
  {
    kind: 'nutrition',
    label: 'Alimentación / Pauta',
    metricKey: 'alimentacion',
    metricLabel: 'pruebas de alimentación',
    defaultUnit: '',
    logMode: 'qualitative_note',
  },
  {
    kind: 'walk',
    label: 'Caminata',
    metricKey: 'caminata',
    metricLabel: 'caminatas',
    defaultUnit: 'min',
    logMode: 'quantity_note',
  },
  {
    kind: 'hydration',
    label: 'Hidratación',
    metricKey: 'hidratacion',
    metricLabel: 'registros de hidratación',
    defaultUnit: '',
    logMode: 'check_note',
  },
  {
    kind: 'finance',
    label: 'Finanzas',
    metricKey: 'finanzas',
    metricLabel: 'acciones financieras',
    defaultUnit: '',
    logMode: 'quantity_note',
  },
  {
    kind: 'relationship',
    label: 'Relaciones / Vínculo',
    metricKey: 'relaciones',
    metricLabel: 'espacios de vínculo',
    defaultUnit: '',
    logMode: 'qualitative_note',
  },
  {
    kind: 'session',
    label: 'Sesión recurrente general',
    metricKey: 'sesiones',
    metricLabel: 'sesiones',
    defaultUnit: '',
    logMode: 'check_note',
  },
];

interface DesafiosTabProps {
  objectives?: Objective[];
  challenges: Challenge[];
  activityLogs?: ActivityLog[];
  tasks?: ConquoTask[];
  customCategories?: UserCategory[];
  selectedDate?: string;
  todayDateStr?: string;
  initialViewMode?: DesafiosViewMode;
  onClearInitialViewMode?: () => void;
  initialAreaFilter?: 'all' | AreaSlug;
  onClearInitialAreaFilter?: () => void;
  initialObjectiveId?: string | null;
  onClearInitialObjectiveId?: () => void;
  initialChallengeId?: string | null;
  onClearInitialChallengeId?: () => void;
  onDetailBackChange?: (backHandler: (() => void) | null) => void;
  onSelectDate?: (dateStr: string) => void;
  onOpenActionExecution?: (item: AgendaSessionItem, initialTab?: ExecutionSheetInitialTab) => void;
  onOpenWeeklyPlanInInicio?: () => void;
  onToggleActivity?: (challengeId: string, activityId: string, completed: boolean) => void;
  onStartNewObjective: (preset?: {
    intent?: 'objective' | 'challenge';
    existingObjective?: Objective;
    area?: AreaSlug;
    topic?: string;
    statement?: string;
  }) => void;
  onQuickCreateTask?: (title: string) => Promise<void>;
  onOpenTaskCreator?: (launch?: TaskCreatorLaunchConfig) => void;
  onToggleTask?: (task: ConquoTask) => void;
  onEditTask?: (task: ConquoTask) => void;
  onPauseOrResumeTask?: (task: ConquoTask) => void;
  onDeleteTask?: (task: ConquoTask) => void;
  onOpenCreateCategory?: () => void;
  onUpdateObjective?: (objective: Objective, patch: ObjectiveEditPatch) => Promise<void>;
  onToggleObjectiveStatus?: (
    objective: Objective,
    pausePeriod?: PausePeriodPayload
  ) => Promise<void>;
  onDeleteObjective?: (objective: Objective, reason?: string) => Promise<void>;
  onUpdateChallenge: (challenge: Challenge, patch: ChallengeEditPatch) => Promise<void>;
  onToggleChallengeStatus: (
    challenge: Challenge,
    pausePeriod?: PausePeriodPayload
  ) => Promise<void>;
  onCompleteChallenge?: (challenge: Challenge) => Promise<void>;
  onEvolveChallenge?: (challenge: Challenge) => void;
  onExportCalendar?: () => void;
  onDeleteChallenge: (challenge: Challenge, reason?: string) => Promise<void>;
  onAddActivity: (
    challengeId: string,
    title: string,
    days: number[],
    extras?: {
      description?: string | null;
      scheduled_time?: string | null;
      action_kind?: string | null;
      metric_key?: string | null;
      metric_label?: string | null;
      quantity_unit?: string | null;
      planned_quantity?: number | null;
      log_mode?: string | null;
    }
  ) => Promise<void>;
  onToggleActivityStatus: (
    challengeId: string,
    activityId: string,
    nextStatus: 'active' | 'paused',
    pausePeriod?: PausePeriodPayload
  ) => Promise<void>;
  onEditActivity?: (
    challengeId: string,
    activityId: string,
    updates: {
      title: string;
      days_of_week: number[];
      description?: string | null;
      scheduled_time?: string | null;
      action_kind?: string | null;
      metric_key?: string | null;
      metric_label?: string | null;
      quantity_unit?: string | null;
      planned_quantity?: number | null;
      log_mode?: string | null;
    }
  ) => Promise<void>;
  onDeleteActivity?: (challengeId: string, activityId: string) => Promise<void>;
  onToggleResourceCompleted?: (
    challengeId: string,
    resourceId: string,
    nextCompleted: boolean
  ) => Promise<void>;
}

export function DesafiosTab({
  objectives = [],
  challenges,
  activityLogs = [],
  tasks = [],
  customCategories = [],
  selectedDate,
  todayDateStr,
  initialViewMode,
  onClearInitialViewMode,
  initialAreaFilter,
  onClearInitialAreaFilter,
  initialObjectiveId,
  onClearInitialObjectiveId,
  initialChallengeId,
  onClearInitialChallengeId,
  onDetailBackChange,
  onSelectDate,
  onOpenActionExecution,
  onOpenWeeklyPlanInInicio,
  onToggleActivity,
  onStartNewObjective,
  onQuickCreateTask,
  onOpenTaskCreator,
  onToggleTask,
  onEditTask,
  onPauseOrResumeTask,
  onDeleteTask,
  onOpenCreateCategory,
  onUpdateObjective,
  onToggleObjectiveStatus,
  onDeleteObjective,
  onUpdateChallenge,
  onToggleChallengeStatus,
  onCompleteChallenge,
  onEvolveChallenge,
  onExportCalendar,
  onDeleteChallenge,
  onAddActivity,
  onToggleActivityStatus,
  onEditActivity,
  onDeleteActivity,
  onToggleResourceCompleted,
}: DesafiosTabProps) {
  const todayStr = todayDateStr || getLocalDateStr();
  const activeDateStr = selectedDate || todayStr;
  const activeShortDate = useMemo(() => formatShortDayMonth(activeDateStr), [activeDateStr]);
  const { days: weekSlots } = useMemo(() => getWeekRangeForDate(activeDateStr), [activeDateStr]);

  const [viewMode, setViewMode] = useState<DesafiosViewMode>(initialViewMode || 'challenges');
  const [filter, setFilter] = useState<'all' | AreaSlug>(initialAreaFilter || 'all');
  const [taskStatusFilter, setTaskStatusFilter] = useState<
    'pending' | 'completed' | 'paused' | 'all'
  >('all');

  const overviewStrip = useHorizontalCarousel({
    itemCount: 2,
    snapAlign: 'start',
    loop: false,
  });

  // Detail targets (Challenge Detail or Objective Detail)
  const [selectedChallengeId, setSelectedChallengeId] = useState<string | null>(
    initialChallengeId || null
  );
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(
    initialObjectiveId || null
  );
  const [showGraduateSheet, setShowGraduateSheet] = useState<boolean>(false);

  // Milestone inline creator inside Objective Ficha
  const [newMilestoneTitle, setNewMilestoneTitle] = useState<string>('');
  const [newMilestoneDate, setNewMilestoneDate] = useState<string>('');
  const [newMilestoneTbd, setNewMilestoneTbd] = useState<boolean>(false);

  // Unified Action Targets (Edit / Pause / Delete)
  const [editTarget, setEditTarget] = useState<
    | null
    | { kind: 'objective'; objective: Objective }
    | { kind: 'challenge'; challenge: Challenge }
  >(null);

  const [pauseTarget, setPauseTarget] = useState<
    | null
    | { kind: 'objective'; objective: Objective }
    | { kind: 'challenge'; challenge: Challenge }
    | { kind: 'activity'; challengeId: string; activity: Activity }
  >(null);

  const [deleteReasonTarget, setDeleteReasonTarget] = useState<
    | null
    | { kind: 'objective'; objective: Objective }
    | { kind: 'challenge'; challenge: Challenge }
  >(null);

  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<
    | null
    | { kind: 'objective'; objective: Objective; reason: string }
    | { kind: 'challenge'; challenge: Challenge; reason: string }
    | { kind: 'activity'; challengeId: string; activity: Activity }
  >(null);

  const [editedModalKind, setEditedModalKind] = useState<'objective' | 'challenge' | null>(null);
  const [deletedModalKind, setDeletedModalKind] = useState<'objective' | 'challenge' | null>(null);

  // Add / Edit activity sheet state
  const [showAddActivitySheet, setShowAddActivitySheet] = useState<boolean>(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [actFormTitle, setActFormTitle] = useState<string>('');
  const [actFormDesc, setActFormDesc] = useState<string>('');
  const [actFormTime, setActFormTime] = useState<string>('09:00');
  const [actFormDays, setActFormDays] = useState<number[]>([1, 3, 5]);
  const [actFormKind, setActFormKind] = useState<ActionKind>('session');
  const [actFormPlannedQty, setActFormPlannedQty] = useState<string>('');
  const [actFormUnit, setActFormUnit] = useState<string>('');

  const addActBackdropRef = useRef<HTMLDivElement>(null);
  const gradBackdropRef = useRef<HTMLDivElement>(null);

  // Synthesize full objectives list
  const allObjectives = useMemo(() => {
    const map = new Map<string, Objective>();
    for (const o of objectives) {
      if (o.status !== 'archived') map.set(o.id, o);
    }
    for (const ch of challenges) {
      if (ch.objective && ch.objective.status !== 'archived' && !map.has(ch.objective.id)) {
        map.set(ch.objective.id, ch.objective);
      }
    }
    return Array.from(map.values());
  }, [objectives, challenges]);

  useEffect(() => {
    if (initialViewMode) {
      setViewMode(initialViewMode);
      onClearInitialViewMode?.();
    }
  }, [initialViewMode, onClearInitialViewMode]);

  useEffect(() => {
    if (initialAreaFilter) {
      setFilter(initialAreaFilter);
      onClearInitialAreaFilter?.();
    }
  }, [initialAreaFilter, onClearInitialAreaFilter]);

  useEffect(() => {
    if (initialObjectiveId) {
      setSelectedChallengeId(null);
      setSelectedObjectiveId(initialObjectiveId);
      setViewMode('objectives');
      onClearInitialObjectiveId?.();
    }
  }, [initialObjectiveId, onClearInitialObjectiveId]);

  useEffect(() => {
    if (initialChallengeId) {
      setSelectedObjectiveId(null);
      setSelectedChallengeId(initialChallengeId);
      setViewMode('challenges');
      onClearInitialChallengeId?.();
    }
  }, [initialChallengeId, onClearInitialChallengeId]);

  const newestChallengeIdRef = useRef<string | undefined>(challenges[0]?.id);
  useEffect(() => {
    const newest = challenges[0];
    if (newest && newest.id !== newestChallengeIdRef.current) {
      newestChallengeIdRef.current = newest.id;
      if (filter !== 'all' && newest.area !== filter) {
        setFilter(newest.area);
      }
    }
  }, [challenges, filter]);

  // Sync TopBar `<` back button in HomeScreen whenever either Detail view is open
  useEffect(() => {
    if (!onDetailBackChange) return;
    if (selectedChallengeId || selectedObjectiveId) {
      onDetailBackChange(() => {
        setSelectedChallengeId(null);
        setSelectedObjectiveId(null);
      });
    } else {
      onDetailBackChange(null);
    }
    return () => onDetailBackChange(null);
  }, [selectedChallengeId, selectedObjectiveId, onDetailBackChange]);

  const closeAddActSheet = useCallback(() => {
    void animateElementClose(addActBackdropRef.current, () => setShowAddActivitySheet(false));
  }, []);

  const closeGraduateSheet = useCallback(() => {
    void animateElementClose(gradBackdropRef.current, () => setShowGraduateSheet(false));
  }, []);

  const activeListTasks = useMemo(
    () => tasks.filter(t => isTaskVisibleInActiveList(t, todayStr)),
    [tasks, todayStr]
  );

  const visibleChallenges =
    filter === 'all' ? challenges : challenges.filter(c => c.area === filter);
  const visibleObjectives =
    filter === 'all' ? allObjectives : allObjectives.filter(o => o.area === filter);
  const visibleTasks = useMemo(() => {
    const source = taskStatusFilter === 'completed' ? tasks : activeListTasks;
    return source.filter(t => {
      if (filter !== 'all' && t.area !== filter) return false;
      if (taskStatusFilter !== 'all' && t.status !== taskStatusFilter) return false;
      return true;
    });
  }, [tasks, activeListTasks, filter, taskStatusFilter]);

  const selectedChallenge = challenges.find(c => c.id === selectedChallengeId) || null;
  const selectedObjective = allObjectives.find(o => o.id === selectedObjectiveId) || null;

  // Consolidated weekly report for the currently open Objective ficha
  const selectedObjectiveWeekReport = useMemo(() => {
    if (!selectedObjective) return null;
    return computeWeeklyExecutionReport({
      anchorDateStr: activeDateStr,
      objectives: [selectedObjective],
      challenges: challenges.filter(c => c.objective_id === selectedObjective.id),
      activityLogs,
      tasks: tasks.filter(t => t.objective_id === selectedObjective.id),
      customCategories,
      todayDateStr: todayStr,
    });
  }, [selectedObjective, activeDateStr, challenges, activityLogs, tasks, customCategories, todayStr]);

  const buildObjectiveBasePatch = (obj: Objective): ObjectiveEditPatch => ({
    title: resolveObjectiveDisplayTitle(
      obj,
      challenges.find(c => c.objective_id === obj.id)
    ),
    statement: obj.statement || '',
    motivation: obj.motivation || '',
    area: obj.area,
    topic: obj.topic || '',
    target_date: obj.target_date ?? null,
    target_date_tbd: Boolean(obj.target_date_tbd),
    target_period_label: obj.target_period_label ?? null,
    success_criteria: obj.success_criteria ?? null,
    is_measurable: Boolean(obj.is_measurable),
    metric_name: obj.metric_name ?? null,
    metric_unit: obj.metric_unit ?? null,
    baseline_value: obj.baseline_value ?? null,
    target_value: obj.target_value ?? null,
    milestones: obj.milestones || [],
  });

  const handleSaveObjectiveMilestones = async (
    obj: Objective,
    nextMilestones: ObjectiveMilestone[]
  ) => {
    if (!onUpdateObjective) return;
    await onUpdateObjective(obj, {
      ...buildObjectiveBasePatch(obj),
      milestones: nextMilestones,
    });
  };

  const buildAgendaSessionItemForSlot = (
    challenge: Challenge,
    activity: Activity,
    dateStr: string
  ): AgendaSessionItem => {
    const parentObj =
      allObjectives.find(o => o.id === challenge.objective_id) || challenge.objective;
    const slot = resolveActivitySlotOnDate({
      activity,
      challenge,
      dateStr,
      activityLogs,
    });
    const discipline = inferActivityDiscipline(activity, challenge);
    const log = slot.log;
    const status = slot.status === 'none' ? 'scheduled' : slot.status;
    return {
      kind: 'session',
      key: `session-${activity.id}-${dateStr}`,
      dateStr,
      objective: parentObj,
      objectiveTitle: parentObj
        ? resolveObjectiveDisplayTitle(parentObj, challenge)
        : challenge.title,
      challenge,
      frontLabel: challenge.front_label?.trim() || challenge.title,
      activity,
      discipline,
      status,
      scheduledTime: activity.scheduled_time ? activity.scheduled_time.slice(0, 5) : null,
      plannedQuantity: activity.planned_quantity ?? null,
      actualQuantity: log?.actual_quantity ?? null,
      quantityUnit: log?.quantity_unit || activity.quantity_unit || discipline.quantityUnit,
      notes: log?.notes || '',
      log,
      isMovedIn: slot.isMovedIn,
      originalScheduledDate: slot.originalScheduledDate,
      rescheduledToDate: slot.rescheduledToDate,
      sessionGroupId: log?.session_group_id || null,
    };
  };

  const handleSubmitActivityForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChallenge || !actFormTitle.trim()) return;

    const preset =
      ACTIVITY_KIND_PRESETS.find(p => p.kind === actFormKind) || ACTIVITY_KIND_PRESETS[7];
    const parsedQty = (() => {
      const t = actFormPlannedQty.trim().replace(',', '.');
      if (!t) return null; // Never coerce blank quantity to 0!
      const n = Number(t);
      return Number.isFinite(n) && n >= 0 ? n : null;
    })();
    const resolvedUnit = actFormUnit.trim() || preset.defaultUnit || null;

    const extras = {
      description: actFormDesc.trim() || null,
      scheduled_time: actFormTime || null,
      action_kind: preset.kind,
      metric_key: preset.metricKey,
      metric_label: preset.metricLabel,
      quantity_unit: resolvedUnit,
      planned_quantity: parsedQty,
      log_mode:
        preset.kind === 'run'
          ? 'distance_note'
          : resolvedUnit || parsedQty !== null
            ? 'quantity_note'
            : preset.logMode,
    };

    if (editingActivity && onEditActivity) {
      await onEditActivity(selectedChallenge.id, editingActivity.id, {
        title: actFormTitle.trim(),
        days_of_week: actFormDays,
        ...extras,
      });
    } else {
      await onAddActivity(selectedChallenge.id, actFormTitle.trim(), actFormDays, extras);
    }
    setActFormTitle('');
    setActFormDesc('');
    setActFormPlannedQty('');
    setActFormUnit('');
    setEditingActivity(null);
    setShowAddActivitySheet(false);
  };

  const formatObjectiveDeadlineBadge = (obj: Objective): string | null => {
    if (obj.target_date_tbd) {
      return obj.target_period_label?.trim()
        ? `Fecha por confirmar · ${obj.target_period_label.trim()}`
        : 'Fecha por confirmar';
    }
    if (obj.target_date && obj.target_date.length >= 10) {
      return `Fecha objetivo: ${formatDayMonthYear(obj.target_date.slice(0, 10))}`;
    }
    if (obj.target_period_label?.trim()) {
      return `Plazo: ${obj.target_period_label.trim()}`;
    }
    return null;
  };

  // Shared global overlays
  const unifiedActionOverlays = (
    <>
      {editTarget && (
        <ConquoEditEntitySheet
          entityKind={editTarget.kind}
          customCategories={customCategories}
          onOpenCreateCategory={onOpenCreateCategory}
          initialValues={
            editTarget.kind === 'objective'
              ? {
                  title: resolveObjectiveDisplayTitle(
                    editTarget.objective,
                    challenges.find(c => c.objective_id === editTarget.objective.id)
                  ),
                  statement: editTarget.objective.statement || '',
                  motivation: editTarget.objective.motivation || '',
                  area: editTarget.objective.area,
                  topic: editTarget.objective.topic || '',
                  target_date: editTarget.objective.target_date || '',
                  target_date_tbd: Boolean(editTarget.objective.target_date_tbd),
                  target_period_label: editTarget.objective.target_period_label || '',
                  success_criteria: editTarget.objective.success_criteria || '',
                  is_measurable: Boolean(editTarget.objective.is_measurable),
                  metric_name: editTarget.objective.metric_name || '',
                  metric_unit: editTarget.objective.metric_unit || '',
                  baseline_value: editTarget.objective.baseline_value ?? null,
                  target_value: editTarget.objective.target_value ?? null,
                }
              : {
                  title: editTarget.challenge.title,
                  statement: editTarget.challenge.objective?.statement || '',
                  motivation: editTarget.challenge.objective?.motivation || '',
                  area: editTarget.challenge.area,
                  topic: editTarget.challenge.objective?.topic || '',
                  duration_weeks: editTarget.challenge.duration_weeks || 4,
                  front_label: editTarget.challenge.front_label || '',
                  verifiable_outcome: editTarget.challenge.verifiable_outcome || '',
                  start_date: editTarget.challenge.start_date || '',
                  end_date: editTarget.challenge.end_date || '',
                }
          }
          onSaveObjective={async patch => {
            if (editTarget.kind !== 'objective' || !onUpdateObjective) return;
            await onUpdateObjective(editTarget.objective, patch);
            setEditTarget(null);
            setEditedModalKind('objective');
          }}
          onSaveChallenge={async patch => {
            if (editTarget.kind !== 'challenge') return;
            await onUpdateChallenge(editTarget.challenge, patch);
            setEditTarget(null);
            setEditedModalKind('challenge');
          }}
          onClose={() => setEditTarget(null)}
        />
      )}

      {pauseTarget && (
        <PausePeriodSheet
          targetLabel={
            pauseTarget.kind === 'objective'
              ? 'tu objetivo'
              : pauseTarget.kind === 'challenge'
                ? 'tu desafío'
                : 'la actividad'
          }
          initialStart={
            pauseTarget.kind === 'objective'
              ? pauseTarget.objective.pause_start
              : pauseTarget.kind === 'challenge'
                ? pauseTarget.challenge.pause_start
                : pauseTarget.activity.pause_start
          }
          initialEnd={
            pauseTarget.kind === 'objective'
              ? pauseTarget.objective.paused_until
              : pauseTarget.kind === 'challenge'
                ? pauseTarget.challenge.paused_until
                : pauseTarget.activity.paused_until
          }
          onApply={async period => {
            if (pauseTarget.kind === 'objective') {
              await onToggleObjectiveStatus?.(pauseTarget.objective, period);
            } else if (pauseTarget.kind === 'challenge') {
              await onToggleChallengeStatus(pauseTarget.challenge, period);
            } else {
              await onToggleActivityStatus(
                pauseTarget.challengeId,
                pauseTarget.activity.id,
                'paused',
                period
              );
            }
          }}
          onClose={() => setPauseTarget(null)}
        />
      )}

      {deleteReasonTarget && (
        <ConquoDeleteReasonSheet
          entityKind={deleteReasonTarget.kind}
          onSelectReasonAndProceed={finalReason => {
            const target = deleteReasonTarget;
            setDeleteReasonTarget(null);
            if (target.kind === 'objective') {
              setPendingDeleteConfirm({
                kind: 'objective',
                objective: target.objective,
                reason: finalReason,
              });
            } else {
              setPendingDeleteConfirm({
                kind: 'challenge',
                challenge: target.challenge,
                reason: finalReason,
              });
            }
          }}
          onClose={() => setDeleteReasonTarget(null)}
        />
      )}

      <ConquoEntityFeedbackModals
        editedKind={editedModalKind}
        onCloseEdited={() => setEditedModalKind(null)}
        confirmDelete={
          pendingDeleteConfirm
            ? {
                kind: pendingDeleteConfirm.kind,
                onConfirm: async () => {
                  const target = pendingDeleteConfirm;
                  setPendingDeleteConfirm(null);
                  if (target.kind === 'objective') {
                    setSelectedObjectiveId(null);
                    setSelectedChallengeId(null);
                    setDeletedModalKind('objective');
                    await onDeleteObjective?.(target.objective, target.reason);
                  } else if (target.kind === 'challenge') {
                    setSelectedChallengeId(null);
                    setDeletedModalKind('challenge');
                    await onDeleteChallenge(target.challenge, target.reason);
                  } else if (onDeleteActivity) {
                    await onDeleteActivity(target.challengeId, target.activity.id);
                  }
                },
              }
            : null
        }
        onCancelConfirmDelete={() => setPendingDeleteConfirm(null)}
        deletedKind={deletedModalKind}
        onCloseDeleted={() => setDeletedModalKind(null)}
      />
    </>
  );

  /* ==========================================================================
     OBJECTIVE DETAIL VIEW ("DESTINO · OBJETIVO")
     Shows outcome, optional motivation, target date / TBD, success criteria,
     optional measurable metrics, consolidated weekly plan, milestones,
     parallel 4-week challenges, and linked one-off tasks.
     ========================================================================== */
  if (selectedObjective) {
    const linkedChallenges = challenges.filter(c => c.objective_id === selectedObjective.id);
    const isObjPaused = selectedObjective.status === 'paused';
    const objTitle = resolveObjectiveDisplayTitle(selectedObjective, linkedChallenges[0]);
    const deadlineLabel = formatObjectiveDeadlineBadge(selectedObjective);
    const milestones = selectedObjective.milestones || [];
    const objWeekSummary = selectedObjectiveWeekReport?.byObjective[0] || null;
    const objWeekLabel = selectedObjectiveWeekReport
      ? `${formatShortDayMonth(selectedObjectiveWeekReport.mondayStr)} al ${formatShortDayMonth(
          selectedObjectiveWeekReport.sundayStr
        )}`
      : activeShortDate;

    return (
      <div className="fig-challenge-detail-page conquo-step-forward" id="objective-detail-page">
        <div className="entity-hierarchy-banner entity-hierarchy-banner--objective">
          <span className="entity-level-badge entity-level-badge--objective">
            🎯 DESTINO · OBJETIVO
          </span>
          <span className="entity-hierarchy-banner__sub">
            Resultado deseado · {getAreaLabel(selectedObjective.area, customCategories)}
          </span>
        </div>

        {isObjPaused && <ConquoPausedBrushBadge id="objective-paused-badge" />}

        <div className="fig-challenge-title-row">
          {!onDetailBackChange && (
            <button
              type="button"
              className="fig-act-focus__back"
              onClick={() => setSelectedObjectiveId(null)}
            >
              <Icon name="arrow-left" size={18} />
            </button>
          )}

          <h2 className="fig-serif-section-title fig-challenge-title-row__heading">{objTitle}</h2>

          <ConquoActionMenu
            ariaLabel="Opciones del objetivo"
            triggerIdProp="btn-objective-dots-menu"
            isPaused={isObjPaused}
            onEdit={() => setEditTarget({ kind: 'objective', objective: selectedObjective })}
            onPauseOrResume={() => {
              if (isObjPaused) {
                void onToggleObjectiveStatus?.(selectedObjective);
              } else {
                setPauseTarget({ kind: 'objective', objective: selectedObjective });
              }
            }}
            onDelete={() =>
              setDeleteReasonTarget({ kind: 'objective', objective: selectedObjective })
            }
          />
        </div>

        <div className="fig-short-divider" />

        <div className="fig-challenge-detail__meta-strip" id="objective-detail-meta">
          <span className="fig-challenge-detail__meta-pill">
            {getAreaLabel(selectedObjective.area, customCategories)}
          </span>
          {selectedObjective.topic && (
            <span className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--soft">
              {selectedObjective.topic}
            </span>
          )}
          {deadlineLabel && (
            <span
              className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--date"
              id="objective-detail-deadline"
            >
              📅 {deadlineLabel}
            </span>
          )}
          <span className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--soft">
            {linkedChallenges.length}{' '}
            {linkedChallenges.length === 1 ? 'desafío vinculado' : 'desafíos en paralelo'}
          </span>
        </div>

        {selectedObjective.statement && (
          <p className="fig-challenge-detail__statement" id="objective-detail-statement">
            {selectedObjective.statement}
          </p>
        )}

        {/* Destino Cards: Criterio de Éxito + Meta Cuantificable (opcional) + Motivación */}
        <div className="obj-destination-grid" id="objective-destination-specs">
          <div className="obj-spec-card">
            <div className="obj-spec-card__header">
              <span className="obj-spec-card__kicker">✓ CRITERIO DE ÉXITO</span>
              <button
                type="button"
                className="obj-spec-card__edit-link"
                onClick={() => setEditTarget({ kind: 'objective', objective: selectedObjective })}
              >
                Editar
              </button>
            </div>
            {selectedObjective.success_criteria ? (
              <p className="obj-spec-card__body">{selectedObjective.success_criteria}</p>
            ) : (
              <p className="obj-spec-card__empty">
                Definí qué hecho verificable marca que cumpliste este objetivo (ej: «Terminar la
                carrera»). Los hábitos de apoyo van en los desafíos mensuales.
              </p>
            )}
          </div>

          {selectedObjective.is_measurable && (
            <div className="obj-spec-card obj-spec-card--metrics" id="objective-measurable-card">
              <div className="obj-spec-card__header">
                <span className="obj-spec-card__kicker">📏 PARÁMETROS MEDIBLES</span>
              </div>
              <div className="obj-metrics-kv-grid">
                <div className="obj-metrics-kv">
                  <span>Métrica</span>
                  <strong>
                    {selectedObjective.metric_name || 'Volumen'}
                    {selectedObjective.metric_unit ? ` (${selectedObjective.metric_unit})` : ''}
                  </strong>
                </div>
                <div className="obj-metrics-kv">
                  <span>Punto de partida</span>
                  <strong>
                    {selectedObjective.baseline_value != null
                      ? `${formatMetricNumber(selectedObjective.baseline_value)}${
                          selectedObjective.metric_unit ? ` ${selectedObjective.metric_unit}` : ''
                        }`
                      : 'Sin definir'}
                  </strong>
                </div>
                <div className="obj-metrics-kv">
                  <span>Valor objetivo</span>
                  <strong>
                    {selectedObjective.target_value != null
                      ? `${formatMetricNumber(selectedObjective.target_value)}${
                          selectedObjective.metric_unit ? ` ${selectedObjective.metric_unit}` : ''
                        }`
                      : 'Por definir'}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {selectedObjective.motivation && (
            <div className="obj-spec-card">
              <div className="obj-spec-card__header">
                <span className="obj-spec-card__kicker">💛 MOTIVACIÓN PERSONAL</span>
              </div>
              <p className="obj-spec-card__body">{selectedObjective.motivation}</p>
            </div>
          )}
        </div>

        {/* Consolidated Weekly Plan ("Esta semana: Real vs. Previsto") */}
        <section className="obj-weekly-plan-box" id="objective-consolidated-week">
          <div className="obj-weekly-plan-box__top">
            <div>
              <span className="obj-spec-card__kicker">📊 PLAN SEMANAL CONSOLIDADO</span>
              <h3 className="obj-weekly-plan-box__title">Esta semana ({objWeekLabel})</h3>
            </div>
            {onOpenWeeklyPlanInInicio && (
              <button
                type="button"
                id="btn-objective-open-week-inicio"
                className="hoy-action-btn hoy-action-btn--ghost"
                onClick={onOpenWeeklyPlanInInicio}
              >
                Abrir en Hoy + Semana →
              </button>
            )}
          </div>

          {objWeekSummary && objWeekSummary.metrics.length > 0 ? (
            <div className="week-metric-pills">
              {objWeekSummary.metrics.map(m => (
                <div key={m.metricKey} className="week-metric-pill">
                  <span>{m.formattedSummary}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="obj-spec-card__empty">
              Sumá tu primer desafío de 4 semanas para ver el avance real vs. previsto por métrica.
            </p>
          )}
        </section>

        {/* Hitos del Objetivo */}
        <section className="obj-milestones-box" id="objective-milestones-section">
          <div className="obj-spec-card__header">
            <span className="obj-spec-card__kicker">🏁 HITOS INTERMEDIOS</span>
            <span className="obj-milestones-count">
              {milestones.filter(m => m.completed).length}/{milestones.length} cumplidos
            </span>
          </div>

          {milestones.length > 0 && (
            <ul className="obj-milestones-list">
              {milestones.map(ms => (
                <li
                  key={ms.id}
                  className={`obj-milestone-item ${
                    ms.completed ? 'obj-milestone-item--done' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="obj-milestone-toggle"
                    onClick={() => {
                      const next = milestones.map(item =>
                        item.id === ms.id
                          ? {
                              ...item,
                              completed: !item.completed,
                              completed_at: !item.completed ? new Date().toISOString() : null,
                            }
                          : item
                      );
                      void handleSaveObjectiveMilestones(selectedObjective, next);
                    }}
                    aria-label={ms.completed ? 'Desmarcar hito' : 'Marcar hito cumplido'}
                  >
                    <span className="obj-milestone-check">{ms.completed ? '✓' : '○'}</span>
                    <span className="obj-milestone-text">
                      <strong>{ms.title}</strong>
                      {(ms.date_tbd || ms.target_date) && (
                        <small>
                          {ms.date_tbd
                            ? 'Fecha por confirmar'
                            : ms.target_date
                              ? formatDayMonthYear(ms.target_date.slice(0, 10))
                              : ''}
                        </small>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="obj-milestone-del"
                    aria-label="Eliminar hito"
                    onClick={() => {
                      const next = milestones.filter(item => item.id !== ms.id);
                      void handleSaveObjectiveMilestones(selectedObjective, next);
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {onUpdateObjective && (
            <form
              className="obj-milestone-add-form"
              onSubmit={e => {
                e.preventDefault();
                if (!newMilestoneTitle.trim()) return;
                const created: ObjectiveMilestone = {
                  id:
                    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                      ? crypto.randomUUID()
                      : `ms-${Date.now()}`,
                  title: newMilestoneTitle.trim(),
                  target_date: newMilestoneTbd ? null : newMilestoneDate || null,
                  date_tbd: newMilestoneTbd,
                  completed: false,
                  completed_at: null,
                };
                void handleSaveObjectiveMilestones(selectedObjective, [...milestones, created]);
                setNewMilestoneTitle('');
                setNewMilestoneDate('');
                setNewMilestoneTbd(false);
              }}
            >
              <input
                type="text"
                className="fig-underline-input"
                placeholder="Sumar hito (ej: Correr primeros 21K de trail)"
                value={newMilestoneTitle}
                onChange={e => setNewMilestoneTitle(e.target.value)}
              />
              <div className="obj-milestone-add-row">
                {!newMilestoneTbd && (
                  <input
                    type="date"
                    className="obj-milestone-date-input"
                    value={newMilestoneDate}
                    onChange={e => setNewMilestoneDate(e.target.value)}
                  />
                )}
                <label className="fig-edit-tbd-toggle">
                  <input
                    type="checkbox"
                    checked={newMilestoneTbd}
                    onChange={e => setNewMilestoneTbd(e.target.checked)}
                  />
                  <span>Por confirmar</span>
                </label>
                <button
                  type="submit"
                  className="hoy-action-btn hoy-action-btn--primary"
                  disabled={!newMilestoneTitle.trim()}
                >
                  + Hito
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Desafíos asociados en paralelo (Bloques de 4 semanas) */}
        <div className="obj-challenges-section-head">
          <span className="entity-level-badge entity-level-badge--challenge">
            🗓️ BLOQUES DE 4 SEMANAS · DESAFÍOS EN PARALELO ({linkedChallenges.length})
          </span>
        </div>

        <div className="fig-challenges-list fig-challenges-list--flush">
          {linkedChallenges.map(ch => {
            const chPaused = ch.status === 'paused';
            const chCompleted = ch.status === 'completed';
            const pausedActs = ch.activities.filter(a => a.status === 'paused').length;
            const timeline = resolveChallengeBlockTimeline(ch, todayStr);
            const front = ch.front_label?.trim();

            const statusMod = chCompleted
              ? 'completed'
              : chPaused
                ? 'paused'
                : pausedActs > 0
                  ? 'partial'
                  : 'active';
            const statusLabel = chCompleted
              ? 'Bloque completado 🏆'
              : chPaused
                ? 'Bloque pausado'
                : timeline.phase === 'upcoming'
                  ? `Inicia ${formatShortDayMonth(timeline.startDate)}`
                  : timeline.phase === 'finished'
                    ? `Bloque finalizado (${timeline.rangeLabel})`
                    : `Semana ${timeline.currentWeekNumber} de ${timeline.durationWeeks} en curso`;

            return (
              <div
                key={ch.id}
                className="fig-challenge-card fig-challenge-card--block"
                onClick={() => {
                  setSelectedObjectiveId(null);
                  setSelectedChallengeId(ch.id);
                }}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <div className="entity-card-badges-row">
                      <span className="entity-level-badge entity-level-badge--challenge">
                        DESAFÍO · {timeline.durationWeeks} SEM
                      </span>
                      {front && <span className="entity-front-chip">Frente: {front}</span>}
                    </div>
                    <h3 className="fig-challenge-card__title">{ch.title}</h3>
                    <p className="fig-challenge-card__sub">
                      📅 {timeline.rangeLabel} · {ch.activities.length}{' '}
                      {ch.activities.length === 1 ? 'sesión recurrente' : 'sesiones recurrentes'}
                    </p>
                    {ch.verifiable_outcome && (
                      <p className="fig-objective-card__statement">
                        Resultado verificable: {ch.verifiable_outcome}
                      </p>
                    )}
                  </div>
                  <Icon name="arrow-right" size={18} className="fig-challenge-card__chevron" />
                </div>

                <ConquoStatusActionBar
                  entityNoun="desafío"
                  statusMod={statusMod}
                  statusLabel={statusLabel}
                  isPausedOrPartial={chPaused || pausedActs > 0}
                  onEdit={() => setEditTarget({ kind: 'challenge', challenge: ch })}
                  onPauseOrResume={() => {
                    if (chPaused) {
                      void onToggleChallengeStatus(ch);
                    } else if (pausedActs > 0) {
                      ch.activities
                        .filter(a => a.status === 'paused')
                        .forEach(a => void onToggleActivityStatus(ch.id, a.id, 'active'));
                    } else {
                      setPauseTarget({ kind: 'challenge', challenge: ch });
                    }
                  }}
                  onDelete={() => setDeleteReasonTarget({ kind: 'challenge', challenge: ch })}
                />
              </div>
            );
          })}

          <Button
            variant="ghost"
            id="btn-objective-detail-new-challenge"
            onClick={() =>
              onStartNewObjective({
                intent: 'challenge',
                existingObjective: selectedObjective,
                area: selectedObjective.area,
                topic: selectedObjective.topic,
              })
            }
          >
            + Crear nuevo desafío vinculado a este objetivo
          </Button>
        </div>

        {/* Tareas puntuales vinculadas a este Objetivo */}
        <section className="conquo-tasks-block" id="objective-linked-tasks">
          <div className="conquo-tasks-block__header">
            <div className="conquo-tasks-block__titles">
              <h3 className="conquo-tasks-block__heading">Tareas puntuales del objetivo</h3>
              <span className="conquo-tasks-block__sub">
                Gestiones únicas (entrenador, chequeo médico, equipamiento) · No cuentan como
                sesiones de entrenamiento
              </span>
            </div>
            {onOpenTaskCreator && (
              <button
                type="button"
                id="btn-add-task-to-objective"
                className="task-new-inline-btn"
                onClick={() =>
                  onOpenTaskCreator({ mode: 'objective', objectiveId: selectedObjective.id })
                }
              >
                <Icon name="plus" size={14} />
                <span>Sumar tarea</span>
              </button>
            )}
          </div>

          {activeListTasks.some(t => t.objective_id === selectedObjective.id) ? (
            <div className="conquo-task-list">
              {activeListTasks
                .filter(t => t.objective_id === selectedObjective.id)
                .map(task => (
                  <TaskCardItem
                    key={task.id}
                    task={task}
                    objectives={allObjectives}
                    challenges={challenges}
                    customCategories={customCategories}
                    onToggleComplete={t => onToggleTask?.(t)}
                    onEdit={t => onEditTask?.(t)}
                    onPauseOrResume={t => onPauseOrResumeTask?.(t)}
                    onDelete={t => onDeleteTask?.(t)}
                  />
                ))}
            </div>
          ) : (
            <p className="conquo-tasks-empty">
              Todavía no sumaste tareas puntuales a este objetivo.
            </p>
          )}
        </section>

        {unifiedActionOverlays}
      </div>
    );
  }

  /* ==========================================================================
     CHALLENGE DETAIL VIEW ("BLOQUE MENSUAL · DESAFÍO")
     Shows parent Objective link, front, verifiable outcome, real dates,
     current week indicator, 4-week plan breakdown, recurring sessions with
     distinct status symbols (○ / ✓ / ↪ / —), one-off tasks, and non-session resources.
     ========================================================================== */
  if (selectedChallenge) {
    const isChallengePaused = selectedChallenge.status === 'paused';
    const parentObjective =
      allObjectives.find(o => o.id === selectedChallenge.objective_id) ||
      selectedChallenge.objective;
    const parentObjectiveTitle = parentObjective
      ? resolveObjectiveDisplayTitle(parentObjective, selectedChallenge)
      : null;
    const blockTimeline = resolveChallengeBlockTimeline(selectedChallenge, todayStr);
    const frontLabel = selectedChallenge.front_label?.trim();

    return (
      <div
        className="fig-challenge-detail-page conquo-step-forward"
        id="challenge-detail-page"
      >
        <div className="entity-hierarchy-banner entity-hierarchy-banner--challenge">
          <span className="entity-level-badge entity-level-badge--challenge">
            🗓️ BLOQUE DE {blockTimeline.durationWeeks} SEMANAS · DESAFÍO
          </span>
          {parentObjective && parentObjectiveTitle && (
            <button
              type="button"
              className="entity-parent-breadcrumb"
              id="btn-challenge-open-parent-objective"
              onClick={() => {
                setSelectedChallengeId(null);
                setSelectedObjectiveId(parentObjective.id);
              }}
            >
              🎯 Objetivo: <strong>{parentObjectiveTitle}</strong> →
            </button>
          )}
        </div>

        {isChallengePaused && <ConquoPausedBrushBadge id="challenge-paused-badge" />}

        <div className="fig-challenge-title-row">
          {!onDetailBackChange && (
            <button
              type="button"
              className="fig-act-focus__back"
              onClick={() => setSelectedChallengeId(null)}
            >
              <Icon name="arrow-left" size={18} />
            </button>
          )}

          <h2 className="fig-serif-section-title fig-challenge-title-row__heading">
            {selectedChallenge.title}
          </h2>

          <ConquoActionMenu
            ariaLabel="Opciones del desafío"
            triggerIdProp="btn-challenge-dots-menu"
            isPaused={isChallengePaused}
            onEdit={() => setEditTarget({ kind: 'challenge', challenge: selectedChallenge })}
            onPauseOrResume={() => {
              if (isChallengePaused) {
                void onToggleChallengeStatus(selectedChallenge);
              } else {
                setPauseTarget({ kind: 'challenge', challenge: selectedChallenge });
              }
            }}
            onDelete={() =>
              setDeleteReasonTarget({ kind: 'challenge', challenge: selectedChallenge })
            }
          />
        </div>

        <div className="fig-short-divider" />

        <div className="fig-challenge-detail__meta-strip" id="challenge-detail-meta">
          <span className="fig-challenge-detail__meta-pill">
            {getAreaLabel(selectedChallenge.area, customCategories)}
          </span>
          {frontLabel && (
            <span className="entity-front-chip" id="challenge-detail-front">
              Frente: {frontLabel}
            </span>
          )}
          <span
            className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--date"
            id="challenge-detail-dates"
          >
            📅 {blockTimeline.rangeLabel}
          </span>
          <span
            className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--week"
            id="challenge-detail-current-week"
          >
            {blockTimeline.phase === 'upcoming'
              ? `Inicia ${formatShortDayMonth(blockTimeline.startDate)}`
              : blockTimeline.phase === 'finished'
                ? 'Bloque finalizado'
                : `Semana ${blockTimeline.currentWeekNumber} de ${blockTimeline.durationWeeks} en curso`}
          </span>
        </div>

        {/* Resultado verificable del bloque */}
        <div className="obj-spec-card" id="challenge-verifiable-outcome-card">
          <div className="obj-spec-card__header">
            <span className="obj-spec-card__kicker">🎯 RESULTADO VERIFICABLE DEL BLOQUE</span>
            <button
              type="button"
              className="obj-spec-card__edit-link"
              onClick={() => setEditTarget({ kind: 'challenge', challenge: selectedChallenge })}
            >
              Editar
            </button>
          </div>
          <p className="obj-spec-card__body">
            {selectedChallenge.verifiable_outcome ||
              selectedChallenge.objective?.statement ||
              `Completar las ${blockTimeline.durationWeeks} semanas sosteniendo y registrando las sesiones previstas.`}
          </p>
        </div>

        {/* Plan dividido por semanas (4 semanas con fechas reales y semana activa) */}
        <section className="ch-weeks-timeline" id="challenge-four-week-plan">
          <div className="obj-spec-card__header">
            <span className="obj-spec-card__kicker">
              🗓️ PLAN DIVIDIDO POR SEMANAS ({blockTimeline.rangeLabel})
            </span>
          </div>
          <div className="ch-weeks-grid">
            {blockTimeline.weeks.map(wk => (
              <div
                key={wk.weekNumber}
                className={`ch-week-slice-card ${
                  wk.isCurrent ? 'ch-week-slice-card--current' : ''
                }`}
              >
                <div className="ch-week-slice-card__top">
                  <strong>Semana {wk.weekNumber}</strong>
                  <span>{wk.rangeLabel}</span>
                </div>
                {wk.isCurrent && (
                  <span className="ch-week-slice-card__active-tag">EN CURSO</span>
                )}
                <p className="ch-week-slice-card__focus">{wk.focus}</p>
                {wk.targetSummary && (
                  <small className="ch-week-slice-card__target">{wk.targetSummary}</small>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Horizontal Overview Carousel kept for Motivation context */}
        {selectedChallenge.objective?.motivation && (
          <div
            ref={overviewStrip.trackRef}
            className="fig-challenge-overview-carousel"
            onPointerDown={overviewStrip.dragHandlers.onPointerDown}
            onPointerMove={overviewStrip.dragHandlers.onPointerMove}
            onPointerUp={e => overviewStrip.finishMouseDrag(e)}
            onPointerCancel={e => overviewStrip.finishMouseDrag(e)}
            onClickCapture={overviewStrip.dragHandlers.onClickCapture}
          >
            <div className="fig-motivation-card fig-overview-slide">
              <div className="fig-lime-pill-brush">
                <svg viewBox="0 0 180 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
                  <path
                    d="M8 10C38 5 144 5 172 10C177 13 176 26 169 34C161 38 122 37 88 37C48 37 16 38 10 32C4 26 3 13 8 10Z"
                    fill="#D1FF74"
                  />
                </svg>
                <span>MOTIVACIÓN</span>
              </div>
              <p>{selectedChallenge.objective.motivation}</p>
            </div>
          </div>
        )}

        {/* SESIONES RECURRENTES Section */}
        <div className="fig-lime-pill-brush">
          <svg viewBox="0 0 230 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M8 10C38 5 194 5 222 10C227 13 226 26 219 34C211 38 168 37 114 37C56 37 16 38 10 32C4 26 3 13 8 10Z"
              fill="#D1FF74"
            />
          </svg>
          <span>SESIONES RECURRENTES</span>
        </div>

        <div className="exec-legend-inline" aria-label="Estados de sesión">
          <span>
            <strong>○</strong> Programada
          </span>
          <span>
            <strong>✓</strong> Hecha
          </span>
          <span>
            <strong>↪</strong> Reprogramada
          </span>
          <span>
            <strong>—</strong> Omitida
          </span>
        </div>

        <div className="fig-numbered-act-list">
          {selectedChallenge.activities.map((act, idx) => {
            const actPaused = act.status === 'paused';
            const discipline = inferActivityDiscipline(act, selectedChallenge);
            const selectedSlotItem = buildAgendaSessionItemForSlot(
              selectedChallenge,
              act,
              activeDateStr
            );
            const activeSlotInfo = resolveActivitySlotOnDate({
              activity: act,
              challenge: selectedChallenge,
              dateStr: activeDateStr,
              activityLogs,
            });

            return (
              <div
                key={act.id}
                className={`fig-numbered-act-card ${
                  actPaused ? 'fig-numbered-act-card--paused' : ''
                }`}
              >
                <span className="fig-numbered-act-card__num">{idx + 1}</span>

                <div className="fig-numbered-act-card__menu">
                  <ConquoActionMenu
                    ariaLabel={`Opciones de sesión ${idx + 1}`}
                    isPaused={actPaused}
                    canDelete={Boolean(onDeleteActivity && selectedChallenge.activities.length > 1)}
                    onEdit={() => {
                      setEditingActivity(act);
                      setActFormTitle(act.title);
                      setActFormDesc(act.description || '');
                      setActFormTime((act.scheduled_time || '09:00').slice(0, 5));
                      setActFormDays(act.days_of_week);
                      setActFormKind(discipline.actionKind);
                      setActFormPlannedQty(
                        act.planned_quantity != null ? String(act.planned_quantity) : ''
                      );
                      setActFormUnit(act.quantity_unit || discipline.quantityUnit || '');
                      setShowAddActivitySheet(true);
                    }}
                    onPauseOrResume={() => {
                      if (actPaused) {
                        void onToggleActivityStatus(selectedChallenge.id, act.id, 'active');
                      } else {
                        setPauseTarget({
                          kind: 'activity',
                          challengeId: selectedChallenge.id,
                          activity: act,
                        });
                      }
                    }}
                    onDelete={() =>
                      setPendingDeleteConfirm({
                        kind: 'activity',
                        challengeId: selectedChallenge.id,
                        activity: act,
                      })
                    }
                  />
                </div>

                {actPaused && (
                  <span className="fig-act-paused-chip">
                    PAUSADA
                    {act.pause_start ? ` · ${formatSlashDate(act.pause_start)}` : ''}
                  </span>
                )}

                <div className="act-card-kind-badges">
                  <span className="hoy-row__kind-tag">SESIÓN RECURRENTE</span>
                  <span className="hoy-row__discipline-tag">{discipline.singularLabel}</span>
                  {act.planned_quantity != null ? (
                    <span className="hoy-row__planned-qty">
                      Previsto: {formatMetricNumber(act.planned_quantity)}
                      {act.quantity_unit || discipline.quantityUnit
                        ? ` ${act.quantity_unit || discipline.quantityUnit}`
                        : ''}
                    </span>
                  ) : discipline.logMode === 'distance_note' ? (
                    <span className="hoy-row__planned-qty hoy-row__planned-qty--tbd">
                      Volumen por definir
                    </span>
                  ) : null}
                </div>

                <div className="fig-numbered-act-card__highlight-title">
                  <span>{act.title}</span>
                </div>

                {act.description && (
                  <p className="fig-numbered-act-card__desc">{act.description}</p>
                )}

                {/* 7-Day Week Strip with DISTINCT Status Symbols (NEVER ✓ for scheduled!) */}
                <div className="fig-act-week-checks">
                  {weekSlots.map(slot => {
                    const slotState = resolveActivitySlotOnDate({
                      activity: act,
                      challenge: selectedChallenge,
                      dateStr: slot.dateStr,
                      dayOfWeek: slot.dayOfWeek,
                      activityLogs,
                    });
                    const isSelectedSlot = slot.dateStr === activeDateStr;
                    const pres =
                      slotState.status !== 'none'
                        ? getOccurrenceStatusPresentation(slotState.status)
                        : null;

                    return (
                      <button
                        key={slot.dateStr}
                        type="button"
                        className={`fig-act-week-check-col ${
                          isSelectedSlot ? 'fig-act-week-check-col--selected' : ''
                        }`}
                        title={`${slot.fullLabel}${pres ? ` · ${pres.label}` : ' · Descanso'}`}
                        onClick={() => {
                          onSelectDate?.(slot.dateStr);
                          if (onOpenActionExecution && slotState.isScheduledOrMoved) {
                            const slotItem = buildAgendaSessionItemForSlot(
                              selectedChallenge,
                              act,
                              slot.dateStr
                            );
                            onOpenActionExecution(slotItem, 'log');
                          } else if (isSelectedSlot && onToggleActivity) {
                            onToggleActivity(
                              selectedChallenge.id,
                              act.id,
                              slotState.status === 'completed'
                            );
                          }
                        }}
                      >
                        <span
                          className={`fig-act-week-circle ${
                            slotState.status === 'completed'
                              ? 'fig-act-week-circle--completed'
                              : slotState.status === 'scheduled'
                                ? 'fig-act-week-circle--scheduled'
                                : slotState.status === 'rescheduled'
                                  ? 'fig-act-week-circle--rescheduled'
                                  : slotState.status === 'skipped'
                                    ? 'fig-act-week-circle--skipped'
                                    : ''
                          }`}
                        >
                          {pres ? pres.shortSymbol : ''}
                        </span>
                        <span className="fig-act-week-name">{slot.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Date Log Details + Quick Register / Reschedule Buttons */}
                {activeSlotInfo.log && (
                  <div className="fig-act-selected-review">
                    <strong>
                      {getOccurrenceStatusPresentation(
                        activeSlotInfo.status === 'none' ? 'scheduled' : activeSlotInfo.status
                      ).label}{' '}
                      ({activeShortDate}):
                    </strong>{' '}
                    {activeSlotInfo.status === 'completed' && (
                      <span>
                        {activeSlotInfo.log.actual_quantity != null
                          ? `${formatMetricNumber(activeSlotInfo.log.actual_quantity)} ${
                              activeSlotInfo.log.quantity_unit ||
                              act.quantity_unit ||
                              discipline.quantityUnit ||
                              ''
                            }`.trim()
                          : discipline.logMode === 'distance_note' ||
                              discipline.logMode === 'quantity_note'
                            ? 'sin registrar cantidad'
                            : 'sesión registrada'}
                        {activeSlotInfo.log.notes ? ` · "${activeSlotInfo.log.notes}"` : ''}
                      </span>
                    )}
                    {activeSlotInfo.status === 'rescheduled' &&
                      activeSlotInfo.rescheduledToDate && (
                        <span>
                          Movida al {formatShortDayMonth(activeSlotInfo.rescheduledToDate)}
                        </span>
                      )}
                    {activeSlotInfo.status === 'skipped' && (
                      <span>{activeSlotInfo.log.notes || 'Marcada como omitida'}</span>
                    )}
                  </div>
                )}

                {!actPaused && onOpenActionExecution && (
                  <div className="act-card-inline-actions">
                    <button
                      type="button"
                      className="hoy-action-btn hoy-action-btn--primary"
                      onClick={() => onOpenActionExecution(selectedSlotItem, 'log')}
                    >
                      {activeSlotInfo.status === 'completed'
                        ? `Editar registro (${activeShortDate})`
                        : `Registrar en ${activeShortDate}`}
                    </button>
                    {activeSlotInfo.isScheduledOrMoved &&
                      activeSlotInfo.status !== 'completed' && (
                        <button
                          type="button"
                          className="hoy-action-btn hoy-action-btn--ghost"
                          onClick={() => onOpenActionExecution(selectedSlotItem, 'reschedule')}
                        >
                          Reprogramar
                        </button>
                      )}
                  </div>
                )}

                <div className="fig-act-meta-rows">
                  <div className="fig-act-meta-row">
                    <span className="fig-act-meta-label">Frecuencia</span>
                    <span className="fig-act-meta-val">
                      {actPaused
                        ? 'Sesión en pausa'
                        : `${act.days_of_week.length} ${
                            act.days_of_week.length === 1 ? 'vez' : 'veces'
                          } por semana`}
                    </span>
                  </div>
                  {act.scheduled_time && (
                    <div className="fig-act-meta-row">
                      <span className="fig-act-meta-label">Horario</span>
                      <span className="fig-act-meta-val">
                        {act.scheduled_time.slice(0, 5)} h
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          <Button
            variant="ghost"
            onClick={() => {
              setEditingActivity(null);
              setActFormTitle('');
              setActFormDesc('');
              setActFormTime('09:00');
              setActFormDays([1, 3, 5]);
              setActFormKind('session');
              setActFormPlannedQty('');
              setActFormUnit('');
              setShowAddActivitySheet(true);
            }}
          >
            + Agregar sesión recurrente
          </Button>
        </div>

        {/* Tareas puntuales vinculadas a este Desafío */}
        <section className="conquo-tasks-block" id="challenge-linked-tasks">
          <div className="conquo-tasks-block__header">
            <div className="conquo-tasks-block__titles">
              <h3 className="conquo-tasks-block__heading">Tareas puntuales del desafío</h3>
              <span className="conquo-tasks-block__sub">
                Pasos únicos (ej: acordar pauta con profesional, comprar equipamiento) · Separados de
                las sesiones recurrentes
              </span>
            </div>
            {onOpenTaskCreator && (
              <button
                type="button"
                id="btn-add-task-to-challenge"
                className="task-new-inline-btn"
                onClick={() =>
                  onOpenTaskCreator({ mode: 'challenge', challengeId: selectedChallenge.id })
                }
              >
                <Icon name="plus" size={14} />
                <span>Sumar tarea</span>
              </button>
            )}
          </div>

          {activeListTasks.some(t => t.challenge_id === selectedChallenge.id) ? (
            <div className="conquo-task-list">
              {activeListTasks
                .filter(t => t.challenge_id === selectedChallenge.id)
                .map(task => (
                  <TaskCardItem
                    key={task.id}
                    task={task}
                    objectives={allObjectives}
                    challenges={challenges}
                    customCategories={customCategories}
                    onToggleComplete={t => onToggleTask?.(t)}
                    onEdit={t => onEditTask?.(t)}
                    onPauseOrResume={t => onPauseOrResumeTask?.(t)}
                    onDelete={t => onDeleteTask?.(t)}
                  />
                ))}
            </div>
          ) : (
            <p className="conquo-tasks-empty">
              Podés sumar tareas puntuales para destrabar este desafío.
            </p>
          )}
        </section>

        {/* Recursos y Consejos Semanales — Explicitly non-session! */}
        {selectedChallenge.resources.length > 0 && (
          <div className="fig-motivation-card" id="challenge-resources-card">
            <div className="fig-lime-pill-brush">
              <svg viewBox="0 0 210 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M8 10C38 5 174 5 202 10C207 13 206 26 199 34C191 38 148 37 104 37C56 37 16 38 10 32C4 26 3 13 8 10Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>RECURSOS Y CONSEJOS</span>
            </div>
            <p className="resources-non-session-disclaimer">
              💡 Acompañan tu plan como guía de apoyo; marcarlos leídos no suma sesiones realizadas.
            </p>
            <div className="obj-ready-resources">
              {selectedChallenge.resources.map(res => {
                const checkboxId = `res-check-${res.id}`;
                return (
                  <div
                    key={res.id}
                    className={`obj-ready-resource-item ${
                      res.is_completed ? 'obj-ready-resource-item--done' : ''
                    }`}
                  >
                    <div className="obj-ready-resource-row">
                      <input
                        type="checkbox"
                        id={checkboxId}
                        name={`resource_${res.id}`}
                        className="fig-resource-checkbox"
                        checked={res.is_completed}
                        onChange={e =>
                          onToggleResourceCompleted?.(
                            selectedChallenge.id,
                            res.id,
                            e.target.checked
                          )
                        }
                      />
                      <label htmlFor={checkboxId} className="obj-ready-resource-label">
                        <strong>{res.title}</strong>
                      </label>
                    </div>
                    <p>{res.content}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(onCompleteChallenge || onExportCalendar) && (
          <div className="fig-graduate-actions">
            {onCompleteChallenge && selectedChallenge.status !== 'completed' && (
              <button
                type="button"
                id="btn-complete-challenge-menu"
                className="fig-secondary-pill-btn"
                onClick={async () => {
                  await onCompleteChallenge(selectedChallenge);
                  setShowGraduateSheet(true);
                }}
              >
                🏆 Completar desafío (+200 XP)
              </button>
            )}
            {onExportCalendar && (
              <button
                type="button"
                id="btn-export-ics-menu"
                className="fig-secondary-pill-btn"
                onClick={onExportCalendar}
              >
                📅 Agendar recordatorios (.ics)
              </button>
            )}
          </div>
        )}

        {/* Add / Edit Recurring Session Sheet */}
        {showAddActivitySheet && (
          <div
            className="fig-subsheet-backdrop"
            ref={addActBackdropRef}
            onClick={closeAddActSheet}
          >
            <div
              className="fig-subsheet fig-edit-challenge-sheet"
              onClick={e => e.stopPropagation()}
              id="edit-activity-sheet"
            >
              <div className="obj-sheet__handle">
                <div className="obj-sheet__handle-pill" />
              </div>
              <h3 className="fig-subsheet__title" id="edit-activity-heading">
                {editingActivity ? 'Editá' : 'Agregá'} <strong>la sesión recurrente</strong>
              </h3>
              <div className="fig-sheet-lime-line" />
              <form
                className="fig-edit-challenge-form"
                aria-labelledby="edit-activity-heading"
                onSubmit={handleSubmitActivityForm}
              >
                <div className="fig-edit-field-group">
                  <label htmlFor="input-act-form-title" className="fig-delete-reasons__label">
                    Qué hacer
                  </label>
                  <input
                    id="input-act-form-title"
                    name="activity_title"
                    type="text"
                    required
                    className="fig-underline-input"
                    placeholder="Ej: Salida suave, Fuerza de piernas, Probar pauta nutricional..."
                    value={actFormTitle}
                    onChange={e => setActFormTitle(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="fig-edit-field-group">
                  <label htmlFor="select-act-form-kind" className="fig-delete-reasons__label">
                    Tipo de sesión / métrica
                  </label>
                  <select
                    id="select-act-form-kind"
                    className="fig-underline-input"
                    value={actFormKind}
                    onChange={e => {
                      const nextKind = e.target.value as ActionKind;
                      setActFormKind(nextKind);
                      const found = ACTIVITY_KIND_PRESETS.find(p => p.kind === nextKind);
                      if (found && !actFormUnit) {
                        setActFormUnit(found.defaultUnit);
                      }
                    }}
                  >
                    {ACTIVITY_KIND_PRESETS.map(p => (
                      <option key={p.kind} value={p.kind}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="fig-edit-dates-grid">
                  <div className="fig-edit-field-group">
                    <label htmlFor="input-act-form-qty" className="fig-delete-reasons__label">
                      Cantidad prevista (opcional)
                    </label>
                    <input
                      id="input-act-form-qty"
                      type="text"
                      inputMode="decimal"
                      className="fig-underline-input"
                      placeholder="Vacío = por definir"
                      value={actFormPlannedQty}
                      onChange={e => setActFormPlannedQty(e.target.value)}
                    />
                  </div>
                  <div className="fig-edit-field-group">
                    <label htmlFor="input-act-form-unit" className="fig-delete-reasons__label">
                      Unidad (si aplica)
                    </label>
                    <input
                      id="input-act-form-unit"
                      type="text"
                      className="fig-underline-input"
                      placeholder="Ej: km, min, USD"
                      value={actFormUnit}
                      onChange={e => setActFormUnit(e.target.value)}
                    />
                  </div>
                </div>

                <div className="fig-edit-field-group">
                  <label htmlFor="input-act-form-desc" className="fig-delete-reasons__label">
                    Cómo registrar / guía breve
                  </label>
                  <textarea
                    id="input-act-form-desc"
                    name="activity_description"
                    rows={2}
                    className="fig-edit-textarea"
                    placeholder="Ej: Registrar km reales y sensaciones al terminar..."
                    value={actFormDesc}
                    onChange={e => setActFormDesc(e.target.value)}
                  />
                </div>

                <div className="fig-act-form-extra-row">
                  <label htmlFor="input-act-form-time" className="fig-act-form-time-row">
                    <span>Horario previsto</span>
                    <input
                      id="input-act-form-time"
                      name="activity_time"
                      type="time"
                      value={actFormTime}
                      onChange={e => setActFormTime(e.target.value)}
                    />
                  </label>
                </div>

                <fieldset className="fig-edit-fieldset">
                  <legend className="fig-delete-reasons__label">Días de la semana</legend>
                  <div className="obj-ready-act-days">
                    {CONQUO_WEEK_DAYS_CHECK.map(dp => {
                      const active = actFormDays.includes(dp.day);
                      return (
                        <button
                          key={dp.day}
                          type="button"
                          aria-pressed={active}
                          className={`obj-day-pill ${active ? 'obj-day-pill--active' : ''}`}
                          onClick={() =>
                            setActFormDays(prev => {
                              const next = prev.includes(dp.day)
                                ? prev.filter(d => d !== dp.day)
                                : [...prev, dp.day];
                              return next.length > 0 ? next : [dp.day];
                            })
                          }
                        >
                          {dp.pill}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="fig-sheet-lime-line" />

                <div className="fig-sheet-pill-actions">
                  <button
                    type="submit"
                    id="btn-save-activity-form"
                    className="fig-sheet-dark-pill"
                    disabled={!actFormTitle.trim()}
                  >
                    {editingActivity ? 'Aplicar' : 'Guardar sesión'}
                  </button>
                  <button
                    type="button"
                    className="fig-sheet-outline-pill"
                    onClick={closeAddActSheet}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Challenge Graduation Sheet */}
        {showGraduateSheet && (
          <div
            className="fig-subsheet-backdrop"
            ref={gradBackdropRef}
            onClick={closeGraduateSheet}
          >
            <div className="fig-subsheet" onClick={e => e.stopPropagation()}>
              <div className="obj-sheet__handle">
                <div className="obj-sheet__handle-pill" />
              </div>
              <h3 className="fig-subsheet__title">
                🏆 ¡Desafío <strong>completado</strong>!
              </h3>
              <p className="fig-numbered-act-card__desc">
                Sumaste <strong>+200 XP</strong> por cerrar este ciclo consciente. ¿Querés dar el
                siguiente paso junto a Conqui?
              </p>
              <div className="fig-graduate-actions">
                {onEvolveChallenge && (
                  <Button
                    id="btn-evolve-challenge"
                    onClick={() => {
                      setShowGraduateSheet(false);
                      onEvolveChallenge(selectedChallenge);
                    }}
                  >
                    🚀 Evolucionar objetivo con Conqui
                  </Button>
                )}
                <button
                  type="button"
                  className="fig-secondary-pill-btn"
                  onClick={closeGraduateSheet}
                >
                  Seguir viendo mis desafíos
                </button>
              </div>
            </div>
          </div>
        )}

        {unifiedActionOverlays}
      </div>
    );
  }

  /* ==========================================================================
     EMPTY STATE
     ========================================================================== */
  if (challenges.length === 0 && allObjectives.length === 0 && tasks.length === 0) {
    return (
      <>
        <EmptyObjectiveState
          boldLabel="desafíos."
          blackArrowPosition="bottom-left"
          buttonId="btn-comenzar-desafios"
          onStart={() => onStartNewObjective()}
        />
        {onOpenTaskCreator && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              marginTop: '-12px',
              paddingBottom: '24px',
            }}
          >
            <button
              type="button"
              id="btn-empty-desafios-new-task"
              className="fig-secondary-pill-btn"
              onClick={() => onOpenTaskCreator({ mode: 'free' })}
            >
              ⚡ Crear una tarea puntual suelta
            </button>
          </div>
        )}
        {unifiedActionOverlays}
      </>
    );
  }

  /* ==========================================================================
     MAIN LIST VIEW — Unified Desafíos | Objetivos | Tareas Switcher
     Visually differentiates levels even when titles match!
     ========================================================================== */
  return (
    <div className="desafios-fig-tab">
      <div
        className="fig-entity-mode-switch"
        role="tablist"
        aria-label="Ver Desafíos, Objetivos o Tareas"
      >
        <button
          type="button"
          role="tab"
          id="tab-mode-challenges"
          aria-selected={viewMode === 'challenges'}
          className={`fig-entity-mode-btn ${
            viewMode === 'challenges' ? 'fig-entity-mode-btn--active' : ''
          }`}
          onClick={() => setViewMode('challenges')}
        >
          <span>Desafíos</span>
          <span className="fig-entity-mode-count">{challenges.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-mode-objectives"
          aria-selected={viewMode === 'objectives'}
          className={`fig-entity-mode-btn ${
            viewMode === 'objectives' ? 'fig-entity-mode-btn--active' : ''
          }`}
          onClick={() => setViewMode('objectives')}
        >
          <span>Objetivos</span>
          <span className="fig-entity-mode-count">{allObjectives.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          id="tab-mode-tasks"
          aria-selected={viewMode === 'tasks'}
          className={`fig-entity-mode-btn ${
            viewMode === 'tasks' ? 'fig-entity-mode-btn--active' : ''
          }`}
          onClick={() => setViewMode('tasks')}
        >
          <span>Tareas</span>
          <span className="fig-entity-mode-count">{activeListTasks.length}</span>
        </button>
      </div>

      <CategoryFilterStrip
        activeFilter={filter}
        onSelectFilter={setFilter}
        customCategories={customCategories}
        rightAction={
          viewMode === 'challenges'
            ? {
                id: 'btn-context-new-challenge',
                label: 'Nuevo desafío',
                onClick: () =>
                  onStartNewObjective({
                    intent: 'challenge',
                    area: filter !== 'all' ? filter : undefined,
                  }),
              }
            : viewMode === 'objectives'
              ? {
                  id: 'btn-context-new-objective',
                  label: 'Nuevo objetivo',
                  onClick: () =>
                    onStartNewObjective({
                      intent: 'objective',
                      area: filter !== 'all' ? filter : undefined,
                    }),
                }
              : onOpenTaskCreator
                ? {
                    id: 'btn-context-new-task',
                    label: 'Nueva tarea',
                    onClick: () =>
                      onOpenTaskCreator({
                        mode: 'free',
                        initialArea: filter !== 'all' ? filter : null,
                      }),
                  }
                : undefined
        }
      />

      {/* VIEW 1: DESAFÍOS LIST (4-Week Execution Blocks) */}
      {viewMode === 'challenges' && (
        <div className="fig-challenges-list" id="challenges-cards-list">
          {visibleChallenges.map(ch => {
            const pausedActs = ch.activities.filter(a => a.status === 'paused').length;
            const isCompleted = ch.status === 'completed';
            const isPaused = ch.status === 'paused';
            const timeline = resolveChallengeBlockTimeline(ch, todayStr);
            const parentObj =
              allObjectives.find(o => o.id === ch.objective_id) || ch.objective;
            const parentTitle = parentObj
              ? resolveObjectiveDisplayTitle(parentObj, ch)
              : null;
            const front = ch.front_label?.trim();

            const statusMod = isCompleted
              ? 'completed'
              : isPaused
                ? 'paused'
                : pausedActs > 0
                  ? 'partial'
                  : 'active';
            const statusLabel = isCompleted
              ? 'Desafío completado 🏆'
              : isPaused
                ? 'Desafío pausado'
                : pausedActs > 0
                  ? `${pausedActs} ${
                      pausedActs === 1 ? 'Sesión pausada' : 'Sesiones pausadas'
                    }`
                  : timeline.phase === 'upcoming'
                    ? `Inicia ${formatShortDayMonth(timeline.startDate)}`
                    : timeline.phase === 'finished'
                      ? `Bloque finalizado`
                      : `Semana ${timeline.currentWeekNumber} de ${timeline.durationWeeks} en curso`;

            return (
              <div
                key={ch.id}
                className="fig-challenge-card fig-challenge-card--block"
                onClick={() => setSelectedChallengeId(ch.id)}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <div className="entity-card-badges-row">
                      <span className="entity-level-badge entity-level-badge--challenge">
                        🗓️ BLOQUE {timeline.durationWeeks} SEM · DESAFÍO
                      </span>
                      {front && <span className="entity-front-chip">{front}</span>}
                    </div>
                    <h3 className="fig-challenge-card__title">{ch.title}</h3>
                    <p className="fig-challenge-card__sub">
                      {isPaused && ch.pause_start
                        ? `Pausado · ${formatSlashDate(ch.pause_start)}${
                            ch.paused_until ? ` al ${formatSlashDate(ch.paused_until)}` : ''
                          }`
                        : `${parentTitle ? `🎯 ${parentTitle} · ` : ''}📅 ${timeline.rangeLabel}`}
                    </p>
                  </div>
                </div>

                <ConquoStatusActionBar
                  entityNoun="desafío"
                  statusMod={statusMod}
                  statusLabel={statusLabel}
                  isPausedOrPartial={isPaused || pausedActs > 0}
                  onEdit={() => setEditTarget({ kind: 'challenge', challenge: ch })}
                  onPauseOrResume={() => {
                    if (isPaused) {
                      void onToggleChallengeStatus(ch);
                    } else if (pausedActs > 0) {
                      ch.activities
                        .filter(a => a.status === 'paused')
                        .forEach(a => void onToggleActivityStatus(ch.id, a.id, 'active'));
                    } else {
                      setPauseTarget({ kind: 'challenge', challenge: ch });
                    }
                  }}
                  onDelete={() => setDeleteReasonTarget({ kind: 'challenge', challenge: ch })}
                />
              </div>
            );
          })}

          {visibleChallenges.length === 0 && (
            <div className="desafios-empty-area-card" id="challenges-empty-area-card">
              <h3>
                {filter !== 'all'
                  ? `Todavía no tenés desafíos en ${getAreaLabel(filter, customCategories)}`
                  : 'Todavía no tenés desafíos activos'}
              </h3>
              <p>
                Creá tu primer desafío de 4 semanas en esta categoría junto a Conqui IA o de forma
                manual.
              </p>
              <Button
                id="btn-empty-area-new-challenge"
                onClick={() =>
                  onStartNewObjective({
                    intent: 'challenge',
                    area: filter !== 'all' ? filter : undefined,
                  })
                }
              >
                {filter !== 'all'
                  ? `+ Crear desafío en ${getAreaLabel(filter, customCategories)}`
                  : '+ Nuevo desafío'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: OBJETIVOS LIST (Outcome / Destination Cards) */}
      {viewMode === 'objectives' && (
        <div className="fig-challenges-list" id="objectives-cards-list">
          {visibleObjectives.map(obj => {
            const linked = challenges.filter(c => c.objective_id === obj.id);
            const objTitle = resolveObjectiveDisplayTitle(obj, linked[0]);
            const isCompleted = obj.status === 'completed';
            const isPaused = obj.status === 'paused';
            const pausedChallengesCount = linked.filter(c => c.status === 'paused').length;
            const deadlineBadge = formatObjectiveDeadlineBadge(obj);

            const statusMod = isCompleted
              ? 'completed'
              : isPaused
                ? 'paused'
                : pausedChallengesCount > 0
                  ? 'partial'
                  : 'active';
            const statusLabel = isCompleted
              ? 'Objetivo completado 🏆'
              : isPaused
                ? 'Objetivo pausado'
                : pausedChallengesCount > 0
                  ? `${pausedChallengesCount} ${
                      pausedChallengesCount === 1 ? 'Desafío pausado' : 'Desafíos pausados'
                    }`
                  : `${linked.length} ${
                      linked.length === 1 ? 'desafío activo' : 'desafíos en paralelo'
                    }`;

            return (
              <div
                key={obj.id}
                className="fig-challenge-card fig-challenge-card--objective"
                onClick={() => setSelectedObjectiveId(obj.id)}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <div className="entity-card-badges-row">
                      <span className="entity-level-badge entity-level-badge--objective">
                        🎯 DESTINO · OBJETIVO
                      </span>
                      {deadlineBadge && (
                        <span className="entity-deadline-chip">{deadlineBadge}</span>
                      )}
                    </div>
                    <h3 className="fig-challenge-card__title">{objTitle}</h3>
                    <p className="fig-challenge-card__sub">
                      {isPaused && obj.pause_start
                        ? `Pausado · ${formatSlashDate(obj.pause_start)}${
                            obj.paused_until ? ` al ${formatSlashDate(obj.paused_until)}` : ''
                          }`
                        : `${getAreaLabel(obj.area, customCategories)}${
                            obj.topic ? ` · ${obj.topic}` : ''
                          }`}
                    </p>
                    {obj.statement && (
                      <p className="fig-objective-card__statement">{obj.statement}</p>
                    )}
                    {obj.success_criteria && (
                      <p className="fig-objective-card__criteria">
                        ✓ Criterio: {obj.success_criteria}
                      </p>
                    )}
                  </div>
                </div>

                <ConquoStatusActionBar
                  entityNoun="objetivo"
                  statusMod={statusMod}
                  statusLabel={statusLabel}
                  isPausedOrPartial={isPaused}
                  onEdit={() => setEditTarget({ kind: 'objective', objective: obj })}
                  onPauseOrResume={() => {
                    if (isPaused) {
                      void onToggleObjectiveStatus?.(obj);
                    } else {
                      setPauseTarget({ kind: 'objective', objective: obj });
                    }
                  }}
                  onDelete={() => setDeleteReasonTarget({ kind: 'objective', objective: obj })}
                />
              </div>
            );
          })}

          {visibleObjectives.length === 0 && (
            <div className="desafios-empty-area-card" id="objectives-empty-area-card">
              <h3>
                {filter !== 'all'
                  ? `Todavía no tenés objetivos en ${getAreaLabel(filter, customCategories)}`
                  : 'Todavía no tenés objetivos activos'}
              </h3>
              <p>Definí un objetivo claro en esta categoría y diseñá su primer desafío.</p>
              <Button
                id="btn-empty-area-new-objective"
                onClick={() =>
                  onStartNewObjective({
                    intent: 'objective',
                    area: filter !== 'all' ? filter : undefined,
                  })
                }
              >
                {filter !== 'all'
                  ? `+ Crear objetivo en ${getAreaLabel(filter, customCategories)}`
                  : '+ Nuevo objetivo'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: TAREAS PUNTUALES LIST */}
      {viewMode === 'tasks' && (
        <div className="conquo-tasks-block" id="tasks-cards-list">
          <div className="task-status-filter-row">
            <div className="task-status-chips" role="group" aria-label="Filtrar estado de tareas">
              {(
                [
                  { id: 'all', label: `Todas (${activeListTasks.length})` },
                  {
                    id: 'pending',
                    label: `Pendientes (${tasks.filter(t => t.status === 'pending').length})`,
                  },
                  {
                    id: 'completed',
                    label: `Hechas (${tasks.filter(t => t.status === 'completed').length})`,
                  },
                  {
                    id: 'paused',
                    label: `Pausadas (${tasks.filter(t => t.status === 'paused').length})`,
                  },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  id={`btn-task-filter-${opt.id}`}
                  className={`task-status-chip ${
                    taskStatusFilter === opt.id ? 'task-status-chip--active' : ''
                  }`}
                  onClick={() => setTaskStatusFilter(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {onQuickCreateTask && onOpenTaskCreator && (
            <TaskQuickAddBar
              idPrefix="desafios"
              onQuickCreate={onQuickCreateTask}
              onOpenFullModal={draftTitle =>
                onOpenTaskCreator({
                  mode: 'free',
                  initialTitle: draftTitle,
                  initialArea: filter !== 'all' ? filter : null,
                })
              }
            />
          )}

          {visibleTasks.length > 0 ? (
            <div className="conquo-task-list">
              {visibleTasks.map(task => (
                <TaskCardItem
                  key={task.id}
                  task={task}
                  objectives={allObjectives}
                  challenges={challenges}
                  customCategories={customCategories}
                  onToggleComplete={t => onToggleTask?.(t)}
                  onEdit={t => onEditTask?.(t)}
                  onPauseOrResume={t => onPauseOrResumeTask?.(t)}
                  onDelete={t => onDeleteTask?.(t)}
                />
              ))}
            </div>
          ) : (
            <p className="conquo-tasks-empty">
              No hay tareas para este filtro. Creá una tarea rápida arriba o tocá «Nueva tarea».
            </p>
          )}
        </div>
      )}

      {unifiedActionOverlays}
    </div>
  );
}
