import { useState, useMemo, useEffect, useRef } from 'react';
import { buildAllAreas, type Area } from '../../../data/areas';
import { Icon } from '../../../components/Icon';
import {
  ConquoDeleteReasonSheet,
  ConquoEditEntitySheet,
  ConquoEntityFeedbackModals,
  ConquoStatusActionBar,
  PausePeriodSheet,
} from '../../../components/ConquoEntityActions';
import { TaskCardItem, TaskQuickAddBar } from '../../../components/TaskCardItem';
import { useHorizontalCarousel } from '../../../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../../../lib/speech';
import {
  computeAreaWeeklyProgressPct,
  formatDayMonthYear,
  formatShortDayMonth,
  formatSlashDate,
  getAreaIcon,
  getAreaLabel,
  getDiaryNoteDateStr,
  getLocalDateStr,
  getWeekRangeForDate,
  isTaskVisibleInActiveList,
  isTaskVisibleOnInicioDate,
  parseLocalDate,
  resolveObjectiveDisplayTitle,
  type Activity,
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
} from '../../../types/conquo';

interface InicioTabProps {
  objectives?: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks?: ConquoTask[];
  diaryNotes?: DiaryNote[];
  customCategories?: UserCategory[];
  selectedDate: string;
  onboardingDraft?: ObjectiveDraftSession | null;
  onSelectArea: (areaId: AreaSlug) => void;
  onOpenCreateCategory?: () => void;
  onNavigateAreaFilter?: (areaId: AreaSlug) => void;
  onOpenObjectivesTab?: () => void;
  onOpenTasksTab?: () => void;
  onQuickCreateTask?: (title: string) => Promise<void>;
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
  onToggleActivity: (challengeId: string, activityId: string, completed: boolean) => void;
  onSaveActivityNote?: (challengeId: string, activityId: string, note: string) => Promise<void>;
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
          Creá un <strong>nuevo objetivo</strong><br />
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
        <div className="fig-area-carousel-controls">
          <button
            type="button"
            id="btn-area-prev"
            className="fig-area-carousel-nav fig-area-carousel-nav--prev"
            onClick={() => carousel.stepSlide(-1, setActiveIndex)}
            aria-label="Categoría anterior"
          >
            <Icon name="arrow-left" size={18} />
          </button>
          <button
            type="button"
            id="btn-area-next"
            className="fig-area-carousel-nav fig-area-carousel-nav--next"
            onClick={() => carousel.stepSlide(1, setActiveIndex)}
            aria-label="Siguiente categoría"
          >
            <Icon name="arrow-right" size={18} />
          </button>
        </div>

