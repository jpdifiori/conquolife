/* ==========================================================================
   Conquo Data Service — Centralized CRUD + Gemini AI in schema conquo_obj
   ========================================================================== */

import { conquoDb } from '../lib/supabase';
import { deleteFutureSelfPortraitsFromStorage } from '../lib/media';
import {
  generateChallengeDraftWithAI,
  generateConquiChatReply,
  type GeneratedChallengeDraft,
  type InterviewTurnItem,
} from './conqui-agent';
import {
  getAreaLabel,
  getLocalDateStr,
  resolveLevelFromXp,
  shiftDateByDays,
  slugifyCategoryName,
  type Activity,
  type ActivityLog,
  type AreaLabel,
  type AreaSlug,
  type Challenge,
  type ChallengeWeekPlanItem,
  type ConquiMessage,
  type ConquoTask,
  type DiaryNote,
  type FutureSelfDescriptiveSummary,
  type FutureSelfFocusMode,
  type FutureSelfInProgressDraft,
  type FutureSelfMetricRecord,
  type FutureSelfPactResolution,
  type FutureSelfProfile,
  type FutureSelfSessionRecord,
  type FutureSelfSubtlety,
  type FutureSelfTurn,
  type FutureSelfVisualMode,
  type Objective,
  type ObjectiveDraftSession,
  type ObjectiveMilestone,
  type SubtopicOption,
  type SupportTicket,
  type TaskPriority,
  type TaskStatus,
  type UserCategory,
  type UserGamification,
  type UserOnboardingState,
  type WeeklyResource,
} from '../types/conquo';

export { generateChallengeDraftWithAI, type GeneratedChallengeDraft };

export interface DashboardBundle {
  userCategories: UserCategory[];
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  diaryNotes: DiaryNote[];
  gamification: UserGamification;
  onboardingDraft: ObjectiveDraftSession | null;
}

