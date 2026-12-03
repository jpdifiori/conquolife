import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import {
  detectObjectiveScheduleConflicts,
  formatMetricNumber,
  inferActivityDiscipline,
} from '../lib/execution-engine';
import { prefersReducedMotion, useChatStreamScroll, useSheetExit } from '../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../lib/speech';
import { buildAllAreas } from '../data/areas';
import {
  getAreaLabel,
  getAreaSubtopics,
  getLocalDateStr,
  resolveObjectiveDisplayTitle,
  type ActionKind,
  type ActionLogMode,
  type AreaSlug,
  type Challenge,
  type ConquoTask,
  type Objective,
  type ObjectiveDraftSession,
  type UserCategory,
} from '../types/conquo';
import {
  createObjectiveAndChallenge,
  generateChallengeDraftWithAI,
  upsertUserOnboardingProgress,
  type GeneratedChallengeDraft,
} from '../services/conquo-data';
import {
  computeMissingCreatorFields,
  getObjectiveAgent,
  getSubtopicStarterIdeas,
  nextObjectiveQuestionWithConqui,
  refineChallengeDraftWithConqui,
  refineObjectiveStatementWithConqui,
  startObjectiveInterviewWithConqui,
  type InterviewTurnItem,
  type MissingCreatorField,
  type ObjectiveRefinementSuggestion,
} from '../services/conqui-agent';
import './ObjectiveCreatorSheet.css';

interface ObjectiveCreatorSheetProps {
  userId: string;
  firstName: string;
  intent?: 'objective' | 'challenge';
  existingObjective?: Objective;
  existingObjectives?: Objective[];
  initialArea?: AreaSlug;
  initialTopic?: string;
  initialStatement?: string;
  resumeDraft?: ObjectiveDraftSession;
  existingChallenges?: Challenge[];
  customCategories?: UserCategory[];
  onOpenCreateCategory?: () => void;
  onDraftChanged?: (draft: ObjectiveDraftSession | null) => void;
  onClose: () => void;
  onCreated: (challenge: Challenge, createdTasks?: ConquoTask[]) => void;
}

type CreatorStep =
  | 'pick-objective'
  | 'area'
  | 'subtopic'
  | 'statement'
  | 'challenge-setup'
  | 'conqui'
  | 'ready';
type RocketOverlayMode = null | 'analyzing' | 'creating' | 'saved';
type RocketPhase = 'launching' | 'exiting';
type ChallengeCreationMode = 'ai' | 'manual';

interface ManualActivityInput {
  title: string;
  days_of_week: number[];
  scheduled_time: string;
  action_kind: ActionKind;
  planned_quantity_str: string;
  quantity_unit: string;
}

const CREATOR_STEP_ORDER: Record<CreatorStep, number> = {
  'pick-objective': -1,
  area: 0,
  subtopic: 1,
  statement: 2,
  'challenge-setup': 2,
  conqui: 3,
  ready: 4,
};

const FRONT_QUICK_CHIPS = ['Carrera', 'Fuerza', 'Alimentación', 'Ahorro', 'Vínculo', 'Hábito'];

const CHALLENGE_FOCUS_CHIPS = [
  'Base de carrera 3 salidas por semana',
  'Fuerza y estabilidad 2 sesiones semanales',
  'Acordar pauta nutricional con profesional y probarla',
];

const DISCIPLINE_OPTIONS: {
  kind: ActionKind;
  label: string;
  metricKey: string;
  metricLabel: string;
  defaultUnit: string;
  logMode: ActionLogMode;
}[] = [
  {
    kind: 'run',
    label: 'Carrera (salidas / km)',
    metricKey: 'carrera',
    metricLabel: 'salidas',
    defaultUnit: 'km',
    logMode: 'distance_note',
  },
  {
    kind: 'strength',
    label: 'Fuerza (sesiones)',
    metricKey: 'fuerza',
    metricLabel: 'sesiones de fuerza',
    defaultUnit: '',
    logMode: 'check_note',
  },
  {
    kind: 'nutrition',
    label: 'Alimentación (pauta)',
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
    label: 'Relaciones',
    metricKey: 'relaciones',
    metricLabel: 'espacios de vínculo',
    defaultUnit: '',
    logMode: 'qualitative_note',
  },
  {
    kind: 'session',
    label: 'Sesión general',
    metricKey: 'sesiones',
    metricLabel: 'sesiones',
    defaultUnit: '',
    logMode: 'check_note',
  },
];

interface ChatLogEntry {
  id: string;
  sender: 'ai' | 'user';
  stepBadge?: string;
  numberEmoji?: string;
  text: string;
  time: string;
}

const STEP_EMOJIS = ['1️⃣', '2️⃣', '3️⃣'];

const DAY_PILLS = [
  { day: 1, label: 'L', full: 'Lun' },
  { day: 2, label: 'M', full: 'Mar' },
  { day: 3, label: 'X', full: 'Mié' },
  { day: 4, label: 'J', full: 'Jue' },
  { day: 5, label: 'V', full: 'Vie' },
  { day: 6, label: 'S', full: 'Sáb' },
  { day: 0, label: 'D', full: 'Dom' },
];

