/* ==========================================================================
   Centralized Execution, Metrics, Rescheduling & Conflict Engine
   Single source of truth for:
   - Destino (Objetivo) -> Bloque Mensual (Desafío 4 sem) -> Ejecución (Acción)
   - "Hoy + Esta semana" agenda, status badges, rest-day detection & undated split
   - Deduplicated session metrics (`session_group_id`) across sibling challenges
   - Conflict detection before activating a new 4-week block
   - Grounded live snapshot for Conqui IA ("¿qué me toca hoy?", revisión semanal)
   ========================================================================== */

import {
  computeChallengeWeeklyStats,
  formatShortDayMonth,
  getAreaLabel,
  getDiaryNoteDateStr,
  getLocalDateStr,
  getTaskCompletedDateStr,
  getWeekRangeForDate,
  isTaskInWeeklyWindow,
  isTaskVisibleInActiveList,
  parseFutureSelfPactMeta,
  parseLocalDate,
  resolveObjectiveDisplayTitle,
  shiftDateByDays,
  slugifyCategoryName,
  type ActionKind,
  type ActionLogMode,
  type Activity,
  type ActivityLog,
  type Challenge,
  type ChallengeWeekPlanItem,
  type ConquoTask,
  type DiaryNote,
  type Objective,
  type OccurrenceStatus,
  type UserCategory,
  type WeekDaySlot,
} from '../types/conquo';

export interface ActivityDisciplineMeta {
  actionKind: ActionKind;
  metricKey: string;
  metricLabel: string;
  singularLabel: string;
  quantityUnit: string | null;
  logMode: ActionLogMode;
}

/**
 * Resolves canonical discipline & metric rules for an Activity without mutating legacy rows.
 * Strictly separates running ('carrera') from walking ('caminata'), hydration ('hidratacion'),
 * strength ('fuerza'), nutrition ('alimentacion'), finance ('finanzas'), and relationships.
 */
export function inferActivityDiscipline(
  activity: Pick<
    Activity,
    | 'title'
    | 'description'
    | 'action_kind'
    | 'metric_key'
    | 'metric_label'
    | 'quantity_unit'
    | 'planned_quantity'
    | 'log_mode'
  >,
  challenge?: Pick<Challenge, 'title' | 'front_label' | 'area'> | null
): ActivityDisciplineMeta {
  const explicitKey = activity.metric_key?.trim().toLowerCase();
  const explicitKind = activity.action_kind?.trim().toLowerCase();
  const explicitUnit = activity.quantity_unit?.trim() || null;
  const hasExplicitDiscipline =
    Boolean(explicitKey && explicitKey !== 'sesiones' && explicitKey !== 'habit') ||
    Boolean(
      explicitKind &&
        ['run', 'walk', 'hydration', 'nutrition', 'strength', 'finance', 'relationship'].includes(
          explicitKind
        )
    );
  const text = `${activity.title || ''} ${activity.description || ''} ${
    challenge?.front_label || ''
  } ${challenge?.title || ''}`.toLowerCase();
  const actOnlyText = `${activity.title || ''} ${challenge?.front_label || ''}`.toLowerCase();

  // 1. Walking MUST NEVER be conflated with running ('carrera')
  if (
    explicitKey === 'caminata' ||
    explicitKind === 'walk' ||
    (!hasExplicitDiscipline && /\b(caminata|caminar|paseo a pie|pasos diarios)\b/.test(text))
  ) {
    return {
      actionKind: 'walk',
      metricKey: 'caminata',
      metricLabel: activity.metric_label?.trim() || 'caminatas',
      singularLabel: 'caminata',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || (explicitUnit ? 'quantity_note' : 'check_note'),
    };
  }

  // 2. Hydration MUST NEVER be conflated with running ('carrera')
  if (
    explicitKey === 'hidratacion' ||
    explicitKind === 'hydration' ||
    (!hasExplicitDiscipline &&
      /\b(hidrataci[oó]n|tomar agua|litros de agua|electrolitos diarios)\b/.test(text))
  ) {
    return {
      actionKind: 'hydration',
      metricKey: 'hidratacion',
      metricLabel: activity.metric_label?.trim() || 'registros de hidratación',
      singularLabel: 'hidratación',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || 'check_note',
    };
  }

  // 3. Nutrition / Alimentación (check BEFORE running in case challenge title mentions race!)
  if (
    explicitKey === 'alimentacion' ||
    explicitKind === 'nutrition' ||
    (!hasExplicitDiscipline &&
      /\b(alimentaci[oó]n|nutrici[oó]n|nutricionista|estrategia nutricional|geles|ingesta|comida|colaci[oó]n)\b/.test(
        actOnlyText
      ))
  ) {
    return {
      actionKind: 'nutrition',
      metricKey: 'alimentacion',
      metricLabel: activity.metric_label?.trim() || 'pruebas de alimentación',
      singularLabel: 'pauta nutricional',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || 'qualitative_note',
    };
  }

  // 4. Strength / Fuerza
  if (
    explicitKey === 'fuerza' ||
    explicitKind === 'strength' ||
    (!hasExplicitDiscipline &&
      /\b(fuerza|gimnasio|pesas|core|tren inferior|tren superior|propiocepci[oó]n|movilidad y fuerza)\b/.test(
        actOnlyText
      ))
  ) {
    return {
      actionKind: 'strength',
      metricKey: 'fuerza',
      metricLabel: activity.metric_label?.trim() || 'sesiones de fuerza',
      singularLabel: 'sesión de fuerza',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || (explicitUnit ? 'quantity_note' : 'check_note'),
    };
  }

  // 5. Running / Trail / Carrera
  if (
    explicitKey === 'carrera' ||
    explicitKind === 'run' ||
    (!hasExplicitDiscipline &&
      /\b(carrera|correr|salida suave|salida larga|fondo|trote|pasadas|cuestas|trail|rodaje|kil[oó]metros|km)\b/.test(
        actOnlyText
      ))
  ) {
    return {
      actionKind: 'run',
      metricKey: 'carrera',
      metricLabel: activity.metric_label?.trim() || 'salidas',
      singularLabel: 'salida',
      quantityUnit: explicitUnit || 'km',
      logMode: 'distance_note',
    };
  }

  // 6. Finance
  if (
    explicitKey === 'finanzas' ||
    activity.action_kind === 'finance' ||
    challenge?.area === 'finanzas' ||
    /\b(ahorro|presupuesto|gasto|inversi[oó]n|transferir|fondo|cuota)\b/.test(actOnlyText)
  ) {
    return {
      actionKind: 'finance',
      metricKey: explicitKey || 'finanzas',
      metricLabel: activity.metric_label?.trim() || 'acciones financieras',
      singularLabel: 'acción financiera',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || (explicitUnit ? 'quantity_note' : 'check_note'),
    };
  }

  // 7. Relationships
  if (
    explicitKey === 'relaciones' ||
    activity.action_kind === 'relationship' ||
    challenge?.area === 'relaciones'
  ) {
    return {
      actionKind: 'relationship',
      metricKey: explicitKey || 'relaciones',
      metricLabel: activity.metric_label?.trim() || 'espacios de vínculo',
      singularLabel: 'espacio de vínculo',
      quantityUnit: explicitUnit,
      logMode: (activity.log_mode as ActionLogMode) || 'qualitative_note',
    };
  }

  const fallbackFront = challenge?.front_label?.trim();
  const key = explicitKey || (fallbackFront ? slugifyCategoryName(fallbackFront) : 'sesiones');
  const label =
    activity.metric_label?.trim() ||
    (fallbackFront ? `sesiones de ${fallbackFront.toLowerCase()}` : 'sesiones');

  return {
    actionKind: (activity.action_kind as ActionKind) || 'session',
    metricKey: key || 'sesiones',
    metricLabel: label,
    singularLabel: 'sesión',
    quantityUnit: explicitUnit,
    logMode:
      (activity.log_mode as ActionLogMode) ||
      (explicitUnit || activity.planned_quantity != null ? 'quantity_note' : 'check_note'),
  };
}

/* ==========================================================================
   STATUS PRESENTATION TOKENS (Distinct Icon + Text — NEVER same ✓ for both!)
   ========================================================================== */

export interface OccurrenceStatusPresentation {
  status: OccurrenceStatus;
  label: string;
  shortSymbol: string;
  cssModifier: 'scheduled' | 'completed' | 'rescheduled' | 'skipped';
}

export function getOccurrenceStatusPresentation(
  status: OccurrenceStatus
): OccurrenceStatusPresentation {
  switch (status) {
    case 'completed':
      return {
        status: 'completed',
        label: 'Hecha',
        shortSymbol: '✓',
        cssModifier: 'completed',
      };
    case 'rescheduled':
      return {
        status: 'rescheduled',
        label: 'Reprogramada',
        shortSymbol: '↪',
        cssModifier: 'rescheduled',
      };
    case 'skipped':
      return {
        status: 'skipped',
        label: 'Omitida',
        shortSymbol: '—',
        cssModifier: 'skipped',
      };
    case 'scheduled':
    default:
      return {
        status: 'scheduled',
        label: 'Programada',
        shortSymbol: '○',
        cssModifier: 'scheduled',
      };
  }
}