/** Loads all user domain data in parallel from conquo_obj */
export async function fetchDashboardBundle(userId: string): Promise<DashboardBundle> {
  const db = conquoDb();

  const [catRes, objRes, chRes, actRes, resRes, logsRes, tasksRes, notesRes, gamRes, onbRes] =
    await Promise.all([
      db
        .from('user_categories')
        .select('id, user_id, slug, name, description, icon, color, subtopics, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
      db
        .from('objectives')
        .select(
          'id, user_id, title, area, topic, statement, motivation, status, target_date, target_date_tbd, target_period_label, success_criteria, is_measurable, metric_name, metric_unit, baseline_value, target_value, milestones, paused_at, pause_start, paused_until, cancellation_reason, archived_at, created_at'
        )
        .eq('user_id', userId)
        .neq('status', 'archived')
        .order('created_at', { ascending: false }),
      db
        .from('challenges')
        .select(
          'id, user_id, objective_id, title, area, status, duration_weeks, front_label, verifiable_outcome, start_date, end_date, weekly_plan, started_at, paused_at, pause_start, paused_until, completed_at, created_at'
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      db
        .from('activities')
        .select(
          'id, user_id, challenge_id, title, description, frequency_type, days_of_week, target_per_week, scheduled_time, action_kind, metric_key, metric_label, quantity_unit, planned_quantity, log_mode, status, pause_start, paused_until, sort_order, created_at'
        )
        .eq('user_id', userId)
        .order('sort_order', { ascending: true }),
      db
        .from('weekly_resources')
        .select('id, challenge_id, title, resource_type, content, week_number, is_completed')
        .eq('user_id', userId)
        .order('week_number', { ascending: true }),
      db
        .from('activity_logs')
        .select(
          'id, user_id, challenge_id, activity_id, log_date, completed, occurrence_status, actual_quantity, quantity_unit, metric_key, original_scheduled_date, rescheduled_to_date, session_group_id, notes, completed_at'
        )
        .eq('user_id', userId),
      db
        .from('tasks')
        .select('id, user_id, objective_id, challenge_id, area, title, description, due_date, scheduled_time, priority, status, pause_start, paused_until, completed_date, completed_at, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      db
        .from('diary_notes')
        .select('id, user_id, note_type, category, title, content, answers, intensity, is_favorite, note_date, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      db
        .from('user_gamification')
        .select('user_id, xp, level, current_streak, longest_streak, last_activity_date')
        .eq('user_id', userId)
        .maybeSingle(),
      db
        .from('user_onboarding')
        .select('selected_area, selected_topic, onboarding_step, draft_state')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

  const objectives = (objRes.data || []) as Objective[];
  const activities = (actRes.data || []) as Activity[];
  const resources = (resRes.data || []) as WeeklyResource[];
  const objMap = new Map(objectives.map(o => [o.id, o]));

  const challenges: Challenge[] = ((chRes.data || []) as Omit<Challenge, 'activities' | 'resources'>[]).map(ch => ({
    ...ch,
    objective: objMap.get(ch.objective_id),
    activities: activities.filter(a => a.challenge_id === ch.id),
    resources: resources.filter(r => r.challenge_id === ch.id),
  }));

  const gamification: UserGamification = (gamRes.data as UserGamification) || {
    user_id: userId,
    xp: 0,
    level: 1,
    current_streak: 0,
    longest_streak: 0,
    last_activity_date: null,
  };

  const rawDraftState = (onbRes.data?.draft_state || null) as ObjectiveDraftSession | null;
  const onboardingDraft =
    rawDraftState &&
    rawDraftState.area &&
    (rawDraftState.rawObjective ||
      (rawDraftState.completedTurns && rawDraftState.completedTurns.length > 0) ||
      rawDraftState.draft)
      ? rawDraftState
      : null;

  return {
    userCategories: (catRes.data || []) as UserCategory[],
    objectives,
    challenges,
    activityLogs: (logsRes.data || []) as ActivityLog[],
    tasks: (tasksRes.data || []) as ConquoTask[],
    diaryNotes: (notesRes.data || []) as DiaryNote[],
    gamification,
    onboardingDraft,
  };
}

/** Creates a custom user category in conquo_obj.user_categories (+ Nueva Categoría) */
export async function createUserCategoryInDb(
  userId: string,
  params: {
    name: string;
    description?: string;
    icon?: string;
    color?: string;
    subtopicTitles?: string[];
  }
): Promise<{ category: UserCategory | null; error?: string }> {
  const cleanName = params.name.trim();
  const baseSlug = slugifyCategoryName(cleanName);
  if (!baseSlug || baseSlug.length < 2) {
    return { category: null, error: 'Ingresá un nombre válido para la categoría.' };
  }
  if (baseSlug === 'relaciones' || baseSlug === 'bienestar' || baseSlug === 'finanzas') {
    return { category: null, error: 'Esa categoría principal ya existe en Conquo.' };
  }

  const subtopics: SubtopicOption[] = (params.subtopicTitles || [])
    .map(t => t.trim())
    .filter(Boolean)
    .map((title, idx) => ({
      id: `${baseSlug}_sub_${idx + 1}`,
      title,
      description: `Objetivos y acciones enfocadas en ${title.toLowerCase()}.`,
    }));

  const { data, error } = await conquoDb()
    .from('user_categories')
    .upsert(
      {
        user_id: userId,
        slug: baseSlug,
        name: cleanName,
        description:
          params.description?.trim() ||
          `Objetivos y hábitos conscientes personalizados para ${cleanName}.`,
        icon: params.icon || 'sparkle-star',
        color: params.color || '#9664F4',
        subtopics,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,slug' }
    )
    .select('id, user_id, slug, name, description, icon, color, subtopics, created_at')
    .single();

  if (error || !data) {
    console.error('[Conquo Data] Error creando categoría:', error);
    return { category: null, error: 'No se pudo guardar la categoría. Intentá nuevamente.' };
  }

  return { category: data as UserCategory };
}

/** Deletes a user-created custom category from conquo_obj.user_categories */
export async function deleteUserCategoryInDb(categoryId: string): Promise<boolean> {
  const { error } = await conquoDb().from('user_categories').delete().eq('id', categoryId);
  return !error;
}

/** Awards (or deducts) XP and recomputes deterministic consecutive-day streaks via SQL RPC */
export async function adjustUserXp(userId: string, deltaXp: number): Promise<UserGamification> {
  const db = conquoDb();
  const today = getLocalDateStr();

  const { data: rpcGam, error: rpcErr } = await db.rpc('recompute_user_gamification', {
    p_user_id: userId,
    p_delta_xp: deltaXp,
    p_reference_date: today,
  });

  if (!rpcErr && rpcGam) {
    return rpcGam as UserGamification;
  }

  const { data: current } = await db
    .from('user_gamification')
    .select('user_id, xp, level, current_streak, longest_streak, last_activity_date')
    .eq('user_id', userId)
    .maybeSingle();

  const prevXp = current?.xp || 0;
  const nextXp = Math.max(0, prevXp + deltaXp);
  const lvl = resolveLevelFromXp(nextXp).level;

  const payload = {
    user_id: userId,
    xp: nextXp,
    level: lvl,
    current_streak: current?.current_streak || 0,
    longest_streak: current?.longest_streak || 0,
    last_activity_date: deltaXp > 0 ? today : (current?.last_activity_date || null),
    updated_at: new Date().toISOString(),
  };

  const { data: saved } = await db
    .from('user_gamification')
    .upsert(payload, { onConflict: 'user_id' })
    .select('user_id, xp, level, current_streak, longest_streak, last_activity_date')
    .single();

  return (saved as UserGamification) || payload;
}

/** Persists a newly created Objective + Challenge (or a new Challenge under an existing Objective) + Activities + Weekly Resources (+ Conqui interview log) */
export async function createObjectiveAndChallenge(
  userId: string,
  params: {
    area: AreaSlug;
    topic: string;
    rawObjective?: string;
    interviewGreeting?: string;
    interviewTurns?: InterviewTurnItem[];
    draft: GeneratedChallengeDraft;
    existingObjective?: Objective;
  }
): Promise<Challenge | null> {
  const db = conquoDb();
  const effectiveArea = params.existingObjective?.area || params.area;
  const effectiveTopic = params.existingObjective?.topic || params.topic;
  const areaLabel = getAreaLabel(effectiveArea);

  const msgRows: {
    role: 'user' | 'assistant';
    content: string;
    metadata: Record<string, unknown>;
  }[] = [];

  if (params.rawObjective) {
    msgRows.push({
      role: 'user',
      content: `[${areaLabel} · ${effectiveTopic}] ${params.rawObjective.trim()}`,
      metadata: { step: 'raw_objective' },
    });
  }
  if (params.interviewGreeting) {
    msgRows.push({
      role: 'assistant',
      content: params.interviewGreeting,
      metadata: { step: 'greeting' },
    });
  }
  for (const turn of params.interviewTurns || []) {
    msgRows.push({
      role: 'assistant',
      content: turn.question,
      metadata: { step: `question_${turn.stepNumber}` },
    });
    msgRows.push({
      role: 'user',
      content: turn.answer,
      metadata: { step: `answer_${turn.stepNumber}` },
    });
  }
  if (params.draft.coachSummary) {
    msgRows.push({
      role: 'assistant',
      content: params.draft.coachSummary,
      metadata: { step: 'coach_summary' },
    });
  }

  const durationWeeks = Math.max(1, params.draft.durationWeeks || 4);
  const resolvedStartDate = params.draft.startDate || getLocalDateStr();
  const resolvedEndDate =
    params.draft.endDate || shiftDateByDays(resolvedStartDate, durationWeeks * 7 - 1);
  const resolvedWeeklyPlan: ChallengeWeekPlanItem[] =
    params.draft.weeklyPlan && params.draft.weeklyPlan.length > 0
      ? params.draft.weeklyPlan
      : params.draft.resources.map((r, idx) => ({
          week_number: idx + 1,
          focus: r.content || r.title,
        }));

  // Branch A: Link new Challenge to an existing Objective (without duplicating conquo_obj.objectives)
  if (params.existingObjective) {
    const parentObj = params.existingObjective;
    const { data: insertedCh, error: chErr } = await db
      .from('challenges')
      .insert({
        user_id: userId,
        objective_id: parentObj.id,
        title: params.draft.title,
        area: effectiveArea,
        status: 'active',
        duration_weeks: durationWeeks,
        front_label: params.draft.frontLabel || null,
        verifiable_outcome: params.draft.verifiableOutcome || null,
        start_date: resolvedStartDate,
        end_date: resolvedEndDate,
        weekly_plan: resolvedWeeklyPlan,
      })
      .select('*')
      .single();

    if (chErr || !insertedCh) {
      console.error('[Conquo Data] Error creando desafío vinculado a objetivo existente:', chErr);
      return null;
    }

    let insertedActs: Activity[] = [];
    if (params.draft.activities.length > 0) {
      const { data: actRows } = await db
        .from('activities')
        .insert(
          params.draft.activities.map((a, idx) => ({
            user_id: userId,
            challenge_id: insertedCh.id,
            title: a.title.trim() || 'Acción consciente',
            description: a.description?.trim() || null,
            frequency_type: 'weekly',
            days_of_week: a.days_of_week.length > 0 ? a.days_of_week : [1, 3, 5],
            target_per_week: a.target_per_week || a.days_of_week.length || 3,
            scheduled_time: a.scheduled_time || null,
            action_kind: a.action_kind || 'session',
            metric_key: a.metric_key || null,
            metric_label: a.metric_label || null,
            quantity_unit: a.quantity_unit || null,
            planned_quantity: a.planned_quantity ?? null,
            log_mode: a.log_mode || 'check_note',
            status: 'active',
            sort_order: idx,
          }))
        )
        .select('*');
      insertedActs = (actRows || []) as Activity[];
    }

    let createdOneOffTasks: ConquoTask[] = [];
    if (params.draft.oneOffTasks && params.draft.oneOffTasks.length > 0) {
      const { data: tRows } = await db
        .from('tasks')
        .insert(
          params.draft.oneOffTasks
            .filter(t => t.title?.trim())
            .map(t => ({
              user_id: userId,
              objective_id: parentObj.id,
              challenge_id: insertedCh.id,
              area: effectiveArea,
              title: t.title.trim(),
              due_date: t.due_date || null,
              priority: 'medium',
              status: 'pending',
            }))
        )
        .select('*');
      createdOneOffTasks = (tRows || []) as ConquoTask[];
    }

    let insertedRes: WeeklyResource[] = [];
    if (params.draft.resources.length > 0) {
      const { data: resRows } = await db
        .from('weekly_resources')
        .insert(
          params.draft.resources.map((r, idx) => ({
            user_id: userId,
            challenge_id: insertedCh.id,
            title: r.title.trim() || 'Guía semanal',
            content: r.content || '',
            week_number: idx + 1,
          }))
        )
        .select('*');
      insertedRes = (resRows || []) as WeeklyResource[];
    }

    if (msgRows.length > 0) {
      const { data: conv } = await db
        .from('conqui_conversations')
        .insert({
          user_id: userId,
          title: `Desafío · ${params.draft.title}`,
          topic: `objective_creator:${effectiveArea}`,
        })
        .select('id')
        .single();

      if (conv?.id) {
        await db.from('conqui_messages').insert(
          msgRows.map(m => ({
            conversation_id: conv.id,
            user_id: userId,
            role: m.role,
            content: m.content,
            metadata: {
              ...m.metadata,
              objective_id: parentObj.id,
              challenge_id: insertedCh.id,
            },
          }))
        );
      }
    }

    let resolvedObjective: Objective = parentObj;
    if (parentObj.status === 'completed') {
      await db
        .from('objectives')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('id', parentObj.id);
      resolvedObjective = { ...parentObj, status: 'active' };
    }

    await clearUserOnboardingDraft(userId);
    await adjustUserXp(userId, 100);

    return Object.assign(
      {
        ...(insertedCh as Omit<Challenge, 'activities' | 'resources'>),
        objective: resolvedObjective,
        activities: insertedActs,
        resources: insertedRes,
      },
      { _createdTasks: createdOneOffTasks }
    );
  }

  // Branch B: Create brand-new Objective + Challenge atomically via SQL RPC
  const objectiveTitle = params.draft.objectiveTitle?.trim() || params.draft.title;
  const { data: bundleData, error: rpcErr } = await db.rpc('create_objective_bundle', {
    p_user_id: userId,
    p_area: params.area,
    p_topic: params.topic,
    p_title: params.draft.title,
    p_statement: params.draft.statement,
    p_motivation: params.draft.motivation,
    p_activities: params.draft.activities.map(a => ({
      title: a.title,
      description: a.description || null,
      days_of_week: a.days_of_week,
      target_per_week: a.target_per_week || a.days_of_week.length || 3,
      scheduled_time: a.scheduled_time || null,
      action_kind: a.action_kind || 'session',
      metric_key: a.metric_key || null,
      metric_label: a.metric_label || null,
      quantity_unit: a.quantity_unit || null,
      planned_quantity: a.planned_quantity ?? null,
      log_mode: a.log_mode || 'check_note',
    })),
    p_resources: params.draft.resources.map(r => ({
      title: r.title,
      content: r.content,
    })),
    p_messages: msgRows,
    p_objective_meta: {
      title: objectiveTitle,
      target_date: params.draft.targetDateTbd ? null : params.draft.targetDate || null,
      target_date_tbd: Boolean(params.draft.targetDateTbd),
      target_period_label: params.draft.targetPeriodLabel || null,
      success_criteria: params.draft.successCriteria || null,
      is_measurable: Boolean(params.draft.isMeasurable),
      metric_name: params.draft.metricName || null,
      metric_unit: params.draft.metricUnit || null,
      baseline_value: params.draft.baselineValue ?? null,
      target_value: params.draft.targetValue ?? null,
      milestones: params.draft.milestones || [],
    },
    p_challenge_meta: {
      title: params.draft.title,
      front_label: params.draft.frontLabel || null,
      verifiable_outcome: params.draft.verifiableOutcome || null,
      duration_weeks: durationWeeks,
      start_date: resolvedStartDate,
      end_date: resolvedEndDate,
      weekly_plan: resolvedWeeklyPlan,
    },
  });

  if (!rpcErr && bundleData?.challenge) {
    const createdObj = bundleData.objective as Objective;
    const createdCh = bundleData.challenge as Omit<Challenge, 'activities' | 'resources'>;

    let createdOneOffTasks: ConquoTask[] = [];
    if (params.draft.oneOffTasks && params.draft.oneOffTasks.length > 0) {
      const { data: tRows } = await db
        .from('tasks')
        .insert(
          params.draft.oneOffTasks
            .filter(t => t.title?.trim())
            .map(t => ({
              user_id: userId,
              objective_id: createdObj.id,
              challenge_id: createdCh.id,
              area: params.area,
              title: t.title.trim(),
              due_date: t.due_date || null,
              priority: 'medium',
              status: 'pending',
            }))
        )
        .select('*');
      createdOneOffTasks = (tRows || []) as ConquoTask[];
    }

    return Object.assign(
      {
        ...createdCh,
        objective: createdObj,
        activities: (bundleData.activities || []) as Activity[],
        resources: (bundleData.resources || []) as WeeklyResource[],
      },
      { _createdTasks: createdOneOffTasks }
    );
  }

  console.error('[Conquo Data] Error en RPC create_objective_bundle:', rpcErr);
  return null;
}

/** Upserts user's current objective area/topic selection step & in-progress draft in conquo_obj.user_onboarding */
export async function upsertUserOnboardingProgress(
  userId: string,
  updates: {
    selected_area?: AreaSlug;
    selected_topic?: string;
    onboarding_step?: number;
    draft_state?: ObjectiveDraftSession | Record<string, never>;
  }
): Promise<UserOnboardingState | null> {
  const { data, error } = await conquoDb()
    .from('user_onboarding')
    .upsert(
      {
        user_id: userId,
        ...updates,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    )
    .select('id, user_id, selected_area, selected_topic, onboarding_step, draft_state, updated_at')
    .single();

  if (error || !data) return null;
  return data as UserOnboardingState;
}

/** Clears saved in-progress objective draft in conquo_obj.user_onboarding */
export async function clearUserOnboardingDraft(userId: string): Promise<void> {
  await upsertUserOnboardingProgress(userId, { draft_state: {} });
}

/** Graduates/completes a 4-week challenge (+200 XP) while keeping its parent Objective open/active */
export async function completeChallengeInDb(
  userId: string,
  challengeId: string
): Promise<{ ok: boolean; completedAt: string; gamification?: UserGamification }> {
  const db = conquoDb();
  const completedAt = new Date().toISOString();

  const { error } = await db
    .from('challenges')
    .update({
      status: 'completed',
      completed_at: completedAt,
      paused_at: null,
      updated_at: completedAt,
    })
    .eq('id', challengeId);

  if (error) return { ok: false, completedAt };

  const gamification = await adjustUserXp(userId, 200);
  return { ok: true, completedAt, gamification };
}

/**
 * Centralized updater for conquo_obj.objectives (edit fields & pause/resume period).
 * Optionally synchronizes linked challenges so Objective <-> Challenge stay 100% consistent.
 */
export async function updateObjectiveFields(
  objectiveId: string,
  updates: {
    title?: string;
    area?: AreaSlug;
    topic?: string;
    statement?: string;
    motivation?: string | null;
    status?: 'active' | 'paused' | 'completed';
    target_date?: string | null;
    target_date_tbd?: boolean;
    target_period_label?: string | null;
    success_criteria?: string | null;
    is_measurable?: boolean;
    metric_name?: string | null;
    metric_unit?: string | null;
    baseline_value?: number | null;
    target_value?: number | null;
    milestones?: ObjectiveMilestone[];
    pause_start?: string | null;
    paused_until?: string | null;
  },
  options?: { syncChallenges?: boolean }
): Promise<boolean> {
  const db = conquoDb();
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ...updates,
    updated_at: nowIso,
  };
  if (updates.status === 'paused') payload.paused_at = nowIso;
  if (updates.status === 'active') {
    payload.paused_at = null;
    if (updates.pause_start === undefined) payload.pause_start = null;
    if (updates.paused_until === undefined) payload.paused_until = null;
  }

  const { error } = await db.from('objectives').update(payload).eq('id', objectiveId);
  if (error) return false;

  if (options?.syncChallenges) {
    const chPayload: Record<string, unknown> = { updated_at: nowIso };
    if (updates.area !== undefined) chPayload.area = updates.area;
    if (updates.status !== undefined) {
      chPayload.status = updates.status;
      if (updates.status === 'paused') {
        chPayload.paused_at = nowIso;
        chPayload.pause_start = updates.pause_start ?? null;
        chPayload.paused_until = updates.paused_until ?? null;
      } else if (updates.status === 'active') {
        chPayload.paused_at = null;
        chPayload.pause_start = null;
        chPayload.paused_until = null;
      }
    }
    if (Object.keys(chPayload).length > 1) {
      await db.from('challenges').update(chPayload).eq('objective_id', objectiveId);
    }
  }

  // Cascade area & pause/resume state to tasks linked to this Objective
  if (updates.area !== undefined) {
    await db
      .from('tasks')
      .update({ area: updates.area, updated_at: nowIso })
      .eq('objective_id', objectiveId);
  }
  if (updates.status === 'paused') {
    await db
      .from('tasks')
      .update({
        status: 'paused',
        pause_start: updates.pause_start ?? null,
        paused_until: updates.paused_until ?? null,
        updated_at: nowIso,
      })
      .eq('objective_id', objectiveId)
      .eq('status', 'pending');
  } else if (updates.status === 'active') {
    await db
      .from('tasks')
      .update({
        status: 'pending',
        pause_start: null,
        paused_until: null,
        updated_at: nowIso,
      })
      .eq('objective_id', objectiveId)
      .eq('status', 'paused');
  }

  return true;
}

/** Update challenge fields (title, area, duration, pause status/period) & linked objective fields (Flows 7 & 8) */
export async function updateChallengeFields(
  challengeId: string,
  updates: {
    title?: string;
    area?: AreaSlug;
    duration_weeks?: number;
    front_label?: string | null;
    verifiable_outcome?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    weekly_plan?: ChallengeWeekPlanItem[];
    status?: 'active' | 'paused' | 'completed';
    pause_start?: string | null;
    paused_until?: string | null;
  },
  objectiveUpdate?: {
    objectiveId: string;
    title?: string;
    area?: AreaSlug;
    topic?: string;
    statement?: string;
    motivation?: string | null;
    target_date?: string | null;
    target_date_tbd?: boolean;
    target_period_label?: string | null;
    success_criteria?: string | null;
    is_measurable?: boolean;
    metric_name?: string | null;
    metric_unit?: string | null;
    baseline_value?: number | null;
    target_value?: number | null;
    milestones?: ObjectiveMilestone[];
    status?: 'active' | 'paused' | 'completed';
    pause_start?: string | null;
    paused_until?: string | null;
  }
): Promise<boolean> {
  const db = conquoDb();
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    ...updates,
    updated_at: nowIso,
  };
  if (updates.status === 'paused') payload.paused_at = nowIso;
  if (updates.status === 'active') {
    payload.paused_at = null;
    if (updates.pause_start === undefined) payload.pause_start = null;
    if (updates.paused_until === undefined) payload.paused_until = null;
  }

  const { error } = await db
    .from('challenges')
    .update(payload)
    .eq('id', challengeId);

  if (error) return false;

  // Cascade area & pause/resume state to tasks linked to this Challenge
  if (updates.area !== undefined) {
    await db
      .from('tasks')
      .update({ area: updates.area, updated_at: nowIso })
      .eq('challenge_id', challengeId);
  }
  if (updates.status === 'paused') {
    await db
      .from('tasks')
      .update({
        status: 'paused',
        pause_start: updates.pause_start ?? null,
        paused_until: updates.paused_until ?? null,
        updated_at: nowIso,
      })
      .eq('challenge_id', challengeId)
      .eq('status', 'pending');
  } else if (updates.status === 'active') {
    await db
      .from('tasks')
      .update({
        status: 'pending',
        pause_start: null,
        paused_until: null,
        updated_at: nowIso,
      })
      .eq('challenge_id', challengeId)
      .eq('status', 'paused');
  }

  if (objectiveUpdate?.objectiveId) {
    const { objectiveId, ...restObj } = objectiveUpdate;
    if (Object.keys(restObj).length > 0) {
      const okObj = await updateObjectiveFields(objectiveId, restObj, { syncChallenges: false });
      if (!okObj) return false;
    }
  }

  return true;
}

/** Centralized archival/deletion for an Objective (and any linked challenges) — Flow 9 */
export async function deleteObjectiveById(
  objectiveId: string,
  cancellationReason?: string
): Promise<boolean> {
  const db = conquoDb();
  await db.from('tasks').delete().eq('objective_id', objectiveId);
  await db.from('challenges').delete().eq('objective_id', objectiveId);

  const trimmedReason = cancellationReason?.trim();
  if (trimmedReason) {
    const nowIso = new Date().toISOString();
    const { error } = await db
      .from('objectives')
      .update({
        status: 'archived',
        cancellation_reason: trimmedReason,
        archived_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', objectiveId);
    return !error;
  }

  const { error } = await db.from('objectives').delete().eq('id', objectiveId);
  return !error;
}

/** Deletes active challenge and archives (with exit reason) or deletes its parent objective — Flow 9 */
export async function deleteChallengeById(
  challengeId: string,
  objectiveId?: string,
  cancellationReason?: string
): Promise<boolean> {
  const db = conquoDb();
  await db.from('tasks').delete().eq('challenge_id', challengeId);
  const { error } = await db.from('challenges').delete().eq('id', challengeId);
  if (error) return false;

  if (objectiveId) {
    // Only archive/delete parent objective if no sibling challenges remain under it
    const { count } = await db
      .from('challenges')
      .select('id', { count: 'exact', head: true })
      .eq('objective_id', objectiveId);

    if (!count || count === 0) {
      return deleteObjectiveById(objectiveId, cancellationReason);
    }
  }
  return true;
}

/** Toggles completion of a 4-week roadmap resource in conquo_obj.weekly_resources (+20/-20 XP) */
export async function toggleWeeklyResourceCompleted(
  userId: string,
  resourceId: string,
  nextCompleted: boolean
): Promise<{ ok: boolean; gamification?: UserGamification }> {
  const { error } = await conquoDb()
    .from('weekly_resources')
    .update({ is_completed: nextCompleted })
    .eq('id', resourceId);

  if (error) return { ok: false };
  const gamification = await adjustUserXp(userId, nextCompleted ? 20 : -20);
  return { ok: true, gamification };
}

/** Creates a support/help ticket in conquo_obj.support_tickets — Flow 18 SOPORTE & Mi Perfil */
export async function createSupportTicketInDb(
  userId: string,
  params: {
    subject: string;
    message: string;
    attachment_name?: string | null;
    attachment_url?: string | null;
  }
): Promise<SupportTicket | null> {
  const { data, error } = await conquoDb()
    .from('support_tickets')
    .insert({
      user_id: userId,
      subject: params.subject.trim(),
      message: params.message.trim(),
      attachment_name: params.attachment_name || null,
      attachment_url: params.attachment_url || null,
      status: 'open',
    })
    .select('id, user_id, subject, message, attachment_name, attachment_url, status, created_at')
    .single();

  if (error || !data) {
    console.error('[Conquo Data] Error creando ticket de soporte:', error);
    return null;
  }
  return data as SupportTicket;
}

/** Adds a new activity to an existing challenge — Flow 4 */
export async function addActivityToChallenge(
  userId: string,
  challengeId: string,
  params: {
    title: string;
    days_of_week: number[];
    description?: string | null;
    scheduled_time?: string | null;
    action_kind?: string;
    metric_key?: string | null;
    metric_label?: string | null;
    quantity_unit?: string | null;
    planned_quantity?: number | null;
    log_mode?: string;
    sortOrder?: number;
  }
): Promise<Activity | null> {
  const { data, error } = await conquoDb()
    .from('activities')
    .insert({
      user_id: userId,
      challenge_id: challengeId,
      title: params.title.trim(),
      description: params.description?.trim() || null,
      frequency_type: 'weekly',
      days_of_week: params.days_of_week,
      target_per_week: params.days_of_week.length || 3,
      scheduled_time: params.scheduled_time || null,
      action_kind: params.action_kind || 'session',
      metric_key: params.metric_key || null,
      metric_label: params.metric_label || null,
      quantity_unit: params.quantity_unit || null,
      planned_quantity: params.planned_quantity ?? null,
      log_mode: params.log_mode || 'check_note',
      status: 'active',
      sort_order: params.sortOrder ?? 99,
    })
    .select(
      'id, user_id, challenge_id, title, description, frequency_type, days_of_week, target_per_week, scheduled_time, action_kind, metric_key, metric_label, quantity_unit, planned_quantity, log_mode, status, sort_order, created_at'
    )
    .single();

  if (error || !data) return null;
  return data as Activity;
}

/** Pause, reactivate, or edit an individual activity — Flow 10 */
export async function updateActivityStatus(
  activityId: string,
  status: 'active' | 'paused',
  period?: { pause_start?: string | null; paused_until?: string | null }
): Promise<boolean> {
  return updateActivityFields(activityId, {
    status,
    pause_start: status === 'active' ? null : period?.pause_start ?? null,
    paused_until: status === 'active' ? null : period?.paused_until ?? null,
  });
}

export async function updateActivityFields(
  activityId: string,
  updates: {
    title?: string;
    description?: string | null;
    days_of_week?: number[];
    scheduled_time?: string | null;
    action_kind?: string;
    metric_key?: string | null;
    metric_label?: string | null;
    quantity_unit?: string | null;
    planned_quantity?: number | null;
    log_mode?: string;
    status?: 'active' | 'paused';
    pause_start?: string | null;
    paused_until?: string | null;
  }
): Promise<boolean> {
  const payload: Record<string, unknown> = {
    ...updates,
    updated_at: new Date().toISOString(),
  };
  if (updates.days_of_week) {
    payload.target_per_week = updates.days_of_week.length || 1;
  }
  const { error } = await conquoDb()
    .from('activities')
    .update(payload)
    .eq('id', activityId);
  return !error;
}

export async function deleteActivityById(activityId: string): Promise<boolean> {
  const { error } = await conquoDb().from('activities').delete().eq('id', activityId);
  return !error;
}

const ACTIVITY_LOG_SELECT_COLS =
  'id, user_id, challenge_id, activity_id, log_date, completed, occurrence_status, actual_quantity, quantity_unit, metric_key, original_scheduled_date, rescheduled_to_date, session_group_id, notes, completed_at';

/** Saves or updates "Mis reseñas" note for a daily activity log — Flow 11 */
export async function saveActivityReviewNote(params: {
  userId: string;
  challengeId: string;
  activityId: string;
  logDate: string;
  notes: string;
}): Promise<ActivityLog | null> {
  const { data } = await conquoDb()
    .from('activity_logs')
    .upsert(
      {
        user_id: params.userId,
        challenge_id: params.challengeId,
        activity_id: params.activityId,
        log_date: params.logDate,
        completed: true,
        occurrence_status: 'completed',
        notes: params.notes.trim(),
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'activity_id,log_date' }
    )
    .select(ACTIVITY_LOG_SELECT_COLS)
    .single();

  return (data as ActivityLog) || null;
}

/** Toggle daily activity completion on a given YYYY-MM-DD date — Flow 11 & Flow 12 */
export async function toggleActivityLogForDate(params: {
  userId: string;
  challengeId: string;
  activityId: string;
  logDate: string;
  currentlyCompleted: boolean;
  todayDateStr?: string;
}): Promise<{ log: ActivityLog | null; gamification: UserGamification }> {
  const db = conquoDb();
  const today = params.todayDateStr || getLocalDateStr();

  // Guard against completing habits in the future
  if (params.logDate > today && !params.currentlyCompleted) {
    const gamification = await adjustUserXp(params.userId, 0);
    return { log: null, gamification };
  }

  if (params.currentlyCompleted) {
    await db
      .from('activity_logs')
      .delete()
      .eq('activity_id', params.activityId)
      .eq('log_date', params.logDate);

    const gamification = await adjustUserXp(params.userId, -50);
    return { log: null, gamification };
  }

  const { data } = await db
    .from('activity_logs')
    .upsert(
      {
        user_id: params.userId,
        challenge_id: params.challengeId,
        activity_id: params.activityId,
        log_date: params.logDate,
        completed: true,
        occurrence_status: 'completed',
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'activity_id,log_date' }
    )
    .select(ACTIVITY_LOG_SELECT_COLS)
    .single();

  const gamification = await adjustUserXp(params.userId, 50);
  return { log: (data as ActivityLog) || null, gamification };
}

/**
 * Registers or edits a canonical real-world session (`session_group_id`).
 * - A session is registered ONCE with real date, optional real quantity (null = "sin registrar", never 0),
 *   and optional note.
 * - If the session contributes to >1 challenge of the same Objective (`linkedTargets`), all rows share
 *   the SAME `session_group_id` so weekly aggregation counts 1 session + its quantity ONCE.
 * - Editing an existing session updates all rows in that `session_group_id` (including date changes)
 *   and recalculates the week cleanly.
 */
export async function registerOrUpdateSessionExecution(params: {
  userId: string;
  challengeId: string;
  activityId: string;
  realDate: string;
  previousLogDate?: string | null;
  existingSessionGroupId?: string | null;
  wasAlreadyCompleted?: boolean;
  actualQuantity: number | null;
  quantityUnit?: string | null;
  metricKey?: string | null;
  notes?: string | null;
  originalScheduledDate?: string | null;
  linkedTargets?: {
    challengeId: string;
    activityId: string;
    metricKey?: string | null;
    quantityUnit?: string | null;
  }[];
  todayDateStr?: string;
}): Promise<{ logs: ActivityLog[]; removedLogIds: string[]; gamification: UserGamification | null; cleanupPending: boolean }> {
  const db = conquoDb();
  const today = params.todayDateStr || getLocalDateStr();
  const safeRealDate = params.realDate > today ? today : params.realDate;
  const sessionGroupId =
    params.existingSessionGroupId ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-0000-4000-8000-000000000000`);

  const allTargets: {
    challengeId: string;
    activityId: string;
    metricKey?: string | null;
    quantityUnit?: string | null;
  }[] = [
    {
      challengeId: params.challengeId,
      activityId: params.activityId,
      metricKey: params.metricKey || null,
      quantityUnit: params.quantityUnit || null,
    },
    ...(params.linkedTargets || []).filter(t => t.activityId !== params.activityId),
  ];

  const removedLogIds: string[] = [];

  // Read the old group first; never remove it until the new record is confirmed.
  let staleGroupIds: string[] = [];
  if (params.existingSessionGroupId) {
    const { data: prevGroupRows, error: readErr } = await db
      .from('activity_logs')
      .select('id, activity_id, log_date')
      .eq('user_id', params.userId)
      .eq('session_group_id', params.existingSessionGroupId);
    if (readErr || !prevGroupRows) throw new Error('Unable to read current session group');
    const keepActivityIds = new Set(allTargets.map(t => t.activityId));
    staleGroupIds = prevGroupRows
      .filter(r => r.log_date !== safeRealDate || !keepActivityIds.has(r.activity_id))
      .map(r => r.id as string);
  }

  const nowIso = new Date().toISOString();
  const cleanQty =
    params.actualQuantity != null && Number.isFinite(Number(params.actualQuantity))
      ? Number(params.actualQuantity)
      : null;

  const upsertRows = allTargets.map((t, idx) => {
    const resolvedMetricKey = idx === 0 ? params.metricKey || null : t.metricKey || params.metricKey || null;
    const sharesSameMetric = !resolvedMetricKey || resolvedMetricKey === (params.metricKey || null);
    return {
      user_id: params.userId,
      challenge_id: t.challengeId,
      activity_id: t.activityId,
      log_date: safeRealDate,
      completed: true,
      occurrence_status: 'completed',
      actual_quantity: sharesSameMetric ? cleanQty : null,
      quantity_unit: sharesSameMetric ? params.quantityUnit || null : t.quantityUnit || null,
      metric_key: resolvedMetricKey,
      original_scheduled_date: idx === 0 ? params.originalScheduledDate || null : null,
      rescheduled_to_date: null,
      session_group_id: sessionGroupId,
      notes: params.notes?.trim() || null,
      completed_at: nowIso,
      updated_at: nowIso,
    };
  });

  const { data: savedRows, error: upsertErr } = await db
    .from('activity_logs')
    .upsert(upsertRows, { onConflict: 'activity_id,log_date' })
    .select(ACTIVITY_LOG_SELECT_COLS);

  if (upsertErr || !savedRows || savedRows.length !== upsertRows.length) {
    throw new Error('Session upsert not confirmed');
  }

  let cleanupPending = false;
  try {
    if (staleGroupIds.length > 0) {
      const { data, error } = await db
        .from('activity_logs')
        .delete()
        .eq('user_id', params.userId)
        .in('id', staleGroupIds)
        .select('id');
      if (error) throw error;
      removedLogIds.push(...(data || []).map(r => r.id as string));
      cleanupPending = removedLogIds.length !== staleGroupIds.length;
    } else if (
      !params.existingSessionGroupId &&
      params.wasAlreadyCompleted &&
      params.previousLogDate &&
      params.previousLogDate !== safeRealDate
    ) {
      const { data, error } = await db
        .from('activity_logs')
        .delete()
        .eq('user_id', params.userId)
        .eq('activity_id', params.activityId)
        .eq('log_date', params.previousLogDate)
        .select('id');
      if (error) throw error;
      removedLogIds.push(...(data || []).map(r => r.id as string));
      cleanupPending = removedLogIds.length === 0;
    }
  } catch {
    cleanupPending = true;
  }

  // Progress feedback is best-effort after persistence: never ask the user to
  // re-enter a session solely because updating XP failed.
  const xpDelta = params.wasAlreadyCompleted ? 0 : 50;
  const gamification = await adjustUserXp(params.userId, xpDelta).catch(() => null);
  return { logs: savedRows as ActivityLog[], removedLogIds, gamification, cleanupPending };
}

/**
 * Reschedules an occurrence from `fromDate` to `toDate` WITHOUT duplicating the activity
 * and WITHOUT marking it completed, while preserving `original_scheduled_date` in history.
 */
export async function rescheduleActivityOccurrence(params: {
  userId: string;
  challengeId: string;
  activityId: string;
  fromDate: string;
  toDate: string;
  originalScheduledDate?: string | null;
  notes?: string | null;
}): Promise<ActivityLog | null> {
  if (!params.toDate || params.toDate === params.fromDate) return null;
  const db = conquoDb();
  const nowIso = new Date().toISOString();
  const canonicalOriginDate = params.originalScheduledDate || params.fromDate;

  const { data, error } = await db
    .from('activity_logs')
    .upsert(
      {
        user_id: params.userId,
        challenge_id: params.challengeId,
        activity_id: params.activityId,
        log_date: canonicalOriginDate,
        completed: false,
        occurrence_status: 'rescheduled',
        actual_quantity: null,
        original_scheduled_date: canonicalOriginDate,
        rescheduled_to_date: params.toDate,
        notes: params.notes?.trim() || null,
        completed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'activity_id,log_date' }
    )
    .select(ACTIVITY_LOG_SELECT_COLS)
    .single();

  if (error || !data) {
    console.error('[Conquo Data] Error reprogramando actividad:', error);
    return null;
  }
  return data as ActivityLog;
}

/**
 * Marks an occurrence on `logDate` as "Omitida" (`skipped`) or clears an override/completion
 * back to "Programada".
 */
export async function setActivityOccurrenceSkippedOrClear(params: {
  userId: string;
  challengeId: string;
  activityId: string;
  logDate: string;
  action: 'skip' | 'clear';
  wasCompleted?: boolean;
  existingSessionGroupId?: string | null;
  notes?: string | null;
}): Promise<{ log: ActivityLog | null; removedGroupId?: string | null; gamification: UserGamification }> {
  const db = conquoDb();
  const nowIso = new Date().toISOString();

  if (params.action === 'clear') {
    if (params.existingSessionGroupId) {
      await db
        .from('activity_logs')
        .delete()
        .eq('user_id', params.userId)
        .eq('session_group_id', params.existingSessionGroupId);
    } else {
      await db
        .from('activity_logs')
        .delete()
        .eq('activity_id', params.activityId)
        .eq('log_date', params.logDate);
    }
    const gamification = await adjustUserXp(params.userId, params.wasCompleted ? -50 : 0);
    return {
      log: null,
      removedGroupId: params.existingSessionGroupId || null,
      gamification,
    };
  }

  const { data } = await db
    .from('activity_logs')
    .upsert(
      {
        user_id: params.userId,
        challenge_id: params.challengeId,
        activity_id: params.activityId,
        log_date: params.logDate,
        completed: false,
        occurrence_status: 'skipped',
        actual_quantity: null,
        rescheduled_to_date: null,
        notes: params.notes?.trim() || null,
        completed_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'activity_id,log_date' }
    )
    .select(ACTIVITY_LOG_SELECT_COLS)
    .single();

  const gamification = await adjustUserXp(params.userId, params.wasCompleted ? -50 : 0);
  return { log: (data as ActivityLog) || null, gamification };
}

/** Creates a Guided or Flash Diary Note in conquo_obj.diary_notes — Flows 13, 14, 15 */
export async function createDiaryNoteInDb(
  userId: string,
  params: {
    note_type: 'guided' | 'flash';
    category: AreaLabel | null;
    title?: string;
    content?: string;
    answers?: Record<string, string>;
    intensity?: 'baja' | 'media' | 'alta' | null;
    note_date?: string;
  }
): Promise<{ note: DiaryNote | null; gamification?: UserGamification }> {
  const { data, error } = await conquoDb()
    .from('diary_notes')
    .insert({
      user_id: userId,
      note_type: params.note_type,
      category: params.category,
      title: params.title || null,
      content: params.content || null,
      answers: params.answers || {},
      intensity: params.intensity || null,
      note_date: params.note_date || getLocalDateStr(),
    })
    .select('id, user_id, note_type, category, title, content, answers, intensity, is_favorite, note_date, created_at')
    .single();

  if (error || !data) {
    console.error('[Conquo Data] Error guardando nota:', error);
    return { note: null };
  }

  const gamification = await adjustUserXp(userId, 30);
  return { note: data as DiaryNote, gamification };
}

/** Updates a Diary Note (e.g. categorizing a Flash Note, tags, or toggling Favorite) */
export async function updateDiaryNoteFields(
  noteId: string,
  updates: {
    category?: AreaLabel | null;
    is_favorite?: boolean;
    title?: string;
    content?: string;
    answers?: Record<string, string>;
  }
): Promise<boolean> {
  const { error } = await conquoDb()
    .from('diary_notes')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', noteId);
  return !error;
}

/** Deletes a Diary Note */
export async function deleteDiaryNoteById(noteId: string): Promise<boolean> {
  const { error } = await conquoDb().from('diary_notes').delete().eq('id', noteId);
  return !error;
}

/* ==========================================================================
   TAREAS PUNTUALES CRUD — conquo_obj.tasks (+25 XP & Streak via adjustUserXp)
   ========================================================================== */

const TASK_SELECT_COLS =
  'id, user_id, objective_id, challenge_id, area, title, description, due_date, scheduled_time, priority, status, pause_start, paused_until, completed_date, completed_at, created_at';

export async function createTaskInDb(
  userId: string,
  params: {
    title: string;
    description?: string | null;
    objective_id?: string | null;
    challenge_id?: string | null;
    area?: AreaSlug | null;
    due_date?: string | null;
    scheduled_time?: string | null;
    priority?: TaskPriority;
    status?: TaskStatus;
    pause_start?: string | null;
    paused_until?: string | null;
  }
): Promise<ConquoTask | null> {
  const cleanTitle = params.title.trim();
  if (!cleanTitle) return null;

  const { data, error } = await conquoDb()
    .from('tasks')
    .insert({
      user_id: userId,
      title: cleanTitle,
      description: params.description?.trim() || null,
      objective_id: params.objective_id || null,
      challenge_id: params.challenge_id || null,
      area: params.area || null,
      due_date: params.due_date || null,
      scheduled_time: params.scheduled_time || null,
      priority: params.priority || 'medium',
      status: params.status || 'pending',
      pause_start: params.pause_start ?? null,
      paused_until: params.paused_until ?? null,
    })
    .select(TASK_SELECT_COLS)
    .single();

  if (error || !data) {
    console.error('[Conquo Data] Error creando tarea:', error);
    return null;
  }
  return data as ConquoTask;
}

export async function toggleTaskCompletedInDb(params: {
  userId: string;
  taskId: string;
  currentlyCompleted: boolean;
  completionDate?: string;
}): Promise<{ task: ConquoTask | null; gamification: UserGamification }> {
  const db = conquoDb();
  const nowIso = new Date().toISOString();
  const targetDate = params.completionDate || getLocalDateStr();

  const updatePayload = params.currentlyCompleted
    ? {
        status: 'pending',
        completed_date: null,
        completed_at: null,
        updated_at: nowIso,
      }
    : {
        status: 'completed',
        completed_date: targetDate > getLocalDateStr() ? getLocalDateStr() : targetDate,
        completed_at: nowIso,
        pause_start: null,
        paused_until: null,
        updated_at: nowIso,
      };

  const { data } = await db
    .from('tasks')
    .update(updatePayload)
    .eq('id', params.taskId)
    .select(TASK_SELECT_COLS)
    .single();

  const gamification = await adjustUserXp(params.userId, params.currentlyCompleted ? -25 : 25);
  void recordFutureSelfPactResolutionByTask(
    params.userId,
    params.taskId,
    params.currentlyCompleted ? 'pending' : 'completed',
    nowIso
  );
  return { task: (data as ConquoTask) || null, gamification };
}

export async function updateTaskFields(
  taskId: string,
  updates: {
    title?: string;
    description?: string | null;
    objective_id?: string | null;
    challenge_id?: string | null;
    area?: AreaSlug | null;
    due_date?: string | null;
    scheduled_time?: string | null;
    priority?: TaskPriority;
    status?: TaskStatus;
    pause_start?: string | null;
    paused_until?: string | null;
  }
): Promise<ConquoTask | null> {
  const payload: Record<string, unknown> = {
    ...updates,
    updated_at: new Date().toISOString(),
  };
  if (updates.title !== undefined) {
    payload.title = updates.title.trim();
  }
  if (updates.status === 'pending') {
    payload.pause_start = null;
    payload.paused_until = null;
    payload.completed_date = null;
    payload.completed_at = null;
  } else if (updates.status === 'completed') {
    payload.pause_start = null;
    payload.paused_until = null;
    payload.completed_date = getLocalDateStr();
    payload.completed_at = new Date().toISOString();
  }

  const { data, error } = await conquoDb()
    .from('tasks')
    .update(payload)
    .eq('id', taskId)
    .select(TASK_SELECT_COLS)
    .single();

  if (error || !data) return null;
  return data as ConquoTask;
}

export async function deleteTaskById(taskId: string): Promise<boolean> {
  const { error } = await conquoDb().from('tasks').delete().eq('id', taskId);
  return !error;
}

/** Loads or creates the user's primary Conqui IA conversation & messages — Flows 17 & 18 */
export async function loadOrCreateConquiChat(
  userId: string,
  firstName: string
): Promise<{ conversationId: string; messages: ConquiMessage[] }> {
  const db = conquoDb();

  const { data: convs } = await db
    .from('conqui_conversations')
    .select('id, topic')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(10);

  const generalConv = (convs || []).find(
    c => !c.topic || c.topic === 'chat_general'
  );

  let conversationId = generalConv?.id as string | undefined;

  if (!conversationId) {
    const { data: created } = await db
      .from('conqui_conversations')
      .insert({ user_id: userId, title: 'Chat con Conqui', topic: 'chat_general' })
      .select('id')
      .single();
    conversationId = created?.id;
  }

  if (!conversationId) {
    return { conversationId: '', messages: [] };
  }

  const { data: existingMsgs } = await db
    .from('conqui_messages')
    .select('id, conversation_id, user_id, role, content, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (existingMsgs && existingMsgs.length > 0) {
    return { conversationId, messages: existingMsgs as ConquiMessage[] };
  }

  const greeting = `Qué lindo tenerte acá, ${firstName}. 🚀✨\n\nSoy Conqui, la IA experta en objetivos conscientes de Conquo. Mi misión es pasarte en limpio las ideas, ordenar el caos y diseñar desafíos que funcionen de verdad. 🧠💼\n\nTraé lo que tengas en mente y hablemos de corrido... ¡Podés preguntarme lo que quieras! 💬👇`;

  const { data: seeded } = await db
    .from('conqui_messages')
    .insert({
      conversation_id: conversationId,
      user_id: userId,
      role: 'assistant',
      content: greeting,
    })
    .select('id, conversation_id, user_id, role, content, created_at')
    .single();

  return {
    conversationId,
    messages: seeded ? [seeded as ConquiMessage] : [],
  };
}

/** Sends a message to Conqui IA (persisting both user & Gemini reply in conquo_obj.conqui_messages) */
export async function sendMessageToConqui(params: {
  userId: string;
  firstName: string;
  conversationId: string;
  text: string;
  history: ConquiMessage[];
  objectives?: Objective[];
  challenges?: Challenge[];
  activityLogs?: ActivityLog[];
  tasks?: ConquoTask[];
  customCategories?: UserCategory[];
  todayDateStr?: string;
  gamification?: UserGamification;
  recentDiarySummary?: string;
}): Promise<{ userMsg: ConquiMessage | null; assistantMsg: ConquiMessage | null }> {
  const db = conquoDb();

  const { data: userMsg } = await db
    .from('conqui_messages')
    .insert({
      conversation_id: params.conversationId,
      user_id: params.userId,
      role: 'user',
      content: params.text.trim(),
    })
    .select('id, conversation_id, user_id, role, content, created_at')
    .single();

  const replyText = await generateConquiChatReply({
    firstName: params.firstName,
    text: params.text,
    history: params.history,
    objectives: params.objectives,
    challenges: params.challenges,
    activityLogs: params.activityLogs,
    tasks: params.tasks,
    customCategories: params.customCategories,
    todayDateStr: params.todayDateStr,
    gamification: params.gamification,
    recentDiarySummary: params.recentDiarySummary,
  });

  if (replyText.includes('demora momentánea de conexión')) {
    return {
      userMsg: (userMsg as ConquiMessage) || null,
      assistantMsg: {
        id: `transient-err-${Date.now()}`,
        conversation_id: params.conversationId,
        user_id: params.userId,
        role: 'assistant',
        content: replyText,
        created_at: new Date().toISOString(),
      },
    };
  }

  const { data: assistantMsg } = await db
    .from('conqui_messages')
    .insert({
      conversation_id: params.conversationId,
      user_id: params.userId,
      role: 'assistant',
      content: replyText,
    })
    .select('id, conversation_id, user_id, role, content, created_at')
    .single();

  await db
    .from('conqui_conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', params.conversationId);

  return {
    userMsg: (userMsg as ConquiMessage) || null,
    assistantMsg: (assistantMsg as ConquiMessage) || null,
  };
}

/* ==========================================================================
   RITUAL «TU YO DE +10 AÑOS» CRUD — conquo_obj.future_self_profiles & sessions
   Includes seamless owner-scoped local cache mirroring so the feature works
   100% reliably both before and after running migration 012 in SQL Editor.
   ========================================================================== */

const FUTURE_PROFILE_COLS =
  'id, user_id, base_age, horizon_years, visual_mode, subtlety, source_photo_path, aged_photo_path, non_negotiable_value, biggest_drift_fear, synthetic_backstory, portraits_generated_count, encounters_completed_count, last_encounter_at, consent_accepted_at, updated_at';

const FUTURE_SESSION_COLS =
  'id, user_id, session_number, horizon_years, mode_focus, turns, key_insight, letter_title, letter_body, pact_title, saved_diary_note_id, created_task_id, created_at';

interface LocalFutureSelfMirror {
  profile: FutureSelfProfile | null;
  sessions: FutureSelfSessionRecord[];
}

function getLocalFutureSelfKey(userId: string): string {
  return `conquo_future_self_v1_${userId}`;
}

function getLocalFutureSelfMetricsKey(userId: string): string {
  return `conquo_future_self_metrics_v1_${userId}`;
}

function readLocalFutureSelfMirror(userId: string): LocalFutureSelfMirror {
  if (typeof window === 'undefined' || !userId) {
    return { profile: null, sessions: [] };
  }
  try {
    const raw = window.localStorage.getItem(getLocalFutureSelfKey(userId));
    if (!raw) return { profile: null, sessions: [] };
    const parsed = JSON.parse(raw) as Partial<LocalFutureSelfMirror>;
    return {
      profile: parsed.profile || null,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch {
    return { profile: null, sessions: [] };
  }
}

function writeLocalFutureSelfMirror(userId: string, next: LocalFutureSelfMirror): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(getLocalFutureSelfKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota warnings on large data URLs
  }
}

export async function fetchFutureSelfBundle(userId: string): Promise<{
  profile: FutureSelfProfile | null;
  sessions: FutureSelfSessionRecord[];
}> {
  if (!userId) return { profile: null, sessions: [] };

  const local = readLocalFutureSelfMirror(userId);
  const db = conquoDb();

  const [profRes, sessRes] = await Promise.all([
    db.from('future_self_profiles').select(FUTURE_PROFILE_COLS).eq('user_id', userId).maybeSingle(),
    db
      .from('future_self_sessions')
      .select(FUTURE_SESSION_COLS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(12),
  ]);

  const dbProfile = !profRes.error && profRes.data ? (profRes.data as FutureSelfProfile) : null;
  const dbSessions =
    !sessRes.error && Array.isArray(sessRes.data)
      ? (sessRes.data as FutureSelfSessionRecord[])
      : null;

  const mergedProfile: FutureSelfProfile | null = dbProfile
    ? {
        ...dbProfile,
        include_diary: local.profile?.include_diary ?? true,
        in_progress_draft: local.profile?.in_progress_draft ?? null,
        source_photo_data_url: local.profile?.source_photo_data_url || null,
        aged_photo_data_url: local.profile?.aged_photo_data_url || null,
      }
    : local.profile;

  // Merge DB sessions with any locally stored sessions (deduped by id)
  const sessionMap = new Map<string, FutureSelfSessionRecord>();
  for (const s of dbSessions || []) sessionMap.set(s.id, s);
  for (const s of local.sessions || []) {
    if (!sessionMap.has(s.id)) sessionMap.set(s.id, s);
  }
  const mergedSessions = Array.from(sessionMap.values()).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );

  if (mergedProfile || mergedSessions.length > 0) {
    writeLocalFutureSelfMirror(userId, {
      profile: mergedProfile,
      sessions: mergedSessions,
    });
  }

  return { profile: mergedProfile, sessions: mergedSessions };
}

export async function upsertFutureSelfProfileInDb(
  userId: string,
  patch: {
    base_age?: number | null;
    horizon_years?: number;
    visual_mode?: FutureSelfVisualMode;
    subtlety?: FutureSelfSubtlety;
    include_diary?: boolean;
    in_progress_draft?: FutureSelfInProgressDraft | null;
    source_photo_path?: string | null;
    aged_photo_path?: string | null;
    source_photo_data_url?: string | null;
    aged_photo_data_url?: string | null;
    non_negotiable_value?: string;
    biggest_drift_fear?: string;
    synthetic_backstory?: string;
    portraits_generated_count?: number;
    encounters_completed_count?: number;
    last_encounter_at?: string | null;
    consent_accepted_at?: string | null;
  }
): Promise<FutureSelfProfile> {
  const local = readLocalFutureSelfMirror(userId);
  const nowIso = new Date().toISOString();

  const resolvedBaseAge =
    patch.base_age !== undefined ? patch.base_age : (local.profile?.base_age ?? null);

  const mergedRow: FutureSelfProfile = {
    id: local.profile?.id || `local-fs-${userId}`,
    user_id: userId,
    base_age: resolvedBaseAge,
    horizon_years: patch.horizon_years ?? local.profile?.horizon_years ?? 10,
    visual_mode: patch.visual_mode ?? local.profile?.visual_mode ?? 'editorial_silhouette',
    subtlety: patch.subtlety ?? local.profile?.subtlety ?? 'natural',
    include_diary: patch.include_diary ?? local.profile?.include_diary ?? true,
    in_progress_draft:
      patch.in_progress_draft !== undefined
        ? patch.in_progress_draft
        : (local.profile?.in_progress_draft ?? null),
    source_photo_path:
      patch.source_photo_path !== undefined
        ? patch.source_photo_path
        : (local.profile?.source_photo_path ?? null),
    aged_photo_path:
      patch.aged_photo_path !== undefined
        ? patch.aged_photo_path
        : (local.profile?.aged_photo_path ?? null),
    source_photo_data_url:
      patch.source_photo_data_url !== undefined
        ? patch.source_photo_data_url
        : (local.profile?.source_photo_data_url ?? null),
    aged_photo_data_url:
      patch.aged_photo_data_url !== undefined
        ? patch.aged_photo_data_url
        : (local.profile?.aged_photo_data_url ?? null),
    non_negotiable_value:
      patch.non_negotiable_value ?? local.profile?.non_negotiable_value ?? '',
    biggest_drift_fear: patch.biggest_drift_fear ?? local.profile?.biggest_drift_fear ?? '',
    synthetic_backstory: patch.synthetic_backstory ?? local.profile?.synthetic_backstory ?? '',
    portraits_generated_count:
      patch.portraits_generated_count ?? local.profile?.portraits_generated_count ?? 0,
    encounters_completed_count:
      patch.encounters_completed_count ?? local.profile?.encounters_completed_count ?? 0,
    last_encounter_at:
      patch.last_encounter_at !== undefined
        ? patch.last_encounter_at
        : (local.profile?.last_encounter_at ?? null),
    consent_accepted_at:
      patch.consent_accepted_at !== undefined
        ? patch.consent_accepted_at
        : (local.profile?.consent_accepted_at ?? null),
    updated_at: nowIso,
  };

  // Note: legacy DB constraint before migration 012 update might require non-null integer base_age;
  // only send non-null base_age to DB if legacy constraint rejects null, preserving null in mergedRow.
  const dbPayload: Record<string, unknown> = {
    user_id: userId,
    base_age: mergedRow.base_age,
    horizon_years: mergedRow.horizon_years,
    visual_mode: mergedRow.visual_mode,
    subtlety: mergedRow.subtlety,
    source_photo_path: mergedRow.source_photo_path,
    aged_photo_path: mergedRow.aged_photo_path,
    non_negotiable_value: mergedRow.non_negotiable_value,
    biggest_drift_fear: mergedRow.biggest_drift_fear,
    synthetic_backstory: mergedRow.synthetic_backstory,
    portraits_generated_count: mergedRow.portraits_generated_count,
    encounters_completed_count: mergedRow.encounters_completed_count,
    last_encounter_at: mergedRow.last_encounter_at,
    consent_accepted_at: mergedRow.consent_accepted_at,
    updated_at: nowIso,
  };

  const { data, error } = await conquoDb()
    .from('future_self_profiles')
    .upsert(dbPayload, { onConflict: 'user_id' })
    .select(FUTURE_PROFILE_COLS)
    .single();

  const finalProfile: FutureSelfProfile =
    !error && data
      ? {
          ...(data as FutureSelfProfile),
          base_age: mergedRow.base_age,
          include_diary: mergedRow.include_diary,
          in_progress_draft: mergedRow.in_progress_draft,
          source_photo_data_url: mergedRow.source_photo_data_url,
          aged_photo_data_url: mergedRow.aged_photo_data_url,
        }
      : mergedRow;

  writeLocalFutureSelfMirror(userId, {
    profile: finalProfile,
    sessions: local.sessions,
  });

  return finalProfile;
}

export async function saveFutureSelfInProgressDraft(
  userId: string,
  draft: FutureSelfInProgressDraft | null
): Promise<void> {
  const local = readLocalFutureSelfMirror(userId);
  if (!local.profile && !draft) return;
  const nowIso = new Date().toISOString();
  const nextProfile: FutureSelfProfile = local.profile
    ? { ...local.profile, in_progress_draft: draft, updated_at: nowIso }
    : {
        id: `local-fs-${userId}`,
        user_id: userId,
        base_age: draft?.baseAge ?? null,
        horizon_years: draft?.horizonYears ?? 10,
        visual_mode: draft?.visualMode ?? 'editorial_silhouette',
        subtlety: 'natural',
        include_diary: draft?.includeDiary ?? true,
        source_photo_path: null,
        aged_photo_path: null,
        non_negotiable_value: draft?.nonNegotiableValue ?? '',
        biggest_drift_fear: draft?.biggestDriftFear ?? '',
        synthetic_backstory: draft?.syntheticBackstory ?? '',
        in_progress_draft: draft,
        portraits_generated_count: 0,
        encounters_completed_count: 0,
        last_encounter_at: null,
        consent_accepted_at: null,
        updated_at: nowIso,
      };
  writeLocalFutureSelfMirror(userId, {
    profile: nextProfile,
    sessions: local.sessions,
  });
}

export async function saveFutureSelfSessionInDb(
  userId: string,
  params: {
    existing_session_id?: string | null;
    session_number: number;
    horizon_years: number;
    mode_focus: FutureSelfFocusMode;
    turns: FutureSelfTurn[];
    key_insight: string;
    letter_title: string | null;
    letter_body: string | null;
    pact_title: string | null;
    saved_diary_note_id?: string | null;
    created_task_id?: string | null;
  }
): Promise<{ session: FutureSelfSessionRecord; gamification?: UserGamification }> {
  const nowIso = new Date().toISOString();
  const local = readLocalFutureSelfMirror(userId);

  if (params.existing_session_id) {
    const existingLocal = local.sessions.find(s => s.id === params.existing_session_id);
    const updatedPatch = {
      letter_title: params.letter_title ?? existingLocal?.letter_title ?? null,
      letter_body: params.letter_body ?? existingLocal?.letter_body ?? null,
      pact_title: params.pact_title ?? existingLocal?.pact_title ?? null,
      saved_diary_note_id:
        params.saved_diary_note_id !== undefined
          ? params.saved_diary_note_id
          : (existingLocal?.saved_diary_note_id ?? null),
      created_task_id:
        params.created_task_id !== undefined
          ? params.created_task_id
          : (existingLocal?.created_task_id ?? null),
    };

    if (!params.existing_session_id.startsWith('local-sess-')) {
      await conquoDb()
        .from('future_self_sessions')
        .update(updatedPatch)
        .eq('id', params.existing_session_id);
    }

    const updatedSession: FutureSelfSessionRecord = {
      ...(existingLocal || {
        id: params.existing_session_id,
        user_id: userId,
        session_number: params.session_number,
        horizon_years: params.horizon_years,
        mode_focus: params.mode_focus,
        turns: params.turns,
        key_insight: params.key_insight,
        created_at: nowIso,
      }),
      ...updatedPatch,
    };

    const nextSessions = [
      updatedSession,
      ...local.sessions.filter(s => s.id !== updatedSession.id),
    ].slice(0, 12);
    writeLocalFutureSelfMirror(userId, {
      profile: local.profile,
      sessions: nextSessions,
    });
    return { session: updatedSession };
  }

  const { data, error } = await conquoDb()
    .from('future_self_sessions')
    .insert({
      user_id: userId,
      session_number: params.session_number,
      horizon_years: params.horizon_years,
      mode_focus: params.mode_focus,
      turns: params.turns,
      key_insight: params.key_insight,
      letter_title: params.letter_title,
      letter_body: params.letter_body,
      pact_title: params.pact_title,
      saved_diary_note_id: params.saved_diary_note_id ?? null,
      created_task_id: params.created_task_id ?? null,
    })
    .select(FUTURE_SESSION_COLS)
    .single();

  const session: FutureSelfSessionRecord =
    !error && data
      ? (data as FutureSelfSessionRecord)
      : {
          id: `local-sess-${Date.now()}`,
          user_id: userId,
          session_number: params.session_number,
          horizon_years: params.horizon_years,
          mode_focus: params.mode_focus,
          turns: params.turns,
          key_insight: params.key_insight,
          letter_title: params.letter_title,
          letter_body: params.letter_body,
          pact_title: params.pact_title,
          saved_diary_note_id: params.saved_diary_note_id ?? null,
          created_task_id: params.created_task_id ?? null,
          created_at: nowIso,
        };

  const nextSessions = [session, ...local.sessions.filter(s => s.id !== session.id)].slice(0, 12);
  writeLocalFutureSelfMirror(userId, {
    profile: local.profile,
    sessions: nextSessions,
  });

  const gamification = await adjustUserXp(userId, 40);
  return { session, gamification };
}

export async function updateFutureSelfSessionLinksInDb(
  userId: string,
  sessionId: string,
  patch: {
    saved_diary_note_id?: string | null;
    created_task_id?: string | null;
  }
): Promise<void> {
  const local = readLocalFutureSelfMirror(userId);
  const updatedSessions = local.sessions.map(s =>
    s.id === sessionId ? { ...s, ...patch } : s
  );
  writeLocalFutureSelfMirror(userId, {
    profile: local.profile,
    sessions: updatedSessions,
  });

  if (!sessionId.startsWith('local-sess-')) {
    await conquoDb().from('future_self_sessions').update(patch).eq('id', sessionId);
  }
}

export async function purgeFutureSelfDataInDb(
  userId: string,
  authId?: string
): Promise<void> {
  const local = readLocalFutureSelfMirror(userId);
  const paths = [local.profile?.source_photo_path, local.profile?.aged_photo_path];

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(getLocalFutureSelfKey(userId));
    } catch {
      // ignore
    }
  }

  await Promise.all([
    deleteFutureSelfPortraitsFromStorage(authId, paths),
    conquoDb().from('future_self_sessions').delete().eq('user_id', userId),
    conquoDb().from('future_self_profiles').delete().eq('user_id', userId),
  ]);
}

/* ==========================================================================
   DESCRIPTIVE PRODUCT METRICS (STRICT ZERO-PII)
   Tracks ONLY: inicio, pacto elegido, pacto completado <= 7d, separated by
   con foto vs. sin foto. NEVER sends or stores photos, Diary text, or chat text.
   ========================================================================== */

const ALLOWED_METRIC_KEYS: ReadonlySet<string> = new Set([
  'encounterId',
  'visualMode',
  'diaryIncluded',
  'startedAt',
  'pactChosenAt',
  'pactTaskId',
  'pactResolution',
  'pactCompletedAt',
  'completedWithin7d',
]);

export function sanitizeFutureSelfMetricZeroPii(
  rec: FutureSelfMetricRecord
): FutureSelfMetricRecord {
  const clean: FutureSelfMetricRecord = {
    encounterId: String(rec.encounterId || '').slice(0, 64),
    visualMode: rec.visualMode === 'photo' ? 'photo' : 'editorial_silhouette',
    diaryIncluded: Boolean(rec.diaryIncluded),
    startedAt: String(rec.startedAt || new Date().toISOString()).slice(0, 32),
    pactChosenAt: rec.pactChosenAt ? String(rec.pactChosenAt).slice(0, 32) : null,
    pactTaskId: rec.pactTaskId ? String(rec.pactTaskId).slice(0, 64) : null,
    pactResolution: rec.pactResolution || null,
    pactCompletedAt: rec.pactCompletedAt ? String(rec.pactCompletedAt).slice(0, 32) : null,
    completedWithin7d: Boolean(rec.completedWithin7d),
  };

  for (const k of Object.keys(clean)) {
    if (!ALLOWED_METRIC_KEYS.has(k)) {
      delete (clean as unknown as Record<string, unknown>)[k];
    }
  }
  return clean;
}

function readLocalMetricRecords(userId: string): FutureSelfMetricRecord[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(getLocalFutureSelfMetricsKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeFutureSelfMetricZeroPii);
  } catch {
    return [];
  }
}

function writeLocalMetricRecords(userId: string, records: FutureSelfMetricRecord[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    const sanitized = records.map(sanitizeFutureSelfMetricZeroPii).slice(0, 100);
    window.localStorage.setItem(getLocalFutureSelfMetricsKey(userId), JSON.stringify(sanitized));
  } catch {
    // ignore
  }
}

export async function recordFutureSelfEncounterStart(params: {
  userId: string;
  encounterId: string;
  visualMode: FutureSelfVisualMode;
  diaryIncluded: boolean;
  startedAt?: string;
}): Promise<void> {
  const existing = readLocalMetricRecords(params.userId);
  if (existing.some(r => r.encounterId === params.encounterId)) return;

  const entry = sanitizeFutureSelfMetricZeroPii({
    encounterId: params.encounterId,
    visualMode: params.visualMode,
    diaryIncluded: params.diaryIncluded,
    startedAt: params.startedAt || new Date().toISOString(),
    pactChosenAt: null,
    pactTaskId: null,
    pactResolution: null,
    pactCompletedAt: null,
    completedWithin7d: false,
  });

  writeLocalMetricRecords(params.userId, [entry, ...existing]);

  await conquoDb()
    .from('future_self_metrics')
    .upsert(
      {
        encounter_id: entry.encounterId,
        user_id: params.userId,
        visual_mode: entry.visualMode,
        diary_included: entry.diaryIncluded,
        started_at: entry.startedAt,
      },
      { onConflict: 'encounter_id' }
    )
    .then(() => null, () => null);
}

export async function recordFutureSelfPactChosen(params: {
  userId: string;
  encounterId: string;
  visualMode: FutureSelfVisualMode;
  diaryIncluded: boolean;
  pactTaskId: string | null;
  chosenAt?: string;
}): Promise<void> {
  const chosenIso = params.chosenAt || new Date().toISOString();
  const list = readLocalMetricRecords(params.userId);
  const idx = list.findIndex(r => r.encounterId === params.encounterId);

  const updatedEntry: FutureSelfMetricRecord = sanitizeFutureSelfMetricZeroPii(
    idx >= 0
      ? {
          ...list[idx],
          pactChosenAt: chosenIso,
          pactTaskId: params.pactTaskId,
          pactResolution: 'pending',
        }
      : {
          encounterId: params.encounterId,
          visualMode: params.visualMode,
          diaryIncluded: params.diaryIncluded,
          startedAt: chosenIso,
          pactChosenAt: chosenIso,
          pactTaskId: params.pactTaskId,
          pactResolution: 'pending',
          pactCompletedAt: null,
          completedWithin7d: false,
        }
  );

  const next =
    idx >= 0
      ? list.map((item, i) => (i === idx ? updatedEntry : item))
      : [updatedEntry, ...list];
  writeLocalMetricRecords(params.userId, next);

  await conquoDb()
    .from('future_self_metrics')
    .upsert(
      {
        encounter_id: updatedEntry.encounterId,
        user_id: params.userId,
        visual_mode: updatedEntry.visualMode,
        diary_included: updatedEntry.diaryIncluded,
        started_at: updatedEntry.startedAt,
        pact_chosen_at: updatedEntry.pactChosenAt,
        pact_task_id: updatedEntry.pactTaskId,
        pact_resolution: 'pending',
      },
      { onConflict: 'encounter_id' }
    )
    .then(() => null, () => null);
}

export async function recordFutureSelfPactResolutionByTask(
  userId: string,
  taskId: string,
  resolution: FutureSelfPactResolution,
  eventAtIso: string = new Date().toISOString()
): Promise<void> {
  if (!userId || !taskId) return;
  const list = readLocalMetricRecords(userId);
  const target = list.find(r => r.pactTaskId === taskId);
  if (!target) return;

  let within7d = false;
  if (resolution === 'completed' && target.pactChosenAt) {
    const diffMs = new Date(eventAtIso).getTime() - new Date(target.pactChosenAt).getTime();
    within7d = diffMs >= -60_000 && diffMs <= 7 * 86_400_000;
  }

  const nextEntry = sanitizeFutureSelfMetricZeroPii({
    ...target,
    pactResolution: resolution,
    pactCompletedAt: resolution === 'completed' ? eventAtIso : null,
    completedWithin7d: resolution === 'completed' ? within7d : false,
  });

  writeLocalMetricRecords(
    userId,
    list.map(r => (r.encounterId === nextEntry.encounterId ? nextEntry : r))
  );

  await conquoDb()
    .from('future_self_metrics')
    .update({
      pact_resolution: nextEntry.pactResolution,
      pact_completed_at: nextEntry.pactCompletedAt,
      completed_within_7d: nextEntry.completedWithin7d,
    })
    .eq('encounter_id', nextEntry.encounterId)
    .then(() => null, () => null);
}

export function computeFutureSelfDescriptiveSummary(
  records: FutureSelfMetricRecord[]
): FutureSelfDescriptiveSummary {
  const empty = () => ({ starts: 0, pactsChosen: 0, pactsCompletedWithin7d: 0 });
  const withPhoto = empty();
  const withoutPhoto = empty();

  for (const r of records) {
    const bucket = r.visualMode === 'photo' ? withPhoto : withoutPhoto;
    bucket.starts += 1;
    if (r.pactChosenAt) bucket.pactsChosen += 1;
    if (r.completedWithin7d) bucket.pactsCompletedWithin7d += 1;
  }

  return {
    withPhoto,
    withoutPhoto,
    total: {
      starts: withPhoto.starts + withoutPhoto.starts,
      pactsChosen: withPhoto.pactsChosen + withoutPhoto.pactsChosen,
      pactsCompletedWithin7d:
        withPhoto.pactsCompletedWithin7d + withoutPhoto.pactsCompletedWithin7d,
    },
  };
}

export function getLocalFutureSelfMetricsSummary(
  userId: string
): { records: FutureSelfMetricRecord[]; summary: FutureSelfDescriptiveSummary } {
  const records = readLocalMetricRecords(userId);
  return { records, summary: computeFutureSelfDescriptiveSummary(records) };
}
