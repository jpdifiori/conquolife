import { useState, useMemo } from 'react';
import { EmptyObjectiveState } from '../../../components/EmptyObjectiveState';
import { CategoryFilterStrip } from '../../../components/CreateCategorySheet';
import {
  computeChallengeWeeklyStats,
  formatShortDayMonth,
  GAMIFICATION_LEVELS,
  getDiaryNoteDateStr,
  getLocalDateStr,
  getWeekRangeForDate,
  resolveLevelFromXp,
  resolveNextLevelProgress,
  type ActivityLog,
  type AreaSlug,
  type Challenge,
  type ConquoTask,
  type DiaryNote,
  type LevelIconKey,
  type UserCategory,
  type UserGamification,
} from '../../../types/conquo';

interface ProgresoTabProps {
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks?: ConquoTask[];
  diaryNotes?: DiaryNote[];
  customCategories?: UserCategory[];
  selectedDate?: string;
  gamification: UserGamification;
  onStartNewObjective: () => void;
  onOpenCreateCategory?: () => void;
  onOpenDiary?: () => void;
}

/** Exact Figma Flow 20 hand-drawn level illustrations (flow_20_s1, s3, s5, s7) */
function LevelIllustration({ iconKey, compact = false }: { iconKey: LevelIconKey; compact?: boolean }) {
  const cls = compact ? 'fig-level-svg fig-level-svg--sm' : 'fig-level-svg';

  if (iconKey === 'constructor') {
    // 6-block stepped grid with offset lime fill (Figma flow_20_s3.png)
    return (
      <svg className={cls} viewBox="0 0 116 86" fill="none" aria-hidden="true">
        {/* Offset organic lime brush fill */}
        <path
          d="M28 54H48V35H69V16H90L95 68L29 69L28 54Z"
          fill="#D1FF74"
        />
        {/* Hand-inked 3-col stepped grid (1 + 2 + 3 blocks) */}
        <path
          d="M23 50H88M45 31H88M67 13H89M23 50V68M45 31V69M67 13V70M88 13L89 71M22 68C44 67.5 68 67.5 90 68.5"
          stroke="#1A1A1A"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (iconKey === 'arquitecto') {
    // Pitched-roof house with offset lime fill & variable brush roof (Figma flow_20_s5.png)
    return (
      <svg className={cls} viewBox="0 0 116 86" fill="none" aria-hidden="true">
        {/* Offset lime fill leaving subtle white left-roof highlight */}
        <path
          d="M27 40L60 18L87 36L86 70H26L27 40Z"
          fill="#D1FF74"
        />
        {/* Walls & base */}
        <path
          d="M30 37L29 69M84 36L85 69"
          stroke="#1A1A1A"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <path
          d="M28 69C46 68 68 68 85 70"
          stroke="#1A1A1A"
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Pitched roof (expressive thicker right slope) */}
        <path
          d="M29 36L56 14"
          stroke="#1A1A1A"
          strokeWidth="4.6"
          strokeLinecap="round"
        />
        <path
          d="M55 14L85 34"
          stroke="#1A1A1A"
          strokeWidth="7.2"
          strokeLinecap="round"
        />
        {/* Center doorway */}
        <path
          d="M48 69V48L63 47V69"
          stroke="#1A1A1A"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (iconKey === 'maestro') {
    // Hand-drawn 5-point Star with offset lime brush fill (Figma flow_20_s7.png)
    return (
      <svg className={cls} viewBox="0 0 116 86" fill="none" aria-hidden="true">
        <path
          d="M58 17L67 37L88 39L72 53L80 73L58 62L36 72L42 51L29 39L48 36L58 17Z"
          fill="#D1FF74"
        />
        <path
          d="M57 12L66 34L92 35L72 50L82 76L57 61L35 72L43 49L22 36L47 34L57 12Z"
          stroke="#1A1A1A"
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  // Default: Despertar rising sun with teardrop brush rays & white inner crescent (Figma flow_20_s1.png)
  return (
    <svg className={cls} viewBox="0 0 132 84" fill="none" aria-hidden="true">
      {/* 4 hand-painted teardrop sun rays */}
      <path d="M23 42C17 39 10 34 9 31C8 28 12 25 16 28C21 31 25 38 23 42Z" fill="#1A1A1A" />
      <path d="M46 25C42 19 37 11 37 7C37 4 42 3 45 7C48 12 49 21 46 25Z" fill="#1A1A1A" />
      <path d="M81 26C80 21 82 11 86 7C89 4 94 6 93 11C92 16 86 24 81 26Z" fill="#1A1A1A" />
      <path d="M104 45C106 40 114 34 119 33C123 32 125 36 121 40C117 44 108 47 104 45Z" fill="#1A1A1A" />
      {/* Offset lime dome fill leaving top-left white highlight gap & slight bottom bleed */}
      <path
        d="M31 68C34 51 49 40 69 40C84 40 94 49 96 68C79 71 48 71 31 68Z"
        fill="#D1FF74"
      />
      {/* Variable-weight brush sun dome + baseline */}
      <path
        d="M32 63C33 43 47 32 65 32C84 32 97 45 98 65"
        stroke="#1A1A1A"
        strokeWidth="6.4"
        strokeLinecap="round"
      />
      <path
        d="M29 65C50 66 78 65 98 64"
        stroke="#1A1A1A"
        strokeWidth="6.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ProgresoTab({
  challenges,
  activityLogs,
  tasks = [],
  diaryNotes = [],
  customCategories = [],
  selectedDate,
  gamification,
  onStartNewObjective,
  onOpenCreateCategory,
  onOpenDiary,
}: ProgresoTabProps) {
  const [filter, setFilter] = useState<'all' | AreaSlug>('all');
  const [compactCard, setCompactCard] = useState<boolean>(false);
  const [previewLevelIdx, setPreviewLevelIdx] = useState<number | null>(null);

  const activeDateStr = selectedDate || getLocalDateStr();
  const activeShortLabel = useMemo(() => formatShortDayMonth(activeDateStr), [activeDateStr]);
  const { mondayStr, sundayStr } = useMemo(
    () => getWeekRangeForDate(activeDateStr),
    [activeDateStr]
  );

  const dayCompletedLogs = useMemo(
    () => activityLogs.filter(l => l.log_date === activeDateStr && l.completed),
    [activityLogs, activeDateStr]
  );
  const dayCompletedTasks = useMemo(
    () =>
      tasks.filter(
        t => t.status === 'completed' && t.completed_date?.slice(0, 10) === activeDateStr
      ),
    [tasks, activeDateStr]
  );
  const dayDiaryNotes = useMemo(
    () => diaryNotes.filter(n => getDiaryNoteDateStr(n) === activeDateStr),
    [diaryNotes, activeDateStr]
  );

  if (challenges.length === 0 && tasks.length === 0 && dayDiaryNotes.length === 0) {
    return (
      <EmptyObjectiveState
        boldLabel="progresos registrados."
        blackArrowPosition="top-right"
        buttonId="btn-comenzar-progreso"
        onStart={onStartNewObjective}
      />
    );
  }

  const currentLevelDef = resolveLevelFromXp(gamification.xp);
  const nextProgress = resolveNextLevelProgress(gamification.xp);
  const displayedLevel =
    previewLevelIdx !== null ? GAMIFICATION_LEVELS[previewLevelIdx] : currentLevelDef;

  const visibleChallenges =
    filter === 'all' ? challenges : challenges.filter(c => c.area === filter);

  return (
    <div className="progreso-fig-tab">
      {/* Level Card — Expanded (flow_20_s1) or Compact (flow_20_s2) */}
      <div
        className="fig-level-card"
        onClick={() => setCompactCard(prev => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setCompactCard(prev => !prev);
          }
        }}
      >
        {compactCard ? (
          <div className="fig-level-card__compact fig-level-stage">
            <p className="fig-level-card__eyebrow">
              Hoy tu <strong>nivel</strong> es...
            </p>
            <div key={`compact-${displayedLevel.iconKey}`} className="fig-level-card__compact-row">
              <LevelIllustration iconKey={displayedLevel.iconKey} compact />
              <div className="fig-level-card__compact-info">
                <strong>{displayedLevel.name}</strong>
                <span>Tus puntos acumulados · {gamification.xp}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="fig-level-stage">
            <div className="fig-level-card__body">
              <p className="fig-level-card__eyebrow">
                Hoy tu <strong>nivel</strong> es...
              </p>
              <div className="fig-level-card__divider" />

              <div key={`illus-${displayedLevel.iconKey}`} className="fig-level-pop">
                <LevelIllustration iconKey={displayedLevel.iconKey} />
              </div>

              <div key={`badge-${displayedLevel.level}`} className="fig-level-card__badge fig-level-pop">
                <svg viewBox="0 0 180 46" fill="none" preserveAspectRatio="none" aria-hidden="true">
                  <path
                    d="M8 12C36 6 142 5 170 10C176 13 175 28 168 37C160 42 126 40 88 40C48 40 16 41 10 35C4 28 3 15 8 12Z"
                    fill="#D1FF74"
                  />
                </svg>
                <span>{displayedLevel.name}</span>
              </div>

              <p key={`sub-${displayedLevel.level}`} className="fig-level-card__subtitle">
                {displayedLevel.subtitle}
              </p>

              <div className="fig-level-streak-row">
                <span className="fig-streak-pill" id="progreso-streak-pill">
                  🔥 Racha: {gamification.current_streak}{' '}
                  {gamification.current_streak === 1 ? 'día' : 'días'}
                </span>
                {gamification.longest_streak > 1 && (
                  <span className="fig-streak-pill">
                    🏆 Récord: {gamification.longest_streak}d
                  </span>
                )}
              </div>

              {nextProgress.nextLevel && (
                <div className="fig-level-next-wrap" onClick={e => e.stopPropagation()}>
                  <div className="fig-level-next-meta">
                    <span>Próximo: {nextProgress.nextLevel.name}</span>
                    <strong>Faltan {nextProgress.xpToNext} XP</strong>
                  </div>
                  <div className="fig-level-next-track">
                    <div
                      className="fig-level-next-fill"
                      style={{ width: `${nextProgress.progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Level progression dots (Flow 20: Despertar -> Constructor -> Arquitecto -> Maestro) */}
              <div
                className="fig-level-stepper"
                onClick={e => e.stopPropagation()}
                aria-label="Niveles de Conquo"
              >
                {GAMIFICATION_LEVELS.map((lvl, idx) => {
                  const unlocked = gamification.xp >= lvl.minXp;
                  const active = displayedLevel.level === lvl.level;
                  return (
                    <button
                      key={lvl.level}
                      type="button"
                      className={`fig-level-step-dot ${active ? 'active' : ''} ${unlocked ? 'unlocked' : ''}`}
                      onClick={() =>
                        setPreviewLevelIdx(lvl.level === currentLevelDef.level ? null : idx)
                      }
                      title={`${lvl.name} (${lvl.minXp} XP)`}
                    >
                      {lvl.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="fig-level-card__footer">
              <span>Tus puntos acumulados</span>
              <strong>{gamification.xp}</strong>
            </div>
          </div>
        )}
      </div>

      {/* Shared Area Filter Strip + "+" Add Category Pill */}
      <CategoryFilterStrip
        activeFilter={filter}
        onSelectFilter={setFilter}
        customCategories={customCategories}
        onOpenCreateCategory={onOpenCreateCategory}
      />

      {/* Per-Challenge Progress Cards (Figma flow_20_s2.png) */}
      <div className="fig-progress-list">
        {visibleChallenges.map(ch => {
          const { completedUnits, targetUnits, pct, earnedXp } = computeChallengeWeeklyStats({
            challenge: ch,
            activityLogs,
            tasks,
            mondayStr,
            sundayStr,
          });
          const xpTone = pct >= 50 ? 'peach' : 'yellow';

          return (
            <div key={ch.id} className="fig-progress-card">
              <h3 className="fig-progress-card__title">{ch.title}</h3>
              <p className="fig-progress-card__sub">
                Semana · {formatShortDayMonth(mondayStr)} al {formatShortDayMonth(sundayStr)}
              </p>

              <div className="fig-progress-card__track">
                <div className="fig-progress-card__fill" style={{ width: `${pct}%` }} />
              </div>

              <div className="fig-progress-card__bottom">
                <span className="fig-progress-card__label">Acciones realizadas</span>
                <span className="fig-progress-card__ratio">
                  {completedUnits}/{targetUnits}
                </span>
                <span className={`fig-progress-card__xp fig-progress-card__xp--${xpTone}`}>
                  +{earnedXp} XP
                </span>
              </div>
            </div>
          );
        })}

        {(dayCompletedLogs.length > 0 || dayCompletedTasks.length > 0 || dayDiaryNotes.length > 0) && (
          <section className="inicio-day-diary-box">
            <div className="inicio-day-diary-box__header">
              <span>Registros del {activeShortLabel}</span>
              {dayDiaryNotes.length > 0 && onOpenDiary && (
                <button type="button" onClick={onOpenDiary}>
                  Abrir Mi Diario →
                </button>
              )}
            </div>

            {dayCompletedLogs.map(log => {
              const ch = challenges.find(c => c.id === log.challenge_id);
              const act = ch?.activities.find(a => a.id === log.activity_id);
              return (
                <div key={log.id} className="inicio-day-diary-item">
                  <strong>✓ {act?.title || 'Actividad completada'}</strong>
                  {log.notes && <p>&ldquo;{log.notes}&rdquo;</p>}
                </div>
              );
            })}

            {dayCompletedTasks.map(task => (
              <div key={task.id} className="inicio-day-diary-item">
                <strong>⚡ ✓ {task.title}</strong>
              </div>
            ))}

            {dayDiaryNotes.map(n => (
              <div key={n.id} className="inicio-day-diary-item" onClick={onOpenDiary}>
                <strong>📝 {n.title || 'Nota de diario'}</strong>
                {n.content && <p>{n.content}</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