export function formatMetricNumber(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toLocaleString('es-AR', { maximumFractionDigits: 1 });
}

/* ==========================================================================
   CHALLENGE 4-WEEK BLOCK TIMELINE
   ========================================================================== */

export interface ChallengeWeekSlice {
  weekNumber: number;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  focus: string;
  targetSummary: string | null;
  isCurrent: boolean;
}

export interface ChallengeBlockTimeline {
  startDate: string;
  endDate: string;
  durationWeeks: number;
  currentWeekNumber: number;
  phase: 'upcoming' | 'in_progress' | 'finished';
  rangeLabel: string;
  weeks: ChallengeWeekSlice[];
}

export function resolveChallengeBlockTimeline(
  challenge: Pick<
    Challenge,
    'duration_weeks' | 'start_date' | 'end_date' | 'started_at' | 'weekly_plan' | 'resources'
  >,
  todayDateStr: string = getLocalDateStr()
): ChallengeBlockTimeline {
  const durationWeeks = Math.max(1, challenge.duration_weeks || 4);
  const derivedStart =
    challenge.start_date && challenge.start_date.length >= 10
      ? challenge.start_date.slice(0, 10)
      : challenge.started_at
        ? getLocalDateStr(new Date(challenge.started_at))
        : todayDateStr;
  const derivedEnd =
    challenge.end_date && challenge.end_date.length >= 10
      ? challenge.end_date.slice(0, 10)
      : shiftDateByDays(derivedStart, durationWeeks * 7 - 1);

  const startMs = parseLocalDate(derivedStart).getTime();
  const todayMs = parseLocalDate(todayDateStr).getTime();
  const diffDays = Math.floor((todayMs - startMs) / 86_400_000);

  let phase: 'upcoming' | 'in_progress' | 'finished' = 'in_progress';
  let currentWeekNumber = 1;
  if (todayDateStr < derivedStart) {
    phase = 'upcoming';
    currentWeekNumber = 1;
  } else if (todayDateStr > derivedEnd) {
    phase = 'finished';
    currentWeekNumber = durationWeeks;
  } else {
    phase = 'in_progress';
    currentWeekNumber = Math.min(durationWeeks, Math.max(1, Math.floor(diffDays / 7) + 1));
  }

  const planMap = new Map<number, ChallengeWeekPlanItem>();
  for (const item of challenge.weekly_plan || []) {
    if (item?.week_number) planMap.set(item.week_number, item);
  }

  const weeks: ChallengeWeekSlice[] = [];
  for (let w = 1; w <= durationWeeks; w++) {
    const wStart = shiftDateByDays(derivedStart, (w - 1) * 7);
    const wEnd = w === durationWeeks ? derivedEnd : shiftDateByDays(wStart, 6);
    const planned = planMap.get(w);
    const fallbackRes = challenge.resources?.find(r => r.week_number === w);
    weeks.push({
      weekNumber: w,
      startDate: wStart,
      endDate: wEnd,
      rangeLabel: `${formatShortDayMonth(wStart)} – ${formatShortDayMonth(wEnd)}`,
      focus:
        planned?.focus?.trim() ||
        fallbackRes?.content?.trim() ||
        fallbackRes?.title?.trim() ||
        `Semana ${w}`,
      targetSummary: planned?.target_summary || null,
      isCurrent: phase === 'in_progress' && w === currentWeekNumber,
    });
  }

  return {
    startDate: derivedStart,
    endDate: derivedEnd,
    durationWeeks,
    currentWeekNumber,
    phase,
    rangeLabel: `${formatShortDayMonth(derivedStart)} – ${formatShortDayMonth(derivedEnd)}`,
    weeks,
  };
}

export function isDateWithinChallengeWindow(
  challenge: Pick<Challenge, 'start_date' | 'end_date'>,
  dateStr: string
): boolean {
  if (challenge.start_date && challenge.start_date.length >= 10) {
    if (dateStr < challenge.start_date.slice(0, 10)) return false;
  }
  if (challenge.end_date && challenge.end_date.length >= 10) {
    if (dateStr > challenge.end_date.slice(0, 10)) return false;
  }
  return true;
}

/* ==========================================================================
   DAILY AGENDA ("HOY") & OCCURRENCE RESOLUTION
   ========================================================================== */

export interface AgendaSessionItem {
  kind: 'session';
  key: string;
  dateStr: string;
  objective: Objective | undefined;
  objectiveTitle: string;
  challenge: Challenge;
  frontLabel: string;
  activity: Activity;
  discipline: ActivityDisciplineMeta;
  status: OccurrenceStatus;
  scheduledTime: string | null;
  plannedQuantity: number | null;
  actualQuantity: number | null;
  quantityUnit: string | null;
  notes: string;
  log: ActivityLog | null;
  /** True when this item arrived on `dateStr` via rescheduling from another date */
  isMovedIn: boolean;
  /** Original scheduled YYYY-MM-DD preserved in history */
  originalScheduledDate: string | null;
  /** Target YYYY-MM-DD when this occurrence was rescheduled away from `dateStr` */
  rescheduledToDate: string | null;
  sessionGroupId: string | null;
}

export interface AgendaTaskItem {
  kind: 'task';
  key: string;
  dateStr: string;
  task: ConquoTask;
  objective: Objective | undefined;
  objectiveTitle: string | null;
  challenge: Challenge | undefined;
  frontLabel: string | null;
  status: OccurrenceStatus;
  scheduledTime: string | null;
}

export type DayAgendaItem = AgendaSessionItem | AgendaTaskItem;

export interface DayAgendaResult {
  dateStr: string;
  dayOfWeek: number;
  items: DayAgendaItem[];
  sessionItems: AgendaSessionItem[];
  datedTaskItems: AgendaTaskItem[];
  undatedTasks: ConquoTask[];
  isPlannedRestDay: boolean;
  hasActivePlan: boolean;
}

function normalizeLogStatus(log?: ActivityLog | null): OccurrenceStatus {
  if (!log) return 'scheduled';
  if (log.occurrence_status === 'rescheduled') return 'rescheduled';
  if (log.occurrence_status === 'skipped') return 'skipped';
  if (log.completed || log.occurrence_status === 'completed') return 'completed';
  return 'scheduled';
}

/**
 * Resolves the status of a specific `(activity, dateStr)` slot for weekly strip circles & cards.
 */
export function resolveActivitySlotOnDate(params: {
  activity: Activity;
  challenge: Challenge;
  dateStr: string;
  dayOfWeek?: number;
  activityLogs: ActivityLog[];
}): {
  isScheduledOrMoved: boolean;
  status: OccurrenceStatus | 'none';
  log: ActivityLog | null;
  isMovedIn: boolean;
  originalScheduledDate: string | null;
  rescheduledToDate: string | null;
} {
  const { activity, challenge, dateStr, activityLogs } = params;
  const dow = params.dayOfWeek ?? parseLocalDate(dateStr).getDay();
  const directLog =
    activityLogs.find(l => l.activity_id === activity.id && l.log_date === dateStr) || null;
  const movedInSourceLog =
    activityLogs.find(
      l =>
        l.activity_id === activity.id &&
        l.occurrence_status === 'rescheduled' &&
        l.rescheduled_to_date === dateStr &&
        l.log_date !== dateStr
    ) || null;

  const naturallyScheduled =
    activity.status === 'active' &&
    challenge.status === 'active' &&
    isDateWithinChallengeWindow(challenge, dateStr) &&
    activity.days_of_week.includes(dow);

  if (directLog) {
    const st = normalizeLogStatus(directLog);
    return {
      isScheduledOrMoved: true,
      status: st,
      log: directLog,
      isMovedIn: Boolean(movedInSourceLog || directLog.original_scheduled_date),
      originalScheduledDate:
        directLog.original_scheduled_date || movedInSourceLog?.log_date || null,
      rescheduledToDate: directLog.rescheduled_to_date || null,
    };
  }

  if (movedInSourceLog) {
    return {
      isScheduledOrMoved: true,
      status: 'scheduled',
      log: null,
      isMovedIn: true,
      originalScheduledDate: movedInSourceLog.original_scheduled_date || movedInSourceLog.log_date,
      rescheduledToDate: null,
    };
  }

  if (naturallyScheduled) {
    return {
      isScheduledOrMoved: true,
      status: 'scheduled',
      log: null,
      isMovedIn: false,
      originalScheduledDate: null,
      rescheduledToDate: null,
    };
  }

  return {
    isScheduledOrMoved: false,
    status: 'none',
    log: null,
    isMovedIn: false,
    originalScheduledDate: null,
    rescheduledToDate: null,
  };
}

export const UNLINKED_OBJECTIVE_FILTER = '__unlinked__';

export interface TaskLineageInfo {
  objective?: Objective;
  objectiveId: string | null;
  objectiveTitle: string | null;
  challenge?: Challenge;
  frontLabel: string | null;
  hasObjective: boolean;
}

