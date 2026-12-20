import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { TopBar } from '../../components/TopBar';
import { WeekCalendar } from '../../components/WeekCalendar';
import { BottomNav, type TabId } from '../../components/BottomNav';
import { DesktopSidebar } from '../../components/DesktopSidebar';
import { Icon } from '../../components/Icon';
import { ObjectiveCreatorSheet } from '../../components/ObjectiveCreatorSheet';
import { TaskCreatorSheet } from '../../components/TaskCreatorSheet';
import { CreateCategorySheet } from '../../components/CreateCategorySheet';
import { PausePeriodSheet } from '../../components/ConquoEntityActions';
import { Modal } from '../../components/Modal';
import { ToastRegion, type ConquoToastItem } from '../../components/ToastRegion';
import { downloadChallengesIcs } from '../../lib/calendar-ics';
import { ProfileScreen } from './ProfileScreen';
import { InicioTab } from './tabs/InicioTab';
import { DesafiosTab, type DesafiosViewMode } from './tabs/DesafiosTab';
import { ProgresoTab } from './tabs/ProgresoTab';
import { DiarioTab } from './tabs/DiarioTab';
import { ConquiTab } from './tabs/ConquiTab';
import {
  addActivityToChallenge,
  clearUserOnboardingDraft,
  completeChallengeInDb,
  createDiaryNoteInDb,
  createTaskInDb,
  createUserCategoryInDb,
  deleteActivityById,
  deleteChallengeById,
  deleteDiaryNoteById,
  deleteObjectiveById,
  deleteTaskById,
  deleteUserCategoryInDb,
  fetchDashboardBundle,
  saveActivityReviewNote,
  toggleActivityLogForDate,
  toggleTaskCompletedInDb,
  toggleWeeklyResourceCompleted,
  updateActivityFields,
  updateActivityStatus,
  updateChallengeFields,
  updateDiaryNoteFields,
  updateObjectiveFields,
  updateObjectiveSkills,
  updateTaskFields,
} from '../../services/conquo-data';
import {
  getDiaryNoteDateStr,
  getLocalDateStr,
  getWeekRangeForDate,
  resolveLevelFromXp,
  type ActivityLog,
  type AreaLabel,
  type AreaSlug,
  type Challenge,
  type ChallengeEditPatch,
  type ConquoTask,
  type ConquoUser,
  type CreatorLaunchConfig,
  type DiaryNote,
  type LevelDefinition,
  type Objective,
  type ObjectiveDraftSession,
  type ObjectiveEditPatch,
  type ObjectiveSkill,
  type PausePeriodPayload,
  type TaskCreatorLaunchConfig,
  type TaskPriority,
  type UserCategory,
  type UserGamification,
  type UserPreferences,
} from '../../types/conquo';
import './home.css';

interface HomeScreenProps {
  user?: ConquoUser | null;
  userId?: string;
  authId?: string;
  firstName: string;
  lastName?: string;
  email?: string;
  avatarUrl?: string | null;
  preferences?: UserPreferences;
  isDesktop?: boolean;
  isWideDesktop?: boolean;
  onUpdateAvatar?: (url: string) => void;
  onUserUpdated?: (user: ConquoUser) => void;
  onLogout?: () => void;
}

function getInitialTab(): TabId {
  if (typeof window === 'undefined') return 'inicio';
  const param = new URLSearchParams(window.location.search).get('tab') as TabId | null;
  return param || 'inicio';
}

function getInitialProfileOpen(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('profile') === '1';
}

const TAB_ORDER: Record<TabId, number> = {
  inicio: 0,
  desafios: 1,
  conqui: 2,
  progreso: 3,
  diario: 4,
};