        <div
          ref={carousel.trackRef}
          className="fig-area-carousel"
          id="inicio-area-carousel"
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
  diaryNotes = [],
  customCategories = [],
  selectedDate,
  onboardingDraft,
  onSelectArea,
  onOpenCreateCategory,
  onNavigateAreaFilter,
  onOpenObjectivesTab,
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
  onToggleActivity,
  onSaveActivityNote,
  onCreateFlashNote,
  onOpenDiary,
  onOpenLatestNote,
  onResumeDraft,
  onDiscardDraft,
}: InicioTabProps) {
  const [focusedItem, setFocusedItem] = useState<{
    challenge: Challenge;
    activity: Activity;
    indexInChallenge: number;
  } | null>(null);
  const [reviewDraft, setReviewDraft] = useState<string>('');
  const [savingReview, setSavingReview] = useState<boolean>(false);
  const [justCompletedId, setJustCompletedId] = useState<string | null>(null);

  // Unified Objective Action Overlays (same shared components as DesafiosTab!)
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

  // Inline Instant Flash Note state (Figma node 2198:176642)
  const [flashText, setFlashText] = useState<string>('');
  const [savingFlash, setSavingFlash] = useState<boolean>(false);
  const [dictatingFlash, setDictatingFlash] = useState<boolean>(false);
  const flashRecRef = useRef<SpeechSessionHandle | null>(null);

  const todayStr = getLocalDateStr();
  const isToday = selectedDate === todayStr;
  const isFutureDate = selectedDate > todayStr;
  const selectedDayOfWeek = parseLocalDate(selectedDate).getDay();
  const selectedShortLabel = useMemo(() => formatShortDayMonth(selectedDate), [selectedDate]);
  const { mondayStr, sundayStr } = useMemo(
    () => getWeekRangeForDate(selectedDate),
    [selectedDate]
  );

  useEffect(() => {
    return () => flashRecRef.current?.stop();
  }, []);

  // Sync reviewDraft whenever selectedDate changes while an activity detail is open
  useEffect(() => {
    if (!focusedItem) return;
    const logForSelected = activityLogs.find(
      l => l.activity_id === focusedItem.activity.id && l.log_date === selectedDate
    );
    setReviewDraft(logForSelected?.notes || '');
  }, [selectedDate, focusedItem, activityLogs]);

  const notesForSelectedDay = useMemo(
    () => diaryNotes.filter(n => getDiaryNoteDateStr(n) === selectedDate),
    [diaryNotes, selectedDate]
  );

  // Target note for "Retomá tu última nota": prefer selected day's latest note if browsing calendar, otherwise latest overall note
  const resumeNote = useMemo(() => {
    if (!isToday && notesForSelectedDay.length > 0) {
      return notesForSelectedDay[0];
    }
    return diaryNotes[0] || null;
  }, [isToday, notesForSelectedDay, diaryNotes]);

  const resumeDateLabel = useMemo(() => {
    if (resumeNote) {
      return formatDayMonthYear(resumeNote.note_date || resumeNote.created_at);
    }
    return formatDayMonthYear(selectedDate);
  }, [resumeNote, selectedDate]);

  // Active activities scheduled for the selected day of week
  const dayActivities = useMemo(() => {
    const scheduled = challenges
      .filter(c => c.status === 'active')
      .flatMap(c =>
        c.activities
          .filter(a => a.status === 'active')
          .map((a, idx) => ({ challenge: c, activity: a, indexInChallenge: idx + 1 }))
          .filter(({ activity }) => activity.days_of_week.includes(selectedDayOfWeek))
      );

    return scheduled.map(item => {
      const log = activityLogs.find(
        l => l.activity_id === item.activity.id && l.log_date === selectedDate
      );
      return {
        ...item,
        isDone: !!log?.completed,
        reviewNote: log?.notes || '',
      };
    });
  }, [challenges, activityLogs, selectedDate, selectedDayOfWeek]);

  // Centralized drag + swipe controller for daily activities carousel too
  const dayCarousel = useHorizontalCarousel({
    itemCount: dayActivities.length,
    snapAlign: 'start',
    loop: false,
  });

  const allAreas = useMemo(() => buildAllAreas(customCategories), [customCategories]);

  // Compute concentric rings progress per area for the selected week (combines Habits + Area Tasks)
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

  const visibleInicioTasks = useMemo(
    () => tasks.filter(t => isTaskVisibleOnInicioDate(t, selectedDate, todayStr)),
    [tasks, selectedDate, todayStr]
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

  const handleRingLegendClick = (slug: AreaSlug) => {
    const hasAreaChallenge = challenges.some(c => c.area === slug);
    if (hasAreaChallenge && onNavigateAreaFilter) {
      onNavigateAreaFilter(slug);
    } else {
      onSelectArea(slug);
    }
  };

  const handleToggleFlashMic = () => {
    if (dictatingFlash) {
      flashRecRef.current?.stop();
      setDictatingFlash(false);
      return;
    }
    const session = startSpanishSpeechDictation({
      onTranscript: txt => setFlashText(prev => (prev ? `${prev} ${txt}` : txt)),
      onEnd: () => setDictatingFlash(false),
    });
    if (session) {
      flashRecRef.current = session;
      setDictatingFlash(true);
    }
  };

  const handleFlashSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = flashText.trim();
    if (!cleaned || savingFlash || !onCreateFlashNote) return;
    flashRecRef.current?.stop();
    setDictatingFlash(false);
    setSavingFlash(true);
    await onCreateFlashNote(cleaned);
    setFlashText('');
    setSavingFlash(false);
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

  // Activity Detail & Progress View (Figma Flow 11: flow_11_s2.png & flow_11_s4.png)
  if (focusedItem) {
    const currentLog = activityLogs.find(
      l => l.activity_id === focusedItem.activity.id && l.log_date === selectedDate
    );
    const isCompleted = !!currentLog?.completed;

    return (
      <div className="fig-act-focus-view conquo-step-forward">
        <button
          type="button"
          className="fig-act-focus__back"
          onClick={() => setFocusedItem(null)}
        >
          <Icon name="arrow-left" size={18} />
          <span>Volver a Inicio</span>
        </button>

        <h2 className="fig-serif-section-title">{focusedItem.challenge.title}</h2>
        <div className="fig-short-divider" />

        <div className="fig-lime-pill-brush">
          <svg viewBox="0 0 180 40" fill="none" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M8 10C38 5 144 5 172 10C177 13 176 26 169 34C161 38 122 37 88 37C48 37 16 38 10 32C4 26 3 13 8 10Z"
              fill="#D1FF74"
            />
          </svg>
          <span>ACTIVIDAD</span>
        </div>

        <div className="fig-numbered-act-card">
          <span className="fig-numbered-act-card__num">{focusedItem.indexInChallenge}</span>

          <div className="fig-numbered-act-card__highlight-title">
            <span>{focusedItem.activity.title}</span>
          </div>

          {focusedItem.activity.description && (
            <p className="fig-numbered-act-card__desc">{focusedItem.activity.description}</p>
          )}

          {/* Interactive Progress Track (Figma flow_11_s2 & flow_11_s4) */}
          <div className="fig-act-progress-block">
            <div className="fig-act-progress-top">
              <span className="fig-act-progress-label">
                Progreso · {selectedShortLabel}
              </span>
              {isCompleted && (
                <span
                  className={`fig-act-xp-pill ${
                    justCompletedId === focusedItem.activity.id ? 'fig-act-xp-pill--delayed' : ''
                  }`}
                >
                  +50 XP
                </span>
              )}
            </div>

            <button
              type="button"
              className={`fig-act-slider ${isCompleted ? 'fig-act-slider--done' : ''}`}
              disabled={isFutureDate && !isCompleted}
              onClick={() => {
                if (isFutureDate && !isCompleted) return;
                if (!isCompleted) {
                  setJustCompletedId(focusedItem.activity.id);
                } else {
                  setJustCompletedId(null);
                }
                onToggleActivity(
                  focusedItem.challenge.id,
                  focusedItem.activity.id,
                  isCompleted
                );
              }}
              aria-pressed={isCompleted}
              id="btn-toggle-activity-slider"
            >
              <span className="fig-act-slider__fill" />
              <span className="fig-act-slider__thumb" />
            </button>

            {isFutureDate && !isCompleted && (
              <span className="fig-future-date-hint">
                Podrás marcar esta actividad cuando llegue el {selectedShortLabel}.
              </span>
            )}

            <div className="fig-act-milestones">
              <span className={!isCompleted ? 'active' : ''}>🔥 ARRANQUÉ</span>
              <span>🔥 EN CAMINO</span>
              <span className={isCompleted ? 'done' : ''}>🏆 LO LOGRÉ</span>
            </div>
          </div>

          {/* Mis reseñas (Figma flow_11_s2) */}
          <div className="fig-act-reviews">
            <h4>Mis reseñas</h4>
            <textarea
              placeholder="¿Cómo te resultó esta actividad?"
              value={reviewDraft}
              onChange={e => setReviewDraft(e.target.value)}
              rows={3}
            />
            {onSaveActivityNote && reviewDraft.trim() !== (currentLog?.notes || '') && (
              <button
                type="button"
                className="fig-save-review-btn"
                disabled={savingReview || isFutureDate}
                onClick={async () => {
                  setSavingReview(true);
                  await onSaveActivityNote(
                    focusedItem.challenge.id,
                    focusedItem.activity.id,
                    reviewDraft
                  );
                  setSavingReview(false);
                }}
              >
                {savingReview ? 'Guardando...' : 'Guardar reseña'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const rOuter = 44;
  const rMid = 35;
  const rInner = 26;
  const dash = (r: number, pct: number) => {
    const c = 2 * Math.PI * r;
    const filled = Math.max(pct > 0 ? c * (pct / 100) : c * 0.08, 0);
    return `${filled} ${c}`;
  };

  const ringsCardSection = (
    <section className="fig-rings-card" id="inicio-rings-card">
      <h3 className="fig-rings-card__title">Así vienen tus desafíos hasta hoy</h3>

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

  const tasksSection = onQuickCreateTask && onOpenTaskCreator && (
    <section className="conquo-tasks-block" id="inicio-tasks-section">
      <div className="conquo-tasks-block__header">
        <div className="conquo-tasks-block__titles">
          <h3 className="conquo-tasks-block__heading">Tus tareas</h3>
          <span className="conquo-tasks-block__sub">
            {isToday ? `Hoy (${selectedShortLabel})` : selectedShortLabel} · Sin fecha y de este día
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

      {visibleInicioTasks.length > 0 ? (
        <div className="conquo-task-list">
          {visibleInicioTasks.map(task => (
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
          Sumá una tarea puntual libre o asociála a un objetivo o desafío activo.
        </p>
      )}
    </section>
  );

  // FIRST-TIME EMPTY STATE (Figma home-inicio.png + Tus tareas + selected day diary notes if any)
  if (challenges.length === 0 && visibleObjectives.length === 0) {
    const hasAreaTasks = tasks.some(t => Boolean(t.area) && t.status !== 'paused');
    return (
      <div className="inicio-tab">
        {draftBanner}

        <div className="inicio-empty-top-stack">
          {tasksSection}
          {hasAreaTasks && ringsCardSection}
        </div>

        {notesForSelectedDay.length > 0 && (
          <section className="inicio-day-diary-box inicio-day-diary-box--padded">
            <div className="inicio-day-diary-box__header">
              <span>Tu diario · {selectedShortLabel}</span>
              {onOpenDiary && (
                <button type="button" onClick={onOpenDiary}>
                  Abrir en Mi Diario →
                </button>
              )}
            </div>
            {notesForSelectedDay.map(n => (
              <div
                key={n.id}
                className="inicio-day-diary-item"
                onClick={() => (onOpenLatestNote ? onOpenLatestNote(n.id) : onOpenDiary?.())}
              >
                <strong>{n.title || 'Nota del día'}</strong>
                {n.content && <p>{n.content}</p>}
              </div>
            ))}
          </section>
        )}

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

  return (
    <div className="inicio-loaded-tab">
      {draftBanner}

      {/* 1. Tus actividades del día — Horizontal Card Carousel (Mouse + Touch Drag) */}
      <h2 className="inicio-loaded__heading">
        {isToday ? (
          <>
            <strong>Tus actividades</strong> del día
          </>
        ) : (
          <>
            <strong>Actividades</strong> · {selectedShortLabel}
          </>
        )}
      </h2>

      {dayActivities.length > 0 ? (
        <div
          ref={dayCarousel.trackRef}
          className="fig-day-carousel"
          id="inicio-day-carousel"
          onPointerDown={dayCarousel.dragHandlers.onPointerDown}
          onPointerMove={dayCarousel.dragHandlers.onPointerMove}
          onPointerUp={e => dayCarousel.finishMouseDrag(e)}
          onPointerCancel={e => dayCarousel.finishMouseDrag(e)}
          onClickCapture={dayCarousel.dragHandlers.onClickCapture}
        >
          {dayActivities.map(({ challenge, activity, indexInChallenge, isDone, reviewNote }) => (
            <button
              key={activity.id}
              type="button"
              className={`fig-day-card ${isDone ? 'fig-day-card--done' : ''}`}
              onClick={() => {
                setFocusedItem({ challenge, activity, indexInChallenge });
                setReviewDraft(reviewNote);
              }}
            >
              <div className="fig-day-card__area-brush">
                <svg viewBox="0 0 130 34" fill="none" preserveAspectRatio="none" aria-hidden="true">
                  <path
                    d="M7 8C28 4 104 4 123 8C127 11 126 22 121 28C115 31 86 30 64 30C34 30 12 31 8 26C3 21 3 11 7 8Z"
                    fill="#D1FF74"
                  />
                </svg>
                <span>{getAreaLabel(challenge.area, customCategories)}</span>
              </div>

              <div className="fig-day-card__icon-tile">
                <Icon name="brush-square" size={62} className="fig-brush-tile-bg" />
                <Icon
                  name={getAreaIcon(challenge.area, customCategories)}
                  size={30}
                  className="fig-brush-tile-fg"
                />
                {isDone && <span className="fig-day-card__check">✓</span>}
              </div>

              <p className="fig-day-card__title">{activity.title}</p>
            </button>
          ))}
        </div>
      ) : (
        <div className="fig-day-empty-card">
          <p>Hoy no tenés actividades programadas para este día.</p>
          <span>Probá elegir otro día en el calendario o creá un nuevo objetivo.</span>
        </div>
      )}

      {/* 1b. Tus tareas puntuales (sin fecha + las de este día) */}
      {tasksSection}

      {/* 2. Concentric Rings Card ("Así vienen tus desafíos hasta hoy") */}
      {ringsCardSection}

      {/* 2b. Tus objetivos — Unified Edit / Pause / Delete Mechanism identical to Mis Desafíos */}
      {visibleObjectives.length > 0 && (
        <section className="inicio-objectives-section" id="inicio-objectives-section">
          <div className="inicio-objectives-header">
            <h3 className="inicio-loaded__heading inicio-loaded__heading--flush">
              <strong>Tus objetivos</strong> activos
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

              return (
                <div
                  key={obj.id}
                  className="fig-challenge-card"
                  onClick={() => onOpenObjectivesTab?.()}
                >
                  <div className="fig-challenge-card__top">
                    <div className="fig-challenge-card__top-info">
                      <h4 className="fig-challenge-card__title">{objTitle}</h4>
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

      {/* 3. Dual-Tone Diary + Instant Flash Note Card (Figma 2198:176642 exact match) */}
      <section className="fig-home-diary-flash-card" id="inicio-diary-flash-card">
        <button
          type="button"
          className="fig-home-diary-flash__top"
          onClick={() =>
            onOpenLatestNote ? onOpenLatestNote(resumeNote?.id) : onOpenDiary?.()
          }
        >
          <div className="fig-home-diary-flash__meta">
            <h3 className="fig-home-diary-flash__title">Retomá tu última nota</h3>
            <span className="fig-home-diary-flash__date">
              {resumeNote ? resumeDateLabel : `Sin notas previas · ${resumeDateLabel}`}
            </span>
          </div>

          <span className="fig-home-diary-flash__open-btn" aria-hidden="true">
            <Icon name="arrow-forward" size={18} />
          </span>
        </button>

        <div className="fig-home-diary-flash__bottom">
          <h4 className="fig-home-diary-flash__subtitle">Ingresá una nota instantánea</h4>

          <form className="fig-home-flash-form" onSubmit={handleFlashSubmit}>
            <button
              type="button"
              className={`fig-home-flash-mic ${dictatingFlash ? 'fig-home-flash-mic--active' : ''}`}
              onClick={handleToggleFlashMic}
              aria-label={dictatingFlash ? 'Detener dictado' : 'Dictar nota instantánea'}
            >
              <Icon name="mic" size={18} />
            </button>

            <label htmlFor="input-home-flash-note" className="sr-only">
              Nota Flash
            </label>
            <input
              id="input-home-flash-note"
              type="text"
              className="fig-home-flash-input"
              placeholder={dictatingFlash ? 'Escuchando...' : 'Nota Flash ...'}
              value={flashText}
              disabled={savingFlash}
              onChange={e => setFlashText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                }
              }}
            />

            <button
              type="submit"
              id="btn-home-flash-send"
              className="fig-home-flash-send"
              disabled={!flashText.trim() || savingFlash}
              aria-label="Guardar nota instantánea"
            >
              <Icon name="send" size={18} />
            </button>
          </form>
        </div>
      </section>

      {/* 4. Creá un nuevo objetivo empezando por un área + Interactive Mouse/Touch Carousel */}
      <AreaCategoryCarousel
        areas={allAreas}
        onSelectArea={onSelectArea}
        onOpenCreateCategory={onOpenCreateCategory}
      />

      {/* Shared Objective Edit / Pause / Delete Overlays */}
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