export function resolveTaskLineage(
  task: ConquoTask,
  objectives: Objective[],
  challenges: Challenge[]
): TaskLineageInfo {
  const challenge = task.challenge_id
    ? challenges.find(c => c.id === task.challenge_id)
    : undefined;
  const resolvedObjId = task.objective_id || challenge?.objective_id || null;
  const objective =
    (resolvedObjId ? objectives.find(o => o.id === resolvedObjId) : undefined) ||
    challenge?.objective;
  const hasObjective = Boolean(objective || resolvedObjId);
  const fallbackChallenge =
    challenge || (objective ? challenges.find(c => c.objective_id === objective.id) : undefined);

  return {
    objective,
    objectiveId: objective?.id || resolvedObjId,
    objectiveTitle: objective ? resolveObjectiveDisplayTitle(objective, fallbackChallenge) : null,
    challenge,
    frontLabel: challenge ? challenge.front_label?.trim() || challenge.title : null,
    hasObjective,
  };
}

/**
 * Builds the complete structured Agenda for `dateStr` ("Hoy" or any selected calendar date),
 * strictly separating dated items from undated ("Sin fecha") tasks and sorting by `scheduled_time`.
 */
export function buildDayAgenda(params: {
  dateStr: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  todayDateStr?: string;
  objectiveFilterId?: string | null;
}): DayAgendaResult {
  const { dateStr, objectives, challenges, activityLogs, tasks, objectiveFilterId } = params;
  const todayStr = params.todayDateStr || getLocalDateStr();
  const dow = parseLocalDate(dateStr).getDay();

  const objMap = new Map<string, Objective>();
  for (const o of objectives) objMap.set(o.id, o);
  for (const c of challenges) {
    if (c.objective && !objMap.has(c.objective.id)) objMap.set(c.objective.id, c.objective);
  }
  const allObjsList = Array.from(objMap.values());

  const scopedChallenges = challenges.filter(c => {
    if (c.status !== 'active') return false;
    if (objectiveFilterId === UNLINKED_OBJECTIVE_FILTER) return false;
    if (objectiveFilterId && c.objective_id !== objectiveFilterId) return false;
    const parentObj = objMap.get(c.objective_id);
    if (parentObj && (parentObj.status === 'paused' || parentObj.status === 'archived')) {
      return false;
    }
    return true;
  });

  const sessionItems: AgendaSessionItem[] = [];

  for (const ch of scopedChallenges) {
    const obj = objMap.get(ch.objective_id) || ch.objective;
    const objectiveTitle = obj ? resolveObjectiveDisplayTitle(obj, ch) : ch.title;
    const frontLabel = ch.front_label?.trim() || ch.title;

    for (const act of ch.activities) {
      if (act.status !== 'active') continue;
      const slot = resolveActivitySlotOnDate({
        activity: act,
        challenge: ch,
        dateStr,
        dayOfWeek: dow,
        activityLogs,
      });
      if (!slot.isScheduledOrMoved || slot.status === 'none') continue;

      const discipline = inferActivityDiscipline(act, ch);
      const log = slot.log;
      sessionItems.push({
        kind: 'session',
        key: `session-${act.id}-${dateStr}`,
        dateStr,
        objective: obj,
        objectiveTitle,
        challenge: ch,
        frontLabel,
        activity: act,
        discipline,
        status: slot.status,
        scheduledTime: act.scheduled_time ? act.scheduled_time.slice(0, 5) : null,
        plannedQuantity: act.planned_quantity ?? null,
        actualQuantity: log?.actual_quantity ?? null,
        quantityUnit: log?.quantity_unit || act.quantity_unit || discipline.quantityUnit,
        notes: log?.notes || '',
        log,
        isMovedIn: slot.isMovedIn,
        originalScheduledDate: slot.originalScheduledDate,
        rescheduledToDate: slot.rescheduledToDate,
        sessionGroupId: log?.session_group_id || null,
      });
    }
  }

  // Also surface ad-hoc completed logs on `dateStr` even if `dateStr` wasn't originally in days_of_week
  for (const ch of scopedChallenges) {
    const obj = objMap.get(ch.objective_id) || ch.objective;
    const objectiveTitle = obj ? resolveObjectiveDisplayTitle(obj, ch) : ch.title;
    const frontLabel = ch.front_label?.trim() || ch.title;
    for (const act of ch.activities) {
      if (sessionItems.some(s => s.activity.id === act.id)) continue;
      const extraLog = activityLogs.find(
        l =>
          l.activity_id === act.id &&
          l.log_date === dateStr &&
          normalizeLogStatus(l) === 'completed'
      );
      if (!extraLog) continue;
      const discipline = inferActivityDiscipline(act, ch);
      sessionItems.push({
        kind: 'session',
        key: `session-${act.id}-${dateStr}`,
        dateStr,
        objective: obj,
        objectiveTitle,
        challenge: ch,
        frontLabel,
        activity: act,
        discipline,
        status: 'completed',
        scheduledTime: act.scheduled_time ? act.scheduled_time.slice(0, 5) : null,
        plannedQuantity: act.planned_quantity ?? null,
        actualQuantity: extraLog.actual_quantity ?? null,
        quantityUnit: extraLog.quantity_unit || act.quantity_unit || discipline.quantityUnit,
        notes: extraLog.notes || '',
        log: extraLog,
        isMovedIn: Boolean(extraLog.original_scheduled_date),
        originalScheduledDate: extraLog.original_scheduled_date || null,
        rescheduledToDate: null,
        sessionGroupId: extraLog.session_group_id || null,
      });
    }
  }

  const datedTaskItems: AgendaTaskItem[] = [];
  const undatedTasks: ConquoTask[] = [];

  for (const task of tasks) {
    const pactMeta = parseFutureSelfPactMeta(task.description);
    const isNotUsefulToday =
      task.status === 'paused' &&
      Boolean(pactMeta?.notUsefulDate && pactMeta.notUsefulDate === dateStr && dateStr === todayStr);
    if (task.status === 'paused' && !isNotUsefulToday) continue;
    const lineage = resolveTaskLineage(task, allObjsList, challenges);
    if (objectiveFilterId === UNLINKED_OBJECTIVE_FILTER) {
      if (lineage.hasObjective) continue;
    } else if (objectiveFilterId) {
      if (lineage.objectiveId !== objectiveFilterId) continue;
    }

    if (!task.due_date) {
      if (isTaskVisibleInActiveList(task, todayStr)) {
        undatedTasks.push(task);
      }
      continue;
    }

    const due = task.due_date.slice(0, 10);
    if (task.status === 'completed') {
      const completedDay = getTaskCompletedDateStr(task);
      const matchesDate = due === dateStr || completedDay === dateStr;
      if (!matchesDate) continue;
      // Auto-hide completed tasks on subsequent days when viewing Today, while keeping past day history visible if inspecting that date
      if (dateStr === todayStr && completedDay && completedDay !== todayStr) continue;
    } else if (due !== dateStr) {
      continue;
    }

    datedTaskItems.push({
      kind: 'task',
      key: `task-${task.id}-${dateStr}`,
      dateStr,
      task,
      objective: lineage.objective,
      objectiveTitle: lineage.objectiveTitle,
      challenge: lineage.challenge,
      frontLabel: lineage.frontLabel,
      status: isNotUsefulToday
        ? 'skipped'
        : task.status === 'completed'
          ? 'completed'
          : 'scheduled',
      scheduledTime: task.scheduled_time ? task.scheduled_time.slice(0, 5) : null,
    });
  }

  const statusOrder: Record<OccurrenceStatus, number> = {
    scheduled: 0,
    completed: 1,
    rescheduled: 2,
    skipped: 3,
  };

  const items: DayAgendaItem[] = [...sessionItems, ...datedTaskItems].sort((a, b) => {
    const timeA = a.scheduledTime || '99:99';
    const timeB = b.scheduledTime || '99:99';
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    if (a.kind !== b.kind) return a.kind === 'session' ? -1 : 1;
    return 0;
  });

  const activeItemsOnDay = items.filter(i => i.status !== 'rescheduled');
  const hasActivePlan = scopedChallenges.some(c => c.activities.some(a => a.status === 'active'));
  const isPlannedRestDay = hasActivePlan && activeItemsOnDay.length === 0;

  return {
    dateStr,
    dayOfWeek: dow,
    items,
    sessionItems,
    datedTaskItems,
    undatedTasks,
    isPlannedRestDay,
    hasActivePlan,
  };
}

/**
 * Finds activities in OTHER active challenges of the SAME Objective that can be
 * satisfied by the same real-world session (`session_group_id`) so the session
 * is logged once and contributes to >1 challenge without double-counting.
 */
