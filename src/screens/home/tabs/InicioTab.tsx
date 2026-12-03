import { useState, useMemo, useEffect, useRef } from 'react';
import { buildAllAreas, type Area } from '../../../data/areas';
import { Icon } from '../../../components/Icon';
import type { ExecutionSheetInitialTab } from '../../../components/ActionExecutionSheet';
import {
  ConquoDeleteReasonSheet,
  ConquoEditEntitySheet,
  ConquoEntityFeedbackModals,
  ConquoStatusActionBar,
  PausePeriodSheet,
} from '../../../components/ConquoEntityActions';
import { TaskCardItem, TaskQuickAddBar } from '../../../components/TaskCardItem';
import {
  buildDayAgenda,
  computeWeeklyExecutionReport,
  formatMetricNumber,
  getOccurrenceStatusPresentation,
  resolveChallengeBlockTimeline,
  UNLINKED_OBJECTIVE_FILTER,
  type AgendaSessionItem,
} from '../../../lib/execution-engine';
import { useHorizontalCarousel } from '../../../lib/motion';
import {
  computeAreaWeeklyProgressPct,
  formatShortDayMonth,
  formatSlashDate,
  getAreaIcon,
  getAreaLabel,
  getLocalDateStr,
  getWeekRangeForDate,
  isTaskVisibleInActiveList,
  resolveNextLevelProgress,
  resolveObjectiveDisplayTitle,
  type ActivityLog,
  type AreaSlug,
  type Challenge,
  type ConquoTask,
  type DiaryNote,
  type Objective,
  type ObjectiveDraftSession,
  type ObjectiveEditPatch,
  type PausePeriodPayload,
  type TaskCreatorLaunchConfig,
  type UserCategory,
  type UserGamification,
} from '../../../types/conquo';

interface InicioTabProps {
  objectives?: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks?: ConquoTask[];
  diaryNotes?: DiaryNote[];
  customCategories?: UserCategory[];
  gamification?: UserGamification;
  selectedDate: string;
  todayDateStr?: string;
  onboardingDraft?: ObjectiveDraftSession | null;
  onSelectDate?: (dateStr: string) => void;
  onSelectArea: (areaId: AreaSlug) => void;
  onOpenCreateCategory?: () => void;
  onNavigateAreaFilter?: (areaId: AreaSlug) => void;
  onOpenObjectivesTab?: () => void;
  onOpenObjectiveDetail?: (objectiveId: string) => void;
  onOpenChallengeDetail?: (challengeId: string) => void;
  onOpenActionExecution?: (item: AgendaSessionItem, initialTab?: ExecutionSheetInitialTab) => void;
  onOpenTasksTab?: () => void;
  onQuickCreateTask?: (
    title: string,
    objectiveId?: string | null,
    area?: AreaSlug | null
  ) => Promise<void>;
  onOpenTaskCreator?: (launch?: TaskCreatorLaunchConfig) => void;
  onToggleTask?: (task: ConquoTask) => void;
  onEditTask?: (task: ConquoTask) => void;
  onPauseOrResumeTask?: (task: ConquoTask) => void;
  onDeleteTask?: (task: ConquoTask) => void;
  onUpdateObjective?: (objective: Objective, patch: ObjectiveEditPatch) => Promise<void>;
  onToggleObjectiveStatus?: (
    objective: Objective,
    pausePeriod?: PausePeriodPayload
  ) => Promise<void>;
  onDeleteObjective?: (objective: Objective, reason?: string) => Promise<void>;
  onToggleResourceCompleted?: (
    challengeId: string,
    resourceId: string,
    completed: boolean
  ) => void;
  onCreateFlashNote?: (content: string) => Promise<void>;
  onOpenDiary?: () => void;
  onOpenLatestNote?: (noteId?: string) => void;
  onResumeDraft?: () => void;
  onDiscardDraft?: () => void;
}

function AreaCircleCard({
  area,
  index,
  total,
  compact = false,
  onSelect,
}: {
  area: Area;
  index: number;
  total: number;
  compact?: boolean;
  onSelect: (slug: AreaSlug) => void;
}) {
  return (
    <div
      className={`area-card ${compact ? 'area-card--carousel' : ''}`}
      role={compact ? 'group' : undefined}
      aria-roledescription={compact ? 'diapositiva' : undefined}
      aria-label={compact ? `${index + 1} de ${total}: ${area.name}` : undefined}
    >
      <svg
        className={`area-card__ring area-card__ring--${index}`}
        viewBox="0 0 320 320"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M126 22C72 32 24 84 22 152C20 226 76 292 156 296C236 300 298 238 298 158C298 78 236 22 154 26C136 27 122 33 114 38"
          stroke="#E3CEFF"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M128 16C120 12 104 16 88 26"
          stroke="#E3CEFF"
          strokeWidth="7"
          strokeLinecap="round"
        />
      </svg>

      <button
        type="button"
        className="area-card__circle area-card__circle-btn"
        onClick={() => onSelect(area.id as AreaSlug)}
      >
        <div className="area-card__desktop-top" aria-hidden="true">
          <span
            className="area-card__desktop-icon"
            style={{ backgroundColor: area.color || '#D2B3FF' }}
          >
            <Icon name={area.icon || getAreaIcon(area.id as AreaSlug)} size={18} />
          </span>
          <span className="area-card__desktop-tag">
            {area.isCustom ? 'Categoría propia' : 'Pilar esencial'}
          </span>
        </div>

        <div className="area-card__name-wrap">
          <svg
            className="area-card__brush"
            viewBox="0 0 220 62"
            fill="none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M10 18C38 11 168 6 206 10C214 12 216 24 213 36C210 49 205 56 196 56C150 53 46 53 20 49C10 47 4 32 6 23C7 19 8 18 10 18Z"
              fill="#D1FF74"
            />
          </svg>
          <span className="area-card__name">{area.name}</span>
        </div>

        <p
          className="area-card__desc"
          dangerouslySetInnerHTML={{
            __html: area.description.replace(
              /(pareja, familia, amistades y trabajo\.|salud física y mental, tiempo libre y desarrollo personal\.|ingresos económicos, gastos, ahorros e inversiones\.)/g,
              '<strong>$1</strong>'
            ),
          }}
        />

        <div className="area-card__cta-row" aria-hidden="true">
          <span className="area-card__cta-label">Crear objetivo</span>
          <span className="area-card__arrow">
            <Icon name="arrow-forward" size={18} />
          </span>
        </div>
      </button>
    </div>
  );
}