const QUICK_REFINE_CHIPS = [
  'Hacelo más liviano para empezar',
  'Mové las sesiones a martes, jueves y domingo',
  'Dejá el volumen en km por definir',
];

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function isImeComposing(e: React.KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

function parseOptionalNumeric(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function buildHydratedChatEntries(session?: ObjectiveDraftSession): ChatLogEntry[] {
  if (!session) return [];
  const t = nowTimeLabel();
  const entries: ChatLogEntry[] = [];
  const turns = session.completedTurns || [];
  const totalQ = Math.max(1, turns.length + (session.interviewComplete ? 0 : 1));
  if (session.interviewGreeting) {
    entries.push({ id: 'greeting', sender: 'ai', text: session.interviewGreeting, time: t });
  }
  turns.forEach((turn, idx) => {
    entries.push({
      id: `q-${turn.stepNumber}-${idx}`,
      sender: 'ai',
      stepBadge: `${turn.stepNumber} de ${totalQ}`,
      numberEmoji: STEP_EMOJIS[Math.min(2, Math.max(0, turn.stepNumber - 1))],
      text: turn.question,
      time: t,
    });
    entries.push({
      id: `u-${turn.stepNumber}-${idx}`,
      sender: 'user',
      text: turn.answer,
      time: t,
    });
  });
  if (session.interviewComplete) {
    entries.push({
      id: 'done-hydrated',
      sender: 'ai',
      stepBadge: `${totalQ} de ${totalQ}`,
      text: '¡Listo! Ya tengo los datos clave para proponerte una semana editable.',
      time: t,
    });
  } else if (session.currentQuestion) {
    const stepNum = session.currentStepNumber || turns.length + 1;
    entries.push({
      id: `q-cur-${stepNum}`,
      sender: 'ai',
      stepBadge: `${stepNum} de ${totalQ}`,
      numberEmoji: STEP_EMOJIS[Math.min(2, Math.max(0, stepNum - 1))],
      text: session.currentQuestion,
      time: t,
    });
  }
  return entries;
}

export function ObjectiveCreatorSheet({
  userId,
  firstName,
  intent = 'objective',
  existingObjective,
  existingObjectives = [],
  initialArea,
  initialTopic,
  initialStatement,
  resumeDraft,
  existingChallenges = [],
  customCategories = [],
  onOpenCreateCategory,
  onDraftChanged,
  onClose,
  onCreated,
}: ObjectiveCreatorSheetProps) {
  const { backdropRef, requestClose } = useSheetExit(onClose);

  const availableObjectives = useMemo(() => {
    const map = new Map<string, Objective>();
    for (const o of existingObjectives) {
      if (o.status !== 'archived') map.set(o.id, o);
    }
    for (const ch of existingChallenges) {
      if (ch.objective && ch.objective.status !== 'archived' && !map.has(ch.objective.id)) {
        map.set(ch.objective.id, ch.objective);
      }
    }
    return Array.from(map.values());
  }, [existingObjectives, existingChallenges]);

  const [linkedObjective, setLinkedObjective] = useState<Objective | undefined>(existingObjective);
  const [showAllAreasInPicker, setShowAllAreasInPicker] = useState<boolean>(false);

  const initialAreaObjectives = useMemo(
    () =>
      initialArea
        ? availableObjectives.filter(o => o.area === initialArea)
        : availableObjectives,
    [availableObjectives, initialArea]
  );

  const resolvedStartArea =
    existingObjective?.area || resumeDraft?.area || initialArea || 'bienestar';
  const resolvedStartTopic =
    existingObjective?.topic ||
    resumeDraft?.topic ||
    initialTopic ||
    (existingObjective || initialStatement
      ? getAreaSubtopics(resolvedStartArea, customCategories)[0]?.title || 'Hábito consciente'
      : '');

  const [step, setStep] = useState<CreatorStep>(() => {
    if (resumeDraft?.step) return resumeDraft.step;
    if (existingObjective) return 'challenge-setup';
    if (intent === 'challenge') {
      if (initialArea) {
        return initialAreaObjectives.length > 0 ? 'pick-objective' : 'subtopic';
      }
      return availableObjectives.length > 0 ? 'pick-objective' : 'area';
    }
    if (initialStatement || initialTopic) return 'statement';
    return initialArea ? 'subtopic' : 'area';
  });
  const [stepDir, setStepDir] = useState<'forward' | 'backward'>('forward');
  const [area, setArea] = useState<AreaSlug>(resolvedStartArea);
  const [topic, setTopic] = useState<string>(resolvedStartTopic);

  // Destination (Objective) vs. Supporting Habit (4-Week Block) fields
  const [rawObjective, setRawObjective] = useState<string>(
    resumeDraft?.rawObjective || (!existingObjective ? initialStatement : '') || ''
  );
  const [successCriteria, setSuccessCriteria] = useState<string>('');
  const [targetDate, setTargetDate] = useState<string>('');
  const [targetDateTbd, setTargetDateTbd] = useState<boolean>(false);
  const [targetPeriodLabel, setTargetPeriodLabel] = useState<string>('');
  const [isMeasurable, setIsMeasurable] = useState<boolean>(false);
  const [metricName, setMetricName] = useState<string>('');
  const [metricUnit, setMetricUnit] = useState<string>('');
  const [baselineValueStr, setBaselineValueStr] = useState<string>('');
  const [targetValueStr, setTargetValueStr] = useState<string>('');

  // Supporting habit / block intake fields
  const [supportingHabit, setSupportingHabit] = useState<string>('');
  const [frontLabel, setFrontLabel] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(() => getLocalDateStr());
  const [baselineNote, setBaselineNote] = useState<string>('');
  const [availabilityNote, setAvailabilityNote] = useState<string>('');

  const [showTip, setShowTip] = useState<boolean>(false);

  // Dedicated Challenge Setup state when adding a parallel Challenge to an existing Objective
  const [challengeMode, setChallengeMode] = useState<ChallengeCreationMode>('ai');
  const [challengeFocus, setChallengeFocus] = useState<string>(
    existingObjective && initialStatement ? initialStatement : ''
  );
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualOutcome, setManualOutcome] = useState<string>('');
  const [manualActivities, setManualActivities] = useState<ManualActivityInput[]>([
    {
      title: '',
      days_of_week: [1, 3, 5],
      scheduled_time: '08:00',
      action_kind: 'session',
      planned_quantity_str: '',
      quantity_unit: '',
    },
  ]);
  const [manualOneOffTask, setManualOneOffTask] = useState<string>('');
  const [saveError, setSaveError] = useState<string | null>(null);

  // Step 2 AI statement refiner
  const [refiningStatement, setRefiningStatement] = useState<boolean>(false);
  const [statementSuggestion, setStatementSuggestion] =
    useState<ObjectiveRefinementSuggestion | null>(null);

  // Rocket transition overlay
  const [rocketMode, setRocketMode] = useState<RocketOverlayMode>(null);
  const [rocketPhase, setRocketPhase] = useState<RocketPhase>('launching');

  const goToCreatorStep = useCallback(
    (next: CreatorStep) => {
      setSaveError(null);
      setStepDir(CREATOR_STEP_ORDER[next] >= CREATOR_STEP_ORDER[step] ? 'forward' : 'backward');
      setStep(next);
    },
    [step]
  );

  const launchRocket = useCallback((mode: Exclude<RocketOverlayMode, null>) => {
    setRocketPhase('launching');
    setRocketMode(mode);
  }, []);

  const exitRocket = useCallback(async () => {
    if (!prefersReducedMotion()) {
      setRocketPhase('exiting');
      await new Promise(resolve => window.setTimeout(resolve, 260));
    }
    setRocketMode(null);
    setRocketPhase('launching');
  }, []);

  // Step 3 Adaptive Conqui Interview (ONLY missing fields: 1..3 max!)
  const [missingQueue, setMissingQueue] = useState<MissingCreatorField[]>([]);
  const [totalQuestionsCount, setTotalQuestionsCount] = useState<number>(1);
  const [interviewGreeting, setInterviewGreeting] = useState<string>(
    resumeDraft?.interviewGreeting || ''
  );
  const [chatEntries, setChatEntries] = useState<ChatLogEntry[]>(() =>
    buildHydratedChatEntries(resumeDraft)
  );
  const [completedTurns, setCompletedTurns] = useState<InterviewTurnItem[]>(
    resumeDraft?.completedTurns || []
  );
  const [currentStepNumber, setCurrentStepNumber] = useState<number>(
    resumeDraft?.currentStepNumber || 1
  );
  const [currentQuestion, setCurrentQuestion] = useState<string>(
    resumeDraft?.currentQuestion || ''
  );
  const [quickSuggestions, setQuickSuggestions] = useState<string[]>(
    resumeDraft?.quickSuggestions || []
  );
  const [coachTip, setCoachTip] = useState<string>(resumeDraft?.coachTip || '');
  const [interviewComplete, setInterviewComplete] = useState<boolean>(
    Boolean(resumeDraft?.interviewComplete)
  );
  const [currentAnswer, setCurrentAnswer] = useState<string>('');
  const [thinkingTurn, setThinkingTurn] = useState<boolean>(false);
  const [showHelpPanel, setShowHelpPanel] = useState<boolean>(false);

  // Voice dictation
  const [listening, setListening] = useState<boolean>(false);
  const recognitionRef = useRef<SpeechSessionHandle | null>(null);

  // Step 4 Editable Week Preview ("ready")
  const [draft, setDraft] = useState<GeneratedChallengeDraft | null>(
    (resumeDraft?.draft as GeneratedChallengeDraft) || null
  );
  const [editingTitle, setEditingTitle] = useState<boolean>(false);
  const [newActTitle, setNewActTitle] = useState<string>('');
  const [newTaskTitle, setNewTaskTitle] = useState<string>('');
  const [refineInput, setRefineInput] = useState<string>('');
  const [refiningDraft, setRefiningDraft] = useState<boolean>(false);
  const [ackConflicts, setAckConflicts] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const savedSuccessfullyRef = useRef<boolean>(false);

  const allAreas = buildAllAreas(customCategories);
  const areaLabel = getAreaLabel(area, customCategories);
  const activeAgent = getObjectiveAgent(area, areaLabel);
  const subtopicGuide = activeAgent.getSubtopicGuide(topic);
  const starterIdeas = topic ? getSubtopicStarterIdeas(area, topic, areaLabel) : [];

  const siblingChallenges = useMemo(
    () =>
      linkedObjective
        ? existingChallenges.filter(c => c.objective_id === linkedObjective.id)
        : [],
    [existingChallenges, linkedObjective]
  );

  const linkedObjectiveTitle = useMemo(
    () =>
      linkedObjective
        ? resolveObjectiveDisplayTitle(linkedObjective, siblingChallenges[0])
        : '',
    [linkedObjective, siblingChallenges]
  );

  // Reset conflict acknowledgement whenever draft activities change
  useEffect(() => {
    setAckConflicts(false);
  }, [draft?.activities]);

  // Live pre-save conflict & consolidated week calendar detector (Section 4.3)
  const conflictReport = useMemo(() => {
    if (!draft) return { warnings: [], weekPreview: [] };
    return detectObjectiveScheduleConflicts({
      objectiveId: linkedObjective?.id || null,
      existingChallenges,
      candidateFront: draft.frontLabel || frontLabel || null,
      candidateTitle: draft.title,
      candidateActivities: draft.activities,
    });
  }, [draft, linkedObjective, existingChallenges, frontLabel]);

  // Live weekly totals per metric in the Editable Week Preview (Section 4.2)
  const liveWeeklyTotals = useMemo(() => {
    if (!draft) return [];
    const buckets = new Map<
      string,
      {
        label: string;
        sessions: number;
        unit: string | null;
        sumQty: number;
        hasQty: boolean;
        hasTbd: boolean;
      }
    >();

    for (const act of draft.activities) {
      const disc = inferActivityDiscipline(
        {
          title: act.title,
          description: act.description || null,
          action_kind: act.action_kind,
          metric_key: act.metric_key,
          metric_label: act.metric_label,
          quantity_unit: act.quantity_unit,
          planned_quantity: act.planned_quantity,
          log_mode: act.log_mode,
        },
        { title: draft.title, front_label: draft.frontLabel || frontLabel || null, area }
      );
      const count = act.days_of_week.length;
      const unit = act.quantity_unit || disc.quantityUnit;
      const cur = buckets.get(disc.metricKey) || {
        label: disc.metricLabel,
        sessions: 0,
        unit,
        sumQty: 0,
        hasQty: false,
        hasTbd: false,
      };
      cur.sessions += count;
      if (act.planned_quantity != null && Number.isFinite(Number(act.planned_quantity))) {
        cur.hasQty = true;
        cur.sumQty += Number(act.planned_quantity) * count;
      } else if (unit || disc.logMode === 'distance_note') {
        cur.hasTbd = true;
      }
      buckets.set(disc.metricKey, cur);
    }

    return Array.from(buckets.entries()).map(([key, b]) => {
      const sessTxt = `${b.sessions} ${b.label}/sem`;
      if (b.hasQty && b.unit) {
        return {
          key,
          text: `${sessTxt} · ${formatMetricNumber(b.sumQty)} ${b.unit}${
            b.hasTbd ? ' (+ tramos por definir)' : ' previstos'
          }`,
        };
      }
      if (b.hasTbd) {
        return {
          key,
          text: `${sessTxt} · ${b.unit || 'volumen'} por definir`,
        };
      }
      return { key, text: sessTxt };
    });
  }, [draft, frontLabel, area]);

  const chatStreamRef = useChatStreamScroll({
    hasContent: step === 'conqui' && chatEntries.length > 0,
    keepAtTop: completedTurns.length === 0 && !thinkingTurn && !interviewComplete,
    depKey: `${step}:${chatEntries.length}:${thinkingTurn ? 1 : 0}:${interviewComplete ? 1 : 0}:${showHelpPanel ? 1 : 0}`,
  });

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  // Auto-save in-progress ObjectiveDraftSession
  useEffect(() => {
    if (
      !userId ||
      savedSuccessfullyRef.current ||
      linkedObjective ||
      step === 'pick-objective' ||
      step === 'challenge-setup'
    ) {
      return;
    }
    const hasMeaningfulProgress =
      rawObjective.trim().length >= 3 || completedTurns.length > 0 || Boolean(draft);
    if (!hasMeaningfulProgress) return;

    const snapshot: ObjectiveDraftSession = {
      step,
      area,
      topic,
      rawObjective,
      interviewGreeting,
      completedTurns,
      currentStepNumber,
      currentQuestion,
      quickSuggestions,
      coachTip,
      interviewComplete,
      draft: draft
        ? {
            title: draft.title,
            statement: draft.statement,
            motivation: draft.motivation,
            coachSummary: draft.coachSummary,
            activities: draft.activities,
            resources: draft.resources,
          }
        : null,
      savedAt: new Date().toISOString(),
    };

    const timer = window.setTimeout(() => {
      if (savedSuccessfullyRef.current) return;
      onDraftChanged?.(snapshot);
      void upsertUserOnboardingProgress(userId, {
        selected_area: area,
        selected_topic: topic || undefined,
        onboarding_step: CREATOR_STEP_ORDER[step] + 1,
        draft_state: snapshot,
      });
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    userId,
    step,
    area,
    topic,
    rawObjective,
    interviewGreeting,
    completedTurns,
    currentStepNumber,
    currentQuestion,
    quickSuggestions,
    coachTip,
    interviewComplete,
    draft,
    linkedObjective,
    onDraftChanged,
  ]);

  const pickerObjectives = useMemo(() => {
    if (initialArea && !showAllAreasInPicker) {
      return availableObjectives.filter(o => o.area === initialArea);
    }
    return availableObjectives;
  }, [availableObjectives, initialArea, showAllAreasInPicker]);

  const handleSelectExistingObjective = (obj: Objective) => {
    const fallbackTopic =
      obj.topic || getAreaSubtopics(obj.area, customCategories)[0]?.title || 'Hábito consciente';
    setLinkedObjective(obj);
    setArea(obj.area);
    setTopic(fallbackTopic);
    setChallengeFocus('');
    setFrontLabel('');
    setChallengeMode('ai');
    setManualTitle('');
    setManualOutcome('');
    setManualActivities([
      {
        title: '',
        days_of_week: [1, 3, 5],
        scheduled_time: '08:00',
        action_kind: 'session',
        planned_quantity_str: '',
        quantity_unit: '',
      },
    ]);
    setManualOneOffTask('');
    setStatementSuggestion(null);
    goToCreatorStep('challenge-setup');
  };

  const handleStartBrandNewObjectiveFromChallengePicker = () => {
    setLinkedObjective(undefined);
    setRawObjective('');
    setStatementSuggestion(null);
    if (initialArea) {
      setArea(initialArea);
      goToCreatorStep('subtopic');
    } else {
      goToCreatorStep('area');
    }
  };

  const handleSelectArea = (picked: AreaSlug) => {
    setArea(picked);
    goToCreatorStep('subtopic');
    if (userId) {
      void upsertUserOnboardingProgress(userId, {
        selected_area: picked,
        onboarding_step: 1,
      });
    }
  };

  const handleSelectSubtopic = (subTitle: string) => {
    setTopic(subTitle);
    setStatementSuggestion(null);
    goToCreatorStep('statement');
    if (userId) {
      void upsertUserOnboardingProgress(userId, {
        selected_area: area,
        selected_topic: subTitle,
        onboarding_step: 2,
      });
    }
  };

  const handleImproveStatement = async () => {
    if (rawObjective.trim().length < 5 || refiningStatement) return;
    setRefiningStatement(true);
    const suggestion = await refineObjectiveStatementWithConqui({
      firstName,
      area,
      topic,
      rawObjective,
    });
    setStatementSuggestion(suggestion);
    setRefiningStatement(false);
  };

  // Build Editable Week Preview (`step === 'ready'`)
  const handleBuildDraft = useCallback(
    async (turnsToUse: InterviewTurnItem[], overrideObjectiveText?: string) => {
      if (rocketMode) return;
      const effectiveRaw = (
        overrideObjectiveText ??
        (linkedObjective
          ? challengeFocus.trim() ||
            `Sumar bloque de ${frontLabel || topic} para: ${linkedObjectiveTitle}`
          : rawObjective)
      ).trim();

      if (effectiveRaw.length < 3) return;
      setRawObjective(effectiveRaw);
      setShowHelpPanel(false);
      launchRocket('creating');

      const minDelay = new Promise(resolve => setTimeout(resolve, 650));
      const [generated] = await Promise.all([
        generateChallengeDraftWithAI({
          firstName,
          area,
          topic,
          rawObjective: effectiveRaw,
          supportingHabit: linkedObjective ? challengeFocus : supportingHabit,
          frontLabel: frontLabel || undefined,
          successCriteria: successCriteria || undefined,
          targetDate: targetDateTbd ? null : targetDate || null,
          targetDateTbd,
          targetPeriodLabel: targetPeriodLabel || null,
          baselineNote: baselineNote || undefined,
          availabilityNote: availabilityNote || undefined,
          isMeasurable,
          metricName: metricName || null,
          metricUnit: metricUnit || null,
          baselineValue: parseOptionalNumeric(baselineValueStr),
          targetValue: parseOptionalNumeric(targetValueStr),
          startDate,
          qaHistory: turnsToUse.map(t => ({ question: t.question, answer: t.answer })),
          existingChallenges,
          parentObjective: linkedObjective,
        }),
        minDelay,
      ]);

      setDraft(generated);
      goToCreatorStep('ready');
      await exitRocket();
    },
    [
      firstName,
      area,
      topic,
      rawObjective,
      supportingHabit,
      frontLabel,
      successCriteria,
      targetDate,
      targetDateTbd,
      targetPeriodLabel,
      baselineNote,
      availabilityNote,
      isMeasurable,
      metricName,
      metricUnit,
      baselineValueStr,
      targetValueStr,
      startDate,
      challengeFocus,
      linkedObjective,
      linkedObjectiveTitle,
      existingChallenges,
      rocketMode,
      launchRocket,
      goToCreatorStep,
      exitRocket,
    ]
  );

  // Adaptive Conqui Entry: ONLY asks missing fields among [deadline, baseline, availability]!
  const handleStartConquiInterview = async (overrideObjectiveText?: string) => {
    const effectiveRaw = (
      overrideObjectiveText ??
      (linkedObjective
        ? challengeFocus.trim() ||
          `Sumar bloque de 4 semanas (${frontLabel || topic}) para: ${linkedObjectiveTitle}`
        : rawObjective)
    ).trim();

    if (effectiveRaw.length < 3 || rocketMode) return;
    setRawObjective(effectiveRaw);

    const missing = computeMissingCreatorFields({
      rawObjective: effectiveRaw,
      supportingHabit: linkedObjective ? challengeFocus : supportingHabit,
      frontLabel,
      successCriteria,
      targetDate,
      targetDateTbd,
      targetPeriodLabel,
      baselineNote,
      baselineValue: parseOptionalNumeric(baselineValueStr),
      availabilityNote,
      parentObjective: linkedObjective,
    });

    // Zero missing fields -> go straight to Editable Week Preview!
    if (missing.length === 0) {
      await handleBuildDraft([], effectiveRaw);
      return;
    }

    setMissingQueue(missing);
    setTotalQuestionsCount(missing.length);
    launchRocket('analyzing');

    const minDelay = new Promise(resolve => setTimeout(resolve, 650));
    const [startData] = await Promise.all([
      startObjectiveInterviewWithConqui({
        firstName,
        area,
        topic,
        rawObjective: effectiveRaw,
        missingFields: missing,
        existingChallenges,
        parentObjective: linkedObjective,
      }),
      minDelay,
    ]);

    const t = nowTimeLabel();
    setInterviewGreeting(startData.greeting);
    setCompletedTurns([]);
    setCurrentStepNumber(1);
    setCurrentQuestion(startData.question);
    setQuickSuggestions(startData.quickSuggestions);
    setCoachTip(startData.coachTip);
    setInterviewComplete(false);
    setShowHelpPanel(false);
    setChatEntries([
      {
        id: 'greeting',
        sender: 'ai',
        text: startData.greeting,
        time: t,
      },
      {
        id: 'q-1',
        sender: 'ai',
        stepBadge: `1 de ${missing.length}`,
        numberEmoji: STEP_EMOJIS[0],
        text: startData.question,
        time: t,
      },
    ]);

    goToCreatorStep('conqui');
    await exitRocket();
  };

  // Submit answer in adaptive Conqui interview
  const submitAnswerToConqui = async (textToSubmit: string) => {
    const trimmed = textToSubmit.trim();
    if (!trimmed || thinkingTurn || rocketMode) return;

    recognitionRef.current?.stop();
    setListening(false);
    setCurrentAnswer('');
    setShowHelpPanel(false);

    // Capture if user answered "fecha por confirmar" in deadline question
    const answeredField = missingQueue[currentStepNumber - 1];
    if (answeredField === 'deadline' && /por confirmar/i.test(trimmed)) {
      setTargetDateTbd(true);
      const yearMatch = trimmed.match(/\b(202[6-9]|203\d)\b/);
      if (yearMatch && !targetPeriodLabel) setTargetPeriodLabel(yearMatch[1]);
    }

    const userEntry: ChatLogEntry = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      time: nowTimeLabel(),
    };
    setChatEntries(prev => [...prev, userEntry]);

    if (interviewComplete) {
      const extraTurns: InterviewTurnItem[] = [
        ...completedTurns,
        {
          stepNumber: totalQuestionsCount,
          question: 'Nota adicional',
          answer: trimmed,
        },
      ];
      setCompletedTurns(extraTurns);
      await handleBuildDraft(extraTurns);
      return;
    }

    setThinkingTurn(true);
    const remainingFields = missingQueue.slice(currentStepNumber);

    const nextRes = await nextObjectiveQuestionWithConqui({
      firstName,
      area,
      topic,
      rawObjective,
      completedTurns,
      currentStepNumber,
      totalQuestions: totalQuestionsCount,
      remainingFields,
      currentQuestion,
      userMessage: trimmed,
      existingChallenges,
      parentObjective: linkedObjective,
    });

    const replyTime = nowTimeLabel();
    const updatedTurns: InterviewTurnItem[] = [
      ...completedTurns,
      {
        stepNumber: currentStepNumber,
        question: currentQuestion,
        answer: trimmed,
        acknowledgment: nextRes.acknowledgment,
      },
    ];
    setCompletedTurns(updatedTurns);

    if (nextRes.isComplete || currentStepNumber >= totalQuestionsCount) {
      setInterviewComplete(true);
      setQuickSuggestions([]);
      setThinkingTurn(false);
      // Automatically generate Editable Week Preview so user sees and edits the week immediately!
      await handleBuildDraft(updatedTurns);
      return;
    }

    const nextNum = currentStepNumber + 1;
    setCurrentStepNumber(nextNum);
    setCurrentQuestion(nextRes.question);
    setQuickSuggestions(nextRes.quickSuggestions);
    setCoachTip(nextRes.coachTip);

    setChatEntries(prev => [
      ...prev,
      {
        id: `q-${nextNum}-${Date.now()}`,
        sender: 'ai',
        stepBadge: `${nextNum} de ${totalQuestionsCount}`,
        numberEmoji: STEP_EMOJIS[Math.min(2, nextNum - 1)],
        text: nextRes.acknowledgment
          ? `${nextRes.acknowledgment}\n\n${STEP_EMOJIS[Math.min(2, nextNum - 1)]} ${nextRes.question}`
          : nextRes.question,
        time: replyTime,
      },
    ]);
    setThinkingTurn(false);
  };

  const handleToggleVoiceDictation = (target: 'chat' | 'challenge-focus' = 'chat') => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const session = startSpanishSpeechDictation({
      onTranscript: transcript => {
        if (target === 'challenge-focus') {
          setChallengeFocus(prev => (prev ? `${prev} ${transcript}` : transcript));
        } else {
          setCurrentAnswer(prev => (prev ? `${prev} ${transcript}` : transcript));
        }
      },
      onEnd: () => setListening(false),
      onUnsupported: () => {
        if (target === 'chat') setShowHelpPanel(true);
      },
    });

    if (session) {
      recognitionRef.current = session;
      setListening(true);
    }
  };

  // Manual mode -> Preview Week before saving (so conflict detector always runs!)
  const handleToggleManualActivityDay = (actIdx: number, dayNum: number) => {
    setManualActivities(prev =>
      prev.map((act, idx) => {
        if (idx !== actIdx) return act;
        const exists = act.days_of_week.includes(dayNum);
        const nextDays = exists
          ? act.days_of_week.filter(d => d !== dayNum)
          : [...act.days_of_week, dayNum];
        return { ...act, days_of_week: nextDays.length > 0 ? nextDays : [dayNum] };
      })
    );
  };

  const handleAddManualActivityRow = () => {
    setManualActivities(prev => [
      ...prev,
      {
        title: '',
        days_of_week: [2, 4],
        scheduled_time: '18:30',
        action_kind: 'session',
        planned_quantity_str: '',
        quantity_unit: '',
      },
    ]);
  };

  const handleRemoveManualActivityRow = (idx: number) => {
    setManualActivities(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const canPreviewManualChallenge = useMemo(
    () =>
      manualTitle.trim().length >= 2 &&
      manualActivities.some(act => act.title.trim().length >= 2 && act.days_of_week.length > 0),
    [manualTitle, manualActivities]
  );

  const handlePreviewManualChallenge = () => {
    if (!canPreviewManualChallenge) return;
    const validActs = manualActivities
      .filter(a => a.title.trim().length >= 2)
      .map(a => {
        const opt =
          DISCIPLINE_OPTIONS.find(d => d.kind === a.action_kind) || DISCIPLINE_OPTIONS[7];
        const qty = parseOptionalNumeric(a.planned_quantity_str);
        const unit = a.quantity_unit.trim() || opt.defaultUnit || null;
        return {
          title: a.title.trim(),
          description: '',
          days_of_week: a.days_of_week,
          target_per_week: a.days_of_week.length,
          scheduled_time: a.scheduled_time || '08:00',
          action_kind: opt.kind,
          metric_key: opt.metricKey,
          metric_label: opt.metricLabel,
          quantity_unit: unit,
          planned_quantity: qty,
          log_mode: opt.kind === 'run' ? 'distance_note' : unit ? 'quantity_note' : opt.logMode,
        };
      });

    const cleanTitle = manualTitle.trim();
    const resolvedFront = frontLabel.trim() || cleanTitle;
    const manualDraft: GeneratedChallengeDraft = {
      objectiveTitle: linkedObjectiveTitle || cleanTitle,
      title: cleanTitle,
      frontLabel: resolvedFront,
      verifiableOutcome:
        manualOutcome.trim() ||
        `Completar las 4 semanas sosteniendo y registrando las sesiones de ${resolvedFront}.`,
      statement: linkedObjective?.statement || cleanTitle,
      motivation: linkedObjective?.motivation || 'Avanzar con constancia semana a semana.',
      coachSummary: '',
      startDate,
      weeklyPlan: [
        { week_number: 1, focus: 'Semana 1 · Instalación y base' },
        { week_number: 2, focus: 'Semana 2 · Constancia semanal' },
        { week_number: 3, focus: 'Semana 3 · Consolidación' },
        { week_number: 4, focus: 'Semana 4 · Evaluación del bloque' },
      ],
      activities: validActs,
      oneOffTasks: manualOneOffTask.trim() ? [{ title: manualOneOffTask.trim() }] : [],
      resources: [
        {
          title: 'Consejo de acompañamiento',
          content: 'Los recursos acompañan tu bloque de 4 semanas y no suman sesiones realizadas.',
        },
      ],
    };

    setDraft(manualDraft);
    goToCreatorStep('ready');
  };

  // Step 4: Ask Conqui to refine the generated draft
  const handleAskDraftRefinement = async (instructionText: string) => {
    const trimmed = instructionText.trim();
    if (!trimmed || !draft || refiningDraft) return;
    setRefiningDraft(true);
    setRefineInput('');
    const updated = await refineChallengeDraftWithConqui({
      firstName,
      area,
      topic,
      currentDraft: draft,
      instruction: trimmed,
    });
    if (updated) {
      setDraft(updated);
    }
    setRefiningDraft(false);
  };

  const handleToggleDay = (actIdx: number, dayNum: number) => {
    if (!draft) return;
    setDraft(prev => {
      if (!prev) return prev;
      const nextActs = prev.activities.map((a, idx) => {
        if (idx !== actIdx) return a;
        const exists = a.days_of_week.includes(dayNum);
        const nextDays = exists
          ? a.days_of_week.filter(d => d !== dayNum)
          : [...a.days_of_week, dayNum];
        const safeDays = nextDays.length > 0 ? nextDays : [dayNum];
        return { ...a, days_of_week: safeDays, target_per_week: safeDays.length };
      });
      return { ...prev, activities: nextActs };
    });
  };

  const handleAddDraftActivity = () => {
    if (!newActTitle.trim() || !draft) return;
    const disc = inferActivityDiscipline(
      { title: newActTitle.trim(), description: null },
      { title: draft.title, front_label: draft.frontLabel || frontLabel || null, area }
    );
    setDraft({
      ...draft,
      activities: [
        ...draft.activities,
        {
          title: newActTitle.trim(),
          description: '',
          days_of_week: [2, 4],
          target_per_week: 2,
          scheduled_time: '08:00',
          action_kind: disc.actionKind,
          metric_key: disc.metricKey,
          metric_label: disc.metricLabel,
          quantity_unit: disc.quantityUnit,
          planned_quantity: null,
          log_mode: disc.logMode,
        },
      ],
    });
    setNewActTitle('');
  };

  const handleRemoveDraftActivity = (idx: number) => {
    if (!draft || draft.activities.length <= 1) return;
    setDraft({
      ...draft,
      activities: draft.activities.filter((_, i) => i !== idx),
    });
  };

  const handleAddDraftOneOffTask = () => {
    if (!newTaskTitle.trim() || !draft) return;
    setDraft({
      ...draft,
      oneOffTasks: [...(draft.oneOffTasks || []), { title: newTaskTitle.trim() }],
    });
    setNewTaskTitle('');
  };

  const handleRemoveDraftOneOffTask = (idx: number) => {
    if (!draft) return;
    setDraft({
      ...draft,
      oneOffTasks: (draft.oneOffTasks || []).filter((_, i) => i !== idx),
    });
  };

  const persistChallengeDraft = async (
    draftToSave: GeneratedChallengeDraft,
    rawTextOverride?: string
  ) => {
    if (saving || rocketMode) return;
    setSaving(true);
    setSaveError(null);
    savedSuccessfullyRef.current = true;
    const created = await createObjectiveAndChallenge(userId, {
      area,
      topic,
      rawObjective: rawTextOverride || rawObjective || draftToSave.statement,
      interviewGreeting,
      interviewTurns: completedTurns,
      draft: {
        ...draftToSave,
        frontLabel: draftToSave.frontLabel || frontLabel || null,
        startDate: draftToSave.startDate || startDate,
      },
      existingObjective: linkedObjective,
    });
    setSaving(false);
    if (created) {
      const createdTasks = (created as Challenge & { _createdTasks?: ConquoTask[] })._createdTasks;
      onDraftChanged?.(null);
      launchRocket('saved');
      await new Promise(resolve => window.setTimeout(resolve, 680));
      await exitRocket();
      onCreated(created, createdTasks);
    } else {
      savedSuccessfullyRef.current = false;
      setSaveError(
        'No pudimos guardar el bloque en este momento. Verificá tu conexión e intentá nuevamente.'
      );
    }
  };

  const handleSaveChallenge = async () => {
    if (!draft) return;
    if (conflictReport.warnings.length > 0 && !ackConflicts) {
      setSaveError(
        'Revisá las advertencias de sesiones superpuestas arriba (o marcá la casilla de confirmación) antes de activar el bloque.'
      );
      return;
    }
    await persistChallengeDraft(draft);
  };

  const handleBack = () => {
    if (rocketMode) return;
    if (step === 'ready') {
      if (completedTurns.length > 0 || chatEntries.length > 0) {
        goToCreatorStep('conqui');
      } else {
        goToCreatorStep(linkedObjective ? 'challenge-setup' : 'statement');
      }
    } else if (step === 'conqui') {
      goToCreatorStep(linkedObjective ? 'challenge-setup' : 'statement');
    } else if (step === 'challenge-setup') {
      if (existingObjective) requestClose();
      else goToCreatorStep('pick-objective');
    } else if (step === 'statement') {
      goToCreatorStep('subtopic');
    } else if (step === 'subtopic') {
      if (!initialArea) goToCreatorStep('area');
      else if (intent === 'challenge' && initialAreaObjectives.length > 0) {
        goToCreatorStep('pick-objective');
      } else {
        requestClose();
      }
    } else if (step === 'area' && intent === 'challenge' && availableObjectives.length > 0) {
      goToCreatorStep('pick-objective');
    } else {
      requestClose();
    }
  };

  const stepAnimClass =
    stepDir === 'forward' ? 'conquo-step-forward' : 'conquo-step-backward';

  return (
    <div className="obj-sheet-backdrop" ref={backdropRef}>
      <div className="obj-sheet">
        <div className="obj-sheet__handle">
          <div className="obj-sheet__handle-pill" />
        </div>

        <div className="obj-sheet__topbar">
          <button
            type="button"
            className="obj-sheet__nav-btn"
            onClick={handleBack}
            aria-label="Volver"
          >
            <Icon name="arrow-left" size={22} />
          </button>

          {step === 'conqui' && (
            <button
              type="button"
              className={`obj-sheet__help-pill ${showHelpPanel ? 'obj-sheet__help-pill--active' : ''}`}
              onClick={() => setShowHelpPanel(prev => !prev)}
              id="btn-conqui-help"
            >
              <Icon name="headphones" size={14} />
              <span>AYUDA</span>
            </button>
          )}

          <button
            type="button"
            className="obj-sheet__close-btn"
            onClick={requestClose}
            aria-label="Cerrar"
          >
            <Icon name="close" size={15} />
          </button>
        </div>

        {/* STEP -1: Pick Existing Objective or Start Brand-New Objective */}
        {step === 'pick-objective' && (
          <div key="step-pick-objective" className={`obj-sheet__body ${stepAnimClass}`}>
            <h2 className="obj-sheet__serif-heading">
              ¿Para qué <strong>objetivo</strong> querés<br />
              activar este <strong>bloque de 4 semanas?</strong>
            </h2>

            <p className="obj-pick-lead">
              Un objetivo puede tener varios desafíos en paralelo (ej: Carrera, Fuerza y
              Alimentación). Elegí uno existente o creá un destino nuevo.
            </p>

            {initialArea && availableObjectives.length > pickerObjectives.length && (
              <div className="obj-pick-filter-bar">
                <span>
                  Filtrado por: <strong>{getAreaLabel(initialArea, customCategories)}</strong>
                </span>
                <button
                  type="button"
                  className="obj-pick-filter-toggle"
                  onClick={() => setShowAllAreasInPicker(true)}
                >
                  Ver todas las categorías ({availableObjectives.length})
                </button>
              </div>
            )}

            <div className="obj-pick-list">
              {pickerObjectives.map(obj => {
                const linkedChs = existingChallenges.filter(c => c.objective_id === obj.id);
                const objTitle = resolveObjectiveDisplayTitle(obj, linkedChs[0]);
                return (
                  <button
                    key={obj.id}
                    type="button"
                    className="obj-pick-card"
                    onClick={() => handleSelectExistingObjective(obj)}
                  >
                    <div className="obj-pick-card__top">
                      <span className="obj-pick-card__pill">
                        🎯 {getAreaLabel(obj.area, customCategories)}
                        {obj.topic ? ` · ${obj.topic}` : ''}
                      </span>
                      <span className="obj-pick-card__count">
                        {linkedChs.length} {linkedChs.length === 1 ? 'desafío' : 'desafíos'}
                      </span>
                    </div>
                    <strong className="obj-pick-card__title">{objTitle}</strong>
                    {obj.statement && <span className="obj-pick-card__stmt">{obj.statement}</span>}
                    <span className="obj-pick-card__cta">
                      Sumar nuevo frente de 4 semanas a este objetivo →
                    </span>
                  </button>
                );
              })}

              {pickerObjectives.length === 0 && initialArea && (
                <div className="obj-pick-empty">
                  Todavía no tenés objetivos activos en{' '}
                  <strong>{getAreaLabel(initialArea, customCategories)}</strong>.
                </div>
              )}

              <button
                type="button"
                id="btn-pick-create-new-objective"
                className="obj-pick-new-btn"
                onClick={handleStartBrandNewObjectiveFromChallengePicker}
              >
                <span className="obj-pick-new-btn__icon" aria-hidden="true">
                  <Icon name="plus" size={18} />
                </span>
                <span className="obj-pick-new-btn__copy">
                  <strong>
                    {initialArea
                      ? `Crear un nuevo objetivo en ${getAreaLabel(initialArea, customCategories)}`
                      : 'Crear un nuevo objetivo desde cero'}
                  </strong>
                  <span>Definí primero el resultado deseado y luego su semana editable.</span>
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 0: Category Picker */}
        {step === 'area' && (
          <div key="step-area" className={`obj-sheet__body ${stepAnimClass}`}>
            <h2 className="obj-sheet__serif-heading">
              Elegí <strong>la categoría</strong> para tu<br />
              <strong>nuevo objetivo:</strong>
            </h2>

            <div className="obj-subtopic-card">
              {allAreas.map(areaItem => (
                <button
                  key={areaItem.id}
                  type="button"
                  className="obj-subtopic-item"
                  onClick={() => handleSelectArea(areaItem.id)}
                >
                  <span className="obj-subtopic-item__title">{areaItem.name}</span>
                  <span className="obj-subtopic-item__underline" />
                  <span className="obj-subtopic-item__desc">{areaItem.description}</span>
                </button>
              ))}

              {onOpenCreateCategory && (
                <button
                  type="button"
                  id="btn-creator-add-category"
                  className="obj-subtopic-item obj-subtopic-item--add"
                  onClick={onOpenCreateCategory}
                >
                  <span className="obj-subtopic-item__title obj-subtopic-item__title--add">
                    <Icon name="plus-circle" size={18} />
                    <span>Crear nueva categoría</span>
                  </span>
                  <span className="obj-subtopic-item__desc">
                    Agregá otra categoría personalizada a tu medida.
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 1: Subtopic Picker */}
        {step === 'subtopic' && (
          <div key="step-subtopic" className={`obj-sheet__body ${stepAnimClass}`}>
            <div className="obj-area-brush">
              <svg viewBox="0 0 220 62" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M10 18C38 11 168 6 206 10C214 12 216 24 213 36C210 49 205 56 196 56C150 53 46 53 20 49C10 47 4 32 6 23C7 19 8 18 10 18Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>{areaLabel}</span>
            </div>

            <h2 className="obj-sheet__serif-heading">
              Seleccioná <strong>el tema</strong><br />
              que mejor agrupe <strong>tu objetivo:</strong>
            </h2>

            <div className="obj-subtopic-card">
              {getAreaSubtopics(area, customCategories).map(sub => (
                <button
                  key={sub.id}
                  type="button"
                  className="obj-subtopic-item"
                  onClick={() => handleSelectSubtopic(sub.title)}
                >
                  <span className="obj-subtopic-item__title">{sub.title}</span>
                  <span className="obj-subtopic-item__underline" />
                  <span className="obj-subtopic-item__desc">{sub.description}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: Separate Destination (Objective) from Supporting Habit (Section 1 & 4.1) */}
        {step === 'statement' && (
          <div key="step-statement" className={`obj-sheet__body ${stepAnimClass}`}>
            <div className="obj-area-brush">
              <svg viewBox="0 0 220 62" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d="M10 18C38 11 168 6 206 10C214 12 216 24 213 36C210 49 205 56 196 56C150 53 46 53 20 49C10 47 4 32 6 23C7 19 8 18 10 18Z"
                  fill="#D1FF74"
                />
              </svg>
              <span>{areaLabel}</span>
            </div>

            <div className="obj-topic-oval">
              <svg viewBox="0 0 200 54" fill="none" preserveAspectRatio="none" aria-hidden="true">
                <ellipse cx="100" cy="27" rx="94" ry="22" stroke="#D2B3FF" strokeWidth="3" />
              </svg>
              <span>{topic}</span>
            </div>

            <div className="obj-statement-box">
              <div className="obj-statement-toolbar">
                <span className="entity-level-badge entity-level-badge--objective">
                  🎯 1. RESULTADO DESEADO (OBJETIVO)
                </span>
                <button
                  type="button"
                  className="obj-statement-help"
                  onClick={() => setShowTip(prev => !prev)}
                >
                  Guía rápida
                </button>
                {rawObjective.trim().length >= 8 && (
                  <button
                    type="button"
                    className="obj-statement-ai-btn"
                    onClick={handleImproveStatement}
                    disabled={refiningStatement}
                  >
                    {refiningStatement ? 'Analizando...' : '✨ Pulir con Conqui'}
                  </button>
                )}
              </div>

              {showTip && (
                <div className="obj-statement-tip">
                  <strong>Separá destino de hábito:</strong> acá definís el resultado (ej: «Completar
                  El Cruce 2027»). Los entrenamientos o hábitos semanales van abajo en el bloque de 4
                  semanas.
                  <br />
                  <span>{subtopicGuide.focus}</span>
                </div>
              )}

              <label htmlFor="input-objective-statement" className="sr-only">
                Resultado deseado del objetivo
              </label>
              <textarea
                className="obj-statement-textarea"
                placeholder="Ej: Completar El Cruce 2027 / Armar fondo de reserva / Compartir tiempo de calidad..."
                value={rawObjective}
                onChange={e => {
                  setRawObjective(e.target.value);
                  if (statementSuggestion) setStatementSuggestion(null);
                }}
                rows={2}
                autoFocus
                id="input-objective-statement"
              />

              {!rawObjective.trim() && starterIdeas.length > 0 && (
                <div className="obj-starter-ideas">
                  <span className="obj-starter-ideas__label">Ejemplos de resultado deseado:</span>
                  <div className="obj-starter-ideas__list">
                    {starterIdeas.map(idea => (
                      <button
                        key={idea}
                        type="button"
                        className="obj-starter-idea-chip"
                        onClick={() => setRawObjective(idea)}
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {statementSuggestion && (
                <div className="obj-statement-suggestion">
                  <div className="obj-statement-suggestion__top">
                    <span className="obj-statement-suggestion__badge">Conqui sugiere</span>
                    <button
                      type="button"
                      className="obj-statement-suggestion__apply"
                      onClick={() => {
                        setRawObjective(statementSuggestion.refinedStatement);
                        setStatementSuggestion(null);
                      }}
                    >
                      Usar esta versión
                    </button>
                  </div>
                  <p className="obj-statement-suggestion__quote">
                    &ldquo;{statementSuggestion.refinedStatement}&rdquo;
                  </p>
                  <p className="obj-statement-suggestion__reason">{statementSuggestion.reason}</p>
                </div>
              )}

              {/* Criterio de éxito + Fecha objetivo / Fecha por confirmar */}
              <div className="creator-structured-fields">
                <div className="creator-field-row">
                  <label htmlFor="input-creator-criteria" className="creator-mini-label">
                    Criterio de éxito (opcional)
                  </label>
                  <input
                    id="input-creator-criteria"
                    type="text"
                    className="creator-mini-input"
                    placeholder="Ej: Terminar la carrera (sin exigir horarios irreales)"
                    value={successCriteria}
                    onChange={e => setSuccessCriteria(e.target.value)}
                  />
                </div>

                <div className="creator-field-row">
                  <div className="creator-inline-head">
                    <label htmlFor="input-creator-target-date" className="creator-mini-label">
                      Fecha objetivo o plazo
                    </label>
                    <label className="creator-check-pill">
                      <input
                        type="checkbox"
                        id="chk-creator-date-tbd"
                        checked={targetDateTbd}
                        onChange={e => setTargetDateTbd(e.target.checked)}
                      />
                      <span>Fecha por confirmar</span>
                    </label>
                  </div>
                  {!targetDateTbd ? (
                    <input
                      id="input-creator-target-date"
                      type="date"
                      className="creator-mini-input"
                      value={targetDate}
                      onChange={e => setTargetDate(e.target.value)}
                    />
                  ) : (
                    <input
                      id="input-creator-period-label"
                      type="text"
                      className="creator-mini-input"
                      placeholder="Año o temporada estimada (ej: Diciembre 2027)"
                      value={targetPeriodLabel}
                      onChange={e => setTargetPeriodLabel(e.target.value)}
                    />
                  )}
                </div>

                <div className="creator-field-row">
                  <label className="creator-check-pill">
                    <input
                      type="checkbox"
                      id="chk-creator-measurable"
                      checked={isMeasurable}
                      onChange={e => setIsMeasurable(e.target.checked)}
                    />
                    <span>Objetivo medible (opcional — no obligatorio para metas cualitativas)</span>
                  </label>
                  {isMeasurable && (
                    <div className="creator-metrics-2x2">
                      <input
                        type="text"
                        className="creator-mini-input"
                        placeholder="Métrica (ej: Distancia, Ahorro)"
                        value={metricName}
                        onChange={e => setMetricName(e.target.value)}
                      />
                      <input
                        type="text"
                        className="creator-mini-input"
                        placeholder="Unidad (ej: km, USD)"
                        value={metricUnit}
                        onChange={e => setMetricUnit(e.target.value)}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        className="creator-mini-input"
                        placeholder="Punto de partida"
                        value={baselineValueStr}
                        onChange={e => setBaselineValueStr(e.target.value)}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        className="creator-mini-input"
                        placeholder="Valor objetivo"
                        value={targetValueStr}
                        onChange={e => setTargetValueStr(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 2. Hábito / Primer Bloque Mensual que apoya el resultado */}
            <div className="obj-statement-box creator-habit-support-box">
              <span className="entity-level-badge entity-level-badge--challenge">
                🗓️ 2. HÁBITO / PRIMER FRENTE DE 4 SEMANAS (OPCIONAL)
              </span>
              <p className="creator-support-hint">
                Si ya completás tu punto de partida y disponibilidad acá, Conqui arma directo tu
                semana editable sin hacerte preguntas repetidas.
              </p>

              <div className="creator-front-chips">
                {FRONT_QUICK_CHIPS.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    className={`obj-starter-idea-chip ${
                      frontLabel === chip ? 'is-selected-chip' : ''
                    }`}
                    onClick={() => setFrontLabel(prev => (prev === chip ? '' : chip))}
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <input
                id="input-creator-supporting-habit"
                type="text"
                className="creator-mini-input"
                placeholder="¿Qué frente o hábito querés activar este mes? (ej: Base de carrera)"
                value={supportingHabit}
                onChange={e => setSupportingHabit(e.target.value)}
              />
              <input
                id="input-creator-baseline-note"
                type="text"
                className="creator-mini-input"
                placeholder="Punto de partida actual (vacío = te consulta o deja volumen por definir)"
                value={baselineNote}
                onChange={e => setBaselineNote(e.target.value)}
              />
              <input
                id="input-creator-availability-note"
                type="text"
                className="creator-mini-input"
                placeholder="Disponibilidad semanal (ej: Mar, Jue y Dom por la mañana)"
                value={availabilityNote}
                onChange={e => setAvailabilityNote(e.target.value)}
              />
            </div>

            <div className="obj-sheet__footer">
              <Button
                onClick={() => handleStartConquiInterview()}
                disabled={rawObjective.trim().length < 4 || !!rocketMode}
                id="btn-objective-send"
              >
                Continuar a semana editable
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2B: Dedicated Parallel Challenge Setup for an Existing Objective */}
        {step === 'challenge-setup' && linkedObjective && (
          <div key="step-challenge-setup" className={`obj-sheet__body ${stepAnimClass}`}>
            <div className="obj-linked-banner">
              <div className="obj-linked-banner__tag">
                NUEVO BLOQUE DE 4 SEMANAS (#{siblingChallenges.length + 1}) VINCULADO AL OBJETIVO
              </div>
              <strong>🎯 {linkedObjectiveTitle}</strong>
              <p className="obj-linked-banner__desc">
                {areaLabel}
                {siblingChallenges.length > 0
                  ? ` · En paralelo hoy: ${siblingChallenges
                      .map(c => c.front_label || c.title)
                      .join(', ')}`
                  : ''}
              </p>
            </div>

            <div className="creator-structured-fields" style={{ width: '100%' }}>
              <div className="creator-field-row">
                <label htmlFor="input-challenge-front-label" className="creator-mini-label">
                  Frente de este bloque mensual
                </label>
                <div className="creator-front-chips">
                  {FRONT_QUICK_CHIPS.map(chip => (
                    <button
                      key={chip}
                      type="button"
                      className={`obj-starter-idea-chip ${
                        frontLabel === chip ? 'is-selected-chip' : ''
                      }`}
                      onClick={() => setFrontLabel(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <input
                  id="input-challenge-front-label"
                  type="text"
                  className="creator-mini-input"
                  placeholder="Ej: Carrera, Fuerza, Alimentación..."
                  value={frontLabel}
                  onChange={e => setFrontLabel(e.target.value)}
                />
              </div>

              <div className="creator-field-row">
                <label htmlFor="input-challenge-start-date" className="creator-mini-label">
                  Fecha de inicio del bloque (4 semanas)
                </label>
                <input
                  id="input-challenge-start-date"
                  type="date"
                  className="creator-mini-input"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <div className="obj-mode-tabs" role="group" aria-label="Modo de creación del desafío">
              <button
                type="button"
                id="btn-challenge-mode-ai"
                className={`obj-mode-tab ${challengeMode === 'ai' ? 'obj-mode-tab--active' : ''}`}
                aria-pressed={challengeMode === 'ai'}
                onClick={() => {
                  setChallengeMode('ai');
                  setSaveError(null);
                }}
              >
                ✨ Propuesta con Conqui
              </button>
              <button
                type="button"
                id="btn-challenge-mode-manual"
                className={`obj-mode-tab ${
                  challengeMode === 'manual' ? 'obj-mode-tab--active' : ''
                }`}
                aria-pressed={challengeMode === 'manual'}
                onClick={() => {
                  setChallengeMode('manual');
                  setSaveError(null);
                }}
              >
                ✍️ Armar directo
              </button>
            </div>

            {challengeMode === 'ai' ? (
              <>
                <div className="obj-statement-box">
                  <div className="obj-statement-toolbar">
                    <label htmlFor="input-challenge-focus" className="obj-challenge-field-label">
                      ¿Qué querés trabajar en este bloque de 4 semanas?
                    </label>
                    <button
                      type="button"
                      className={`obj-statement-ai-btn ${
                        listening ? 'obj-statement-ai-btn--listening' : ''
                      }`}
                      onClick={() => handleToggleVoiceDictation('challenge-focus')}
                    >
                      <Icon name="mic" size={13} />
                      <span>{listening ? 'Escuchando...' : 'Dictar'}</span>
                    </button>
                  </div>

                  <textarea
                    id="input-challenge-focus"
                    className="obj-statement-textarea"
                    placeholder="Ej: Sumar 2 sesiones de fuerza por semana / Acordar estrategia nutricional con profesional y probarla en los fondos..."
                    value={challengeFocus}
                    onChange={e => setChallengeFocus(e.target.value)}
                    rows={2}
                    autoFocus
                  />

                  <div className="obj-starter-ideas">
                    <div className="obj-starter-ideas__list">
                      {CHALLENGE_FOCUS_CHIPS.map(chip => (
                        <button
                          key={chip}
                          type="button"
                          className="obj-starter-idea-chip"
                          onClick={() => setChallengeFocus(chip)}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="creator-structured-fields">
                    <input
                      type="text"
                      className="creator-mini-input"
                      placeholder="Punto de partida / volumen actual (vacío = km por definir)"
                      value={baselineNote}
                      onChange={e => setBaselineNote(e.target.value)}
                    />
                    <input
                      type="text"
                      className="creator-mini-input"
                      placeholder="Disponibilidad para este frente (ej: Lun y Vie 19 h)"
                      value={availabilityNote}
                      onChange={e => setAvailabilityNote(e.target.value)}
                    />
                  </div>
                </div>

                <div className="obj-sheet__footer">
                  <Button
                    onClick={() => handleStartConquiInterview()}
                    disabled={
                      (challengeFocus.trim().length < 3 && frontLabel.trim().length < 2) ||
                      !!rocketMode
                    }
                    id="btn-challenge-ai-interview"
                  >
                    Proponer semana editable
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="obj-manual-form">
                  <div className="obj-manual-field">
                    <label
                      htmlFor="input-manual-challenge-title"
                      className="obj-challenge-field-label"
                    >
                      Título del bloque mensual *
                    </label>
                    <input
                      id="input-manual-challenge-title"
                      type="text"
                      className="obj-manual-input"
                      placeholder="Ej: Fuerza aplicada al trail · Bloque 1"
                      value={manualTitle}
                      onChange={e => setManualTitle(e.target.value)}
                      autoFocus
                    />
                  </div>

                  <div className="obj-manual-field">
                    <label
                      htmlFor="input-manual-challenge-outcome"
                      className="obj-challenge-field-label"
                    >
                      Resultado verificable del bloque
                    </label>
                    <input
                      id="input-manual-challenge-outcome"
                      type="text"
                      className="obj-manual-input"
                      placeholder="Ej: Completar 8 sesiones de fuerza en 4 semanas"
                      value={manualOutcome}
                      onChange={e => setManualOutcome(e.target.value)}
                    />
                  </div>

                  <div className="obj-manual-field">
                    <span className="obj-challenge-field-label">
                      Sesiones recurrentes y días *
                    </span>
                    <div className="obj-ready-activities">
                      {manualActivities.map((act, idx) => (
                        <div key={idx} className="obj-ready-act-item">
                          <div className="obj-ready-act-item__top">
                            <input
                              type="text"
                              id={`input-manual-activity-${idx}`}
                              className="obj-ready-act-item__title"
                              placeholder={`Sesión ${idx + 1} (ej: Salida suave / Fuerza piernas)`}
                              value={act.title}
                              onChange={e => {
                                const val = e.target.value;
                                setManualActivities(prev =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, title: val } : item
                                  )
                                );
                              }}
                            />
                            {manualActivities.length > 1 && (
                              <button
                                type="button"
                                className="obj-ready-act-item__del"
                                onClick={() => handleRemoveManualActivityRow(idx)}
                                aria-label="Quitar sesión"
                              >
                                <Icon name="close" size={14} />
                              </button>
                            )}
                          </div>

                          <div className="preview-act-meta-controls">
                            <label className="preview-mini-field">
                              <span>Disciplina</span>
                              <select
                                className="creator-mini-select"
                                aria-label="Disciplina o métrica"
                                value={act.action_kind}
                                onChange={e => {
                                  const nextKind = e.target.value as ActionKind;
                                  const found = DISCIPLINE_OPTIONS.find(d => d.kind === nextKind);
                                  setManualActivities(prev =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            action_kind: nextKind,
                                            quantity_unit:
                                              item.quantity_unit || found?.defaultUnit || '',
                                          }
                                        : item
                                    )
                                  );
                                }}
                              >
                                {DISCIPLINE_OPTIONS.map(d => (
                                  <option key={d.kind} value={d.kind}>
                                    {d.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="preview-mini-field">
                              <span>Horario</span>
                              <input
                                type="time"
                                className="creator-mini-time"
                                value={act.scheduled_time}
                                onChange={e => {
                                  const val = e.target.value;
                                  setManualActivities(prev =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, scheduled_time: val } : item
                                    )
                                  );
                                }}
                              />
                            </label>

                            <label className="preview-mini-field">
                              <span>Cant. prevista</span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="creator-mini-qty"
                                placeholder="Por definir"
                                value={act.planned_quantity_str}
                                onChange={e => {
                                  const val = e.target.value;
                                  setManualActivities(prev =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, planned_quantity_str: val } : item
                                    )
                                  );
                                }}
                              />
                            </label>

                            <label className="preview-mini-field">
                              <span>Unidad</span>
                              <input
                                type="text"
                                className="creator-mini-unit"
                                placeholder="ej: km"
                                value={act.quantity_unit}
                                onChange={e => {
                                  const val = e.target.value;
                                  setManualActivities(prev =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, quantity_unit: val } : item
                                    )
                                  );
                                }}
                              />
                            </label>
                          </div>

                          <div className="obj-ready-act-days">
                            {DAY_PILLS.map(dp => {
                              const active = act.days_of_week.includes(dp.day);
                              return (
                                <button
                                  key={dp.day}
                                  type="button"
                                  className={`obj-day-pill ${active ? 'obj-day-pill--active' : ''}`}
                                  onClick={() => handleToggleManualActivityDay(idx, dp.day)}
                                >
                                  {dp.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        id="btn-add-manual-activity"
                        className="obj-manual-add-act-btn"
                        onClick={handleAddManualActivityRow}
                      >
                        + Agregar otra sesión recurrente
                      </button>
                    </div>
                  </div>

                  <div className="obj-manual-field">
                    <label
                      htmlFor="input-manual-oneoff-task"
                      className="obj-challenge-field-label"
                    >
                      Tarea puntual previa (opcional — no cuenta como sesión)
                    </label>
                    <input
                      id="input-manual-oneoff-task"
                      type="text"
                      className="obj-manual-input"
                      placeholder="Ej: Acordar estrategia con nutricionista / Revisar calzado"
                      value={manualOneOffTask}
                      onChange={e => setManualOneOffTask(e.target.value)}
                    />
                  </div>
                </div>

                <div className="obj-sheet__footer">
                  <Button
                    onClick={handlePreviewManualChallenge}
                    disabled={!canPreviewManualChallenge || !!rocketMode}
                    id="btn-preview-manual-challenge"
                  >
                    Revisar calendario y confirmar →
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 3: Adaptive Conqui Interview (asks ONLY missing data among deadline, baseline, availability) */}
        {step === 'conqui' && (
          <div key="step-conqui" className={`obj-sheet__body obj-sheet__body--chat ${stepAnimClass}`}>
            {showHelpPanel && (
              <div className="obj-help-drawer">
                <p className="obj-help-drawer__title">💡 {activeAgent.specialistTitle}</p>
                <p className="obj-help-drawer__tip">
                  {coachTip ||
                    'Solo te consultamos los datos que faltan (plazo, punto de partida o disponibilidad).'}
                </p>
                <button
                  type="button"
                  className="obj-help-drawer__skip"
                  onClick={() => void handleBuildDraft(completedTurns)}
                >
                  Saltar e ir directo a la semana editable →
                </button>
              </div>
            )}

            <div ref={chatStreamRef} className="obj-chat-stream">
              <div className="obj-conqui-hero">
                <div className="obj-conqui-mascot-cloud">
                  <span className="obj-conqui-symbols" aria-hidden="true">
                    <span>!</span>
                    <span>#</span>
                    <span>?</span>
                    <span>@</span>
                    <span>*</span>
                  </span>
                  <div className="obj-conqui-mascot">
                    <div className="obj-conqui-mascot__eye" />
                  </div>
                  <span className="obj-conqui-dots" aria-hidden="true">
                    • • •
                  </span>
                </div>

                <span className="obj-agent-pill">{activeAgent.specialistTitle}</span>

                <h2 className="obj-sheet__serif-heading">
                  <strong>Solo {totalQuestionsCount === 1 ? 'falta 1 dato' : `faltan ${totalQuestionsCount} datos`}</strong>
                  <br />
                  antes de tu <strong>semana editable.</strong>
                </h2>
              </div>

              {chatEntries.map(entry => {
                if (entry.sender === 'user') {
                  return (
                    <div key={entry.id} className="obj-chat-msg obj-chat-msg--user">
                      <div className="obj-chat-bubble obj-chat-bubble--user">
                        <div className="obj-chat-bubble__user-text">{entry.text}</div>
                        <span className="obj-chat-bubble__time">{entry.time}</span>
                      </div>
                    </div>
                  );
                }

                const startsWithEmoji = entry.numberEmoji && entry.text.includes(entry.numberEmoji);

                return (
                  <div key={entry.id} className="obj-chat-msg obj-chat-msg--ai">
                    <div className="obj-chat-msg__avatar-wrap">
                      <div className="obj-chat-msg__avatar">
                        <div className="obj-chat-msg__avatar-eye" />
                      </div>
                      <span className="obj-chat-msg__avatar-base" />
                    </div>

                    <div className="obj-chat-bubble obj-chat-bubble--ai">
                      <div className="obj-chat-bubble__header">
                        <span>Conqui IA</span>
                        {entry.stepBadge && <span>{entry.stepBadge}</span>}
                      </div>
                      <div className="obj-chat-bubble__body">
                        <div className="obj-chat-bubble__ai-text">
                          {entry.numberEmoji && !startsWithEmoji ? `${entry.numberEmoji} ` : ''}
                          {entry.text}
                        </div>
                        <span className="obj-chat-bubble__time">{entry.time}</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {thinkingTurn && (
                <div className="obj-chat-msg obj-chat-msg--ai">
                  <div className="obj-chat-msg__avatar-wrap">
                    <div className="obj-chat-msg__avatar">
                      <div className="obj-chat-msg__avatar-eye" />
                    </div>
                    <span className="obj-chat-msg__avatar-base" />
                  </div>
                  <div className="obj-chat-bubble obj-chat-bubble--ai obj-chat-bubble--typing">
                    <div className="obj-chat-bubble__header">
                      <span>Conqui IA</span>
                      <span>Armando vista previa...</span>
                    </div>
                    <div className="obj-chat-bubble__body">
                      <span className="obj-typing-dots">• • •</span>
                    </div>
                  </div>
                </div>
              )}

              {interviewComplete && !thinkingTurn && (
                <div className="obj-ready-cta-row">
                  <button
                    type="button"
                    className="obj-vamos-btn"
                    onClick={() => handleBuildDraft(completedTurns)}
                    id="btn-conqui-vamos"
                  >
                    Ver mi semana editable →
                  </button>
                </div>
              )}
            </div>

            {!interviewComplete && !thinkingTurn && quickSuggestions.length > 0 && !currentAnswer && (
              <div className="obj-inline-suggestions" aria-label="Respuestas rápidas sugeridas">
                {quickSuggestions.map(chip => (
                  <button
                    key={chip}
                    type="button"
                    className="obj-inline-chip"
                    onClick={() => submitAnswerToConqui(chip)}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            <div className="obj-chat-footer">
              <form
                className="obj-chat-input-bar"
                onSubmit={e => {
                  e.preventDefault();
                  submitAnswerToConqui(currentAnswer);
                }}
              >
                <button
                  type="button"
                  className={`obj-chat-mic-btn ${listening ? 'obj-chat-mic-btn--active' : ''}`}
                  onClick={() => handleToggleVoiceDictation('chat')}
                  aria-label={listening ? 'Detener dictado por voz' : 'Dictar por voz'}
                >
                  <Icon name="mic" size={18} />
                </button>

                <label htmlFor="input-conqui-objective-answer" className="sr-only">
                  Escribile a Conqui
                </label>
                <input
                  id="input-conqui-objective-answer"
                  type="text"
                  placeholder={listening ? 'Escuchando...' : 'Respondé acá...'}
                  value={currentAnswer}
                  onChange={e => setCurrentAnswer(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isImeComposing(e)) return;
                      submitAnswerToConqui(currentAnswer);
                    }
                  }}
                  disabled={thinkingTurn || !!rocketMode}
                />

                <button
                  type="submit"
                  className="obj-chat-send-btn"
                  disabled={!currentAnswer.trim() || thinkingTurn || !!rocketMode}
                  aria-label="Enviar respuesta"
                  id="btn-conqui-send-answer"
                >
                  <Icon name="send" size={18} />
                </button>
              </form>
            </div>
          </div>
        )}

        {/* STEP 4: EDITABLE WEEK PREVIEW + CONFLICT DETECTOR BEFORE ACTIVATING 4-WEEK BLOCK */}
        {step === 'ready' && draft && (
          <div key="step-ready" className={`obj-sheet__body ${stepAnimClass}`} id="creator-week-preview">
            <h2 className="obj-sheet__serif-heading">
              Revisá tu <strong>semana editable</strong><br />
              antes de activar el bloque
            </h2>

            {linkedObjective ? (
              <div className="obj-linked-banner">
                <div className="obj-linked-banner__tag">VINCULADO A TU OBJETIVO</div>
                <strong>🎯 {linkedObjectiveTitle}</strong>
              </div>
            ) : (
              <div className="obj-linked-banner">
                <div className="obj-linked-banner__tag">DESTINO · OBJETIVO</div>
                <strong>🎯 {draft.objectiveTitle || rawObjective}</strong>
                {draft.targetDateTbd && (
                  <p className="obj-linked-banner__desc">
                    📅 Fecha por confirmar
                    {draft.targetPeriodLabel ? ` (${draft.targetPeriodLabel})` : ''}
                  </p>
                )}
              </div>
            )}

            {/* 1. Totales previstos por semana (métricas claras; si falta volumen -> "por definir") */}
            <div className="preview-weekly-totals-card" id="creator-weekly-totals">
              <span className="obj-ready-card__label">📊 TOTALES PREVISTOS POR SEMANA</span>
              <div className="week-metric-pills">
                {liveWeeklyTotals.map(item => (
                  <span key={item.key} className="week-metric-pill">
                    {item.text}
                  </span>
                ))}
                {(draft.oneOffTasks?.length || 0) > 0 && (
                  <span className="week-metric-pill">
                    + {draft.oneOffTasks!.length}{' '}
                    {draft.oneOffTasks!.length === 1 ? 'tarea puntual' : 'tareas puntuales'}
                  </span>
                )}
              </div>
            </div>

            {/* 2. Detector de sesiones duplicadas o incompatibles entre desafíos del mismo objetivo */}
            {conflictReport.warnings.length > 0 && (
              <div className="preview-conflicts-alert" id="creator-conflict-warnings" role="alert">
                <strong>
                  ⚠️ Detectamos posibles choques con tu calendario de este objetivo:
                </strong>
                <ul>
                  {conflictReport.warnings.map(w => (
                    <li key={w.id}>{w.message}</li>
                  ))}
                </ul>
                <p className="preview-conflicts-hint">
                  Podés cambiar los días abajo con un toque o confirmar que querés sostener esta
                  combinación:
                </p>
                <label className="creator-check-pill">
                  <input
                    type="checkbox"
                    id="chk-ack-schedule-conflicts"
                    checked={ackConflicts}
                    onChange={e => setAckConflicts(e.target.checked)}
                  />
                  <span>Confirmo guardar el calendario con estas coincidencias</span>
                </label>
              </div>
            )}

            {/* 3. Vista previa día por día de cómo quedaría el calendario consolidado */}
            <div className="obj-ready-card" id="creator-calendar-preview">
              <span className="obj-ready-card__label">
                🗓️ QUÉ ACCIONES QUEDARÍAN EN TU CALENDARIO SEMANAL
              </span>
              <span className="obj-ready-card__underline" />
              <div className="preview-calendar-days-list">
                {conflictReport.weekPreview.map(day => {
                  const hasAny =
                    day.existingActions.length > 0 || day.proposedActions.length > 0;
                  return (
                    <div
                      key={day.dayOfWeek}
                      className={`preview-cal-day-row ${hasAny ? '' : 'is-rest'}`}
                    >
                      <strong className="preview-cal-day-row__name">{day.shortLabel}</strong>
                      <div className="preview-cal-day-row__items">
                        {day.existingActions.map((ex, i) => (
                          <span key={`ex-${i}`} className="preview-cal-chip preview-cal-chip--existing">
                            Ya activo ({ex.front}): {ex.title}
                          </span>
                        ))}
                        {day.proposedActions.map((pr, i) => (
                          <span key={`pr-${i}`} className="preview-cal-chip preview-cal-chip--new">
                            + {pr.time ? `${pr.time} · ` : ''}
                            {pr.title}{' '}
                            {pr.plannedQuantity != null
                              ? `(${formatMetricNumber(pr.plannedQuantity)}${
                                  pr.unit ? ` ${pr.unit}` : ''
                                })`
                              : pr.unit
                                ? `(${pr.unit} por definir)`
                                : ''}
                          </span>
                        ))}
                        {!hasAny && (
                          <span className="preview-cal-rest">Descanso / sin sesiones</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {draft.coachSummary && (
              <div className="obj-coach-summary">
                <div className="obj-coach-summary__badge">
                  Nota de {activeAgent.specialistTitle}
                </div>
                <p>{draft.coachSummary}</p>
              </div>
            )}

            <div className="obj-ready-cards">
              {/* TÍTULO Y FRENTE DEL BLOQUE MENSUAL */}
              <div className={`obj-ready-card ${editingTitle ? 'obj-ready-card--editing' : ''}`}>
                <button
                  type="button"
                  className="obj-ready-card__edit"
                  onClick={() => setEditingTitle(prev => !prev)}
                  aria-label="Editar título"
                >
                  <Icon name="pencil" size={16} />
                </button>
                <span className="obj-ready-card__label">BLOQUE DE 4 SEMANAS · DESAFÍO</span>
                <span className="obj-ready-card__underline" />
                {editingTitle ? (
                  <input
                    className="obj-ready-card__input"
                    value={draft.title}
                    onChange={e => setDraft({ ...draft, title: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (isImeComposing(e)) return;
                        setEditingTitle(false);
                      }
                    }}
                    autoFocus
                  />
                ) : (
                  <p className="obj-ready-card__text">{draft.title}</p>
                )}

                <div className="creator-metrics-2x2" style={{ marginTop: 8 }}>
                  <label className="preview-mini-field">
                    <span>Frente</span>
                    <input
                      type="text"
                      className="creator-mini-input"
                      placeholder="Ej: Carrera"
                      value={draft.frontLabel || frontLabel}
                      onChange={e => setDraft({ ...draft, frontLabel: e.target.value })}
                    />
                  </label>
                  <label className="preview-mini-field">
                    <span>Inicio del bloque</span>
                    <input
                      type="date"
                      className="creator-mini-input"
                      value={draft.startDate || startDate}
                      onChange={e => {
                        setStartDate(e.target.value);
                        setDraft({ ...draft, startDate: e.target.value });
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* SESIONES RECURRENTES EDITABLES */}
              <div className="obj-ready-card">
                <span className="obj-ready-card__label">
                  SESIONES RECURRENTES (EDITÁ DÍAS, HORARIO Y CANTIDAD)
                </span>
                <span className="obj-ready-card__underline" />

                <div className="obj-ready-activities">
                  {draft.activities.map((act, idx) => (
                    <div key={idx} className="obj-ready-act-item">
                      <div className="obj-ready-act-item__top">
                        <input
                          className="obj-ready-act-item__title"
                          value={act.title}
                          onChange={e => {
                            const updated = [...draft.activities];
                            updated[idx] = { ...updated[idx], title: e.target.value };
                            setDraft({ ...draft, activities: updated });
                          }}
                        />
                        {draft.activities.length > 1 && (
                          <button
                            type="button"
                            className="obj-ready-act-item__del"
                            onClick={() => handleRemoveDraftActivity(idx)}
                            aria-label="Quitar sesión"
                          >
                            <Icon name="close" size={14} />
                          </button>
                        )}
                      </div>

                      <div className="preview-act-meta-controls">
                        <label className="preview-mini-field">
                          <span>Disciplina</span>
                          <select
                            className="creator-mini-select"
                            aria-label={`Disciplina de ${act.title}`}
                            value={(act.action_kind as ActionKind) || 'session'}
                            onChange={e => {
                              const nextKind = e.target.value as ActionKind;
                              const opt =
                                DISCIPLINE_OPTIONS.find(d => d.kind === nextKind) ||
                                DISCIPLINE_OPTIONS[7];
                              const updated = [...draft.activities];
                              updated[idx] = {
                                ...updated[idx],
                                action_kind: opt.kind,
                                metric_key: opt.metricKey,
                                metric_label: opt.metricLabel,
                                quantity_unit:
                                  updated[idx].quantity_unit || opt.defaultUnit || null,
                                log_mode: opt.logMode,
                              };
                              setDraft({ ...draft, activities: updated });
                            }}
                          >
                            {DISCIPLINE_OPTIONS.map(d => (
                              <option key={d.kind} value={d.kind}>
                                {d.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="preview-mini-field">
                          <span>Horario</span>
                          <input
                            type="time"
                            className="creator-mini-time"
                            aria-label={`Horario de ${act.title}`}
                            value={(act.scheduled_time || '08:00').slice(0, 5)}
                            onChange={e => {
                              const updated = [...draft.activities];
                              updated[idx] = { ...updated[idx], scheduled_time: e.target.value };
                              setDraft({ ...draft, activities: updated });
                            }}
                          />
                        </label>

                        <label className="preview-mini-field">
                          <span>Cant. prevista</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="creator-mini-qty"
                            aria-label={`Cantidad prevista de ${act.title}`}
                            placeholder="Por definir"
                            value={act.planned_quantity != null ? String(act.planned_quantity) : ''}
                            onChange={e => {
                              const updated = [...draft.activities];
                              updated[idx] = {
                                ...updated[idx],
                                planned_quantity: parseOptionalNumeric(e.target.value),
                              };
                              setDraft({ ...draft, activities: updated });
                            }}
                          />
                        </label>

                        <label className="preview-mini-field">
                          <span>Unidad</span>
                          <input
                            type="text"
                            className="creator-mini-unit"
                            aria-label={`Unidad de ${act.title}`}
                            placeholder="Unidad"
                            value={act.quantity_unit || ''}
                            onChange={e => {
                              const updated = [...draft.activities];
                              updated[idx] = {
                                ...updated[idx],
                                quantity_unit: e.target.value.trim() || null,
                              };
                              setDraft({ ...draft, activities: updated });
                            }}
                          />
                        </label>
                      </div>

                      <div className="obj-ready-act-days">
                        {DAY_PILLS.map(dp => {
                          const active = act.days_of_week.includes(dp.day);
                          return (
                            <button
                              key={dp.day}
                              type="button"
                              className={`obj-day-pill ${active ? 'obj-day-pill--active' : ''}`}
                              onClick={() => handleToggleDay(idx, dp.day)}
                            >
                              {dp.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="obj-ready-add-act">
                    <input
                      type="text"
                      placeholder="Agregar otra sesión recurrente..."
                      value={newActTitle}
                      onChange={e => setNewActTitle(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (isImeComposing(e)) return;
                          handleAddDraftActivity();
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftActivity}
                      disabled={!newActTitle.trim()}
                    >
                      + Sesión
                    </button>
                  </div>
                </div>
              </div>

              {/* TAREAS PUNTUALES SEPARADAS DE SESIONES RECURRENTES */}
              <div className="obj-ready-card">
                <span className="obj-ready-card__label">
                  TAREAS PUNTUALES (NO CUENTAN COMO SESIONES)
                </span>
                <span className="obj-ready-card__underline" />

                <div className="obj-ready-activities">
                  {(draft.oneOffTasks || []).map((tItem, tIdx) => (
                    <div key={tIdx} className="preview-oneoff-task-row">
                      <span>⚡ {tItem.title}</span>
                      <button
                        type="button"
                        className="obj-ready-act-item__del"
                        onClick={() => handleRemoveDraftOneOffTask(tIdx)}
                        aria-label="Quitar tarea puntual"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </div>
                  ))}

                  <div className="obj-ready-add-act">
                    <input
                      type="text"
                      placeholder="Ej: Buscar entrenador / Coordinar chequeo / Equipamiento..."
                      value={newTaskTitle}
                      onChange={e => setNewTaskTitle(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (isImeComposing(e)) return;
                          handleAddDraftOneOffTask();
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftOneOffTask}
                      disabled={!newTaskTitle.trim()}
                    >
                      + Tarea
                    </button>
                  </div>
                </div>
              </div>

              {/* PEDILE UN AJUSTE A CONQUI */}
              <div className="obj-refine-box">
                <span className="obj-refine-box__label">
                  {refiningDraft
                    ? 'Conqui está ajustando tu vista previa... ✨'
                    : '¿Querés pedirle un cambio rápido a Conqui?'}
                </span>
                <div className="obj-refine-chips">
                  {QUICK_REFINE_CHIPS.map(chip => (
                    <button
                      key={chip}
                      type="button"
                      disabled={refiningDraft}
                      onClick={() => handleAskDraftRefinement(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <div className="obj-refine-input-row">
                  <input
                    type="text"
                    placeholder="Ej: Mové fuerza a lunes y viernes..."
                    value={refineInput}
                    onChange={e => setRefineInput(e.target.value)}
                    disabled={refiningDraft}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (isImeComposing(e)) return;
                        handleAskDraftRefinement(refineInput);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={!refineInput.trim() || refiningDraft}
                    onClick={() => handleAskDraftRefinement(refineInput)}
                  >
                    Ajustar
                  </button>
                </div>
              </div>
            </div>

            {saveError && (
              <p className="obj-save-error" role="alert">
                {saveError}
              </p>
            )}

            <div className="obj-sheet__footer">
              <Button
                onClick={handleSaveChallenge}
                disabled={
                  saving ||
                  refiningDraft ||
                  !draft.title.trim() ||
                  (conflictReport.warnings.length > 0 && !ackConflicts)
                }
                className={saving ? 'btn--loading' : ''}
                id="btn-save-challenge"
              >
                Confirmar y activar en Hoy
              </Button>
            </div>
          </div>
        )}

        {/* Fullscreen Rocket Transition Overlay */}
        {rocketMode && (
          <div
            className={`obj-rocket-overlay obj-rocket-overlay--${rocketPhase}`}
            role="status"
            aria-live="polite"
          >
            <div className="obj-rocket-banner">
              <svg
                className="obj-rocket-banner__svg"
                viewBox="68 128 258 95"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M277.12 212.189H233.8L220.44 212.449C191.42 213.019 162.87 214.919 133.96 218.369C122.82 219.699 112.4 220.979 101.28 221.699C90.2401 222.409 93.5201 220.199 86.8801 216.469C84.5301 215.149 82.5901 207.849 79.6601 205.049C78.2801 203.729 76.6301 203.129 75.8001 201.119C73.2201 194.889 68.0601 189.859 68.0001 182.819C67.9901 181.329 68.9601 178.309 70.4401 177.639C73.2201 176.379 75.8201 175.589 78.4501 174.039C83.5301 171.029 88.7401 168.609 94.4201 166.939L114.41 161.059C113.16 158.059 113.35 154.269 116.06 152.619L123.86 150.359C127.33 149.359 130.79 149.189 134.32 148.209L172.19 137.669C199.67 130.849 251.13 122.859 275.25 136.179C276.52 136.879 278.65 137.219 279.04 139.009C279.66 141.859 279.15 145.249 277.86 147.869C276.57 150.489 275.87 153.919 273.65 157.309C288.21 158.069 302.84 159.859 317.42 162.909C319.65 167.219 324.79 164.419 325.18 168.749C325.57 173.079 324.84 179.119 323.33 181.369C322.34 182.839 321.03 183.849 321.89 185.909L320.74 189.879C320.18 191.819 320.15 194.999 318.97 196.529C317.55 198.369 317.13 198.999 317.35 201.319L314.33 207.499C313.4 209.409 311.37 212.889 308.9 212.839L288.85 212.399L277.12 212.189Z"
                  fill="#1A1A1A"
                />
              </svg>
              {rocketMode === 'analyzing' && (
                <p>
                  <strong>Conqui</strong><br />
                  revisa qué datos faltan...
                </p>
              )}
              {rocketMode === 'creating' && (
                <p>
                  <strong>Conqui</strong><br />
                  arma tu <strong>semana editable...</strong>
                </p>
              )}
              {rocketMode === 'saved' && (
                <p>
                  ¡Bloque confirmado<br />
                  y activo en <strong>Hoy!</strong>
                </p>
              )}
            </div>

            <div className="obj-rocket-assembly" aria-hidden="true">
              <svg className="obj-rocket-ship-svg" viewBox="123 293 148 559" fill="none">
                <defs>
                  <linearGradient
                    id="conqui-rocket-beam"
                    x1="196.995"
                    y1="413"
                    x2="196.995"
                    y2="852"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0.01" stopColor="#D9FD86" stopOpacity="0.6" />
                    <stop offset="0.14" stopColor="#D1F381" stopOpacity="0.58" />
                    <stop offset="0.31" stopColor="#BAD973" stopOpacity="0.52" />
                    <stop offset="0.5" stopColor="#95AE5C" stopOpacity="0.41" />
                    <stop offset="0.7" stopColor="#61713C" stopOpacity="0.27" />
                    <stop offset="0.91" stopColor="#1F2513" stopOpacity="0.09" />
                    <stop offset="1" stopColor="#1F2513" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <rect x="123" y="413" width="148" height="439" fill="url(#conqui-rocket-beam)" />
                <path
                  d="M196.116 296.632L185.304 318.249C183.721 321.417 186.023 325.14 189.559 325.14H211.163C214.698 325.14 217 321.417 215.418 318.249L204.605 296.632C202.858 293.115 197.843 293.115 196.095 296.632H196.116Z"
                  fill="#1A1A1A"
                />
                <circle cx="197.391" cy="412.473" r="55.14" fill="#D1FF74" />
                <path
                  d="M197 338.818C156.136 338.818 123 371.974 123 412.864C123 453.753 156.136 486.909 197 486.909C237.864 486.909 271 453.753 271 412.864C271 371.974 237.864 338.818 197 338.818ZM197 450.874C176.013 450.874 159.013 433.864 159.013 412.864C159.013 391.864 176.013 374.854 197 374.854C217.987 374.854 234.987 391.864 234.987 412.864C234.987 433.864 217.987 450.874 197 450.874Z"
                  fill="#1A1A1A"
                />
                <circle cx="197.001" cy="412.864" r="25.35" fill="#1A1A1A" />
                <rect
                  className="obj-rocket-exhaust obj-rocket-exhaust--side"
                  x="172.332"
                  y="500.279"
                  width="10.278"
                  height="28.796"
                  rx="5.139"
                  fill="#1A1A1A"
                />
                <rect
                  className="obj-rocket-exhaust obj-rocket-exhaust--center"
                  x="191.859"
                  y="500.279"
                  width="10.278"
                  height="47.307"
                  rx="5.139"
                  fill="#1A1A1A"
                />
                <rect
                  className="obj-rocket-exhaust obj-rocket-exhaust--side"
                  x="211.266"
                  y="500.279"
                  width="10.277"
                  height="28.796"
                  rx="5.139"
                  fill="#1A1A1A"
                />
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