export function findCompatibleSiblingActivities(params: {
  activity: Activity;
  challenge: Challenge;
  challenges: Challenge[];
}): { challenge: Challenge; activity: Activity; discipline: ActivityDisciplineMeta }[] {
  const { activity, challenge, challenges } = params;
  const baseDiscipline = inferActivityDiscipline(activity, challenge);
  const results: { challenge: Challenge; activity: Activity; discipline: ActivityDisciplineMeta }[] =
    [];

  for (const sibCh of challenges) {
    if (sibCh.id === challenge.id) continue;
    if (sibCh.objective_id !== challenge.objective_id) continue;
    if (sibCh.status !== 'active') continue;

    for (const sibAct of sibCh.activities) {
      if (sibAct.status !== 'active') continue;
      const sibDisc = inferActivityDiscipline(sibAct, sibCh);
      const sameMetric = sibDisc.metricKey === baseDiscipline.metricKey;
      const nutritionDuringRun =
        (baseDiscipline.metricKey === 'carrera' && sibDisc.metricKey === 'alimentacion') ||
        (baseDiscipline.metricKey === 'alimentacion' && sibDisc.metricKey === 'carrera');
      if (sameMetric || nutritionDuringRun) {
        results.push({ challenge: sibCh, activity: sibAct, discipline: sibDisc });
      }
    }
  }

  return results;
}

/* ==========================================================================
   WEEKLY REAL VS. PLANNED CONSOLIDATION ("ESTA SEMANA")
   ========================================================================== */

export interface WeeklyMetricSummary {
  metricKey: string;
  metricLabel: string;
  singularLabel: string;
  completedSessions: number;
  plannedSessions: number;
  quantityUnit: string | null;
  actualQuantity: number | null;
  plannedQuantity: number | null;
  hasUndefinedPlannedQuantity: boolean;
  completedWithUnregisteredQuantity: number;
  /** Ready-to-render pill text, e.g. "2/3 salidas · 11/18 km" or "1/3 salidas · km sin registrar / 18 km" */
  formattedSummary: string;
}

export interface ConsolidatedDaySummary {
  slot: WeekDaySlot;
  agenda: DayAgendaResult;
  scheduledPendingCount: number;
  completedCount: number;
  rescheduledOutCount: number;
  skippedCount: number;
  isPlannedRestDay: boolean;
}

export interface ObjectiveWeeklySummary {
  objective: Objective;
  objectiveTitle: string;
  areaLabel: string;
  challenges: Challenge[];
  metrics: WeeklyMetricSummary[];
  undatedTasks: ConquoTask[];
  headlineText: string;
}

export interface WeeklyExecutionReport {
  mondayStr: string;
  sundayStr: string;
  days: ConsolidatedDaySummary[];
  overallMetrics: WeeklyMetricSummary[];
  byObjective: ObjectiveWeeklySummary[];
  unlinkedUndatedTasks: ConquoTask[];
  unlinkedActiveCount: number;
}

function buildMetricListForChallenges(params: {
  scopedChallenges: Challenge[];
  weekDays: WeekDaySlot[];
  mondayStr: string;
  sundayStr: string;
  activityLogs: ActivityLog[];
}): WeeklyMetricSummary[] {
  const { scopedChallenges, weekDays, mondayStr, sundayStr, activityLogs } = params;

  interface Bucket {
    metricKey: string;
    metricLabel: string;
    singularLabel: string;
    quantityUnit: string | null;
    plannedSessions: number;
    plannedQuantitySum: number;
    hasPlannedQuantity: boolean;
    hasUndefinedPlannedQuantity: boolean;
    uniqueSessions: Map<
      string,
      { actualQuantity: number | null; quantityUnit: string | null }
    >;
  }

  const buckets = new Map<string, Bucket>();
  const getOrCreateBucket = (disc: ActivityDisciplineMeta): Bucket => {
    const existing = buckets.get(disc.metricKey);
    if (existing) {
      if (!existing.quantityUnit && disc.quantityUnit) {
        existing.quantityUnit = disc.quantityUnit;
      }
      return existing;
    }
    const created: Bucket = {
      metricKey: disc.metricKey,
      metricLabel: disc.metricLabel,
      singularLabel: disc.singularLabel,
      quantityUnit: disc.quantityUnit,
      plannedSessions: 0,
      plannedQuantitySum: 0,
      hasPlannedQuantity: false,
      hasUndefinedPlannedQuantity: false,
      uniqueSessions: new Map(),
    };
    buckets.set(disc.metricKey, created);
    return created;
  };

  // Track unique planned sessions per metric across the 7 days
  for (const ch of scopedChallenges) {
    if (ch.status !== 'active') continue;
    for (const act of ch.activities) {
      if (act.status !== 'active') continue;
      const disc = inferActivityDiscipline(act, ch);
      const bucket = getOrCreateBucket(disc);

      for (const slot of weekDays) {
        const naturallyScheduled =
          isDateWithinChallengeWindow(ch, slot.dateStr) &&
          act.days_of_week.includes(slot.dayOfWeek);

        const directLog = activityLogs.find(
          l => l.activity_id === act.id && l.log_date === slot.dateStr
        );

        const movedOutToOtherWeek =
          directLog?.occurrence_status === 'rescheduled' &&
          directLog.rescheduled_to_date &&
          (directLog.rescheduled_to_date < mondayStr ||
            directLog.rescheduled_to_date > sundayStr);

        const movedInFromOtherWeek = activityLogs.some(
          l =>
            l.activity_id === act.id &&
            l.occurrence_status === 'rescheduled' &&
            l.rescheduled_to_date === slot.dateStr &&
            (l.log_date < mondayStr || l.log_date > sundayStr)
        );

        if ((naturallyScheduled && !movedOutToOtherWeek) || movedInFromOtherWeek) {
          bucket.plannedSessions += 1;
          if (act.planned_quantity != null && Number.isFinite(Number(act.planned_quantity))) {
            bucket.plannedQuantitySum += Number(act.planned_quantity);
            bucket.hasPlannedQuantity = true;
          } else if (disc.quantityUnit) {
            bucket.hasUndefinedPlannedQuantity = true;
          }
        }
      }

      // Collect completed logs in [mondayStr, sundayStr] deduplicated by session_group_id!
      const actCompletedLogs = activityLogs.filter(
        l =>
          l.activity_id === act.id &&
          normalizeLogStatus(l) === 'completed' &&
          l.log_date >= mondayStr &&
          l.log_date <= sundayStr
      );

      for (const log of actCompletedLogs) {
        // Key by (session_group_id || log.id) within this metricKey so 1 run across 2 challenges counts ONCE!
        const canonicalSessionKey = log.session_group_id || log.id;
        const prev = bucket.uniqueSessions.get(canonicalSessionKey);
        const qty =
          log.actual_quantity != null && Number.isFinite(Number(log.actual_quantity))
            ? Number(log.actual_quantity)
            : null;
        if (!prev) {
          bucket.uniqueSessions.set(canonicalSessionKey, {
            actualQuantity: qty,
            quantityUnit: log.quantity_unit || act.quantity_unit || disc.quantityUnit,
          });
        } else if (prev.actualQuantity == null && qty != null) {
          prev.actualQuantity = qty;
        }
      }
    }
  }

  const summaries: WeeklyMetricSummary[] = [];

  for (const b of buckets.values()) {
    const completedSessions = b.uniqueSessions.size;
    let actualSum = 0;
    let countWithQty = 0;
    let unregisteredCount = 0;

    for (const s of b.uniqueSessions.values()) {
      if (s.actualQuantity != null) {
        actualSum += s.actualQuantity;
        countWithQty += 1;
      } else if (b.quantityUnit) {
        unregisteredCount += 1;
      }
    }

    const actualQuantity = countWithQty > 0 ? actualSum : null;
    const plannedQuantity = b.hasPlannedQuantity ? b.plannedQuantitySum : null;
    const unit = b.quantityUnit;

    const sessionPart = `${completedSessions}/${b.plannedSessions} ${b.metricLabel}`;
    let qtyPart = '';

    if (unit && (plannedQuantity != null || actualQuantity != null || unregisteredCount > 0)) {
      const plannedStr =
        plannedQuantity != null
          ? `${formatMetricNumber(plannedQuantity)} ${unit}`
          : `${unit} por definir`;

      if (completedSessions === 0) {
        qtyPart =
          plannedQuantity != null
            ? `sin registrar / ${plannedStr}`
            : `${unit} por definir`;
      } else if (actualQuantity == null && unregisteredCount > 0) {
        qtyPart =
          plannedQuantity != null
            ? `${unit} sin registrar (prev. ${plannedStr})`
            : `${unit} sin registrar`;
      } else if (actualQuantity != null) {
        const realStr = formatMetricNumber(actualQuantity);
        const unregSuffix =
          unregisteredCount > 0 ? ` (+${unregisteredCount} sin reg.)` : '';
        qtyPart =
          plannedQuantity != null
            ? `${realStr}/${formatMetricNumber(plannedQuantity)} ${unit}${unregSuffix}`
            : `${realStr} ${unit}${unregSuffix}`;
      }
    }

    summaries.push({
      metricKey: b.metricKey,
      metricLabel: b.metricLabel,
      singularLabel: b.singularLabel,
      completedSessions,
      plannedSessions: b.plannedSessions,
      quantityUnit: unit,
      actualQuantity,
      plannedQuantity,
      hasUndefinedPlannedQuantity: b.hasUndefinedPlannedQuantity,
      completedWithUnregisteredQuantity: unregisteredCount,
      formattedSummary: qtyPart ? `${sessionPart} · ${qtyPart}` : sessionPart,
    });
  }

  return summaries;
}

