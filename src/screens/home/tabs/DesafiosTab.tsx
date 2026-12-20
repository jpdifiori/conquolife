import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '../../../components/Icon';
import { EmptyObjectiveState } from '../../../components/EmptyObjectiveState';
import { Button } from '../../../components/Button';
import { CategoryFilterStrip } from '../../../components/CreateCategorySheet';
import { TaskCardItem, TaskQuickAddBar } from '../../../components/TaskCardItem';
import {
  ObjectiveSkillsCard,
  ObjectiveSkillsPreviewPills,
} from '../../../components/ObjectiveSkillsCard';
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
import { animateElementClose, useHorizontalCarousel } from '../../../lib/motion';
import {
  formatShortDayMonth,
  formatSlashDate,
  getAreaLabel,
  getLocalDateStr,
  getWeekRangeForDate,
  isTaskVisibleInActiveList,
  resolveObjectiveDisplayTitle,
  type Activity,
  type ActivityLog,
  type AreaSlug,
  type Challenge,
  type ChallengeEditPatch,
  type ConquoTask,
  type Objective,
  type ObjectiveEditPatch,
  type ObjectiveSkill,
  type PausePeriodPayload,
  type TaskCreatorLaunchConfig,
  type UserCategory,
} from '../../../types/conquo';

export { resolveObjectiveDisplayTitle };
export type DesafiosViewMode = 'challenges' | 'objectives' | 'tasks';

interface DesafiosTabProps {
  firstName?: string;
  objectives?: Objective[];
  challenges: Challenge[];
  activityLogs?: ActivityLog[];
  tasks?: ConquoTask[];
  customCategories?: UserCategory[];
  selectedDate?: string;
  initialViewMode?: DesafiosViewMode;
  onClearInitialViewMode?: () => void;
  initialAreaFilter?: 'all' | AreaSlug;
  onClearInitialAreaFilter?: () => void;
  onDetailBackChange?: (backHandler: (() => void) | null) => void;
  onSelectDate?: (dateStr: string) => void;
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
  onUpdateObjectiveSkills?: (objective: Objective, skills: ObjectiveSkill[]) => Promise<void>;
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
    extras?: { description?: string | null; scheduled_time?: string | null }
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
  firstName = 'vos',
  objectives = [],
  challenges,
  activityLogs = [],
  tasks = [],
  customCategories = [],
  selectedDate,
  initialViewMode,
  onClearInitialViewMode,
  initialAreaFilter,
  onClearInitialAreaFilter,
  onDetailBackChange,
  onSelectDate,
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
  onUpdateObjectiveSkills,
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
  const activeDateStr = selectedDate || getLocalDateStr();
  const activeShortDate = useMemo(() => formatShortDayMonth(activeDateStr), [activeDateStr]);
  const { days: weekSlots } = useMemo(() => getWeekRangeForDate(activeDateStr), [activeDateStr]);

  const [viewMode, setViewMode] = useState<DesafiosViewMode>(initialViewMode || 'challenges');
  const [filter, setFilter] = useState<'all' | AreaSlug>(initialAreaFilter || 'all');
  const [taskStatusFilter, setTaskStatusFilter] = useState<'pending' | 'completed' | 'paused' | 'all'>('all');

  const overviewStrip = useHorizontalCarousel({
    itemCount: 2,
    snapAlign: 'start',
    loop: false,
  });

  // Detail targets (Challenge Detail or Objective Detail)
  const [selectedChallengeId, setSelectedChallengeId] = useState<string | null>(null);
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  const [showGraduateSheet, setShowGraduateSheet] = useState<boolean>(false);

  // Unified Action Targets (Edit / Pause / Delete — identical across Objectives, Challenges & Activities!)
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