function AreaCategoryCarousel({
  areas,
  onSelectArea,
  onOpenCreateCategory,
}: {
  areas: Area[];
  onSelectArea: (slug: AreaSlug) => void;
  onOpenCreateCategory?: () => void;
}) {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [settledAnnouncement, setSettledAnnouncement] = useState<string>('');
  const totalSlides = areas.length + (onOpenCreateCategory ? 1 : 0);
  const carousel = useHorizontalCarousel({
    itemCount: totalSlides,
    snapAlign: 'center',
    loop: true,
  });

  useEffect(() => {
    const track = carousel.trackRef.current;
    if (!track) return;

    let rafId = 0;
    let debounceTimer = 0;
    const supportsScrollEnd = 'onscrollend' in window;

    const handleSettled = () => {
      const idx = carousel.computeNearestIndex();
      carousel.pendingTargetRef.current = null;

      setActiveIndex(prev => (prev === idx ? prev : idx));
      if (idx !== carousel.settledIndexRef.current) {
        carousel.settledIndexRef.current = idx;
        const settledArea = areas[idx];
        setSettledAnnouncement(
          settledArea
            ? `Categoría ${idx + 1} de ${totalSlides}: ${settledArea.name}`
            : `Crear nueva categoría`
        );
      }
    };

    const onScroll = () => {
      if (carousel.pendingTargetRef.current === null && !rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          const nearest = carousel.computeNearestIndex();
          setActiveIndex(prev => (prev === nearest ? prev : nearest));
        });
      }

      if (!supportsScrollEnd) {
        window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(handleSettled, 140);
      }
    };

    track.addEventListener('scroll', onScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettled);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (debounceTimer) window.clearTimeout(debounceTimer);
      track.removeEventListener('scroll', onScroll);
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleSettled);
      }
    };
  }, [carousel, areas, totalSlides]);

  return (
    <section
      className="inicio-loaded__areas-section"
      id="inicio-area-carousel-section"
      aria-roledescription="carrusel"
      aria-label="Categorías para nuevo objetivo"
    >
      <div className="inicio-areas-header-row">
        <p className="inicio-tab__heading inicio-loaded__areas-heading">
          Creá un <strong>nuevo objetivo</strong>
          <br />
          empezando por <strong>un área</strong>
        </p>

        {onOpenCreateCategory && (
          <button
            type="button"
            id="btn-inicio-add-category"
            className="fig-add-category-fab"
            onClick={onOpenCreateCategory}
            aria-label="Crear nueva categoría"
            title="Crear nueva categoría"
          >
            <Icon name="plus" size={18} />
            <span>Categoría</span>
          </button>
        )}
      </div>

      <div className="fig-area-carousel-stage">
        <div
          ref={carousel.trackRef}
          className="fig-area-carousel"
          id="inicio-area-carousel"
          tabIndex={0}
          role="group"
          aria-label="Categorías Conquo"
          onPointerDown={carousel.dragHandlers.onPointerDown}
          onPointerMove={carousel.dragHandlers.onPointerMove}
          onPointerUp={e => carousel.finishMouseDrag(e, setActiveIndex)}
          onPointerCancel={e => carousel.finishMouseDrag(e, setActiveIndex)}
          onClickCapture={carousel.dragHandlers.onClickCapture}
        >
          {areas.map((area, index) => (
            <AreaCircleCard
              key={area.id}
              area={area}
              index={index % 3}
              total={totalSlides}
              compact
              onSelect={onSelectArea}
            />
          ))}

          {onOpenCreateCategory && (
            <div
              className="area-card area-card--carousel area-card--add"
              role="group"
              aria-roledescription="diapositiva"
              aria-label="Crear nueva categoría"
            >
              <svg
                className="area-card__ring area-card__ring--0"
                viewBox="0 0 320 320"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M126 22C72 32 24 84 22 152C20 226 76 292 156 296C236 300 298 238 298 158C298 78 236 22 154 26C136 27 122 33 114 38"
                  stroke="#D1FF74"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray="18 14"
                />
              </svg>

              <button
                type="button"
                id="btn-carousel-add-category-card"
                className="area-card__circle area-card__circle-btn area-card__circle-btn--add"
                onClick={onOpenCreateCategory}
              >
                <div className="area-card__add-head">
                  <span className="area-card__plus-circle" aria-hidden="true">
                    <Icon name="plus" size={24} />
                  </span>
                  <span className="area-card__desktop-tag">A tu medida</span>
                </div>
                <span className="area-card__name">Nueva categoría</span>
                <p className="area-card__desc">
                  Creá un <strong>área personalizada</strong> para tus próximos objetivos y hábitos.
                </p>
                <div className="area-card__cta-row area-card__cta-row--add" aria-hidden="true">
                  <span className="area-card__cta-label">Crear con +</span>
                  <span className="area-card__arrow">
                    <Icon name="arrow-forward" size={18} />
                  </span>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {settledAnnouncement}
      </p>

      <nav className="fig-area-carousel-markers" aria-label="Elegir categoría">
        {areas.map((area, idx) => (
          <button
            key={area.id}
            type="button"
            className="fig-area-carousel-marker"
            aria-current={activeIndex === idx ? 'true' : undefined}
            aria-label={`Ir a ${area.name}`}
            onClick={() => carousel.scrollToSlide(idx, setActiveIndex)}
          >
            <span className="fig-area-carousel-marker__dot" />
          </button>
        ))}
        {onOpenCreateCategory && (
          <button
            type="button"
            className="fig-area-carousel-marker"
            aria-current={activeIndex === areas.length ? 'true' : undefined}
            aria-label="Ir a Crear nueva categoría"
            onClick={() => carousel.scrollToSlide(areas.length, setActiveIndex)}
          >
            <span className="fig-area-carousel-marker__dot" />
          </button>
        )}
      </nav>
    </section>
  );
}

export function InicioTab({
  objectives = [],
  challenges,
  activityLogs,
  tasks = [],
  customCategories = [],
  gamification,
  selectedDate,
  todayDateStr,
  onboardingDraft,
  onSelectDate,
  onSelectArea,
  onOpenCreateCategory,
  onNavigateAreaFilter,
  onOpenObjectivesTab,
  onOpenObjectiveDetail,
  onOpenChallengeDetail,
  onOpenActionExecution,
  onOpenTasksTab,
  onQuickCreateTask,
  onOpenTaskCreator,
  onToggleTask,
  onEditTask,
  onPauseOrResumeTask,
  onDeleteTask,
  onUpdateObjective,
  onToggleObjectiveStatus,
  onDeleteObjective,
  onToggleResourceCompleted,
  onResumeDraft,
  onDiscardDraft,
}: InicioTabProps) {
  const [weekObjectiveFilter, setWeekObjectiveFilter] = useState<string>('all');

  // Unified Objective Action Overlays
  const [editObjectiveTarget, setEditObjectiveTarget] = useState<Objective | null>(null);
  const [pauseObjectiveTarget, setPauseObjectiveTarget] = useState<Objective | null>(null);
  const [deleteObjectiveTarget, setDeleteObjectiveTarget] = useState<Objective | null>(null);
  const [confirmDeleteObjective, setConfirmDeleteObjective] = useState<{
    objective: Objective;
    reason: string;
  } | null>(null);
  const [editedModalOpen, setEditedModalOpen] = useState<boolean>(false);
  const [deletedModalOpen, setDeletedModalOpen] = useState<boolean>(false);

  const visibleObjectives = useMemo(() => {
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

  const todayStr = todayDateStr || getLocalDateStr();
  const isToday = selectedDate === todayStr;
  const selectedShortLabel = useMemo(() => formatShortDayMonth(selectedDate), [selectedDate]);
  const { mondayStr, sundayStr } = useMemo(
    () => getWeekRangeForDate(selectedDate),
    [selectedDate]
  );

  // Day filter inside "Esta semana": null = full week summary; YYYY-MM-DD = filter strictly by that date
  const [weekDayFilter, setWeekDayFilter] = useState<string | null>(() =>
    selectedDate !== todayStr ? selectedDate : null
  );
  const prevSelectedDateRef = useRef<string>(selectedDate);

  useEffect(() => {
    if (prevSelectedDateRef.current !== selectedDate) {
      prevSelectedDateRef.current = selectedDate;
      setWeekDayFilter(selectedDate);
    }
  }, [selectedDate]);

  const handleWeekStripDayClick = (dateStr: string) => {
    if (weekDayFilter === dateStr) {
      prevSelectedDateRef.current = todayStr;
      setWeekDayFilter(null);
      onSelectDate?.(todayStr);
      return;
    }
    prevSelectedDateRef.current = dateStr;
    setWeekDayFilter(dateStr);
    onSelectDate?.(dateStr);
  };

  const handleClearWeekDayFilter = () => {
    prevSelectedDateRef.current = todayStr;
    setWeekDayFilter(null);
    onSelectDate?.(todayStr);
  };

  // Reset objective filter if deleted or unlinked tasks emptied
  useEffect(() => {
    if (weekObjectiveFilter === 'all') return;
    if (weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER) return;
    if (!visibleObjectives.some(o => o.id === weekObjectiveFilter)) {
      setWeekObjectiveFilter('all');
    }
  }, [weekObjectiveFilter, visibleObjectives]);

  // 1. CENTRALIZED "HOY" AGENDA (ordered by scheduled_time, strictly separated from undated tasks)
  const dayAgenda = useMemo(
    () =>
      buildDayAgenda({
        dateStr: selectedDate,
        objectives: visibleObjectives,
        challenges,
        activityLogs,
        tasks,
        todayDateStr: todayStr,
      }),
    [selectedDate, visibleObjectives, challenges, activityLogs, tasks, todayStr]
  );

  // 2. CENTRALIZED "ESTA SEMANA" CONSOLIDATED CALENDAR & REAL VS. PLANNED METRICS
  const weeklyReport = useMemo(
    () =>
      computeWeeklyExecutionReport({
        anchorDateStr: selectedDate,
        objectives: visibleObjectives,
        challenges,
        activityLogs,
        tasks,
        customCategories,
        todayDateStr: todayStr,
        objectiveFilterId: weekObjectiveFilter === 'all' ? null : weekObjectiveFilter,
      }),
    [
      selectedDate,
      visibleObjectives,
      challenges,
      activityLogs,
      tasks,
      customCategories,
      todayStr,
      weekObjectiveFilter,
    ]
  );

  const allAreas = useMemo(() => buildAllAreas(customCategories), [customCategories]);

  const computeAreaPct = useMemo(
    () => (slug: AreaSlug) =>
      computeAreaWeeklyProgressPct({
        area: slug,
        challenges,
        activityLogs,
        tasks,
        mondayStr,
        sundayStr,
      }),
    [challenges, activityLogs, tasks, mondayStr, sundayStr]
  );

  const activeTasksCount = useMemo(
    () => tasks.filter(t => isTaskVisibleInActiveList(t, todayStr)).length,
    [tasks, todayStr]
  );

  const areaRingStats = useMemo(
    () => ({
      bienestar: computeAreaPct('bienestar'),
      relaciones: computeAreaPct('relaciones'),
      finanzas: computeAreaPct('finanzas'),
    }),
    [computeAreaPct]
  );

  // Current week supporting resources (placed AFTER the agenda, clearly marked non-session)
  const currentWeekResources = useMemo(() => {
    const items: {
      challenge: Challenge;
      objectiveTitle: string;
      weekNumber: number;
      resourceId: string;
      title: string;
      content: string;
      isCompleted: boolean;
    }[] = [];

    for (const ch of challenges) {
      if (ch.status !== 'active' || ch.resources.length === 0) continue;
      const timeline = resolveChallengeBlockTimeline(ch, todayStr);
      const curRes =
        ch.resources.find(r => r.week_number === timeline.currentWeekNumber) || ch.resources[0];
      if (!curRes) continue;
      const obj = visibleObjectives.find(o => o.id === ch.objective_id) || ch.objective;
      items.push({
        challenge: ch,
        objectiveTitle: obj ? resolveObjectiveDisplayTitle(obj, ch) : ch.title,
        weekNumber: curRes.week_number,
        resourceId: curRes.id,
        title: curRes.title,
        content: curRes.content || '',
        isCompleted: curRes.is_completed,
      });
    }
    return items;
  }, [challenges, visibleObjectives, todayStr]);

  const handleRingLegendClick = (slug: AreaSlug) => {
    const hasAreaChallenge = challenges.some(c => c.area === slug);
    if (hasAreaChallenge && onNavigateAreaFilter) {
      onNavigateAreaFilter(slug);
    } else {
      onSelectArea(slug);
    }
  };

  const draftBanner = onboardingDraft && onResumeDraft && (
    <div className="inicio-draft-banner" role="region" aria-label="Objetivo en progreso">
      <div className="inicio-draft-banner__info">
        <strong>Objetivo en curso con Conqui</strong>
        <span>
          {getAreaLabel(onboardingDraft.area, customCategories)}
          {onboardingDraft.topic ? ` · ${onboardingDraft.topic}` : ''}
        </span>
      </div>
      <div className="inicio-draft-banner__actions">
        <button
          type="button"
          className="inicio-draft-banner__resume"
          id="btn-resume-draft"
          onClick={onResumeDraft}
        >
          Retomar
        </button>
        {onDiscardDraft && (
          <button
            type="button"
            className="inicio-draft-banner__discard"
            onClick={onDiscardDraft}
            aria-label="Descartar borrador"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );

  // Undated tasks section (strictly separated from "Hoy")
  const undatedTasksSection = onQuickCreateTask && onOpenTaskCreator && (
    <section className="conquo-tasks-block" id="inicio-undated-tasks-section">
      <div className="conquo-tasks-block__header">
        <div className="conquo-tasks-block__titles">
          <h3 className="conquo-tasks-block__heading">Sin fecha · Tareas puntuales</h3>
          <span className="conquo-tasks-block__sub">
            Pendientes únicos separados de las sesiones de hoy (ej. buscar entrenador, chequeo, equipo)
          </span>
        </div>

        {onOpenTasksTab && tasks.length > 0 && (
          <button
            type="button"
            id="btn-open-tasks-from-inicio"
            className="conquo-tasks-block__link"
            onClick={onOpenTasksTab}
          >
            Ver todas ({activeTasksCount}) →
          </button>
        )}
      </div>

      <TaskQuickAddBar
        idPrefix="inicio"
        onQuickCreate={onQuickCreateTask}
        onOpenFullModal={draftTitle =>
          onOpenTaskCreator({ mode: 'free', initialTitle: draftTitle })
        }
      />

      {dayAgenda.undatedTasks.length > 0 ? (
        <div className="conquo-task-list">
          {dayAgenda.undatedTasks.map(task => (
            <TaskCardItem
              key={task.id}
              task={task}
              objectives={visibleObjectives}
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
          No tenés tareas puntuales sin fecha pendientes.
        </p>
      )}
    </section>
  );

  const rOuter = 44;
  const rMid = 35;
  const rInner = 26;
  const dash = (r: number, pct: number) => {
    const c = 2 * Math.PI * r;
    const filled = Math.max(pct > 0 ? c * (pct / 100) : c * 0.08, 0);
    return `${filled} ${c}`;
  };

  const levelInfo = useMemo(
    () => (gamification ? resolveNextLevelProgress(gamification.xp) : null),
    [gamification]
  );

  const ringsCardSection = (
    <section className="fig-rings-card" id="inicio-rings-card">
      <div className="inicio-gamification-head">
        <h3 className="fig-rings-card__title">Constancia y gamificación</h3>
        {gamification && levelInfo && (
          <span className="inicio-gamification-pill">
            Nv. {levelInfo.currentLevel.level} {levelInfo.currentLevel.name} · {gamification.xp} XP · 🔥{' '}
            {gamification.current_streak}d
          </span>
        )}
      </div>

      <div className="fig-rings-card__content">
        <svg className="fig-rings-svg" viewBox="0 0 116 116" aria-hidden="true">
          <circle cx="58" cy="58" r="50" fill="var(--grey-calm, #F2F2F2)" />
          <circle cx="58" cy="58" r={rOuter} fill="none" stroke="#E5E5E5" strokeWidth="5.8" />
          <circle cx="58" cy="58" r={rMid} fill="none" stroke="#E5E5E5" strokeWidth="5.8" />
          <circle cx="58" cy="58" r={rInner} fill="none" stroke="#E5E5E5" strokeWidth="5.8" />

          <g transform="rotate(-90 58 58)">
            <circle
              className="fig-ring-arc"
              cx="58"
              cy="58"
              r={rOuter}
              fill="none"
              stroke="var(--blue-drive, #3D9AFF)"
              strokeWidth="5.8"
              strokeLinecap="round"
              strokeDasharray={dash(rOuter, areaRingStats.bienestar)}
            />
            <circle
              className="fig-ring-arc"
              cx="58"
              cy="58"
              r={rMid}
              fill="none"
              stroke="var(--orange-pulse, #FFB273)"
              strokeWidth="5.8"
              strokeLinecap="round"
              strokeDasharray={dash(rMid, areaRingStats.relaciones)}
            />
            <circle
              className="fig-ring-arc"
              cx="58"
              cy="58"
              r={rInner}
              fill="none"
              stroke="var(--coral-kick, #FF7973)"
              strokeWidth="5.8"
              strokeLinecap="round"
              strokeDasharray={dash(rInner, areaRingStats.finanzas)}
            />
          </g>
        </svg>

        <div className="fig-rings-legend">
          <button
            type="button"
            className="fig-rings-legend__row fig-rings-legend__row--bienestar"
            onClick={() => handleRingLegendClick('bienestar')}
          >
            <Icon name="heart" size={17} />
            <span>Bienestar</span>
            <strong>{areaRingStats.bienestar}%</strong>
          </button>
          <button
            type="button"
            className="fig-rings-legend__row fig-rings-legend__row--relaciones"
            onClick={() => handleRingLegendClick('relaciones')}
          >
            <Icon name="chat-bubbles" size={17} />
            <span>Relaciones</span>
            <strong>{areaRingStats.relaciones}%</strong>
          </button>
          <button
            type="button"
            className="fig-rings-legend__row fig-rings-legend__row--finanzas"
            onClick={() => handleRingLegendClick('finanzas')}
          >
            <Icon name="coins-stack" size={17} />
            <span>Finanzas</span>
            <strong>{areaRingStats.finanzas}%</strong>
          </button>
          {customCategories.map(cat => (
            <button
              key={cat.id}
              type="button"
              className="fig-rings-legend__row"
              style={{ color: cat.color || '#8D5CF6' }}
              onClick={() => handleRingLegendClick(cat.slug)}
            >
              <Icon name={cat.icon || 'sparkle-star'} size={17} />
              <span>{cat.name}</span>
              <strong>{computeAreaPct(cat.slug)}%</strong>
            </button>
          ))}
        </div>
      </div>
    </section>
  );

  // FIRST-TIME EMPTY STATE
  if (challenges.length === 0 && visibleObjectives.length === 0) {
    return (
      <div className="inicio-tab">
        {draftBanner}

        <section className="hoy-agenda-card hoy-agenda-card--empty" id="inicio-hoy-section">
          <div className="hoy-agenda-card__head">
            <div>
              <span className="hoy-agenda-card__eyebrow">¿QUÉ ME TOCA HOY?</span>
              <h2 className="hoy-agenda-card__title">
                {isToday ? 'Hoy' : selectedShortLabel} · Sin objetivos activos todavía
              </h2>
            </div>
          </div>
          <p className="hoy-empty-copy">
            Creá tu primer objetivo abajo (por ejemplo <strong>«Completar El Cruce 2027»</strong>, un
            fondo financiero o un espacio en tus vínculos) para ver en menos de 10 segundos qué te
            toca hoy, registrarlo en 1 toque y medir tu semana real vs. prevista.
          </p>
        </section>

        <div className="inicio-empty-top-stack">{undatedTasksSection}</div>

        <AreaCategoryCarousel
          areas={allAreas}
          onSelectArea={onSelectArea}
          onOpenCreateCategory={onOpenCreateCategory}
        />

        <ConquoEntityFeedbackModals
          deletedKind={deletedModalOpen ? 'objective' : null}
          onCloseDeleted={() => setDeletedModalOpen(false)}
        />
      </div>
    );
  }

  const pendingTodayCount = dayAgenda.items.filter(i => i.status === 'scheduled').length;
  const completedTodayCount = dayAgenda.items.filter(i => i.status === 'completed').length;

  return (
    <div className="inicio-loaded-tab">
      {draftBanner}

      {/* ====================================================================
          1. HOY — ¿Qué me toca hoy? + ¿Cómo lo registro? (< 10s, sin chat)
          ==================================================================== */}
      <section className="hoy-agenda-card" id="inicio-hoy-section">
        <div className="hoy-agenda-card__head">
          <div>
            <span className="hoy-agenda-card__eyebrow">
              {isToday ? 'HOY · AGENDA DE EJECUCIÓN' : `AGENDA · ${selectedShortLabel.toUpperCase()}`}
            </span>
            <h2 className="hoy-agenda-card__title">
              {isToday ? `¿Qué te toca hoy?` : `Acciones del ${selectedShortLabel}`}
            </h2>
          </div>

          <div className="hoy-agenda-card__head-right">
            {!isToday && onSelectDate && (
              <button
                type="button"
                className="hoy-jump-today-btn"
                id="btn-jump-back-today"
                onClick={handleClearWeekDayFilter}
              >
                Ir a Hoy
              </button>
            )}
            {dayAgenda.items.length > 0 && (
              <span className="hoy-counter-chip">
                {completedTodayCount} hecha{completedTodayCount === 1 ? '' : 's'} ·{' '}
                {pendingTodayCount} pendiente{pendingTodayCount === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>

        {dayAgenda.items.length > 0 ? (
          <div className="hoy-rows-list" id="hoy-agenda-rows">
            {dayAgenda.items.map(item => {
              const statusPres = getOccurrenceStatusPresentation(item.status);

              if (item.kind === 'session') {
                const unit = item.quantityUnit || item.discipline.quantityUnit;
                const qtyBadge =
                  item.status === 'completed'
                    ? item.actualQuantity != null
                      ? `${formatMetricNumber(item.actualQuantity)} ${unit || ''} reales`.trim()
                      : unit
                        ? `${unit} sin registrar`
                        : null
                    : item.plannedQuantity != null
                      ? `${formatMetricNumber(item.plannedQuantity)} ${unit || ''}`.trim()
                      : unit
                        ? `${unit} por definir`
                        : null;

                return (
                  <article
                    key={item.key}
                    className={`hoy-row hoy-row--${statusPres.cssModifier}`}
                    data-status={item.status}
                  >
                    <div
                      className="hoy-row__main"
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenActionExecution?.(item, 'log')}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenActionExecution?.(item, 'log');
                        }
                      }}
                    >
                      <div className="hoy-row__top-tags">
                        <span
                          className={`exec-status-pill exec-status-pill--${statusPres.cssModifier}`}
                        >
                          <span aria-hidden="true">{statusPres.shortSymbol}</span>
                          <span>{statusPres.label}</span>
                        </span>

                        <span className="hoy-row__kind-tag">SESIÓN</span>

                        {item.scheduledTime && (
                          <span className="hoy-row__time">{item.scheduledTime} h</span>
                        )}

                        {qtyBadge && (
                          <span
                            className={`hoy-row__qty ${
                              item.status === 'completed' && item.actualQuantity == null
                                ? 'hoy-row__qty--unregistered'
                                : ''
                            }`}
                          >
                            {qtyBadge}
                          </span>
                        )}
                      </div>

                      <h3 className="hoy-row__title">{item.activity.title}</h3>

                      <div className="hoy-row__lineage">
                        <span
                          className="hoy-row__obj-name"
                          onClick={e => {
                            if (item.objective && onOpenObjectiveDetail) {
                              e.stopPropagation();
                              onOpenObjectiveDetail(item.objective.id);
                            }
                          }}
                        >
                          🎯 {item.objectiveTitle}
                        </span>
                        <span className="hoy-row__sep">·</span>
                        <span
                          className="hoy-row__front-name"
                          onClick={e => {
                            if (onOpenChallengeDetail) {
                              e.stopPropagation();
                              onOpenChallengeDetail(item.challenge.id);
                            }
                          }}
                        >
                          🗓️ {item.frontLabel}
                        </span>
                      </div>

                      {item.isMovedIn && item.originalScheduledDate && (
                        <p className="hoy-row__trace">
                          ↪ Movida desde el {formatShortDayMonth(item.originalScheduledDate)}
                        </p>
                      )}

                      {item.status === 'rescheduled' && item.rescheduledToDate && (
                        <p className="hoy-row__trace">
                          ↪ Movida al {formatShortDayMonth(item.rescheduledToDate)} (fecha original
                          conservada)
                        </p>
                      )}

                      {item.notes && <p className="hoy-row__note">“{item.notes}”</p>}
                    </div>

                    <div className="hoy-row__actions">
                      {item.status === 'scheduled' && (
                        <>
                          <button
                            type="button"
                            className="hoy-action-btn hoy-action-btn--primary"
                            onClick={() => onOpenActionExecution?.(item, 'log')}
                          >
                            Registrar
                          </button>
                          <button
                            type="button"
                            className="hoy-action-btn hoy-action-btn--ghost"
                            onClick={() => onOpenActionExecution?.(item, 'reschedule')}
                          >
                            Reprogramar
                          </button>
                        </>
                      )}

                      {item.status === 'completed' && (
                        <button
                          type="button"
                          className="hoy-action-btn hoy-action-btn--ghost"
                          onClick={() => onOpenActionExecution?.(item, 'log')}
                        >
                          Editar registro
                        </button>
                      )}

                      {(item.status === 'rescheduled' || item.status === 'skipped') && (
                        <button
                          type="button"
                          className="hoy-action-btn hoy-action-btn--ghost"
                          onClick={() =>
                            onOpenActionExecution?.(
                              item,
                              item.status === 'rescheduled' ? 'reschedule' : 'skip'
                            )
                          }
                        >
                          Gestionar
                        </button>
                      )}
                    </div>
                  </article>
                );
              }

              // Dated one-off task row (differentiated from recurring session!)
              const t = item.task;
              const isTaskDone = t.status === 'completed';
              return (
                <article
                  key={item.key}
                  className={`hoy-row hoy-row--task hoy-row--${statusPres.cssModifier}`}
                  data-status={item.status}
                >
                  <div className="hoy-row__main" onClick={() => onEditTask?.(t)}>
                    <div className="hoy-row__top-tags">
                      <span
                        className={`exec-status-pill exec-status-pill--${statusPres.cssModifier}`}
                      >
                        <span aria-hidden="true">{statusPres.shortSymbol}</span>
                        <span>{statusPres.label}</span>
                      </span>
                      <span className="hoy-row__kind-tag hoy-row__kind-tag--task">
                        TAREA PUNTUAL
                      </span>
                      {item.scheduledTime && (
                        <span className="hoy-row__time">{item.scheduledTime} h</span>
                      )}
                    </div>

                    <h3 className="hoy-row__title">{t.title}</h3>

                    <div className="hoy-row__lineage">
                      {item.objectiveTitle || item.frontLabel ? (
                        <>
                          {item.objectiveTitle && (
                            <span className="hoy-row__obj-name">🎯 {item.objectiveTitle}</span>
                          )}
                          {item.frontLabel && (
                            <>
                              {item.objectiveTitle && <span className="hoy-row__sep">·</span>}
                              <span className="hoy-row__front-name">{item.frontLabel}</span>
                            </>
                          )}
                        </>
                      ) : (
                        <span className="conquo-task-card__unlinked-pill">
                          Sin objetivo asociado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="hoy-row__actions">
                    <button
                      type="button"
                      className={`hoy-action-btn ${
                        isTaskDone ? 'hoy-action-btn--ghost' : 'hoy-action-btn--primary'
                      }`}
                      onClick={() => onToggleTask?.(t)}
                    >
                      {isTaskDone ? 'Desmarcar' : 'Marcar hecha'}
                    </button>
                    <button
                      type="button"
                      className="hoy-action-btn hoy-action-btn--ghost"
                      onClick={() => onEditTask?.(t)}
                    >
                      Editar / Fecha
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="hoy-rest-banner" id="inicio-rest-day-banner">
            <span className="hoy-rest-banner__badge">🌿 Día sin sesiones programadas</span>
            <strong>
              {isToday
                ? 'Hoy no toca entrenar ni tenés sesiones programadas.'
                : `El ${selectedShortLabel} no tiene sesiones programadas.`}
            </strong>
            <p>
              Un día de descanso planificado es parte de tu sistema y no cuenta como incumplimiento.
            </p>
          </div>
        )}

        {onOpenTaskCreator && (
          <div className="hoy-agenda-card__footer">
            <button
              type="button"
              className="hoy-add-dated-task-btn"
              onClick={() =>
                onOpenTaskCreator({ mode: 'free', initialDueDate: selectedDate })
              }
            >
              + Agendar tarea puntual para {isToday ? 'hoy' : selectedShortLabel}
            </button>
          </div>
        )}
      </section>

      {/* ====================================================================
          2. ESTA SEMANA + TAREAS PUNTUALES (Unificadas, identificando tareas sin objetivo)
          ==================================================================== */}
      <section className="week-exec-card" id="inicio-semana-section">
        <div className="week-exec-card__head">
          <div>
            <span className="hoy-agenda-card__eyebrow">
              ¿CÓMO VOY ESTA SEMANA? · TAREAS PUNTUALES
            </span>
            <h2 className="hoy-agenda-card__title">
              Esta semana · {formatShortDayMonth(mondayStr)} al {formatShortDayMonth(sundayStr)}
            </h2>
          </div>

          {onOpenTasksTab && tasks.length > 0 && (
            <button
              type="button"
              id="btn-open-tasks-from-inicio"
              className="conquo-tasks-block__link"
              onClick={onOpenTasksTab}
            >
              Ver tareas ({activeTasksCount}) →
            </button>
          )}
        </div>

        {(visibleObjectives.filter(o => o.status === 'active').length > 1 ||
          weeklyReport.unlinkedActiveCount > 0 ||
          weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER) && (
          <div className="week-obj-filter-strip" role="tablist" aria-label="Filtrar semana por objetivo">
            <button
              type="button"
              role="tab"
              aria-selected={weekObjectiveFilter === 'all'}
              className={`week-obj-filter-pill ${weekObjectiveFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setWeekObjectiveFilter('all')}
            >
              Todos
            </button>
            {visibleObjectives
              .filter(o => o.status === 'active')
              .map(obj => {
                const linked = challenges.filter(c => c.objective_id === obj.id);
                const label = resolveObjectiveDisplayTitle(obj, linked[0]);
                return (
                  <button
                    key={obj.id}
                    type="button"
                    role="tab"
                    aria-selected={weekObjectiveFilter === obj.id}
                    className={`week-obj-filter-pill ${
                      weekObjectiveFilter === obj.id ? 'is-active' : ''
                    }`}
                    onClick={() => setWeekObjectiveFilter(obj.id)}
                  >
                    {label}
                  </button>
                );
              })}

            {(weeklyReport.unlinkedActiveCount > 0 ||
              weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER) && (
              <button
                type="button"
                role="tab"
                aria-selected={weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER}
                className={`week-obj-filter-pill week-obj-filter-pill--unlinked ${
                  weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER ? 'is-active' : ''
                }`}
                onClick={() => setWeekObjectiveFilter(UNLINKED_OBJECTIVE_FILTER)}
              >
                Sin objetivo ({weeklyReport.unlinkedActiveCount})
              </button>
            )}
          </div>
        )}

        {/* Compact 7-day consolidated calendar (pressing a day filters the list below by that date) */}
        <div className="week-compact-grid" id="inicio-consolidated-week-strip">
          {weeklyReport.days.map(day => {
            const isSelected = weekDayFilter === day.slot.dateStr;
            const isDayToday = day.slot.dateStr === todayStr;

            return (
              <button
                key={day.slot.dateStr}
                type="button"
                className={`week-compact-day ${isSelected ? 'is-selected' : ''} ${
                  isDayToday ? 'is-today' : ''
                }`}
                onClick={() => handleWeekStripDayClick(day.slot.dateStr)}
                aria-pressed={isSelected}
                title={
                  isSelected
                    ? `Quitar filtro del ${day.slot.fullLabel}`
                    : `Filtrar acciones del ${day.slot.fullLabel}`
                }
              >
                <span className="week-compact-day__name">{day.slot.shortLabel}</span>
                <strong className="week-compact-day__num">{day.slot.number}</strong>

                <div className="week-compact-day__badges">
                  {day.completedCount > 0 && (
                    <span className="wday-mini wday-mini--done" title="Hechas">
                      ✓{day.completedCount}
                    </span>
                  )}
                  {day.scheduledPendingCount > 0 && (
                    <span className="wday-mini wday-mini--sched" title="Programadas">
                      ○{day.scheduledPendingCount}
                    </span>
                  )}
                  {day.rescheduledOutCount > 0 &&
                    day.completedCount === 0 &&
                    day.scheduledPendingCount === 0 && (
                      <span className="wday-mini wday-mini--moved" title="Reprogramada">
                        ↪
                      </span>
                    )}
                  {day.skippedCount > 0 &&
                    day.completedCount === 0 &&
                    day.scheduledPendingCount === 0 && (
                      <span className="wday-mini wday-mini--skip" title="Omitida">
                        —
                      </span>
                    )}
                  {day.isPlannedRestDay &&
                    day.rescheduledOutCount === 0 &&
                    day.skippedCount === 0 && (
                      <span className="wday-mini wday-mini--rest" title="Descanso planificado">
                        Desc.
                      </span>
                    )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Real vs. Planned Metrics per Objective + Day-filtered or Full-week view */}
        {(() => {
          const activeDaySummary = weekDayFilter
            ? weeklyReport.days.find(d => d.slot.dateStr === weekDayFilter) || null
            : null;
          const activeDayItems = activeDaySummary
            ? activeDaySummary.agenda.items.filter(i => i.status !== 'rescheduled')
            : [];

          const filteredObjectiveCards = weeklyReport.byObjective
            .map(summary => {
              if (!activeDaySummary) {
                return {
                  summary,
                  dayItems: [] as typeof activeDayItems,
                  metricsToShow: summary.metrics,
                  tasksToShow: summary.undatedTasks,
                };
              }

              const objDayItems = activeDayItems.filter(item =>
                item.kind === 'session'
                  ? item.challenge.objective_id === summary.objective.id
                  : item.objective?.id === summary.objective.id
              );

              if (objDayItems.length === 0) return null;

              const activeMetricKeys = new Set(
                objDayItems
                  .filter((i): i is AgendaSessionItem => i.kind === 'session')
                  .map(i => i.discipline.metricKey)
              );

              const metricsToShow =
                activeMetricKeys.size > 0
                  ? summary.metrics.filter(m => activeMetricKeys.has(m.metricKey))
                  : [];

              return {
                summary,
                dayItems: objDayItems,
                metricsToShow,
                tasksToShow: [] as ConquoTask[],
              };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

          const unlinkedDatedTasksForDay = activeDaySummary
            ? activeDayItems
                .filter(item => item.kind === 'task' && !item.objective)
                .map(item => (item as Extract<(typeof activeDayItems)[number], { kind: 'task' }>).task)
            : [];

          const unlinkedTasksToRender = activeDaySummary
            ? unlinkedDatedTasksForDay
            : weeklyReport.unlinkedUndatedTasks;

          const showUnlinkedCard = activeDaySummary
            ? unlinkedTasksToRender.length > 0
            : unlinkedTasksToRender.length > 0 || weekObjectiveFilter === UNLINKED_OBJECTIVE_FILTER;

          return (
            <>
              {activeDaySummary && (
                <div className="week-day-filter-bar" id="week-day-filter-bar">
                  <span className="week-day-filter-bar__text">
                    Filtrando por <strong>{activeDaySummary.slot.fullLabel}</strong>
                  </span>
                  <button
                    type="button"
                    id="btn-clear-week-day-filter"
                    className="week-day-filter-bar__clear"
                    onClick={handleClearWeekDayFilter}
                  >
                    Ver toda la semana ✕
                  </button>
                </div>
              )}

              <div className="week-metrics-by-objective" id="inicio-weekly-metrics">
                {filteredObjectiveCards.map(({ summary, dayItems, metricsToShow, tasksToShow }) => (
                  <div key={summary.objective.id} className="week-obj-metric-card">
                    <div className="week-obj-metric-card__top">
                      <div className="week-obj-metric-card__titles">
                        <span className="week-obj-metric-card__badge">
                          OBJETIVO · {summary.areaLabel.toUpperCase()}
                        </span>
                        <h3 className="week-obj-metric-card__name">{summary.objectiveTitle}</h3>
                      </div>

                      <button
                        type="button"
                        className="week-obj-metric-card__open"
                        onClick={() =>
                          onOpenObjectiveDetail
                            ? onOpenObjectiveDetail(summary.objective.id)
                            : onOpenObjectivesTab?.()
                        }
                      >
                        Ver ficha →
                      </button>
                    </div>

                    {metricsToShow.length > 0 && (
                      <div className="week-metric-pills">
                        {metricsToShow.map(m => (
                          <span key={m.metricKey} className="week-metric-pill">
                            {m.formattedSummary}
                          </span>
                        ))}
                      </div>
                    )}

                    {dayItems.length > 0 && (
                      <div className="week-day-filtered-items">
                        {dayItems.map(item => {
                          const statusPres = getOccurrenceStatusPresentation(item.status);
                          if (item.kind === 'session') {
                            const unit = item.quantityUnit || item.discipline.quantityUnit;
                            const qtyText =
                              item.status === 'completed' && item.actualQuantity != null
                                ? `${formatMetricNumber(item.actualQuantity)} ${unit || ''} reales`.trim()
                                : item.plannedQuantity != null
                                  ? `${formatMetricNumber(item.plannedQuantity)} ${unit || ''}`.trim()
                                  : null;

                            return (
                              <div key={item.key} className="week-day-filtered-row">
                                <div className="week-day-filtered-row__info">
                                  <div className="week-day-filtered-row__tags">
                                    <span
                                      className={`exec-status-pill exec-status-pill--${statusPres.cssModifier}`}
                                    >
                                      <span aria-hidden="true">{statusPres.shortSymbol}</span>
                                      <span>{statusPres.label}</span>
                                    </span>
                                    {item.scheduledTime && (
                                      <span className="hoy-row__time">{item.scheduledTime} h</span>
                                    )}
                                    {qtyText && <span className="hoy-row__qty">{qtyText}</span>}
                                  </div>
                                  <strong className="week-day-filtered-row__title">
                                    {item.activity.title}
                                  </strong>
                                </div>

                                <button
                                  type="button"
                                  className="hoy-action-btn hoy-action-btn--primary"
                                  onClick={() => onOpenActionExecution?.(item, 'log')}
                                >
                                  {item.status === 'completed' ? 'Editar' : 'Registrar'}
                                </button>
                              </div>
                            );
                          }

                          return (
                            <TaskCardItem
                              key={item.key}
                              task={item.task}
                              objectives={visibleObjectives}
                              challenges={challenges}
                              customCategories={customCategories}
                              onToggleComplete={t => onToggleTask?.(t)}
                              onEdit={t => onEditTask?.(t)}
                              onPauseOrResume={t => onPauseOrResumeTask?.(t)}
                              onDelete={t => onDeleteTask?.(t)}
                            />
                          );
                        })}
                      </div>
                    )}

                    {tasksToShow.length > 0 && (
                      <div className="week-obj-inline-tasks">
                        <span className="week-obj-inline-tasks__label">
                          Tareas puntuales sin fecha ({tasksToShow.length})
                        </span>
                        <div className="conquo-task-list">
                          {tasksToShow.map(task => (
                            <TaskCardItem
                              key={task.id}
                              task={task}
                              objectives={visibleObjectives}
                              challenges={challenges}
                              customCategories={customCategories}
                              onToggleComplete={t => onToggleTask?.(t)}
                              onEdit={t => onEditTask?.(t)}
                              onPauseOrResume={t => onPauseOrResumeTask?.(t)}
                              onDelete={t => onDeleteTask?.(t)}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {showUnlinkedCard && (
                  <div
                    className="week-obj-metric-card week-obj-metric-card--unlinked"
                    id="inicio-unlinked-tasks-group"
                  >
                    <div className="week-obj-metric-card__top">
                      <div className="week-obj-metric-card__titles">
                        <span className="week-obj-metric-card__badge week-obj-metric-card__badge--unlinked">
                          SIN OBJETIVO ASOCIADO · TAREAS SUELTAS
                        </span>
                        <h3 className="week-obj-metric-card__name">
                          Tareas puntuales sin objetivo ({unlinkedTasksToRender.length})
                        </h3>
                      </div>
                    </div>

                    {unlinkedTasksToRender.length > 0 ? (
                      <div className="conquo-task-list">
                        {unlinkedTasksToRender.map(task => (
                          <TaskCardItem
                            key={task.id}
                            task={task}
                            objectives={visibleObjectives}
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
                      <p className="week-metrics-empty">
                        No tenés tareas sin fecha y sin objetivo asociado pendientes.
                      </p>
                    )}
                  </div>
                )}

                {activeDaySummary &&
                  filteredObjectiveCards.length === 0 &&
                  unlinkedTasksToRender.length === 0 && (
                    <div className="week-day-filter-empty" id="week-day-filter-empty">
                      <span>
                        🌿 El <strong>{activeDaySummary.slot.fullLabel}</strong> no tiene sesiones ni
                        acciones programadas para este filtro.
                      </span>
                      <button
                        type="button"
                        className="week-day-filter-bar__clear"
                        onClick={handleClearWeekDayFilter}
                      >
                        Ver toda la semana
                      </button>
                    </div>
                  )}

                {!activeDaySummary &&
                  filteredObjectiveCards.length === 0 &&
                  !showUnlinkedCard && (
                    <p className="week-metrics-empty">
                      No hay bloques de 4 semanas ni tareas puntuales activas en esta vista.
                    </p>
                  )}
              </div>
            </>
          );
        })()}

        {onQuickCreateTask && onOpenTaskCreator && (
          <div className="week-unified-quick-task" id="inicio-undated-tasks-section">
            <div className="week-unified-quick-task__head">
              <span className="week-unified-quick-task__label">
                {weekObjectiveFilter !== 'all' && weekObjectiveFilter !== UNLINKED_OBJECTIVE_FILTER
                  ? 'Agregar tarea puntual a este objetivo'
                  : 'Agregar tarea puntual sin fecha (sin objetivo o vinculada con + Opciones)'}
              </span>
            </div>
            <TaskQuickAddBar
              idPrefix="inicio"
              placeholder={
                weekObjectiveFilter !== 'all' && weekObjectiveFilter !== UNLINKED_OBJECTIVE_FILTER
                  ? 'Nueva tarea para este objetivo...'
                  : 'Agregar tarea rápida (queda sin objetivo o elegí + Opciones)...'
              }
              onQuickCreate={title => {
                const activeObj =
                  weekObjectiveFilter !== 'all' && weekObjectiveFilter !== UNLINKED_OBJECTIVE_FILTER
                    ? visibleObjectives.find(o => o.id === weekObjectiveFilter)
                    : undefined;
                return onQuickCreateTask(title, activeObj?.id ?? null, activeObj?.area ?? null);
              }}
              onOpenFullModal={draftTitle => {
                const activeObj =
                  weekObjectiveFilter !== 'all' && weekObjectiveFilter !== UNLINKED_OBJECTIVE_FILTER
                    ? visibleObjectives.find(o => o.id === weekObjectiveFilter)
                    : undefined;
                onOpenTaskCreator(
                  activeObj
                    ? {
                        mode: 'objective',
                        objectiveId: activeObj.id,
                        initialArea: activeObj.area,
                        initialTitle: draftTitle,
                      }
                    : { mode: 'free', initialTitle: draftTitle }
                );
              }}
            />
          </div>
        )}
      </section>

      {/* ====================================================================
          3. RECURSOS Y GAMIFICACIÓN (Después de la agenda)
          ==================================================================== */}
      {currentWeekResources.length > 0 && (
        <section className="inicio-resources-card" id="inicio-weekly-resources-card">
          <div className="inicio-resources-card__head">
            <h3>Recursos y consejos de la semana</h3>
            <span>Acompañan tu plan · No cuentan como sesiones realizadas</span>
          </div>
          <div className="inicio-resources-card__list">
            {currentWeekResources.map(res => (
              <div key={res.resourceId} className="inicio-resource-row">
                <div className="inicio-resource-row__top">
                  <span className="inicio-resource-row__tag">
                    Semana {res.weekNumber} · {res.objectiveTitle}
                  </span>
                  {onToggleResourceCompleted && (
                    <button
                      type="button"
                      className={`inicio-resource-row__read-btn ${
                        res.isCompleted ? 'is-read' : ''
                      }`}
                      onClick={() =>
                        onToggleResourceCompleted(
                          res.challenge.id,
                          res.resourceId,
                          !res.isCompleted
                        )
                      }
                    >
                      {res.isCompleted ? 'Leído' : 'Marcar leído'}
                    </button>
                  )}
                </div>
                <strong>{res.title}</strong>
                <p>{res.content}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {ringsCardSection}

      {visibleObjectives.length > 0 && (
        <section className="inicio-objectives-section" id="inicio-objectives-section">
          <div className="inicio-objectives-header">
            <h3 className="inicio-loaded__heading inicio-loaded__heading--flush">
              <strong>Tus objetivos</strong> (Destinos)
            </h3>
            {onOpenObjectivesTab && (
              <button
                type="button"
                id="btn-open-objectives-from-inicio"
                className="inicio-objectives-header__link"
                onClick={onOpenObjectivesTab}
              >
                Ver todos →
              </button>
            )}
          </div>

          <div className="fig-challenges-list">
            {visibleObjectives.map(obj => {
              const linked = challenges.filter(c => c.objective_id === obj.id);
              const objTitle = resolveObjectiveDisplayTitle(obj, linked[0]);
              const isCompleted = obj.status === 'completed';
              const isPaused = obj.status === 'paused';
              const statusMod = isCompleted ? 'completed' : isPaused ? 'paused' : 'active';
              const statusLabel = isCompleted
                ? 'Objetivo completado 🏆'
                : isPaused
                  ? 'Objetivo pausado'
                  : 'Objetivo activo';

              const targetLabel = obj.target_date_tbd
                ? `Fecha por confirmar${obj.target_period_label ? ` (${obj.target_period_label})` : ''}`
                : obj.target_date
                  ? `Meta: ${formatSlashDate(obj.target_date)}`
                  : null;

              return (
                <div
                  key={obj.id}
                  className="fig-challenge-card"
                  onClick={() =>
                    onOpenObjectiveDetail
                      ? onOpenObjectiveDetail(obj.id)
                      : onOpenObjectivesTab?.()
                  }
                >
                  <div className="fig-challenge-card__top">
                    <div className="fig-challenge-card__top-info">
                      <span className="entity-level-badge entity-level-badge--objective">
                        DESTINO · OBJETIVO
                      </span>
                      <h4 className="fig-challenge-card__title">{objTitle}</h4>
                      <p className="fig-challenge-card__sub">
                        {isPaused && obj.pause_start
                          ? `Pausado · ${formatSlashDate(obj.pause_start)}${
                              obj.paused_until ? ` al ${formatSlashDate(obj.paused_until)}` : ''
                            }`
                          : `${getAreaLabel(obj.area, customCategories)}${
                              targetLabel ? ` · ${targetLabel}` : ''
                            } · ${linked.length} ${
                              linked.length === 1 ? 'desafío' : 'desafíos'
                            }`}
                      </p>
                      {obj.statement && (
                        <p className="fig-objective-card__statement">{obj.statement}</p>
                      )}
                    </div>
                  </div>

                  <ConquoStatusActionBar
                    entityNoun="objetivo"
                    statusMod={statusMod}
                    statusLabel={statusLabel}
                    isPausedOrPartial={isPaused}
                    onEdit={() => setEditObjectiveTarget(obj)}
                    onPauseOrResume={() => {
                      if (isPaused) {
                        void onToggleObjectiveStatus?.(obj);
                      } else {
                        setPauseObjectiveTarget(obj);
                      }
                    }}
                    onDelete={() => setDeleteObjectiveTarget(obj)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      <AreaCategoryCarousel
        areas={allAreas}
        onSelectArea={onSelectArea}
        onOpenCreateCategory={onOpenCreateCategory}
      />

      {editObjectiveTarget && (
        <ConquoEditEntitySheet
          entityKind="objective"
          customCategories={customCategories}
          onOpenCreateCategory={onOpenCreateCategory}
          initialValues={{
            title: resolveObjectiveDisplayTitle(
              editObjectiveTarget,
              challenges.find(c => c.objective_id === editObjectiveTarget.id)
            ),
            statement: editObjectiveTarget.statement || '',
            motivation: editObjectiveTarget.motivation || '',
            area: editObjectiveTarget.area,
            topic: editObjectiveTarget.topic || '',
            target_date: editObjectiveTarget.target_date || '',
            target_date_tbd: Boolean(editObjectiveTarget.target_date_tbd),
            target_period_label: editObjectiveTarget.target_period_label || '',
            success_criteria: editObjectiveTarget.success_criteria || '',
            is_measurable: Boolean(editObjectiveTarget.is_measurable),
            metric_name: editObjectiveTarget.metric_name || '',
            metric_unit: editObjectiveTarget.metric_unit || '',
            baseline_value: editObjectiveTarget.baseline_value ?? null,
            target_value: editObjectiveTarget.target_value ?? null,
          }}
          onSaveObjective={async patch => {
            await onUpdateObjective?.(editObjectiveTarget, patch);
            setEditObjectiveTarget(null);
            setEditedModalOpen(true);
          }}
          onClose={() => setEditObjectiveTarget(null)}
        />
      )}

      {pauseObjectiveTarget && (
        <PausePeriodSheet
          targetLabel="tu objetivo"
          initialStart={pauseObjectiveTarget.pause_start}
          initialEnd={pauseObjectiveTarget.paused_until}
          onApply={async period => {
            await onToggleObjectiveStatus?.(pauseObjectiveTarget, period);
          }}
          onClose={() => setPauseObjectiveTarget(null)}
        />
      )}

      {deleteObjectiveTarget && (
        <ConquoDeleteReasonSheet
          entityKind="objective"
          onSelectReasonAndProceed={finalReason => {
            const target = deleteObjectiveTarget;
            setDeleteObjectiveTarget(null);
            setConfirmDeleteObjective({ objective: target, reason: finalReason });
          }}
          onClose={() => setDeleteObjectiveTarget(null)}
        />
      )}

      <ConquoEntityFeedbackModals
        editedKind={editedModalOpen ? 'objective' : null}
        onCloseEdited={() => setEditedModalOpen(false)}
        confirmDelete={
          confirmDeleteObjective
            ? {
                kind: 'objective',
                onConfirm: async () => {
                  const target = confirmDeleteObjective;
                  setConfirmDeleteObjective(null);
                  setDeletedModalOpen(true);
                  await onDeleteObjective?.(target.objective, target.reason);
                },
              }
            : null
        }
        onCancelConfirmDelete={() => setConfirmDeleteObjective(null)}
        deletedKind={deletedModalOpen ? 'objective' : null}
        onCloseDeleted={() => setDeletedModalOpen(false)}
      />
    </div>
  );
}