export function computeWeeklyExecutionReport(params: {
  anchorDateStr: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  customCategories?: UserCategory[];
  todayDateStr?: string;
  objectiveFilterId?: string | null;
}): WeeklyExecutionReport {
  const {
    anchorDateStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    customCategories,
    objectiveFilterId,
  } = params;
  const todayStr = params.todayDateStr || getLocalDateStr();
  const { mondayStr, sundayStr, days: weekSlots } = getWeekRangeForDate(anchorDateStr);

  const days: ConsolidatedDaySummary[] = weekSlots.map(slot => {
    const agenda = buildDayAgenda({
      dateStr: slot.dateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      todayDateStr: todayStr,
      objectiveFilterId,
    });

    const scheduledPendingCount = agenda.items.filter(i => i.status === 'scheduled').length;
    const completedCount = agenda.items.filter(i => i.status === 'completed').length;
    const rescheduledOutCount = agenda.items.filter(i => i.status === 'rescheduled').length;
    const skippedCount = agenda.items.filter(i => i.status === 'skipped').length;

    return {
      slot,
      agenda,
      scheduledPendingCount,
      completedCount,
      rescheduledOutCount,
      skippedCount,
      isPlannedRestDay: agenda.isPlannedRestDay,
    };
  });

  const objMap = new Map<string, Objective>();
  for (const o of objectives) {
    if (o.status !== 'archived') objMap.set(o.id, o);
  }
  for (const c of challenges) {
    if (c.objective && c.objective.status !== 'archived' && !objMap.has(c.objective.id)) {
      objMap.set(c.objective.id, c.objective);
    }
  }

  const allObjsList = Array.from(objMap.values());

  const undatedTasksByObjId = new Map<string, ConquoTask[]>();
  const unlinkedUndatedTasks: ConquoTask[] = [];
  let unlinkedActiveCount = 0;

  for (const task of tasks) {
    if (task.status === 'paused') continue;
    if (!isTaskVisibleInActiveList(task, todayStr)) continue;
    const lineage = resolveTaskLineage(task, allObjsList, challenges);
    if (!lineage.hasObjective) {
      unlinkedActiveCount += 1;
      if (!task.due_date) {
        unlinkedUndatedTasks.push(task);
      }
    } else if (!task.due_date && lineage.objectiveId) {
      const bucket = undatedTasksByObjId.get(lineage.objectiveId) || [];
      bucket.push(task);
      undatedTasksByObjId.set(lineage.objectiveId, bucket);
    }
  }

  const activeChallenges = challenges.filter(
    c =>
      c.status === 'active' &&
      objectiveFilterId !== UNLINKED_OBJECTIVE_FILTER &&
      (!objectiveFilterId || c.objective_id === objectiveFilterId) &&
      objMap.get(c.objective_id)?.status !== 'paused'
  );

  const overallMetrics = buildMetricListForChallenges({
    scopedChallenges: activeChallenges,
    weekDays: weekSlots,
    mondayStr,
    sundayStr,
    activityLogs,
  });

  const byObjective: ObjectiveWeeklySummary[] = [];
  if (objectiveFilterId !== UNLINKED_OBJECTIVE_FILTER) {
    for (const obj of objMap.values()) {
      if (obj.status !== 'active') continue;
      if (objectiveFilterId && obj.id !== objectiveFilterId) continue;
      const objChallenges = activeChallenges.filter(c => c.objective_id === obj.id);
      const objUndatedTasks = undatedTasksByObjId.get(obj.id) || [];
      if (objChallenges.length === 0 && objUndatedTasks.length === 0) continue;

      const metrics = buildMetricListForChallenges({
        scopedChallenges: objChallenges,
        weekDays: weekSlots,
        mondayStr,
        sundayStr,
        activityLogs,
      });

      byObjective.push({
        objective: obj,
        objectiveTitle: resolveObjectiveDisplayTitle(obj, objChallenges[0]),
        areaLabel: getAreaLabel(obj.area, customCategories),
        challenges: objChallenges,
        metrics,
        undatedTasks: objUndatedTasks,
        headlineText:
          metrics.map(m => m.formattedSummary).join(' · ') || 'Sin sesiones programadas esta semana',
      });
    }
  }

  return {
    mondayStr,
    sundayStr,
    days,
    overallMetrics,
    byObjective,
    unlinkedUndatedTasks:
      objectiveFilterId && objectiveFilterId !== UNLINKED_OBJECTIVE_FILTER
        ? []
        : unlinkedUndatedTasks,
    unlinkedActiveCount,
  };
}

/* ==========================================================================
   PRE-SAVE SCHEDULE CONFLICT DETECTOR (Across Sibling Challenges of Same Objective)
   ========================================================================== */

export interface ProposedSessionInput {
  title: string;
  days_of_week: number[];
  scheduled_time?: string | null;
  action_kind?: string;
  metric_key?: string | null;
  metric_label?: string | null;
  quantity_unit?: string | null;
  planned_quantity?: number | null;
}

export interface ScheduleConflictWarning {
  id: string;
  severity: 'duplicate' | 'overlap' | 'overload';
  dayOfWeek: number;
  dayName: string;
  message: string;
}

export interface DayCombinedPreview {
  dayOfWeek: number;
  shortLabel: string;
  existingActions: { title: string; front: string; time: string | null }[];
  proposedActions: {
    title: string;
    front: string;
    time: string | null;
    plannedQuantity: number | null;
    unit: string | null;
  }[];
}

const DOW_ORDER_MON_SUN = [
  { dow: 1, short: 'Lun', full: 'Lunes' },
  { dow: 2, short: 'Mar', full: 'Martes' },
  { dow: 3, short: 'Mié', full: 'Miércoles' },
  { dow: 4, short: 'Jue', full: 'Jueves' },
  { dow: 5, short: 'Vie', full: 'Viernes' },
  { dow: 6, short: 'Sáb', full: 'Sábado' },
  { dow: 0, short: 'Dom', full: 'Domingo' },
];

export function detectObjectiveScheduleConflicts(params: {
  candidateFront?: string | null;
  candidateTitle: string;
  candidateActivities: ProposedSessionInput[];
  objectiveId?: string | null;
  existingChallenges: Challenge[];
}): {
  warnings: ScheduleConflictWarning[];
  weekPreview: DayCombinedPreview[];
} {
  const {
    candidateFront,
    candidateTitle,
    candidateActivities,
    objectiveId,
    existingChallenges,
  } = params;

  const siblingChallenges = objectiveId
    ? existingChallenges.filter(c => c.objective_id === objectiveId && c.status === 'active')
    : [];

  const warnings: ScheduleConflictWarning[] = [];
  const weekPreview: DayCombinedPreview[] = [];

  for (const d of DOW_ORDER_MON_SUN) {
    const existingOnDay: {
      title: string;
      front: string;
      time: string | null;
      metricKey: string;
    }[] = [];

    for (const ch of siblingChallenges) {
      const front = ch.front_label?.trim() || ch.title;
      for (const act of ch.activities) {
        if (act.status !== 'active' || !act.days_of_week.includes(d.dow)) continue;
        const disc = inferActivityDiscipline(act, ch);
        existingOnDay.push({
          title: act.title,
          front,
          time: act.scheduled_time ? act.scheduled_time.slice(0, 5) : null,
          metricKey: disc.metricKey,
        });
      }
    }

    const proposedOnDay: {
      title: string;
      front: string;
      time: string | null;
      metricKey: string;
      plannedQuantity: number | null;
      unit: string | null;
    }[] = [];

    const propFront = candidateFront?.trim() || candidateTitle || 'Nuevo desafío';
    for (const pAct of candidateActivities) {
      if (!pAct.title?.trim() || !pAct.days_of_week.includes(d.dow)) continue;
      const disc = inferActivityDiscipline(
        {
          title: pAct.title,
          description: null,
          action_kind: pAct.action_kind,
          metric_key: pAct.metric_key,
          metric_label: pAct.metric_label,
          quantity_unit: pAct.quantity_unit,
          planned_quantity: pAct.planned_quantity,
          log_mode: undefined,
        },
        { title: candidateTitle, front_label: candidateFront, area: 'bienestar' }
      );
      proposedOnDay.push({
        title: pAct.title.trim(),
        front: propFront,
        time: pAct.scheduled_time ? pAct.scheduled_time.slice(0, 5) : null,
        metricKey: disc.metricKey,
        plannedQuantity: pAct.planned_quantity ?? null,
        unit: pAct.quantity_unit || disc.quantityUnit,
      });
    }

    // Check 1: Duplicate same-metric sessions on the same day (e.g. 2 running sessions on Tuesday)
    for (const prop of proposedOnDay) {
      const dupExisting = existingOnDay.find(
        ex =>
          ex.metricKey === prop.metricKey &&
          ['carrera', 'fuerza', 'caminata'].includes(prop.metricKey)
      );
      if (dupExisting) {
        warnings.push({
          id: `dup-${d.dow}-${prop.title}`,
          severity: 'duplicate',
          dayOfWeek: d.dow,
          dayName: d.full,
          message: `${d.full}: "${prop.title}" coincide en la misma disciplina (${prop.metricKey}) con "${dupExisting.title}" (${dupExisting.front}).`,
        });
      }

      if (prop.time) {
        const sameTime = existingOnDay.find(ex => ex.time && ex.time === prop.time);
        if (sameTime) {
          warnings.push({
            id: `time-${d.dow}-${prop.time}`,
            severity: 'overlap',
            dayOfWeek: d.dow,
            dayName: d.full,
            message: `${d.full} ${prop.time} h: superposición horaria entre "${prop.title}" y "${sameTime.title}".`,
          });
        }
      }
    }

    // Check 2: Duplicate within proposed activities themselves on the same day
    if (proposedOnDay.length >= 2) {
      const seenMetrics = new Set<string>();
      for (const prop of proposedOnDay) {
        if (seenMetrics.has(prop.metricKey) && ['carrera', 'fuerza'].includes(prop.metricKey)) {
          warnings.push({
            id: `self-dup-${d.dow}-${prop.metricKey}`,
            severity: 'duplicate',
            dayOfWeek: d.dow,
            dayName: d.full,
            message: `${d.full}: tenés dos sesiones de ${prop.metricKey} cargadas el mismo día.`,
          });
        }
        seenMetrics.add(prop.metricKey);
      }
    }

    // Check 3: Heavy physical stacking (e.g. Carrera + Fuerza + 3rd session on same day)
    const totalDayCount = existingOnDay.length + proposedOnDay.length;
    const hasRun = [...existingOnDay, ...proposedOnDay].some(x => x.metricKey === 'carrera');
    const hasStrength = [...existingOnDay, ...proposedOnDay].some(x => x.metricKey === 'fuerza');
    if (hasRun && hasStrength && existingOnDay.length > 0 && proposedOnDay.length > 0) {
      warnings.push({
        id: `stack-rs-${d.dow}`,
        severity: 'overload',
        dayOfWeek: d.dow,
        dayName: d.full,
        message: `${d.full}: quedan carrera y fuerza el mismo día. Si una es intensa o fondo largo, conviene separarlas para recuperar mejor.`,
      });
    } else if (totalDayCount >= 3 && proposedOnDay.length > 0) {
      warnings.push({
        id: `overload-${d.dow}`,
        severity: 'overload',
        dayOfWeek: d.dow,
        dayName: d.full,
        message: `${d.full}: acumularías ${totalDayCount} acciones del mismo objetivo en un solo día.`,
      });
    }

    weekPreview.push({
      dayOfWeek: d.dow,
      shortLabel: d.short,
      existingActions: existingOnDay.map(({ title, front, time }) => ({ title, front, time })),
      proposedActions: proposedOnDay.map(({ title, front, time, plannedQuantity, unit }) => ({
        title,
        front,
        time,
        plannedQuantity,
        unit,
      })),
    });
  }

  return { warnings, weekPreview };
}