  // Add / Edit activity sheet state (Flow 4 & Flow 10)
  const [showAddActivitySheet, setShowAddActivitySheet] = useState<boolean>(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [actFormTitle, setActFormTitle] = useState<string>('');
  const [actFormDesc, setActFormDesc] = useState<string>('');
  const [actFormTime, setActFormTime] = useState<string>('09:00');
  const [actFormDays, setActFormDays] = useState<number[]>([1, 3, 5]);

  const addActBackdropRef = useRef<HTMLDivElement>(null);
  const gradBackdropRef = useRef<HTMLDivElement>(null);

  // Synthesize full objectives list (combining standalone objectives + any embedded challenge.objective)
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

  const todayStr = getLocalDateStr();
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

  const handleSubmitActivityForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChallenge || !actFormTitle.trim()) return;
    if (editingActivity && onEditActivity) {
      await onEditActivity(selectedChallenge.id, editingActivity.id, {
        title: actFormTitle.trim(),
        days_of_week: actFormDays,
        description: actFormDesc.trim() || null,
        scheduled_time: actFormTime || null,
      });
    } else {
      await onAddActivity(selectedChallenge.id, actFormTitle.trim(), actFormDays, {
        description: actFormDesc.trim() || null,
        scheduled_time: actFormTime || null,
      });
    }
    setActFormTitle('');
    setActFormDesc('');
    setEditingActivity(null);
    setShowAddActivitySheet(false);
  };

  // Shared global overlays (Edit Sheet, Pause Sheet, Delete Reason Sheet & Confirmation Modals)
  // Rendered identically regardless of whether the user triggered them from a List Card or a Detail View!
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
                }
              : {
                  title: editTarget.challenge.title,
                  statement: editTarget.challenge.objective?.statement || '',
                  motivation: editTarget.challenge.objective?.motivation || '',
                  area: editTarget.challenge.area,
                  topic: editTarget.challenge.objective?.topic || '',
                  duration_weeks: editTarget.challenge.duration_weeks || 4,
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
     OBJECTIVE DETAIL VIEW (100% Unified Mirror of Challenge Detail View!)
     ========================================================================== */
  if (selectedObjective) {
    const linkedChallenges = challenges.filter(c => c.objective_id === selectedObjective.id);
    const isObjPaused = selectedObjective.status === 'paused';
    const objTitle = resolveObjectiveDisplayTitle(selectedObjective, linkedChallenges[0]);

    return (
      <div className="fig-challenge-detail-page conquo-step-forward" id="objective-detail-page">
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
          <span className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--soft">
            {linkedChallenges.length}{' '}
            {linkedChallenges.length === 1 ? 'desafío activo' : 'desafíos'}
          </span>
        </div>

        {selectedObjective.statement && (
          <p className="fig-challenge-detail__statement" id="objective-detail-statement">
            {selectedObjective.statement}
          </p>
        )}

        <div className="fig-motivation-card">
          <div className="fig-lime-pill-brush">
            <svg viewBox="0 0 180 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M8 10C38 5 144 5 172 10C177 13 176 26 169 34C161 38 122 37 88 37C48 37 16 38 10 32C4 26 3 13 8 10Z"
                fill="#D1FF74"
              />
            </svg>
            <span>MOTIVACIÓN</span>
          </div>
          <p>
            {selectedObjective.motivation ||
              'Sostener hábitos conscientes alineados con tu bienestar y propósito personal.'}
          </p>
        </div>

        <ObjectiveSkillsCard
          variant="detail"
          firstName={firstName}
          area={selectedObjective.area}
          topic={selectedObjective.topic}
          title={objTitle}
          statement={selectedObjective.statement}
          motivation={selectedObjective.motivation}
          skills={selectedObjective.skills_to_learn || []}
          onChangeSkills={next => void onUpdateObjectiveSkills?.(selectedObjective, next)}
        />

        <div className="fig-lime-pill-brush">
          <svg viewBox="0 0 210 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M8 10C38 5 174 5 202 10C207 13 206 26 199 34C191 38 148 37 104 37C56 37 16 38 10 32C4 26 3 13 8 10Z"
              fill="#D1FF74"
            />
          </svg>
          <span>DESAFÍOS ASOCIADOS</span>
        </div>

        <div className="fig-challenges-list fig-challenges-list--flush">
          {linkedChallenges.map(ch => {
            const chPaused = ch.status === 'paused';
            const chCompleted = ch.status === 'completed';
            const pausedActs = ch.activities.filter(a => a.status === 'paused').length;
            const statusMod = chCompleted
              ? 'completed'
              : chPaused
                ? 'paused'
                : pausedActs > 0
                  ? 'partial'
                  : 'active';
            const statusLabel = chCompleted
              ? 'Desafío completado 🏆'
              : chPaused
                ? 'Desafío pausado'
                : pausedActs > 0
                  ? `${pausedActs} ${
                      pausedActs === 1 ? 'Actividad pausada' : 'Actividades pausadas'
                    }`
                  : 'Desafío activo';

            return (
              <div
                key={ch.id}
                className="fig-challenge-card"
                onClick={() => {
                  setSelectedObjectiveId(null);
                  setSelectedChallengeId(ch.id);
                }}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <h3 className="fig-challenge-card__title">{ch.title}</h3>
                    <p className="fig-challenge-card__sub">
                      {ch.activities.length}{' '}
                      {ch.activities.length === 1 ? 'actividad' : 'actividades'} ·{' '}
                      {ch.duration_weeks || 4} sem
                    </p>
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
            + Crear nuevo desafío para este objetivo
          </Button>
        </div>

        {/* Tareas puntuales vinculadas a este Objetivo */}
        <section className="conquo-tasks-block" id="objective-linked-tasks">
          <div className="conquo-tasks-block__header">
            <div className="conquo-tasks-block__titles">
              <h3 className="conquo-tasks-block__heading">Tareas de este objetivo</h3>
              <span className="conquo-tasks-block__sub">
                Acciones concretas asociadas a este objetivo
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
     CHALLENGE DETAIL VIEW (Figma 2198:175703, Flow 7, 8, 9, 10)
     ========================================================================== */
  if (selectedChallenge) {
    const isChallengePaused = selectedChallenge.status === 'paused';
    const activitiesSummaryText =
      selectedChallenge.resources[0]?.content ||
      'Comenzá por establecer un horario fijo que asegure la constancia y acondiciona un espacio tranquilo libre de distracciones para sostener tu rutina semanal.';

    return (
      <div className="fig-challenge-detail-page conquo-step-forward">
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
          {selectedChallenge.objective?.topic && (
            <span className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--soft">
              {selectedChallenge.objective.topic}
            </span>
          )}
          <span className="fig-challenge-detail__meta-pill fig-challenge-detail__meta-pill--soft">
            {selectedChallenge.duration_weeks || 4} semanas
          </span>
        </div>

        {selectedChallenge.objective?.statement && (
          <p className="fig-challenge-detail__statement" id="challenge-detail-statement">
            {selectedChallenge.objective.statement}
          </p>
        )}

        {/* Horizontal 2-Card Overview Carousel: MOTIVACIÓN <-> ACTIVIDADES */}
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
            <p>
              {selectedChallenge.objective?.motivation ||
                'Construir hábitos conscientes alineados con tu bienestar y propósito personal.'}
            </p>
          </div>

          <div className="fig-motivation-card fig-overview-slide">
            <div className="fig-lime-pill-brush">
              <svg viewBox="0 0 190 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M8 10C38 5 154 5 182 10C187 13 186 26 179 34C171 38 132 37 94 37C52 37 16 38 10 32C4 26 3 13 8 10Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>ACTIVIDADES</span>
            </div>
            <p>{activitiesSummaryText}</p>
          </div>
        </div>

        {/* ACTIVIDADES Numbered Cards Section */}
        <div className="fig-lime-pill-brush">
          <svg viewBox="0 0 190 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M8 10C38 5 154 5 182 10C187 13 186 26 179 34C171 38 132 37 94 37C52 37 16 38 10 32C4 26 3 13 8 10Z"
              fill="#D1FF74"
            />
          </svg>
          <span>ACTIVIDADES</span>
        </div>

        <div className="fig-numbered-act-list">
          {selectedChallenge.activities.map((act, idx) => {
            const actPaused = act.status === 'paused';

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
                    ariaLabel={`Opciones de actividad ${idx + 1}`}
                    isPaused={actPaused}
                    canDelete={Boolean(onDeleteActivity && selectedChallenge.activities.length > 1)}
                    onEdit={() => {
                      setEditingActivity(act);
                      setActFormTitle(act.title);
                      setActFormDesc(act.description || '');
                      setActFormTime((act.scheduled_time || '09:00').slice(0, 5));
                      setActFormDays(act.days_of_week);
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

                <div className="fig-numbered-act-card__highlight-title">
                  <span>{act.title}</span>
                </div>

                {act.description && (
                  <p className="fig-numbered-act-card__desc">{act.description}</p>
                )}

                <div className="fig-act-week-checks">
                  {weekSlots.map(slot => {
                    const scheduled = act.days_of_week.includes(slot.dayOfWeek);
                    const doneOnSlot = activityLogs.some(
                      l => l.activity_id === act.id && l.log_date === slot.dateStr && l.completed
                    );
                    const isSelectedSlot = slot.dateStr === activeDateStr;

                    return (
                      <button
                        key={slot.dateStr}
                        type="button"
                        className={`fig-act-week-check-col ${
                          isSelectedSlot ? 'fig-act-week-check-col--selected' : ''
                        }`}
                        title={`${slot.fullLabel}${
                          doneOnSlot ? ' · Completada' : scheduled ? ' · Programada' : ''
                        }`}
                        onClick={() => {
                          if (isSelectedSlot && onToggleActivity) {
                            onToggleActivity(selectedChallenge.id, act.id, doneOnSlot);
                          } else {
                            onSelectDate?.(slot.dateStr);
                          }
                        }}
                      >
                        <span
                          className={`fig-act-week-circle ${
                            doneOnSlot
                              ? 'fig-act-week-circle--completed'
                              : scheduled
                                ? 'fig-act-week-circle--checked'
                                : ''
                          }`}
                        >
                          {doneOnSlot || scheduled ? '✓' : ''}
                        </span>
                        <span className="fig-act-week-name">{slot.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const selectedLog = activityLogs.find(
                    l => l.activity_id === act.id && l.log_date === activeDateStr
                  );
                  if (!selectedLog?.notes) return null;
                  return (
                    <div className="fig-act-selected-review">
                      <strong>Reseña ({activeShortDate}):</strong> {selectedLog.notes}
                    </div>
                  );
                })()}

                <div className="fig-act-meta-rows">
                  <div className="fig-act-meta-row">
                    <span className="fig-act-meta-label">Frecuencia</span>
                    <span className="fig-act-meta-val">
                      {actPaused
                        ? 'Actividad en pausa'
                        : `${act.days_of_week.length} ${
                            act.days_of_week.length === 1 ? 'vez' : 'veces'
                          } por semana`}
                    </span>
                  </div>
                  {act.scheduled_time && (
                    <div className="fig-act-meta-row">
                      <span className="fig-act-meta-label">Horarios</span>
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
              setShowAddActivitySheet(true);
            }}
          >
            + Agregar una actividad
          </Button>
        </div>

        {/* 4-Week Conqui Roadmap Resources */}
        {selectedChallenge.resources.length > 0 && (
          <div className="fig-motivation-card">
            <div className="fig-lime-pill-brush">
              <svg viewBox="0 0 210 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M8 10C38 5 174 5 202 10C207 13 206 26 199 34C191 38 148 37 104 37C56 37 16 38 10 32C4 26 3 13 8 10Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>RECURSOS SEMANALES</span>
            </div>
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

        {/* Tareas puntuales vinculadas a este Desafío */}
        <section className="conquo-tasks-block" id="challenge-linked-tasks">
          <div className="conquo-tasks-block__header">
            <div className="conquo-tasks-block__titles">
              <h3 className="conquo-tasks-block__heading">Tareas puntuales del desafío</h3>
              <span className="conquo-tasks-block__sub">
                Pasos únicos que acompañan tus hábitos semanales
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

        {/* Add / Edit Activity Sheet */}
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
                {editingActivity ? 'Editá' : 'Agregá'} <strong>la actividad</strong>
              </h3>
              <div className="fig-sheet-lime-line" />
              <form
                className="fig-edit-challenge-form"
                aria-labelledby="edit-activity-heading"
                onSubmit={handleSubmitActivityForm}
              >
                <div className="fig-edit-field-group">
                  <label htmlFor="input-act-form-title" className="fig-delete-reasons__label">
                    Nombre de la actividad
                  </label>
                  <input
                    id="input-act-form-title"
                    name="activity_title"
                    type="text"
                    required
                    className="fig-underline-input"
                    placeholder="Ej: Practicar 15 min de lectura consciente..."
                    value={actFormTitle}
                    onChange={e => setActFormTitle(e.target.value)}
                    autoFocus
                  />
                </div>

                <div className="fig-edit-field-group">
                  <label htmlFor="input-act-form-desc" className="fig-delete-reasons__label">
                    Descripción o guía breve
                  </label>
                  <textarea
                    id="input-act-form-desc"
                    name="activity_description"
                    rows={2}
                    className="fig-edit-textarea"
                    placeholder="Detalle opcional sobre cómo realizar esta actividad..."
                    value={actFormDesc}
                    onChange={e => setActFormDesc(e.target.value)}
                  />
                </div>

                <div className="fig-act-form-extra-row">
                  <label htmlFor="input-act-form-time" className="fig-act-form-time-row">
                    <span>Horario recordatorio</span>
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
                    {editingActivity ? 'Aplicar' : 'Guardar actividad'}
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
     EMPTY STATE (When user has neither challenges nor objectives yet)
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
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '-12px', paddingBottom: '24px' }}>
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
     ========================================================================== */
  return (
    <div className="desafios-fig-tab">
      {/* Segmented Switcher: Desafíos <-> Objetivos <-> Tareas */}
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

      {/* Shared Area Filter Strip + Contextual Primary Action (+ Nuevo desafío / objetivo / tarea) */}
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

      {/* VIEW 1: DESAFÍOS LIST */}
      {viewMode === 'challenges' && (
        <div className="fig-challenges-list" id="challenges-cards-list">
          {visibleChallenges.map(ch => {
            const pausedActs = ch.activities.filter(a => a.status === 'paused').length;
            const isCompleted = ch.status === 'completed';
            const isPaused = ch.status === 'paused';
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
                      pausedActs === 1 ? 'Actividad pausada' : 'Actividades pausadas'
                    }`
                  : 'Desafío activo';

            return (
              <div
                key={ch.id}
                className="fig-challenge-card"
                onClick={() => setSelectedChallengeId(ch.id)}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <h3 className="fig-challenge-card__title">{ch.title}</h3>
                    <p className="fig-challenge-card__sub">
                      {isPaused && ch.pause_start
                        ? `Pausado · ${formatSlashDate(ch.pause_start)}${
                            ch.paused_until ? ` al ${formatSlashDate(ch.paused_until)}` : ''
                          }`
                        : `${ch.objective?.topic ? `${ch.objective.topic} · ` : ''}Frecuencia semanal · ${
                            ch.duration_weeks || 4
                          } sem`}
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

      {/* VIEW 2: OBJETIVOS LIST (100% Identical Card + Action Mechanism!) */}
      {viewMode === 'objectives' && (
        <div className="fig-challenges-list" id="objectives-cards-list">
          {visibleObjectives.map(obj => {
            const linked = challenges.filter(c => c.objective_id === obj.id);
            const objTitle = resolveObjectiveDisplayTitle(obj, linked[0]);
            const isCompleted = obj.status === 'completed';
            const isPaused = obj.status === 'paused';
            const pausedChallengesCount = linked.filter(c => c.status === 'paused').length;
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
                  : 'Objetivo activo';

            return (
              <div
                key={obj.id}
                className="fig-challenge-card"
                onClick={() => setSelectedObjectiveId(obj.id)}
              >
                <div className="fig-challenge-card__top">
                  <div className="fig-challenge-card__top-info">
                    <h3 className="fig-challenge-card__title">{objTitle}</h3>
                    <p className="fig-challenge-card__sub">
                      {isPaused && obj.pause_start
                        ? `Pausado · ${formatSlashDate(obj.pause_start)}${
                            obj.paused_until ? ` al ${formatSlashDate(obj.paused_until)}` : ''
                          }`
                        : `${getAreaLabel(obj.area, customCategories)}${obj.topic ? ` · ${obj.topic}` : ''}`}
                    </p>
                    {obj.statement && (
                      <p className="fig-objective-card__statement">{obj.statement}</p>
                    )}
                    <ObjectiveSkillsPreviewPills skills={obj.skills_to_learn} />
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

      {/* VIEW 3: TAREAS PUNTUALES LIST (Libres + Vinculadas a Objetivos o Desafíos) */}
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