export function HomeScreen({
  user,
  userId,
  authId,
  firstName,
  lastName = '',
  email = '',
  avatarUrl,
  preferences,
  isDesktop = false,
  isWideDesktop = false,
  onUpdateAvatar,
  onUserUpdated,
  onLogout,
}: HomeScreenProps) {
  const [activeTab, setActiveTab] = useState<TabId>(getInitialTab);
  const [tabDir, setTabDir] = useState<'forward' | 'backward'>('forward');
  const [selectedDate, setSelectedDate] = useState<string>(getLocalDateStr);
  const lastTodayRef = useRef<string>(getLocalDateStr());

  // Automatically advance `selectedDate` across midnight or when waking the app/PWA the next day
  useEffect(() => {
    const syncTodayRollover = () => {
      const nextToday = getLocalDateStr();
      if (nextToday !== lastTodayRef.current) {
        const previousToday = lastTodayRef.current;
        lastTodayRef.current = nextToday;
        setSelectedDate(prev => (prev === previousToday ? nextToday : prev));
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncTodayRollover();
    };
    window.addEventListener('focus', syncTodayRollover);
    document.addEventListener('visibilitychange', onVisibility);
    const intervalId = window.setInterval(syncTodayRollover, 60_000);

    return () => {
      window.removeEventListener('focus', syncTodayRollover);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(intervalId);
    };
  }, []);
  const [showProfile, setShowProfile] = useState<boolean>(getInitialProfileOpen);
  const [desktopConquiOpen, setDesktopConquiOpen] = useState<boolean>(() => Boolean(isWideDesktop));

  // Unified Objective & Task Creator launchers
  const [creatorLaunch, setCreatorLaunch] = useState<CreatorLaunchConfig | null>(null);
  const [taskCreatorLaunch, setTaskCreatorLaunch] = useState<TaskCreatorLaunchConfig | null>(null);
  const [pauseTaskTarget, setPauseTaskTarget] = useState<ConquoTask | null>(null);
  const [onboardingDraft, setOnboardingDraft] = useState<ObjectiveDraftSession | null>(null);

  // Cross-tab contextual bridges
  const [desafiosAreaFilter, setDesafiosAreaFilter] = useState<'all' | AreaSlug | undefined>(
    undefined
  );
  const [desafiosViewMode, setDesafiosViewMode] = useState<DesafiosViewMode | undefined>(
    undefined
  );
  const [desafiosDetailBack, setDesafiosDetailBack] = useState<(() => void) | null>(null);
  const [diaryTargetNoteId, setDiaryTargetNoteId] = useState<string | null>(null);
  const [conquiInitialPrompt, setConquiInitialPrompt] = useState<string | null>(null);

  // Celebratory Level-Up Modal, Custom Categories (+) & Top-Layer Toasts
  const [levelUpModal, setLevelUpModal] = useState<LevelDefinition | null>(null);
  const [toasts, setToasts] = useState<ConquoToastItem[]>([]);
  const [userCategories, setUserCategories] = useState<UserCategory[]>([]);
  const [showCreateCategorySheet, setShowCreateCategorySheet] = useState<boolean>(false);
  const [createdCategoryModal, setCreatedCategoryModal] = useState<UserCategory | null>(null);

  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [tasks, setTasks] = useState<ConquoTask[]>([]);
  const [diaryNotes, setDiaryNotes] = useState<DiaryNote[]>([]);
  const [gamification, setGamification] = useState<UserGamification>({
    user_id: userId || '',
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_activity_date: null,
  });
  const [loadingData, setLoadingData] = useState<boolean>(!!userId);

  const pushToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts(prev => [...prev.slice(-2), { id, message, actionLabel, onAction }]);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const applyGamificationUpdate = useCallback((nextGam: UserGamification) => {
    setGamification(prev => {
      const prevLvl = resolveLevelFromXp(prev.xp).level;
      const nextDef = resolveLevelFromXp(nextGam.xp);
      if (nextDef.level > prevLvl) {
        setLevelUpModal(nextDef);
      }
      return nextGam;
    });
  }, []);

  // Load real data from schema conquo_obj whenever userId is active
  useEffect(() => {
    if (!userId) {
      setLoadingData(false);
      return;
    }

    let mounted = true;
    setLoadingData(true);
    fetchDashboardBundle(userId).then(bundle => {
      if (!mounted) return;
      setObjectives(bundle.objectives);
      setChallenges(bundle.challenges);
      setActivityLogs(bundle.activityLogs);
      setTasks(bundle.tasks);
      setDiaryNotes(bundle.diaryNotes);
      setUserCategories(bundle.userCategories);
      setGamification(bundle.gamification);
      setOnboardingDraft(bundle.onboardingDraft);
      setLoadingData(false);
    });

    return () => {
      mounted = false;
    };
  }, [userId]);

  // Summarize recent diary notes + pending tasks for Conqui IA context
  const recentDiarySummary = useMemo(() => {
    const parts: string[] = [];
    if (diaryNotes.length > 0) {
      parts.push(
        diaryNotes
          .slice(0, 3)
          .map(
            n =>
              `[${getDiaryNoteDateStr(n)}${n.category ? ` · ${n.category}` : ''}] ${
                n.title || 'Nota'
              }: ${(n.content || '').slice(0, 140)}`
          )
          .join(' | ')
      );
    }
    const pendingTasks = tasks.filter(t => t.status === 'pending').slice(0, 5);
    if (pendingTasks.length > 0) {
      parts.push(
        `Tareas pendientes: ${pendingTasks
          .map(t => `${t.title}${t.due_date ? ` (${t.due_date})` : ' (sin fecha)'}`)
          .join(', ')}`
      );
    }
    return parts.length > 0 ? parts.join(' || ') : undefined;
  }, [diaryNotes, tasks]);

  // Compute contextual lilac markers in WeekCalendar for the visible week based on activeTab
  const markedDates = useMemo(() => {
    const set = new Set<string>();
    const { days } = getWeekRangeForDate(selectedDate);

    for (const slot of days) {
      const dStr = slot.dateStr;
      const hasDiary = diaryNotes.some(n => getDiaryNoteDateStr(n) === dStr);
      const hasLogged = activityLogs.some(l => l.log_date === dStr && l.completed);
      const hasTaskScheduled = tasks.some(
        t => t.status !== 'paused' && t.due_date?.slice(0, 10) === dStr
      );
      const hasTaskCompleted = tasks.some(
        t => t.status === 'completed' && t.completed_date?.slice(0, 10) === dStr
      );
      const hasScheduled = challenges.some(
        c =>
          c.status === 'active' &&
          c.activities.some(a => a.status === 'active' && a.days_of_week.includes(slot.dayOfWeek))
      );

      if (activeTab === 'diario') {
        if (hasDiary) set.add(dStr);
      } else if (activeTab === 'progreso') {
        if (hasLogged || hasTaskCompleted || hasDiary) set.add(dStr);
      } else {
        if (hasScheduled || hasTaskScheduled || hasLogged || hasTaskCompleted || hasDiary) {
          set.add(dStr);
        }
      }
    }
    return set;
  }, [selectedDate, activeTab, challenges, activityLogs, tasks, diaryNotes]);

  const switchTab = useCallback(
    (tab: TabId) => {
      if (tab !== 'desafios') {
        setDesafiosDetailBack(null);
      }
      if (tab !== 'conqui' && activeTab !== 'conqui') {
        setTabDir(TAB_ORDER[tab] >= TAB_ORDER[activeTab] ? 'forward' : 'backward');
      }
      setActiveTab(tab);
    },
    [activeTab]
  );

  const handleDetailBackChange = useCallback((cb: (() => void) | null) => {
    setDesafiosDetailBack(() => cb);
  }, []);

  const handleClearDesafiosAreaFilter = useCallback(() => {
    setDesafiosAreaFilter(undefined);
  }, []);

  const handleClearDesafiosViewMode = useCallback(() => {
    setDesafiosViewMode(undefined);
  }, []);

  const handleTabChange = useCallback(
    (tab: TabId) => {
      setShowProfile(false);
      switchTab(tab);
    },
    [switchTab]
  );

  const handleChallengeCreated = useCallback(
    (created: Challenge) => {
      setChallenges(prev => [created, ...prev]);
      if (created.objective) {
        setObjectives(prev => [
          created.objective!,
          ...prev.filter(o => o.id !== created.objective!.id),
        ]);
      }
      setOnboardingDraft(null);
      setGamification(prev => {
        const prevLvl = resolveLevelFromXp(prev.xp).level;
        const nextXp = prev.xp + 100;
        const nextDef = resolveLevelFromXp(nextXp);
        if (nextDef.level > prevLvl) {
          setLevelUpModal(nextDef);
        }
        return { ...prev, xp: nextXp, level: nextDef.level };
      });
      setCreatorLaunch(null);
      setTabDir('forward');
      setActiveTab('desafios');
      pushToast(`¡Desafío "${created.title}" creado! (+100 XP) 🚀`);
    },
    [pushToast]
  );

  const handleToggleActivity = useCallback(
    async (challengeId: string, activityId: string, currentlyCompleted: boolean) => {
      if (!userId) return;
      const todayStr = getLocalDateStr();
      if (selectedDate > todayStr && !currentlyCompleted) {
        pushToast('Las actividades futuras se habilitan cuando llegue ese día.');
        return;
      }

      // Optimistic UI update
      if (currentlyCompleted) {
        setActivityLogs(prev =>
          prev.filter(l => !(l.activity_id === activityId && l.log_date === selectedDate))
        );
      } else {
        setActivityLogs(prev => [
          ...prev,
          {
            id: `temp-${Date.now()}`,
            user_id: userId,
            challenge_id: challengeId,
            activity_id: activityId,
            log_date: selectedDate,
            completed: true,
            notes: null,
            completed_at: new Date().toISOString(),
          },
        ]);
      }

      const { log, gamification: updatedGam } = await toggleActivityLogForDate({
        userId,
        challengeId,
        activityId,
        logDate: selectedDate,
        currentlyCompleted,
      });

      applyGamificationUpdate(updatedGam);
      if (log) {
        setActivityLogs(prev =>
          prev.map(l =>
            l.activity_id === activityId && l.log_date === selectedDate ? log : l
          )
        );
      }
    },
    [userId, selectedDate, applyGamificationUpdate, pushToast]
  );

  /* ---- Unified Objective & Challenge Lifecycle Handlers ---- */

  const handleUpdateObjective = useCallback(
    async (obj: Objective, patch: ObjectiveEditPatch) => {
      const updatedObj: Objective = {
        ...obj,
        title: patch.title,
        area: patch.area,
        topic: patch.topic,
        statement: patch.statement,
        motivation: patch.motivation || null,
      };
      setObjectives(prev => {
        const exists = prev.some(o => o.id === obj.id);
        return exists ? prev.map(o => (o.id === obj.id ? updatedObj : o)) : [updatedObj, ...prev];
      });
      setChallenges(prev =>
        prev.map(c =>
          c.objective_id === obj.id
            ? {
                ...c,
                area: patch.area,
                objective: updatedObj,
              }
            : c
        )
      );
      setTasks(prev =>
        prev.map(t => (t.objective_id === obj.id ? { ...t, area: patch.area } : t))
      );

      await updateObjectiveFields(
        obj.id,
        {
          title: patch.title,
          area: patch.area,
          topic: patch.topic,
          statement: patch.statement,
          motivation: patch.motivation || null,
        },
        { syncChallenges: true }
      );
    },
    []
  );

  const handleUpdateObjectiveSkills = useCallback(
    async (obj: Objective, nextSkills: ObjectiveSkill[]) => {
      const updatedObj: Objective = {
        ...obj,
        skills_to_learn: nextSkills,
      };
      setObjectives(prev => {
        const exists = prev.some(o => o.id === obj.id);
        return exists ? prev.map(o => (o.id === obj.id ? updatedObj : o)) : [updatedObj, ...prev];
      });
      setChallenges(prev =>
        prev.map(c =>
          c.objective_id === obj.id
            ? {
                ...c,
                objective: updatedObj,
              }
            : c
        )
      );
      if (userId) {
        await updateObjectiveSkills(obj.id, userId, nextSkills);
      }
    },
    [userId]
  );

  const handleToggleObjectiveStatus = useCallback(
    async (obj: Objective, pausePeriod?: PausePeriodPayload) => {
      const nextStatus: 'active' | 'paused' = pausePeriod
        ? 'paused'
        : obj.status === 'paused'
          ? 'active'
          : 'paused';
      const nextPauseStart = nextStatus === 'paused' ? pausePeriod?.pause_start ?? null : null;
      const nextPausedUntil = nextStatus === 'paused' ? pausePeriod?.paused_until ?? null : null;

      const updatedObj: Objective = {
        ...obj,
        status: nextStatus,
        pause_start: nextPauseStart,
        paused_until: nextPausedUntil,
      };

      setObjectives(prev => {
        const exists = prev.some(o => o.id === obj.id);
        return exists ? prev.map(o => (o.id === obj.id ? updatedObj : o)) : [updatedObj, ...prev];
      });

      setChallenges(prev =>
        prev.map(c =>
          c.objective_id === obj.id
            ? {
                ...c,
                status: nextStatus,
                pause_start: nextPauseStart,
                paused_until: nextPausedUntil,
                objective: updatedObj,
              }
            : c
        )
      );
      setTasks(prev =>
        prev.map(t => {
          if (t.objective_id !== obj.id || t.status === 'completed') return t;
          return {
            ...t,
            status: nextStatus === 'paused' ? 'paused' : 'pending',
            pause_start: nextPauseStart,
            paused_until: nextPausedUntil,
          };
        })
      );

      await updateObjectiveFields(
        obj.id,
        {
          status: nextStatus,
          pause_start: nextPauseStart,
          paused_until: nextPausedUntil,
        },
        { syncChallenges: true }
      );
    },
    []
  );

  const handleDeleteObjective = useCallback(async (obj: Objective, reason?: string) => {
    setObjectives(prev => prev.filter(o => o.id !== obj.id));
    setChallenges(prev => prev.filter(c => c.objective_id !== obj.id));
    setTasks(prev => prev.filter(t => t.objective_id !== obj.id));
    await deleteObjectiveById(obj.id, reason);
  }, []);

  const handleOpenCreateCategory = useCallback(() => {
    setShowCreateCategorySheet(true);
  }, []);

  const handleCreateCategory = useCallback(
    async (params: {
      name: string;
      description?: string;
      icon?: string;
      color?: string;
      subtopicTitles?: string[];
    }): Promise<{ category: UserCategory | null; error?: string }> => {
      if (!userId) {
        return { category: null, error: 'Iniciá sesión para crear categorías.' };
      }
      const res = await createUserCategoryInDb(userId, params);
      if (res.category) {
        setUserCategories(prev => {
          const exists = prev.some(c => c.slug === res.category!.slug);
          return exists
            ? prev.map(c => (c.slug === res.category!.slug ? res.category! : c))
            : [...prev, res.category!];
        });
        setCreatedCategoryModal(res.category);
      }
      return res;
    },
    [userId]
  );

  const handleDeleteCategory = useCallback(
    async (categoryId: string) => {
      const removed = userCategories.find(c => c.id === categoryId);
      setUserCategories(prev => prev.filter(c => c.id !== categoryId));
      await deleteUserCategoryInDb(categoryId);
      if (removed) {
        pushToast(`Categoría "${removed.name}" eliminada.`);
      }
    },
    [userCategories, pushToast]
  );

  const handleUpdateChallenge = useCallback(
    async (ch: Challenge, patch: ChallengeEditPatch) => {
      const nextObjective: Objective = ch.objective
        ? {
            ...ch.objective,
            title: ch.objective.title || patch.title,
            area: patch.area,
            topic: patch.topic,
            statement: patch.statement,
            motivation: patch.motivation || null,
          }
        : {
            id: ch.objective_id,
            user_id: ch.user_id,
            title: patch.title,
            area: patch.area,
            topic: patch.topic,
            statement: patch.statement,
            motivation: patch.motivation || null,
            status: ch.status === 'completed' ? 'completed' : 'active',
            created_at: ch.created_at,
          };

      setChallenges(prev =>
        prev.map(c =>
          c.id === ch.id
            ? {
                ...c,
                title: patch.title,
                area: patch.area,
                duration_weeks: patch.duration_weeks,
                objective: nextObjective,
              }
            : c
        )
      );

      if (ch.objective_id) {
        setObjectives(prev =>
          prev.map(o => (o.id === ch.objective_id ? { ...o, ...nextObjective } : o))
        );
      }
      setTasks(prev =>
        prev.map(t => (t.challenge_id === ch.id ? { ...t, area: patch.area } : t))
      );

      await updateChallengeFields(
        ch.id,
        {
          title: patch.title,
          area: patch.area,
          duration_weeks: patch.duration_weeks,
        },
        ch.objective_id
          ? {
              objectiveId: ch.objective_id,
              area: patch.area,
              topic: patch.topic,
              statement: patch.statement,
              motivation: patch.motivation || null,
            }
          : undefined
      );
    },
    []
  );

  const handleToggleChallengeStatus = useCallback(
    async (
      ch: Challenge,
      pausePeriod?: { pause_start: string; paused_until: string | null }
    ) => {
      const nextStatus = pausePeriod
        ? 'paused'
        : ch.status === 'paused'
          ? 'active'
          : 'paused';
      const nextPauseStart = nextStatus === 'paused' ? pausePeriod?.pause_start ?? null : null;
      const nextPausedUntil = nextStatus === 'paused' ? pausePeriod?.paused_until ?? null : null;

      setChallenges(prev =>
        prev.map(c =>
          c.id === ch.id
            ? {
                ...c,
                status: nextStatus,
                pause_start: nextPauseStart,
                paused_until: nextPausedUntil,
                objective: c.objective
                  ? {
                      ...c.objective,
                      status: nextStatus,
                      pause_start: nextPauseStart,
                      paused_until: nextPausedUntil,
                    }
                  : c.objective,
              }
            : c
        )
      );

      if (ch.objective_id) {
        setObjectives(prev =>
          prev.map(o =>
            o.id === ch.objective_id
              ? {
                  ...o,
                  status: nextStatus,
                  pause_start: nextPauseStart,
                  paused_until: nextPausedUntil,
                }
              : o
          )
        );
      }
      setTasks(prev =>
        prev.map(t => {
          if (t.challenge_id !== ch.id || t.status === 'completed') return t;
          return {
            ...t,
            status: nextStatus === 'paused' ? 'paused' : 'pending',
            pause_start: nextPauseStart,
            paused_until: nextPausedUntil,
          };
        })
      );

      await updateChallengeFields(
        ch.id,
        {
          status: nextStatus,
          pause_start: nextPauseStart,
          paused_until: nextPausedUntil,
        },
        ch.objective_id
          ? {
              objectiveId: ch.objective_id,
              status: nextStatus,
              pause_start: nextPauseStart,
              paused_until: nextPausedUntil,
            }
          : undefined
      );
    },
    []
  );

  const handleCompleteChallenge = useCallback(
    async (ch: Challenge) => {
      if (!userId) return;
      const { ok, completedAt, gamification: updatedGam } = await completeChallengeInDb(
        userId,
        ch.id
      );
      if (ok) {
        setChallenges(prev =>
          prev.map(c =>
            c.id === ch.id ? { ...c, status: 'completed', completed_at: completedAt } : c
          )
        );
        if (updatedGam) applyGamificationUpdate(updatedGam);
      }
    },
    [userId, applyGamificationUpdate]
  );

  const handleEvolveChallenge = useCallback(
    (ch: Challenge) => {
      const parentObj = objectives.find(o => o.id === ch.objective_id) || ch.objective;
      setCreatorLaunch({
        intent: 'challenge',
        existingObjective: parentObj,
        area: ch.area,
        initialTopic: parentObj?.topic,
        initialStatement: `Quiero evolucionar mi desafío "${ch.title}" hacia un siguiente nivel sostenible.`,
      });
    },
    [objectives]
  );

  const handleExportCalendar = useCallback(() => {
    const ok = downloadChallengesIcs(challenges, tasks);
    if (ok) {
      pushToast('Calendario descargado (.ics) · Importalo en Google o Apple Calendar');
    } else {
      pushToast('Todavía no tenés actividades ni tareas con fecha para exportar.');
    }
  }, [challenges, tasks, pushToast]);

  const handleDeleteChallenge = useCallback(
    async (ch: Challenge, reason?: string) => {
      setChallenges(prev => {
        const remaining = prev.filter(c => c.id !== ch.id);
        if (ch.objective_id && !remaining.some(c => c.objective_id === ch.objective_id)) {
          setObjectives(objs => objs.filter(o => o.id !== ch.objective_id));
          setTasks(ts => ts.filter(t => t.challenge_id !== ch.id && t.objective_id !== ch.objective_id));
        } else {
          setTasks(ts => ts.filter(t => t.challenge_id !== ch.id));
        }
        return remaining;
      });
      await deleteChallengeById(ch.id, ch.objective_id, reason);
    },
    []
  );

  /* ---- Tareas Puntuales Handlers (Standalone + Linked to Objective/Challenge) ---- */

  const handleQuickCreateTask = useCallback(
    async (title: string) => {
      if (!userId) return;
      const created = await createTaskInDb(userId, { title, priority: 'medium' });
      if (created) {
        setTasks(prev => [created, ...prev]);
        pushToast('Tarea creada ⚡');
      }
    },
    [userId, pushToast]
  );

  const handleSaveTaskFromCreator = useCallback(
    async (payload: {
      editingTaskId?: string;
      title: string;
      description: string | null;
      objective_id: string | null;
      challenge_id: string | null;
      area: AreaSlug | null;
      due_date: string | null;
      scheduled_time: string | null;
      priority: TaskPriority;
    }) => {
      if (!userId) return;

      if (payload.editingTaskId) {
        const updated = await updateTaskFields(payload.editingTaskId, {
          title: payload.title,
          description: payload.description,
          objective_id: payload.objective_id,
          challenge_id: payload.challenge_id,
          area: payload.area,
          due_date: payload.due_date,
          scheduled_time: payload.scheduled_time,
          priority: payload.priority,
        });
        if (updated) {
          setTasks(prev => prev.map(t => (t.id === updated.id ? updated : t)));
          pushToast('Tarea actualizada.');
        }
        return;
      }

      const linkedCh = payload.challenge_id
        ? challenges.find(c => c.id === payload.challenge_id)
        : undefined;
      const linkedObj = payload.objective_id
        ? objectives.find(o => o.id === payload.objective_id)
        : undefined;
      const inheritPaused = linkedCh?.status === 'paused' || linkedObj?.status === 'paused';

      const created = await createTaskInDb(userId, {
        title: payload.title,
        description: payload.description,
        objective_id: payload.objective_id,
        challenge_id: payload.challenge_id,
        area: payload.area,
        due_date: payload.due_date,
        scheduled_time: payload.scheduled_time,
        priority: payload.priority,
        status: inheritPaused ? 'paused' : 'pending',
        pause_start: inheritPaused ? linkedCh?.pause_start ?? linkedObj?.pause_start ?? null : null,
        paused_until: inheritPaused
          ? linkedCh?.paused_until ?? linkedObj?.paused_until ?? null
          : null,
      });
      if (created) {
        setTasks(prev => [created, ...prev]);
        pushToast('Tarea guardada 🚀');
      }
    },
    [userId, challenges, objectives, pushToast]
  );

  const handleToggleTask = useCallback(
    async (task: ConquoTask) => {
      if (!userId || task.status === 'paused') return;
      const currentlyCompleted = task.status === 'completed';
      const compDate = getLocalDateStr();

      setTasks(prev =>
        prev.map(t =>
          t.id === task.id
            ? {
                ...t,
                status: currentlyCompleted ? 'pending' : 'completed',
                completed_date: currentlyCompleted ? null : compDate,
                completed_at: currentlyCompleted ? null : new Date().toISOString(),
              }
            : t
        )
      );

      const { task: saved, gamification: updatedGam } = await toggleTaskCompletedInDb({
        userId,
        taskId: task.id,
        currentlyCompleted,
        completionDate: compDate,
      });
      applyGamificationUpdate(updatedGam);
      if (saved) {
        setTasks(prev => prev.map(t => (t.id === task.id ? saved : t)));
      }
      if (!currentlyCompleted) {
        pushToast('¡Tarea completada! Sumaste +25 XP ⚡');
      }
    },
    [userId, applyGamificationUpdate, pushToast]
  );

  const handlePauseOrResumeTask = useCallback(
    async (task: ConquoTask, pausePeriod?: PausePeriodPayload) => {
      const nextPaused = pausePeriod ? true : task.status !== 'paused';
      if (nextPaused && !pausePeriod) {
        setPauseTaskTarget(task);
        return;
      }

      const nextStatus = nextPaused ? 'paused' : 'pending';
      const nextStart = nextPaused ? pausePeriod?.pause_start ?? null : null;
      const nextUntil = nextPaused ? pausePeriod?.paused_until ?? null : null;

      setTasks(prev =>
        prev.map(t =>
          t.id === task.id
            ? { ...t, status: nextStatus, pause_start: nextStart, paused_until: nextUntil }
            : t
        )
      );
      await updateTaskFields(task.id, {
        status: nextStatus,
        pause_start: nextStart,
        paused_until: nextUntil,
      });
    },
    []
  );

  const handleDeleteTask = useCallback(
    async (task: ConquoTask) => {
      setTasks(prev => prev.filter(t => t.id !== task.id));
      await deleteTaskById(task.id);
      if (userId) {
        pushToast('Tarea eliminada.', 'Deshacer', () => {
          void createTaskInDb(userId, {
            title: task.title,
            description: task.description,
            objective_id: task.objective_id,
            challenge_id: task.challenge_id,
            area: task.area,
            due_date: task.due_date,
            scheduled_time: task.scheduled_time,
            priority: task.priority,
            status: task.status === 'paused' ? 'paused' : 'pending',
            pause_start: task.pause_start,
            paused_until: task.paused_until,
          }).then(restored => {
            if (restored) setTasks(prev => [restored, ...prev]);
          });
        });
      }
    },
    [userId, pushToast]
  );

  const handleToggleResourceCompleted = useCallback(
    async (challengeId: string, resourceId: string, nextCompleted: boolean) => {
      if (!userId) return;
      setChallenges(prev =>
        prev.map(c =>
          c.id === challengeId
            ? {
                ...c,
                resources: c.resources.map(r =>
                  r.id === resourceId ? { ...r, is_completed: nextCompleted } : r
                ),
              }
            : c
        )
      );
      const { gamification: updatedGam } = await toggleWeeklyResourceCompleted(
        userId,
        resourceId,
        nextCompleted
      );
      if (updatedGam) applyGamificationUpdate(updatedGam);
    },
    [userId, applyGamificationUpdate]
  );

  const handleAddActivity = useCallback(
    async (
      challengeId: string,
      title: string,
      days: number[],
      extras?: { description?: string | null; scheduled_time?: string | null }
    ) => {
      if (!userId) return;
      const created = await addActivityToChallenge(userId, challengeId, {
        title,
        days_of_week: days,
        description: extras?.description,
        scheduled_time: extras?.scheduled_time,
      });
      if (created) {
        setChallenges(prev =>
          prev.map(c =>
            c.id === challengeId ? { ...c, activities: [...c.activities, created] } : c
          )
        );
      }
    },
    [userId]
  );

  const handleToggleActivityStatus = useCallback(
    async (
      challengeId: string,
      activityId: string,
      nextStatus: 'active' | 'paused',
      pausePeriod?: { pause_start: string; paused_until: string | null }
    ) => {
      const nextPauseStart = nextStatus === 'paused' ? pausePeriod?.pause_start ?? null : null;
      const nextPausedUntil = nextStatus === 'paused' ? pausePeriod?.paused_until ?? null : null;
      setChallenges(prev =>
        prev.map(c =>
          c.id === challengeId
            ? {
                ...c,
                activities: c.activities.map(a =>
                  a.id === activityId
                    ? {
                        ...a,
                        status: nextStatus,
                        pause_start: nextPauseStart,
                        paused_until: nextPausedUntil,
                      }
                    : a
                ),
              }
            : c
        )
      );
      await updateActivityStatus(activityId, nextStatus, {
        pause_start: nextPauseStart,
        paused_until: nextPausedUntil,
      });
    },
    []
  );

  const handleEditActivity = useCallback(
    async (
      challengeId: string,
      activityId: string,
      updates: {
        title: string;
        days_of_week: number[];
        description?: string | null;
        scheduled_time?: string | null;
      }
    ) => {
      setChallenges(prev =>
        prev.map(c =>
          c.id === challengeId
            ? {
                ...c,
                activities: c.activities.map(a =>
                  a.id === activityId
                    ? { ...a, ...updates, target_per_week: updates.days_of_week.length }
                    : a
                ),
              }
            : c
        )
      );
      await updateActivityFields(activityId, updates);
    },
    []
  );

  const handleDeleteActivity = useCallback(
    async (challengeId: string, activityId: string) => {
      const targetChallenge = challenges.find(c => c.id === challengeId);
      const removedAct = targetChallenge?.activities.find(a => a.id === activityId);

      setChallenges(prev =>
        prev.map(c =>
          c.id === challengeId
            ? { ...c, activities: c.activities.filter(a => a.id !== activityId) }
            : c
        )
      );
      await deleteActivityById(activityId);

      if (removedAct && userId) {
        pushToast('Actividad eliminada.', 'Deshacer', () => {
          void addActivityToChallenge(userId, challengeId, {
            title: removedAct.title,
            days_of_week: removedAct.days_of_week,
            description: removedAct.description,
            scheduled_time: removedAct.scheduled_time,
            sortOrder: removedAct.sort_order,
          }).then(restored => {
            if (!restored) return;
            setChallenges(prev =>
              prev.map(c =>
                c.id === challengeId ? { ...c, activities: [...c.activities, restored] } : c
              )
            );
          });
        });
      }
    },
    [challenges, userId, pushToast]
  );

  const handleSaveActivityNote = useCallback(
    async (challengeId: string, activityId: string, note: string) => {
      if (!userId) return;
      const saved = await saveActivityReviewNote({
        userId,
        challengeId,
        activityId,
        logDate: selectedDate,
        notes: note,
      });
      if (saved) {
        setActivityLogs(prev => {
          const exists = prev.some(
            l => l.activity_id === activityId && l.log_date === selectedDate
          );
          return exists
            ? prev.map(l =>
                l.activity_id === activityId && l.log_date === selectedDate ? saved : l
              )
            : [...prev, saved];
        });
        pushToast('Reseña guardada en tu actividad.');
      }
    },
    [userId, selectedDate, pushToast]
  );

  const handleCreateDiaryNote = useCallback(
    async (params: {
      note_type: 'guided' | 'flash';
      category: AreaLabel | null;
      title?: string;
      content?: string;
      answers?: Record<string, string>;
      intensity?: 'baja' | 'media' | 'alta' | null;
      note_date?: string;
    }) => {
      if (!userId) return;
      const { note, gamification: updatedGam } = await createDiaryNoteInDb(userId, {
        ...params,
        note_date: params.note_date || selectedDate,
      });
      if (note) {
        setDiaryNotes(prev => [note, ...prev]);
      }
      if (updatedGam) {
        applyGamificationUpdate(updatedGam);
      }
    },
    [userId, selectedDate, applyGamificationUpdate]
  );

  const handleCreateFlashFromInicio = useCallback(
    async (content: string) => {
      await handleCreateDiaryNote({
        note_type: 'flash',
        category: null,
        title: 'Nota instantánea',
        content,
        note_date: selectedDate,
      });
      pushToast('Nota Flash guardada (+30 XP) ⚡', 'Ver en Mi Diario', () => {
        switchTab('diario');
      });
    },
    [handleCreateDiaryNote, selectedDate, pushToast, switchTab]
  );

  const handleOpenLatestNoteFromInicio = useCallback(
    (noteId?: string) => {
      if (noteId) {
        setDiaryTargetNoteId(noteId);
      }
      switchTab('diario');
    },
    [switchTab]
  );

  const handleUpdateDiaryNote = useCallback(
    async (
      noteId: string,
      updates: {
        category?: AreaLabel | null;
        is_favorite?: boolean;
        title?: string;
        content?: string;
        answers?: Record<string, string>;
      }
    ) => {
      setDiaryNotes(prev =>
        prev.map(n => (n.id === noteId ? { ...n, ...updates } : n))
      );
      await updateDiaryNoteFields(noteId, updates);
    },
    []
  );

  const handleDeleteDiaryNote = useCallback(
    async (noteId: string) => {
      const removed = diaryNotes.find(n => n.id === noteId);
      setDiaryNotes(prev => prev.filter(n => n.id !== noteId));
      await deleteDiaryNoteById(noteId);
      if (removed && userId) {
        pushToast('Nota eliminada.', 'Deshacer', () => {
          void createDiaryNoteInDb(userId, {
            note_type: removed.note_type,
            category: removed.category,
            title: removed.title || undefined,
            content: removed.content || undefined,
            answers: removed.answers,
            intensity: removed.intensity,
            note_date: removed.note_date,
          }).then(({ note }) => {
            if (note) setDiaryNotes(prev => [note, ...prev]);
          });
        });
      }
    },
    [diaryNotes, userId, pushToast]
  );

  const isGreeting = activeTab === 'inicio';
  const title = isGreeting
    ? firstName
    : activeTab === 'desafios'
      ? 'Mis Desafíos'
      : activeTab === 'progreso'
        ? 'Mi Progreso'
        : activeTab === 'diario'
          ? 'Mi Diario'
          : 'Conqui';

  const activeBackAction =
    activeTab === 'desafios' && desafiosDetailBack ? desafiosDetailBack : undefined;
  const showObjetivoPill =
    !activeBackAction &&
    (challenges.length > 0 || objectives.length > 0) &&
    (activeTab === 'inicio' || activeTab === 'desafios' || activeTab === 'diario');

  // On Desktop, Conqui IA lives in the right docked panel so center workspace always shows a content tab
  useEffect(() => {
    if (isDesktop && activeTab === 'conqui') {
      setDesktopConquiOpen(true);
      setActiveTab('inicio');
    }
  }, [isDesktop, activeTab]);

  const activeChallengesCount = useMemo(
    () => challenges.filter(c => c.status === 'active').length,
    [challenges]
  );

  const tabScrollContent = (
    <div className="home-content" id="home-scroll-container">
      {loadingData ? (
        <div className="home-loading">Cargando tu espacio Conquo...</div>
      ) : (
        <div
          key={activeTab === 'conqui' ? 'inicio' : activeTab}
          className={`home-tab-panel ${
            tabDir === 'forward' ? 'conquo-step-forward' : 'conquo-step-backward'
          }`}
        >
          {(activeTab === 'inicio' || activeTab === 'conqui') && (
            <InicioTab
              objectives={objectives}
              challenges={challenges}
              activityLogs={activityLogs}
              tasks={tasks}
              diaryNotes={diaryNotes}
              customCategories={userCategories}
              selectedDate={selectedDate}
              onboardingDraft={onboardingDraft}
              onSelectArea={area => {
                const hasAreaObjectives =
                  objectives.some(o => o.area === area && o.status !== 'archived') ||
                  challenges.some(c => c.area === area && c.objective?.status !== 'archived');
                setCreatorLaunch({
                  intent: hasAreaObjectives ? 'challenge' : 'objective',
                  area,
                });
              }}
              onOpenCreateCategory={handleOpenCreateCategory}
              onNavigateAreaFilter={area => {
                setDesafiosAreaFilter(area);
                switchTab('desafios');
              }}
              onOpenObjectivesTab={() => {
                setDesafiosViewMode('objectives');
                switchTab('desafios');
              }}
              onOpenTasksTab={() => {
                setDesafiosViewMode('tasks');
                switchTab('desafios');
              }}
              onQuickCreateTask={handleQuickCreateTask}
              onOpenTaskCreator={cfg => setTaskCreatorLaunch(cfg || { mode: 'free' })}
              onToggleTask={handleToggleTask}
              onEditTask={t => setTaskCreatorLaunch({ editingTask: t })}
              onPauseOrResumeTask={t => void handlePauseOrResumeTask(t)}
              onDeleteTask={t => void handleDeleteTask(t)}
              onUpdateObjective={handleUpdateObjective}
              onToggleObjectiveStatus={handleToggleObjectiveStatus}
              onDeleteObjective={handleDeleteObjective}
              onToggleActivity={handleToggleActivity}
              onSaveActivityNote={handleSaveActivityNote}
              onCreateFlashNote={handleCreateFlashFromInicio}
              onOpenDiary={() => switchTab('diario')}
              onOpenLatestNote={handleOpenLatestNoteFromInicio}
              onResumeDraft={
                onboardingDraft
                  ? () =>
                      setCreatorLaunch({
                        area: onboardingDraft.area,
                        resumeDraft: onboardingDraft,
                      })
                  : undefined
              }
              onDiscardDraft={
                onboardingDraft && userId
                  ? () => {
                      setOnboardingDraft(null);
                      void clearUserOnboardingDraft(userId);
                    }
                  : undefined
              }
            />
          )}

          {activeTab === 'desafios' && (
            <DesafiosTab
              firstName={firstName}
              objectives={objectives}
              challenges={challenges}
              activityLogs={activityLogs}
              tasks={tasks}
              customCategories={userCategories}
              selectedDate={selectedDate}
              initialViewMode={desafiosViewMode}
              onClearInitialViewMode={handleClearDesafiosViewMode}
              initialAreaFilter={desafiosAreaFilter}
              onClearInitialAreaFilter={handleClearDesafiosAreaFilter}
              onDetailBackChange={handleDetailBackChange}
              onSelectDate={setSelectedDate}
              onToggleActivity={handleToggleActivity}
              onStartNewObjective={preset =>
                setCreatorLaunch({
                  intent: preset?.intent || 'objective',
                  existingObjective: preset?.existingObjective,
                  area: preset?.area,
                  initialTopic: preset?.topic,
                  initialStatement: preset?.statement,
                })
              }
              onQuickCreateTask={handleQuickCreateTask}
              onOpenTaskCreator={cfg => setTaskCreatorLaunch(cfg || { mode: 'free' })}
              onToggleTask={handleToggleTask}
              onEditTask={t => setTaskCreatorLaunch({ editingTask: t })}
              onPauseOrResumeTask={t => void handlePauseOrResumeTask(t)}
              onDeleteTask={t => void handleDeleteTask(t)}
              onOpenCreateCategory={handleOpenCreateCategory}
              onUpdateObjective={handleUpdateObjective}
              onUpdateObjectiveSkills={handleUpdateObjectiveSkills}
              onToggleObjectiveStatus={handleToggleObjectiveStatus}
              onDeleteObjective={handleDeleteObjective}
              onUpdateChallenge={handleUpdateChallenge}
              onToggleChallengeStatus={handleToggleChallengeStatus}
              onCompleteChallenge={handleCompleteChallenge}
              onEvolveChallenge={handleEvolveChallenge}
              onExportCalendar={handleExportCalendar}
              onDeleteChallenge={handleDeleteChallenge}
              onAddActivity={handleAddActivity}
              onToggleActivityStatus={handleToggleActivityStatus}
              onEditActivity={handleEditActivity}
              onDeleteActivity={handleDeleteActivity}
              onToggleResourceCompleted={handleToggleResourceCompleted}
            />
          )}

          {activeTab === 'progreso' && (
            <ProgresoTab
              challenges={challenges}
              activityLogs={activityLogs}
              tasks={tasks}
              diaryNotes={diaryNotes}
              customCategories={userCategories}
              selectedDate={selectedDate}
              gamification={gamification}
              onStartNewObjective={() => setCreatorLaunch({})}
              onOpenDiary={() => switchTab('diario')}
            />
          )}

          {activeTab === 'diario' && (
            <DiarioTab
              notes={diaryNotes}
              customCategories={userCategories}
              selectedDate={selectedDate}
              initialNoteId={diaryTargetNoteId}
              onClearInitialNoteId={() => setDiaryTargetNoteId(null)}
              onDiscussNoteWithConqui={prompt => {
                setConquiInitialPrompt(prompt);
                if (isDesktop) {
                  setDesktopConquiOpen(true);
                } else {
                  switchTab('conqui');
                }
              }}
              onOpenCreateCategory={handleOpenCreateCategory}
              onSelectDate={setSelectedDate}
              onCreateNote={handleCreateDiaryNote}
              onUpdateNote={handleUpdateDiaryNote}
              onDeleteNote={handleDeleteDiaryNote}
            />
          )}
        </div>
      )}
    </div>
  );

  const profileScreenEl = showProfile && (
    <ProfileScreen
      user={user}
      userId={userId}
      authId={authId}
      firstName={firstName}
      lastName={lastName}
      email={email}
      avatarUrl={avatarUrl}
      preferences={preferences}
      challenges={challenges}
      gamification={gamification}
      onClose={() => setShowProfile(false)}
      onUpdateAvatar={onUpdateAvatar}
      onUserUpdated={onUserUpdated}
      onExportCalendar={handleExportCalendar}
      onPushToast={msg => pushToast(msg)}
      onLogout={onLogout}
    />
  );

  const sharedGlobalOverlays = (
    <>
      {/* Objective & Challenge Creator Sheet (Flows 3 & 5) */}
      {creatorLaunch && userId && (
        <ObjectiveCreatorSheet
          userId={userId}
          firstName={firstName}
          intent={creatorLaunch.intent}
          existingObjective={creatorLaunch.existingObjective}
          existingObjectives={objectives}
          initialArea={creatorLaunch.area}
          initialTopic={creatorLaunch.initialTopic}
          initialStatement={creatorLaunch.initialStatement}
          resumeDraft={creatorLaunch.resumeDraft}
          existingChallenges={challenges}
          customCategories={userCategories}
          onOpenCreateCategory={handleOpenCreateCategory}
          onDraftChanged={setOnboardingDraft}
          onClose={() => setCreatorLaunch(null)}
          onCreated={handleChallengeCreated}
        />
      )}

      {/* Task Creator / Editor Sheet */}
      {taskCreatorLaunch && userId && (
        <TaskCreatorSheet
          launch={taskCreatorLaunch}
          objectives={objectives}
          challenges={challenges}
          customCategories={userCategories}
          selectedDate={selectedDate}
          onSaveTask={handleSaveTaskFromCreator}
          onOpenCreateCategory={handleOpenCreateCategory}
          onClose={() => setTaskCreatorLaunch(null)}
        />
      )}

      {/* Individual Task Pause Period Sheet */}
      {pauseTaskTarget && (
        <PausePeriodSheet
          targetLabel="tu tarea"
          initialStart={pauseTaskTarget.pause_start}
          initialEnd={pauseTaskTarget.paused_until}
          onApply={async period => {
            const target = pauseTaskTarget;
            setPauseTaskTarget(null);
            await handlePauseOrResumeTask(target, period);
          }}
          onClose={() => setPauseTaskTarget(null)}
        />
      )}

      {/* Custom Category (+) Creator Sheet — stacks cleanly over any tab or open sheet */}
      {showCreateCategorySheet && (
        <CreateCategorySheet
          existingCategories={userCategories}
          onCreateCategory={handleCreateCategory}
          onDeleteCategory={handleDeleteCategory}
          onClose={() => setShowCreateCategorySheet(false)}
        />
      )}

      {/* Categoría Creada Feedback Modal */}
      {createdCategoryModal && (
        <Modal
          title="Categoría Creada"
          message={
            <>
              Sumaste <strong>{createdCategoryModal.name}</strong> a tus categorías.<br />
              Ya podés usarla en tus objetivos, desafíos y diario.
            </>
          }
          onClose={() => setCreatedCategoryModal(null)}
          icon={createdCategoryModal.icon || 'sparkle-star'}
          autoCloseMs={2400}
        />
      )}

      {/* Celebratory Level-Up Modal (Constructor / Arquitecto / Maestro) */}
      {levelUpModal && (
        <Modal
          title={`¡Nivel ${levelUpModal.name}!`}
          message={
            <>
              Alcanzaste el nivel <strong>{levelUpModal.name}</strong>.<br />
              {levelUpModal.subtitle}
            </>
          }
          onClose={() => setLevelUpModal(null)}
          icon="sparkle-star"
          autoCloseMs={3200}
        />
      )}

      {/* Accessible Top-Layer Toast Stack (popover="manual") */}
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </>
  );

  if (isDesktop) {
    return (
      <div
        className={`home-screen home-screen--desktop ${
          desktopConquiOpen && userId ? 'home-screen--conqui-open' : ''
        }`}
        id="home-screen"
      >
        <DesktopSidebar
          activeTab={activeTab}
          showProfile={showProfile}
          conquiOpen={desktopConquiOpen}
          firstName={firstName}
          lastName={lastName}
          email={email}
          avatarUrl={avatarUrl}
          activeChallengesCount={activeChallengesCount}
          diaryNotesCount={diaryNotes.length}
          gamification={gamification}
          onSelectTab={handleTabChange}
          onToggleConqui={() => setDesktopConquiOpen(prev => !prev)}
          onNewObjective={() => setCreatorLaunch({})}
          onNewTask={() => setTaskCreatorLaunch({ mode: 'free' })}
          onOpenProfile={() => setShowProfile(true)}
        />

        <div className="desktop-workspace">
          {showProfile ? (
            profileScreenEl
          ) : (
            <>
              <div className="desktop-workspace__header">
                <TopBar
                  title={title}
                  isGreeting={isGreeting}
                  avatarUrl={avatarUrl}
                  onAvatarClick={() => setShowProfile(true)}
                  onBackClick={activeBackAction}
                />

                <div className="desktop-workspace__header-right">
                  <WeekCalendar
                    selectedDate={selectedDate}
                    onSelectDate={setSelectedDate}
                    markedDates={markedDates}
                  />

                  {!desktopConquiOpen && userId && (
                    <button
                      type="button"
                      className="desktop-workspace__conqui-btn"
                      onClick={() => setDesktopConquiOpen(true)}
                    >
                      <Icon name="sparkle-star" size={16} />
                      <span>Conqui IA</span>
                    </button>
                  )}
                </div>
              </div>

              {tabScrollContent}
            </>
          )}
        </div>

        {desktopConquiOpen && userId && (
          <aside className="desktop-conqui-dock" aria-label="Copiloto Conqui IA">
            <ConquiTab
              userId={userId}
              authId={authId}
              firstName={firstName}
              challenges={challenges}
              customCategories={userCategories}
              gamification={gamification}
              recentDiarySummary={recentDiarySummary}
              initialPrompt={conquiInitialPrompt}
              onConsumeInitialPrompt={() => setConquiInitialPrompt(null)}
              onStartAreaObjective={(slug, initialStatement) => {
                setShowProfile(false);
                setCreatorLaunch({ area: slug, initialStatement });
              }}
              onClose={() => setDesktopConquiOpen(false)}
            />
          </aside>
        )}

        {sharedGlobalOverlays}
      </div>
    );
  }

  return (
    <div className="home-screen" id="home-screen">
      {!showProfile && (
        <>
          <TopBar
            title={title}
            isGreeting={isGreeting}
            avatarUrl={avatarUrl}
            onAvatarClick={() => setShowProfile(true)}
            onBackClick={activeBackAction}
            rightActionLabel={showObjetivoPill ? 'OBJETIVO' : undefined}
            onRightAction={showObjetivoPill ? () => setCreatorLaunch({}) : undefined}
          />

          <WeekCalendar
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            markedDates={markedDates}
          />

          {tabScrollContent}
        </>
      )}

      {/* Conqui IA Overlay Sheet (Flows 17 & 18) */}
      {activeTab === 'conqui' && userId && (
        <ConquiTab
          userId={userId}
          authId={authId}
          firstName={firstName}
          challenges={challenges}
          customCategories={userCategories}
          gamification={gamification}
          recentDiarySummary={recentDiarySummary}
          initialPrompt={conquiInitialPrompt}
          onConsumeInitialPrompt={() => setConquiInitialPrompt(null)}
          onStartAreaObjective={(slug, initialStatement) => {
            setActiveTab('inicio');
            setCreatorLaunch({ area: slug, initialStatement });
          }}
          onClose={() => setActiveTab('inicio')}
        />
      )}

      {profileScreenEl}
      {sharedGlobalOverlays}

      {/* White Rounded Conqui Peek Handle Bar Above BottomNav (Figma 2198:176642 & Mi Diario) */}
      {!showProfile && (activeTab === 'inicio' || activeTab === 'diario') && !creatorLaunch && (
        <button
          type="button"
          className="home-conqui-peek"
          id="btn-conqui-peek"
          onClick={() => handleTabChange('conqui')}
          aria-label="Abrir chat con Conqui IA"
        >
          <span className="home-conqui-peek__pill" />
        </button>
      )}

      <BottomNav activeTab={showProfile ? ('' as TabId) : activeTab} onTabChange={handleTabChange} />
    </div>
  );
}