/* ==========================================================================
   GROUNDED LIVE SNAPSHOT FOR CONQUI IA ("¿Qué me toca hoy?", Revisión Semanal)
   ========================================================================== */

export function buildLiveConquiExecutionContext(params: {
  todayDateStr: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  customCategories?: UserCategory[];
}): string {
  const { todayDateStr, objectives, challenges, activityLogs, tasks, customCategories } = params;
  const todayAgenda = buildDayAgenda({
    dateStr: todayDateStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    todayDateStr,
  });

  const weekly = computeWeeklyExecutionReport({
    anchorDateStr: todayDateStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    customCategories,
    todayDateStr,
  });

  const lines: string[] = [];
  lines.push(`FECHA ACTUAL DEL USUARIO (ZONA HORARIA LOCAL): ${todayDateStr}`);

  // 1. Objetivos & Desafíos activos
  const activeObjectives = objectives.filter(o => o.status !== 'archived');
  if (activeObjectives.length === 0 && challenges.length === 0) {
    lines.push('OBJETIVOS Y DESAFÍOS ACTIVOS: Todavía no tiene objetivos ni desafíos creados.');
  } else {
    lines.push('OBJETIVOS Y BLOQUES DE 4 SEMANAS ACTIVOS:');
    for (const obj of activeObjectives) {
      const linked = challenges.filter(c => c.objective_id === obj.id);
      const title = resolveObjectiveDisplayTitle(obj, linked[0]);
      const targetTxt = obj.target_date_tbd
        ? `Fecha por confirmar${obj.target_period_label ? ` (${obj.target_period_label})` : ''}`
        : obj.target_date || 'Sin fecha límite';
      lines.push(
        `- OBJETIVO [${getAreaLabel(obj.area, customCategories)}] "${title}" (${obj.status}) · Meta: ${targetTxt}${
          obj.success_criteria ? ` · Éxito: ${obj.success_criteria}` : ''
        }`
      );
      for (const ch of linked) {
        const tl = resolveChallengeBlockTimeline(ch, todayDateStr);
        lines.push(
          `  • Desafío "${ch.title}"${ch.front_label ? ` [Frente: ${ch.front_label}]` : ''} (${
            ch.status
          }) · ${tl.rangeLabel} · Semana ${tl.currentWeekNumber} de ${tl.durationWeeks}${
            ch.verifiable_outcome ? ` · Resultado verificable: ${ch.verifiable_outcome}` : ''
          }`
        );
      }
    }
  }

  // 2. Agenda de HOY
  if (todayAgenda.items.length === 0) {
    lines.push(
      todayAgenda.isPlannedRestDay
        ? 'AGENDA DE HOY: Día de descanso planificado (0 sesiones programadas para hoy).'
        : 'AGENDA DE HOY: Sin acciones programadas para hoy.'
    );
  } else {
    lines.push('AGENDA DE HOY:');
    for (const item of todayAgenda.items) {
      const st = getOccurrenceStatusPresentation(item.status).label;
      if (item.kind === 'session') {
        const qtyTxt =
          item.status === 'completed'
            ? item.actualQuantity != null
              ? ` · Realizado: ${formatMetricNumber(item.actualQuantity)} ${item.quantityUnit || ''}`.trim()
              : item.quantityUnit
                ? ` · ${item.quantityUnit} sin registrar`
                : ''
            : item.plannedQuantity != null
              ? ` · Previsto: ${formatMetricNumber(item.plannedQuantity)} ${item.quantityUnit || ''}`.trim()
              : '';
        lines.push(
          `- [${st}] ${item.scheduledTime ? `${item.scheduledTime} h · ` : ''}${
            item.activity.title
          } (${item.objectiveTitle} · ${item.frontLabel})${qtyTxt}${
            item.rescheduledToDate ? ` -> movida al ${item.rescheduledToDate}` : ''
          }`
        );
      } else {
        lines.push(
          `- [${st} · Tarea puntual] ${item.scheduledTime ? `${item.scheduledTime} h · ` : ''}${
            item.task.title
          }${item.objectiveTitle ? ` (${item.objectiveTitle})` : ''}`
        );
      }
    }
  }

  if (todayAgenda.undatedTasks.length > 0) {
    lines.push(
      `TAREAS PUNTUALES SIN FECHA (${todayAgenda.undatedTasks.length}): ${todayAgenda.undatedTasks
        .slice(0, 6)
        .map(t => `"${t.title}"`)
        .join(', ')}`
    );
  }

  // 3. Resumen Semanal Real vs. Previsto
  lines.push(`SEMANA EN CURSO (${weekly.mondayStr} al ${weekly.sundayStr}) — REAL VS. PREVISTO:`);
  if (weekly.byObjective.length === 0) {
    lines.push('- Sin métricas semanales activas.');
  } else {
    for (const summary of weekly.byObjective) {
      lines.push(`- ${summary.objectiveTitle}: ${summary.headlineText}`);
    }
  }

  return lines.join('\n');
}

/* ==========================================================================
   VERIFIED DATA SNAPSHOT FOR «TU YO DE +10 AÑOS»
   Guarantees 100% parity with `Mi Progreso` (`computeChallengeWeeklyStats`),
   separates acciones / salidas / caminatas / kilómetros without turning missing
   km into 0, disambiguates similarly named challenges, and enforces Diary opt-in
   & strict date attribution.
   ========================================================================== */

export interface VerifiedChallengeMetricBreakdown {
  challengeId: string;
  challengeTitle: string;
  disambiguatedTitle: string;
  objectiveId: string | null;
  objectiveTitle: string;
  areaLabel: string;
  periodLabel: string;
  mondayStr: string;
  sundayStr: string;
  /** Exact same numbers displayed in `Mi Progreso` (`ProgresoTab.tsx`) */
  accionesCompleted: number;
  accionesTarget: number;
  accionesPct: number;
  accionesText: string;
  /** Explicit component breakdown so sessions vs. tasks never cause confusion */
  habitosCompleted: number;
  habitosTarget: number;
  linkedTasksCompleted: number;
  linkedTasksTarget: number;
  accionesExplanation: string;
  /** Strictly separated discipline counts */
  salidasCarreraText: string | null;
  caminatasText: string | null;
  otrasDisciplinasText: string[];
  /** Strictly separated km text ("No tengo kilómetros registrados" when missing, NEVER 0) */
  kilometrosCarreraText: string | null;
  kilometrosCaminataText: string | null;
}

export interface VerifiedFutureSelfSnapshot {
  todayDateStr: string;
  mondayStr: string;
  sundayStr: string;
  periodLabel: string;
  challenges: VerifiedChallengeMetricBreakdown[];
  todayItemsSummary: string[];
  isPlannedRestDayToday: boolean;
  diaryIncluded: boolean;
  datedDiaryEntries: {
    id: string;
    noteDate: string;
    isFromToday: boolean;
    ageLabel: string;
    title: string;
    excerpt: string;
  }[];
  promptBlock: string;
}

function areChallengeNamesAmbiguous(a: string, b: string): boolean {
  const sa = slugifyCategoryName(a);
  const sb = slugifyCategoryName(b);
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  const shorter = sa.length <= sb.length ? sa : sb;
  const longer = sa.length <= sb.length ? sb : sa;
  return shorter.length >= 6 && longer.startsWith(shorter);
}

function buildKmLineForDiscipline(params: {
  hasActivitiesInDiscipline: boolean;
  completedLogs: ActivityLog[];
  plannedKmSum: number | null;
}): string | null {
  if (!params.hasActivitiesInDiscipline && params.completedLogs.length === 0) {
    return null;
  }

  let kmSum = 0;
  let logsWithKm = 0;
  let logsWithoutKm = 0;

  for (const l of params.completedLogs) {
    const unit = (l.quantity_unit || 'km').toLowerCase();
    if (
      l.actual_quantity != null &&
      Number.isFinite(Number(l.actual_quantity)) &&
      Number(l.actual_quantity) > 0 &&
      unit === 'km'
    ) {
      kmSum += Number(l.actual_quantity);
      logsWithKm += 1;
    } else {
      logsWithoutKm += 1;
    }
  }

  if (logsWithKm === 0) {
    return 'No tengo kilómetros registrados';
  }

  const realStr = `${formatMetricNumber(kmSum)} km registrados`;
  const plannedPart =
    params.plannedKmSum != null && params.plannedKmSum > 0
      ? ` (de ${formatMetricNumber(params.plannedKmSum)} km previstos)`
      : '';
  const missingPart =
    logsWithoutKm > 0
      ? ` · ${logsWithoutKm} registro${logsWithoutKm === 1 ? '' : 's'} sin km cargados`
      : '';

  return `${realStr}${plannedPart}${missingPart}`;
}

export function buildVerifiedFutureSelfDataSnapshot(params: {
  todayDateStr: string;
  anchorDateStr?: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  diaryNotes: DiaryNote[];
  includeDiary: boolean;
  customCategories?: UserCategory[];
}): VerifiedFutureSelfSnapshot {
  const {
    todayDateStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    diaryNotes,
    includeDiary,
    customCategories,
  } = params;
  const anchor = params.anchorDateStr || todayDateStr;
  const { mondayStr, sundayStr } = getWeekRangeForDate(anchor);
  const periodLabel = `Semana · ${formatShortDayMonth(mondayStr)} al ${formatShortDayMonth(sundayStr)}`;

  const objMap = new Map<string, Objective>();
  for (const o of objectives) objMap.set(o.id, o);
  for (const c of challenges) {
    if (c.objective && !objMap.has(c.objective.id)) {
      objMap.set(c.objective.id, c.objective);
    }
  }

  const breakdowns: VerifiedChallengeMetricBreakdown[] = challenges.map((ch, idx) => {
    // 1. Exact same calculation as `Mi Progreso` (`ProgresoTab.tsx`)
    const progressStats = computeChallengeWeeklyStats({
      challenge: ch,
      activityLogs,
      tasks,
      mondayStr,
      sundayStr,
    });

    const habitTarget = ch.activities.reduce(
      (acc, a) => acc + (a.status === 'active' ? a.target_per_week || a.days_of_week.length || 1 : 0),
      0
    );
    const habitCompleted = activityLogs.filter(
      l =>
        l.challenge_id === ch.id &&
        l.completed &&
        l.log_date >= mondayStr &&
        l.log_date <= sundayStr
    ).length;

    const linkedWeekTasks = tasks.filter(
      t => t.challenge_id === ch.id && isTaskInWeeklyWindow(t, mondayStr, sundayStr)
    );
    const linkedTasksCompleted = linkedWeekTasks.filter(t => t.status === 'completed').length;

    const parentObj = objMap.get(ch.objective_id) || ch.objective || null;
    const objectiveTitle = parentObj
      ? resolveObjectiveDisplayTitle(parentObj, ch)
      : ch.title;

    // Disambiguate challenges with similar titles
    const hasSimilarSibling = challenges.some(
      (other, otherIdx) => otherIdx !== idx && areChallengeNamesAmbiguous(ch.title, other.title)
    );
    const disambiguatorParts: string[] = [];
    if (hasSimilarSibling) {
      if (ch.front_label?.trim()) disambiguatorParts.push(`Frente: ${ch.front_label.trim()}`);
      if (parentObj) disambiguatorParts.push(`Objetivo: ${objectiveTitle}`);
      if (ch.start_date) disambiguatorParts.push(`Inicio ${ch.start_date.slice(0, 10)}`);
      if (disambiguatorParts.length === 0) disambiguatorParts.push(`#${idx + 1}`);
    }
    const disambiguatedTitle =
      disambiguatorParts.length > 0
        ? `${ch.title} (${disambiguatorParts.join(' · ')})`
        : ch.title;

    const accionesText = `${progressStats.completedUnits} de ${progressStats.targetUnits} acciones realizadas (${progressStats.pct}%)`;
    const accionesExplanation =
      linkedWeekTasks.length > 0
        ? `${habitCompleted}/${habitTarget} sesiones de hábito + ${linkedTasksCompleted}/${linkedWeekTasks.length} tareas puntuales vinculadas`
        : `${habitCompleted}/${habitTarget} sesiones de hábito`;

    // 2. Separate salidas (run), caminatas (walk), other disciplines, and kilometers
    let runTarget = 0;
    let runCompleted = 0;
    let runPlannedKm = 0;
    let hasRunPlannedKm = false;
    const runCompletedLogs: ActivityLog[] = [];

    let walkTarget = 0;
    let walkCompleted = 0;
    let walkPlannedKm = 0;
    let hasWalkPlannedKm = false;
    const walkCompletedLogs: ActivityLog[] = [];

    const otherMap = new Map<string, { label: string; completed: number; target: number }>();

    for (const act of ch.activities) {
      if (act.status !== 'active') continue;
      const disc = inferActivityDiscipline(act, ch);
      const actTarget = act.target_per_week || act.days_of_week.length || 1;
      const actLogs = activityLogs.filter(
        l =>
          l.challenge_id === ch.id &&
          l.activity_id === act.id &&
          l.completed &&
          l.log_date >= mondayStr &&
          l.log_date <= sundayStr
      );

      if (disc.actionKind === 'run' || disc.metricKey === 'carrera') {
        runTarget += actTarget;
        runCompleted += actLogs.length;
        runCompletedLogs.push(...actLogs);
        if (act.planned_quantity != null && Number.isFinite(Number(act.planned_quantity))) {
          runPlannedKm += Number(act.planned_quantity) * actTarget;
          hasRunPlannedKm = true;
        }
      } else if (disc.actionKind === 'walk' || disc.metricKey === 'caminata') {
        walkTarget += actTarget;
        walkCompleted += actLogs.length;
        walkCompletedLogs.push(...actLogs);
        if (act.planned_quantity != null && Number.isFinite(Number(act.planned_quantity))) {
          walkPlannedKm += Number(act.planned_quantity) * actTarget;
          hasWalkPlannedKm = true;
        }
      } else {
        const prev = otherMap.get(disc.metricKey) || {
          label: disc.metricLabel,
          completed: 0,
          target: 0,
        };
        prev.target += actTarget;
        prev.completed += actLogs.length;
        otherMap.set(disc.metricKey, prev);
      }
    }

    const salidasCarreraText =
      runTarget > 0 || runCompleted > 0 ? `${runCompleted} de ${runTarget} salidas` : null;
    const caminatasText =
      walkTarget > 0 || walkCompleted > 0 ? `${walkCompleted} de ${walkTarget} caminatas` : null;
    const otrasDisciplinasText = Array.from(otherMap.values()).map(
      o => `${o.completed} de ${o.target} ${o.label}`
    );

    const kilometrosCarreraText = buildKmLineForDiscipline({
      hasActivitiesInDiscipline: runTarget > 0,
      completedLogs: runCompletedLogs,
      plannedKmSum: hasRunPlannedKm ? runPlannedKm : null,
    });

    const kilometrosCaminataText = buildKmLineForDiscipline({
      hasActivitiesInDiscipline: walkTarget > 0 && walkCompletedLogs.some(l => l.quantity_unit === 'km'),
      completedLogs: walkCompletedLogs,
      plannedKmSum: hasWalkPlannedKm ? walkPlannedKm : null,
    });

    return {
      challengeId: ch.id,
      challengeTitle: ch.title,
      disambiguatedTitle,
      objectiveId: parentObj?.id || ch.objective_id || null,
      objectiveTitle,
      areaLabel: getAreaLabel(ch.area, customCategories),
      periodLabel,
      mondayStr,
      sundayStr,
      accionesCompleted: progressStats.completedUnits,
      accionesTarget: progressStats.targetUnits,
      accionesPct: progressStats.pct,
      accionesText,
      habitosCompleted: habitCompleted,
      habitosTarget: habitTarget,
      linkedTasksCompleted,
      linkedTasksTarget: linkedWeekTasks.length,
      accionesExplanation,
      salidasCarreraText,
      caminatasText,
      otrasDisciplinasText,
      kilometrosCarreraText,
      kilometrosCaminataText,
    };
  });

  // Today's verified agenda
  const todayAgenda = buildDayAgenda({
    dateStr: todayDateStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    todayDateStr,
  });

  const todayItemsSummary = todayAgenda.items.map(it => {
    const st = getOccurrenceStatusPresentation(it.status).label;
    if (it.kind === 'session') {
      return `[${st}] ${it.scheduledTime ? `${it.scheduledTime} h · ` : ''}${it.activity.title} (Objetivo: ${it.objectiveTitle})`;
    }
    return `[${st} · Tarea] ${it.task.title}${it.objectiveTitle ? ` (Objetivo: ${it.objectiveTitle})` : ''}`;
  });

  // Diary entries (STRICT: empty if !includeDiary; explicit date & elapsed days so old notes are NEVER attributed to today)
  const todayMs = parseLocalDate(todayDateStr).getTime();
  const datedDiaryEntries = includeDiary
    ? diaryNotes.slice(0, 4).map(n => {
        const noteDate = getDiaryNoteDateStr(n);
        const diffDays = Math.max(
          0,
          Math.round((todayMs - parseLocalDate(noteDate).getTime()) / 86_400_000)
        );
        const isFromToday = noteDate === todayDateStr;
        const ageLabel = isFromToday
          ? `Escrita HOY (${noteDate})`
          : `Nota ANTERIOR del ${noteDate} (hace ${diffDays} día${diffDays === 1 ? '' : 's'} — NO ocurrió hoy)`;
        return {
          id: n.id,
          noteDate,
          isFromToday,
          ageLabel,
          title: n.title || 'Nota',
          excerpt: (n.content || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        };
      })
    : [];

  const promptLines: string[] = [];
  promptLines.push(`=== LO QUE REGISTRASTE (DATOS PRECALCULADOS — MISMA FUENTE QUE MI PROGRESO) ===`);
  promptLines.push(`Fecha de hoy: ${todayDateStr} | Período semanal evaluado: ${periodLabel} (${mondayStr} al ${sundayStr})`);
  promptLines.push(
    `REGLA ESTRICTA DE DATOS: Usá ÚNICAMENTE estos números ya calculados. PROHIBIDO calcular, sumar o deducir métricas a partir del Diario o del nombre de un hábito. Si dice "No tengo kilómetros registrados", repetí exactamente eso: NO lo conviertas en cero ni asumas que no entrenó.`
  );

  if (breakdowns.length === 0) {
    promptLines.push(`- Desafíos semanales: Sin desafíos registrados en este período.`);
  } else {
    for (const b of breakdowns) {
      const detailParts = [
        `Mi Progreso: ${b.accionesText} [detalle: ${b.accionesExplanation}]`,
        b.salidasCarreraText ? `Salidas de carrera: ${b.salidasCarreraText}` : null,
        b.kilometrosCarreraText ? `Kilómetros de carrera: ${b.kilometrosCarreraText}` : null,
        b.caminatasText ? `Caminatas: ${b.caminatasText}` : null,
        b.kilometrosCaminataText ? `Kilómetros de caminata: ${b.kilometrosCaminataText}` : null,
        ...b.otrasDisciplinasText.map(o => `Otras sesiones: ${o}`),
      ].filter(Boolean);
      promptLines.push(
        `- Desafío "${b.disambiguatedTitle}" | Objetivo: "${b.objectiveTitle}" | ${b.periodLabel} -> ${detailParts.join(' | ')}`
      );
    }
  }

  if (todayItemsSummary.length === 0) {
    promptLines.push(
      todayAgenda.isPlannedRestDay
        ? `- Agenda de Hoy (${todayDateStr}): Día de descanso planificado (0 sesiones hoy).`
        : `- Agenda de Hoy (${todayDateStr}): Sin acciones programadas para hoy.`
    );
  } else {
    promptLines.push(`- Agenda de Hoy (${todayDateStr}): ${todayItemsSummary.join(' ; ')}`);
  }

  if (!includeDiary) {
    promptLines.push(`- Mi Diario: Excluido por elección del usuario en este encuentro.`);
  } else if (datedDiaryEntries.length === 0) {
    promptLines.push(`- Mi Diario: Sin notas cargadas.`);
  } else {
    promptLines.push(
      `- Mi Diario (NO usar para deducir métricas ni atribuir notas antiguas a hoy; no traer detalles íntimos ajenos al dilema):`
    );
    for (const d of datedDiaryEntries) {
      promptLines.push(`  • [${d.ageLabel}] "${d.title}": ${d.excerpt}`);
    }
  }

  return {
    todayDateStr,
    mondayStr,
    sundayStr,
    periodLabel,
    challenges: breakdowns,
    todayItemsSummary,
    isPlannedRestDayToday: todayAgenda.isPlannedRestDay,
    diaryIncluded: includeDiary,
    datedDiaryEntries,
    promptBlock: promptLines.join('\n'),
  };
}

export interface ExistingActionCandidate {
  kind: 'task' | 'activity';
  id: string;
  title: string;
  subtitle: string;
  objectiveId: string | null;
  challengeId: string | null;
}

function tokenizeActionText(raw: string): string[] {
  const stop = new Set([
    'de', 'la', 'el', 'los', 'las', 'un', 'una', 'para', 'con', 'por', 'en',
    'al', 'del', 'mi', 'mis', 'hoy', 'manana', 'hacer', 'dia', 'otro', 'otra',
  ]);
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !stop.has(w));
}

/**
 * Detects if a proposed Pact action already exists among active Tasks or Challenge Activities
 * so the UI can offer linking to the existing action instead of creating a duplicate.
 */
export function findMatchingExistingActionsForPact(params: {
  proposedTitle: string;
  dueDate: string;
  objectiveId?: string | null;
  tasks: ConquoTask[];
  challenges: Challenge[];
  objectives: Objective[];
}): ExistingActionCandidate[] {
  const clean = params.proposedTitle.trim();
  if (clean.length < 4) return [];

  const propTokens = tokenizeActionText(clean);
  if (propTokens.length === 0) return [];
  const normClean = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const matches: ExistingActionCandidate[] = [];

  const scoresMatch = (candidateTitle: string): boolean => {
    const normCand = candidateTitle
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (normCand === normClean) return true;
    if (normCand.length >= 6 && (normCand.includes(normClean) || normClean.includes(normCand))) {
      return true;
    }
    const candTokens = tokenizeActionText(candidateTitle);
    if (candTokens.length === 0) return false;
    const shared = propTokens.filter(t => candTokens.includes(t)).length;
    const minLen = Math.min(propTokens.length, candTokens.length);
    return shared >= 2 || (minLen === 1 && shared === 1);
  };

  for (const t of params.tasks) {
    if (t.status !== 'pending') continue;
    if (scoresMatch(t.title)) {
      const lineage = resolveTaskLineage(t, params.objectives, params.challenges);
      matches.push({
        kind: 'task',
        id: t.id,
        title: t.title,
        subtitle: `Tarea pendiente${t.due_date ? ` · ${formatShortDayMonth(t.due_date)}` : ''}${
          lineage.objectiveTitle ? ` · ${lineage.objectiveTitle}` : ''
        }`,
        objectiveId: lineage.objectiveId,
        challengeId: t.challenge_id,
      });
    }
  }

  const targetDow = parseLocalDate(params.dueDate).getDay();
  for (const ch of params.challenges) {
    if (ch.status !== 'active') continue;
    if (params.objectiveId && ch.objective_id !== params.objectiveId) continue;
    const obj = params.objectives.find(o => o.id === ch.objective_id) || ch.objective;
    const objTitle = obj ? resolveObjectiveDisplayTitle(obj, ch) : ch.title;

    for (const act of ch.activities) {
      if (act.status !== 'active') continue;
      if (scoresMatch(act.title)) {
        const onSameDay = act.days_of_week.includes(targetDow);
        matches.push({
          kind: 'activity',
          id: act.id,
          title: act.title,
          subtitle: `Hábito del desafío «${ch.title}» (${objTitle})${
            onSameDay ? ' · Programado ese día' : ''
          }`,
          objectiveId: ch.objective_id,
          challengeId: ch.id,
        });
      }
    }
  }

  return matches.slice(0, 3);
}
