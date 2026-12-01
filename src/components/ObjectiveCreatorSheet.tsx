import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';
import { prefersReducedMotion, useChatStreamScroll, useSheetExit } from '../lib/motion';
import { startSpanishSpeechDictation, type SpeechSessionHandle } from '../lib/speech';
import { buildAllAreas } from '../data/areas';
import {
  getAreaLabel,
  getAreaSubtopics,
  resolveObjectiveDisplayTitle,
  type AreaSlug,
  type Challenge,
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
  getObjectiveAgent,
  getSubtopicStarterIdeas,
  nextObjectiveQuestionWithConqui,
  refineChallengeDraftWithConqui,
  refineObjectiveStatementWithConqui,
  startObjectiveInterviewWithConqui,
  TOTAL_INTERVIEW_QUESTIONS,
  type InterviewTurnItem,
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
  onCreated: (challenge: Challenge) => void;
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

const CHALLENGE_FOCUS_CHIPS = [
  'Sumar un hábito complementario 2 veces por semana',
  'Subir un escalón gradual de constancia',
  'Reforzar mis días más libres de la semana',
];

interface ChatLogEntry {
  id: string;
  sender: 'ai' | 'user';
  stepBadge?: string;
  numberEmoji?: string;
  text: string;
  time: string;
}

const STEP_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

const DAY_PILLS = [
  { day: 1, label: 'L' },
  { day: 2, label: 'M' },
  { day: 3, label: 'X' },
  { day: 4, label: 'J' },
  { day: 5, label: 'V' },
  { day: 6, label: 'S' },
  { day: 0, label: 'D' },
];

const QUICK_REFINE_CHIPS = [
  'Hacelo más liviano para empezar',
  'Concentrá más en fines de semana',
  'Hacelo un poco más desafiante',
];

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** IME-safe Enter check (`ime-safe-enter-submit`: handles Safari WebKit bug 165004 via keyCode 229) */
function isImeComposing(e: React.KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

function buildHydratedChatEntries(session?: ObjectiveDraftSession): ChatLogEntry[] {
  if (!session) return [];
  const t = nowTimeLabel();
  const entries: ChatLogEntry[] = [];
  if (session.interviewGreeting) {
    entries.push({ id: 'greeting', sender: 'ai', text: session.interviewGreeting, time: t });
  }
  const turns = session.completedTurns || [];
  turns.forEach((turn, idx) => {
    entries.push({
      id: `q-${turn.stepNumber}-${idx}`,
      sender: 'ai',
      stepBadge: `${turn.stepNumber} de ${TOTAL_INTERVIEW_QUESTIONS}`,
      numberEmoji: STEP_EMOJIS[Math.max(0, turn.stepNumber - 1)],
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
      stepBadge: `${TOTAL_INTERVIEW_QUESTIONS} de ${TOTAL_INTERVIEW_QUESTIONS}`,
      text: '❤️ ¡Gracias por responder todas las consultas! Con esto ya tengo todo lo que necesito.\n\n¿Preparo el desafío?',
      time: t,
    });
  } else if (session.currentQuestion) {
    const stepNum = session.currentStepNumber || turns.length + 1;
    entries.push({
      id: `q-cur-${stepNum}`,
      sender: 'ai',
      stepBadge: `${stepNum} de ${TOTAL_INTERVIEW_QUESTIONS}`,
      numberEmoji: STEP_EMOJIS[Math.max(0, stepNum - 1)],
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

  // Deduplicated active/paused/completed objectives available for linking a new Challenge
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
    existingObjective?.area || resumeDraft?.area || initialArea || 'relaciones';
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
  const [rawObjective, setRawObjective] = useState<string>(
    resumeDraft?.rawObjective || (!existingObjective ? initialStatement : '') || ''
  );
  const [showTip, setShowTip] = useState<boolean>(false);

  // Dedicated Challenge Setup state when adding a 2nd/3rd Challenge to an existing Objective
  const [challengeMode, setChallengeMode] = useState<ChallengeCreationMode>('ai');
  const [challengeFocus, setChallengeFocus] = useState<string>(
    existingObjective && initialStatement ? initialStatement : ''
  );
  const [manualTitle, setManualTitle] = useState<string>('');
  const [manualActivities, setManualActivities] = useState<ManualActivityInput[]>([
    { title: '', days_of_week: [1, 3, 5] },
  ]);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Step 2 AI statement refiner
  const [refiningStatement, setRefiningStatement] = useState<boolean>(false);
  const [statementSuggestion, setStatementSuggestion] =
    useState<ObjectiveRefinementSuggestion | null>(null);

  // Fullscreen Figma Rocket transition overlay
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
      await new Promise(resolve => window.setTimeout(resolve, 280));
    }
    setRocketMode(null);
    setRocketPhase('launching');
  }, []);

  // Step 3 Conqui Expert Agent Interview state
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

  // Voice dictation (Web Speech API)
  const [listening, setListening] = useState<boolean>(false);
  const recognitionRef = useRef<SpeechSessionHandle | null>(null);

  // Step 4 Editable Draft ("¡Tu desafío está listo!")
  const [draft, setDraft] = useState<GeneratedChallengeDraft | null>(
    (resumeDraft?.draft as GeneratedChallengeDraft) || null
  );
  const [editingTitle, setEditingTitle] = useState<boolean>(false);
  const [newActTitle, setNewActTitle] = useState<string>('');
  const [refineInput, setRefineInput] = useState<string>('');
  const [refiningDraft, setRefiningDraft] = useState<boolean>(false);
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

  // Auto-save in-progress ObjectiveDraftSession to conquo_obj.user_onboarding.draft_state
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
    setChallengeMode('ai');
    setManualTitle('');
    setManualActivities([{ title: '', days_of_week: [1, 3, 5] }]);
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
      upsertUserOnboardingProgress(userId, {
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
      upsertUserOnboardingProgress(userId, {
        selected_area: area,
        selected_topic: subTitle,
        onboarding_step: 2,
      });
    }
  };

  // Step 2: Optional AI statement improvement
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

  // Step 2 / Challenge Setup → Step 3: Launch Conqui Rocket + Gemini Q1
  const handleStartConquiInterview = async (overrideObjectiveText?: string) => {
    const effectiveRaw = (
      overrideObjectiveText ??
      (linkedObjective
        ? challengeFocus.trim() ||
          `Sumar un nuevo desafío complementario de 4 semanas para: ${linkedObjectiveTitle}`
        : rawObjective)
    ).trim();

    if (effectiveRaw.length < 3 || rocketMode) return;
    setRawObjective(effectiveRaw);
    launchRocket('analyzing');

    const minDelay = new Promise(resolve => setTimeout(resolve, 900));
    const [startData] = await Promise.all([
      startObjectiveInterviewWithConqui({
        firstName,
        area,
        topic,
        rawObjective: effectiveRaw,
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
        stepBadge: `1 de ${TOTAL_INTERVIEW_QUESTIONS}`,
        numberEmoji: STEP_EMOJIS[0],
        text: startData.question,
        time: t,
      },
    ]);

    goToCreatorStep('conqui');
    await exitRocket();
  };

  // Step 3 / Direct 1-Click → Step 4: Build tailored 4-week Challenge Draft
  const handleBuildDraft = useCallback(
    async (turnsToUse: InterviewTurnItem[], overrideObjectiveText?: string) => {
      if (rocketMode) return;
      const effectiveRaw = (
        overrideObjectiveText ??
        (linkedObjective
          ? challengeFocus.trim() ||
            `Diseñar un nuevo desafío complementario de 4 semanas para avanzar en: ${linkedObjectiveTitle}`
          : rawObjective)
      ).trim();

      if (effectiveRaw.length < 3) return;
      setRawObjective(effectiveRaw);
      setShowHelpPanel(false);
      launchRocket('creating');

      const minDelay = new Promise(resolve => setTimeout(resolve, 950));
      const [generated] = await Promise.all([
        generateChallengeDraftWithAI({
          firstName,
          area,
          topic,
          rawObjective: effectiveRaw,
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

  // Step 3: Submit user's message to Conqui Agent
  const submitAnswerToConqui = async (textToSubmit: string) => {
    const trimmed = textToSubmit.trim();
    if (!trimmed || thinkingTurn || rocketMode) return;

    recognitionRef.current?.stop();
    setListening(false);
    setCurrentAnswer('');
    setShowHelpPanel(false);

    const userEntry: ChatLogEntry = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      time: nowTimeLabel(),
    };
    setChatEntries(prev => [...prev, userEntry]);

    // If interview was already marked complete and user wrote extra context, incorporate and build
    if (interviewComplete) {
      const extraTurns: InterviewTurnItem[] = [
        ...completedTurns,
        {
          stepNumber: TOTAL_INTERVIEW_QUESTIONS,
          question: 'Comentario adicional del usuario',
          answer: trimmed,
        },
      ];
      setCompletedTurns(extraTurns);
      await handleBuildDraft(extraTurns);
      return;
    }

    setThinkingTurn(true);

    const nextRes = await nextObjectiveQuestionWithConqui({
      firstName,
      area,
      topic,
      rawObjective,
      completedTurns,
      currentStepNumber,
      currentQuestion,
      userMessage: trimmed,
      existingChallenges,
      parentObjective: linkedObjective,
    });

    const replyTime = nowTimeLabel();

    if (!nextRes.advanceStep) {
      // User asked Conqui for clarification/help -> keep same step counter, answer warmly & re-ask
      const nextQuestionText = nextRes.question || currentQuestion;
      setCurrentQuestion(nextQuestionText);
      if (nextRes.quickSuggestions.length > 0) setQuickSuggestions(nextRes.quickSuggestions);
      if (nextRes.coachTip) setCoachTip(nextRes.coachTip);

      setChatEntries(prev => [
        ...prev,
        {
          id: `clarify-${Date.now()}`,
          sender: 'ai',
          stepBadge: `${currentStepNumber} de ${TOTAL_INTERVIEW_QUESTIONS}`,
          numberEmoji: STEP_EMOJIS[currentStepNumber - 1],
          text: `${nextRes.acknowledgment ? `${nextRes.acknowledgment}\n\n` : ''}${nextQuestionText}`,
          time: replyTime,
        },
      ]);
      setThinkingTurn(false);
      return;
    }

    // User answered current step -> record turn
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

    if (nextRes.isComplete || currentStepNumber >= TOTAL_INTERVIEW_QUESTIONS) {
      setInterviewComplete(true);
      setQuickSuggestions([]);
      setChatEntries(prev => [
        ...prev,
        {
          id: `done-${Date.now()}`,
          sender: 'ai',
          stepBadge: `${TOTAL_INTERVIEW_QUESTIONS} de ${TOTAL_INTERVIEW_QUESTIONS}`,
          text: `${nextRes.acknowledgment ? `${nextRes.acknowledgment}\n\n` : ''}❤️ ¡Gracias por responder todas las consultas! Con esto ya tengo todo lo que necesito.\n\n¿Preparo el desafío?`,
          time: replyTime,
        },
      ]);
      setThinkingTurn(false);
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
        stepBadge: `${nextNum} de ${TOTAL_INTERVIEW_QUESTIONS}`,
        numberEmoji: STEP_EMOJIS[nextNum - 1],
        text: nextRes.acknowledgment
          ? `${nextRes.acknowledgment}\n\n${STEP_EMOJIS[nextNum - 1]} ${nextRes.question}`
          : nextRes.question,
        // Avoid double emoji when acknowledgment is prepended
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

  // Manual mode activity helpers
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
    setManualActivities(prev => [...prev, { title: '', days_of_week: [2, 4] }]);
  };

  const handleRemoveManualActivityRow = (idx: number) => {
    setManualActivities(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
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
    setDraft({
      ...draft,
      activities: [
        ...draft.activities,
        {
          title: newActTitle.trim(),
          description: '',
          days_of_week: [1, 3, 5],
          target_per_week: 3,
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
      draft: draftToSave,
      existingObjective: linkedObjective,
    });
    setSaving(false);
    if (created) {
      onDraftChanged?.(null);
      launchRocket('saved');
      await new Promise(resolve => window.setTimeout(resolve, 820));
      await exitRocket();
      onCreated(created);
    } else {
      savedSuccessfullyRef.current = false;
      setSaveError(
        'No pudimos guardar el desafío en este momento. Verificá tu conexión e intentá nuevamente.'
      );
    }
  };

  const handleSaveChallenge = async () => {
    if (!draft) return;
    await persistChallengeDraft(draft);
  };

  const canSaveManualChallenge = useMemo(
    () =>
      manualTitle.trim().length >= 2 &&
      manualActivities.some(act => act.title.trim().length >= 2 && act.days_of_week.length > 0),
    [manualTitle, manualActivities]
  );

  const handleSaveManualChallenge = async () => {
    if (!canSaveManualChallenge) return;
    const validActs = manualActivities
      .filter(a => a.title.trim().length >= 2)
      .map(a => ({
        title: a.title.trim(),
        description: '',
        days_of_week: a.days_of_week,
        target_per_week: a.days_of_week.length,
      }));
    const cleanTitle = manualTitle.trim();
    const manualDraft: GeneratedChallengeDraft = {
      title: cleanTitle,
      statement: linkedObjective?.statement || cleanTitle,
      motivation: linkedObjective?.motivation || 'Avanzar con constancia semana a semana.',
      coachSummary: '',
      activities: validActs,
      resources: [
        {
          title: 'Semana 1 · Activación consciente',
          content: `Arrancá "${cleanTitle}" priorizando cumplir tus días elegidos sin sobreexigirte.`,
        },
        {
          title: 'Semana 2 · Ritmo sostenible',
          content: 'Protegé tus bloques semanales y registrá cómo te sentís después de cada sesión.',
        },
        {
          title: 'Semana 3 · Consolidación',
          content: 'Ajustá horarios si hace falta sin cortar tu continuidad.',
        },
        {
          title: 'Semana 4 · Cierre e integración',
          content: 'Celebrá tu progreso de 4 semanas y decidí el próximo escalón de tu objetivo.',
        },
      ],
    };
    await persistChallengeDraft(manualDraft, cleanTitle);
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

        {/* STEP -1: Pick Existing Objective or Start Brand-New Objective (when opened from "+ Nuevo desafío") */}
        {step === 'pick-objective' && (
          <div key="step-pick-objective" className={`obj-sheet__body ${stepAnimClass}`}>
            <h2 className="obj-sheet__serif-heading">
              ¿Para qué <strong>objetivo</strong> querés<br />
              crear este <strong>nuevo desafío?</strong>
            </h2>

            <p className="obj-pick-lead">
              Podés sumar un desafío de 4 semanas a uno de tus objetivos actuales o crear un
              objetivo nuevo desde cero.
            </p>

            {initialArea && availableObjectives.length > pickerObjectives.length && (
              <div className="obj-pick-filter-bar">
                <span>Filtrado por: <strong>{getAreaLabel(initialArea, customCategories)}</strong></span>
                <button
                  type="button"
                  className="obj-pick-filter-toggle"
                  onClick={() => setShowAllAreasInPicker(true)}
                >
                  Ver todas las áreas ({availableObjectives.length})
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
                        {getAreaLabel(obj.area, customCategories)}
                        {obj.topic ? ` · ${obj.topic}` : ''}
                      </span>
                      <span className="obj-pick-card__count">
                        {linkedChs.length} {linkedChs.length === 1 ? 'desafío' : 'desafíos'}
                      </span>
                    </div>
                    <strong className="obj-pick-card__title">{objTitle}</strong>
                    {obj.statement && <span className="obj-pick-card__stmt">{obj.statement}</span>}
                    <span className="obj-pick-card__cta">
                      Sumar nuevo desafío a este objetivo →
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
                  <span>Definí primero el objetivo y diseñá su desafío junto a Conqui IA.</span>
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 0: Area Picker (when opened from + OBJETIVO) */}
        {step === 'area' && (
          <div key="step-area" className={`obj-sheet__body ${stepAnimClass}`}>
            <h2 className="obj-sheet__serif-heading">
              Elegí <strong>el área</strong> para tu<br />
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
                    Agregá otra área personal a tu medida con un clic.
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* STEP 1: Subtopic Picker (Figma Inicio _ Boceto 2.png) */}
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
              que mejor se adapte a<br />
              <strong>tu objetivo:</strong>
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

        {/* STEP 2: Write Objective Statement (Figma f03_obj_06 & f03_obj_07) */}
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
                <button
                  type="button"
                  className="obj-statement-help"
                  onClick={() => setShowTip(prev => !prev)}
                >
                  ¿Cómo escribir un buen objetivo?
                </button>

                {rawObjective.trim().length >= 8 && (
                  <button
                    type="button"
                    className="obj-statement-ai-btn"
                    onClick={handleImproveStatement}
                    disabled={refiningStatement}
                  >
                    {refiningStatement ? 'Analizando...' : '✨ Mejorar con Conqui'}
                  </button>
                )}
              </div>

              {showTip && (
                <div className="obj-statement-tip">
                  <strong>{activeAgent.specialistTitle}:</strong> {subtopicGuide.focus}
                  <br />
                  <span>Evitá: {subtopicGuide.commonPitfall}</span>
                </div>
              )}

              <label htmlFor="input-objective-statement" className="sr-only">
                Tu objetivo
              </label>
              <textarea
                className="obj-statement-textarea"
                placeholder="Escribí acá lo que querés lograr con tus propias palabras..."
                value={rawObjective}
                onChange={e => {
                  setRawObjective(e.target.value);
                  if (statementSuggestion) setStatementSuggestion(null);
                }}
                rows={4}
                autoFocus
                id="input-objective-statement"
              />

              {/* Starter ideas from the active area's Specialist Agent */}
              {!rawObjective.trim() && starterIdeas.length > 0 && (
                <div className="obj-starter-ideas">
                  <span className="obj-starter-ideas__label">
                    Ideas de {activeAgent.specialistTitle}:
                  </span>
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
            </div>

            <div className="obj-sheet__footer obj-sheet__footer--stacked">
              <Button
                onClick={() => handleStartConquiInterview()}
                disabled={rawObjective.trim().length < 5 || !!rocketMode}
                id="btn-objective-send"
              >
                Enviar
              </Button>
              <button
                type="button"
                className="obj-secondary-action-btn"
                onClick={() => handleBuildDraft([])}
                disabled={rawObjective.trim().length < 5 || !!rocketMode}
                id="btn-objective-direct-draft"
              >
                ⚡ Diseñar propuesta directa con Conqui
              </button>
            </div>
          </div>
        )}

        {/* STEP 2B: Dedicated Challenge Setup for an Existing Objective (Conqui IA 1-Click / 5-Step OR Direct Manual) */}
        {step === 'challenge-setup' && linkedObjective && (
          <div key="step-challenge-setup" className={`obj-sheet__body ${stepAnimClass}`}>
            <div className="obj-linked-banner">
              <div className="obj-linked-banner__tag">
                SUMANDO DESAFÍO #{siblingChallenges.length + 1} A TU OBJETIVO
              </div>
              <strong>{linkedObjectiveTitle}</strong>
              <p className="obj-linked-banner__desc">
                {areaLabel}
                {topic ? ` · ${topic}` : ''}
                {siblingChallenges.length > 0
                  ? ` · Activos hoy: ${siblingChallenges.map(c => c.title).join(', ')}`
                  : ''}
              </p>
            </div>

            <h2 className="obj-sheet__serif-heading">
              Diseñá tu <strong>nuevo desafío</strong><br />
              de 4 semanas
            </h2>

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
                ✨ Con Conqui IA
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
                ✍️ Carga manual
              </button>
            </div>

            {challengeMode === 'ai' ? (
              <>
                <div className="obj-statement-box">
                  <div className="obj-statement-toolbar">
                    <label htmlFor="input-challenge-focus" className="obj-challenge-field-label">
                      ¿Qué nuevo hábito o etapa querés sumar?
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
                    placeholder="Ej: Sumar 2 días de fuerza en gimnasio, fondos de fin de semana... (opcional: si lo dejás vacío, Conqui propone una etapa complementaria)"
                    value={challengeFocus}
                    onChange={e => setChallengeFocus(e.target.value)}
                    rows={3}
                    autoFocus
                  />

                  <div className="obj-starter-ideas">
                    <span className="obj-starter-ideas__label">Ideas rápidas para sumar:</span>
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
                </div>

                <div className="obj-sheet__footer obj-sheet__footer--stacked">
                  <Button
                    onClick={() => handleBuildDraft([])}
                    disabled={!!rocketMode}
                    id="btn-challenge-ai-direct"
                  >
                    ⚡ Diseñar desafío ahora con Conqui
                  </Button>
                  <button
                    type="button"
                    id="btn-challenge-ai-interview"
                    className="obj-secondary-action-btn"
                    onClick={() => handleStartConquiInterview()}
                    disabled={!!rocketMode}
                  >
                    💬 Conversar 5 preguntas con Conqui
                  </button>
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
                      Título del nuevo desafío *
                    </label>
                    <input
                      id="input-manual-challenge-title"
                      type="text"
                      className="obj-manual-input"
                      placeholder="Ej: Fuerza en gimnasio 2x por semana"
                      value={manualTitle}
                      onChange={e => setManualTitle(e.target.value)}
                      autoFocus
                    />
                  </div>

                  <div className="obj-manual-field">
                    <span className="obj-challenge-field-label">
                      Actividades semanales y días *
                    </span>
                    <div className="obj-ready-activities">
                      {manualActivities.map((act, idx) => (
                        <div key={idx} className="obj-ready-act-item">
                          <div className="obj-ready-act-item__top">
                            <input
                              type="text"
                              id={`input-manual-activity-${idx}`}
                              className="obj-ready-act-item__title"
                              placeholder={`Actividad ${idx + 1} (ej: Rutina de tren inferior)`}
                              value={act.title}
                              onChange={e => {
                                const val = e.target.value;
                                setManualActivities(prev =>
                                  prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                                );
                              }}
                            />
                            {manualActivities.length > 1 && (
                              <button
                                type="button"
                                className="obj-ready-act-item__del"
                                onClick={() => handleRemoveManualActivityRow(idx)}
                                aria-label="Quitar actividad"
                              >
                                <Icon name="close" size={14} />
                              </button>
                            )}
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
                        + Agregar otra actividad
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
                    onClick={handleSaveManualChallenge}
                    disabled={!canSaveManualChallenge || saving || !!rocketMode}
                    className={saving ? 'btn--loading' : ''}
                    id="btn-save-manual-challenge"
                  >
                    Comenzar desafío
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 3: Conqui Expert Agent Interview (Figma f03_obj_10 .. f03_end_29) */}
        {step === 'conqui' && (
          <div key="step-conqui" className={`obj-sheet__body obj-sheet__body--chat ${stepAnimClass}`}>
            {/* Contextual Coaching Help Drawer (when tapping 🎧 AYUDA) */}
            {showHelpPanel && (
              <div className="obj-help-drawer">
                <p className="obj-help-drawer__title">💡 {activeAgent.specialistTitle}</p>
                <p className="obj-help-drawer__tip">
                  {coachTip || activeAgent.methodologySummary}
                </p>

                {quickSuggestions.length > 0 && !interviewComplete && (
                  <div className="obj-help-drawer__chips">
                    {quickSuggestions.map(chip => (
                      <button
                        key={chip}
                        type="button"
                        className="obj-quick-chip"
                        onClick={() => submitAnswerToConqui(chip)}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}

                {!interviewComplete && (
                  <button
                    type="button"
                    className="obj-help-drawer__skip"
                    onClick={() => handleBuildDraft(completedTurns)}
                    id="btn-generate-draft-now"
                  >
                    ✨ Ya tengo claro mi enfoque, diseñar desafío ahora
                  </button>
                )}
              </div>
            )}

            {/* Live Conversational Stream */}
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
                  <span className="obj-conqui-dots" aria-hidden="true">• • •</span>
                </div>

                <span className="obj-agent-pill">{activeAgent.specialistTitle}</span>

                {linkedObjective ? (
                  <h2 className="obj-sheet__serif-heading">
                    <strong>Conqui quiere afinar</strong><br />
                    tu <strong>nuevo desafío.</strong>
                  </h2>
                ) : (
                  <h2 className="obj-sheet__serif-heading">
                    <strong>Conqui quiere saber más</strong><br />
                    sobre <strong>tu objetivo.</strong>
                  </h2>
                )}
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
                      <span>Analizando...</span>
                    </div>
                    <div className="obj-chat-bubble__body">
                      <span className="obj-typing-dots">• • •</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Figma f03_end_29 CTA when all 5 questions are answered */}
              {interviewComplete && !thinkingTurn && (
                <div className="obj-ready-cta-row">
                  <button
                    type="button"
                    className="obj-vamos-btn"
                    onClick={() => handleBuildDraft(completedTurns)}
                    id="btn-conqui-vamos"
                  >
                    ¡Vamos por eso!
                  </button>
                </div>
              )}
            </div>

            {/* Contextual quick-reply ideas above input bar (1-tap inspiration) */}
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

            {/* Bottom Input Bar matching Figma f03_obj_10..24 (Mic + Input + Send) */}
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
                  title="Dictar respuesta por voz"
                >
                  <Icon name="mic" size={18} />
                </button>

                <label htmlFor="input-conqui-objective-answer" className="sr-only">
                  Escribile a Conqui
                </label>
                <input
                  id="input-conqui-objective-answer"
                  type="text"
                  placeholder={listening ? 'Escuchando...' : 'Escribile a Conqui...'}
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

        {/* STEP 4: "¡Tu desafío está listo!" (Figma f03_end_31..36 + AI Refinement) */}
        {step === 'ready' && draft && (
          <div key="step-ready" className={`obj-sheet__body ${stepAnimClass}`}>
            <div className="obj-conqui-mascot-wrap">
              <div className="obj-conqui-mascot obj-conqui-mascot--lg">
                <div className="obj-conqui-mascot__eye" />
              </div>
              <span className="obj-conqui-mascot-base" />
            </div>

            <h2 className="obj-sheet__serif-heading">
              <strong>¡Tu desafío está listo!</strong>
            </h2>

            {linkedObjective && (
              <div className="obj-linked-banner">
                <div className="obj-linked-banner__tag">SE SUMARÁ A TU OBJETIVO</div>
                <strong>{linkedObjectiveTitle}</strong>
              </div>
            )}

            {draft.coachSummary && (
              <div className="obj-coach-summary">
                <div className="obj-coach-summary__badge">
                  Diagnóstico · {activeAgent.specialistTitle}
                </div>
                <p>{draft.coachSummary}</p>
              </div>
            )}

            <div className="obj-ready-cards">
              {/* TÍTULO */}
              <div className={`obj-ready-card ${editingTitle ? 'obj-ready-card--editing' : ''}`}>
                <button
                  type="button"
                  className="obj-ready-card__edit"
                  onClick={() => setEditingTitle(prev => !prev)}
                  aria-label="Editar título"
                >
                  <Icon name="pencil" size={16} />
                </button>
                <span className="obj-ready-card__label">TÍTULO DEL DESAFÍO</span>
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
              </div>

              {/* OBJETIVO & MOTIVACIÓN solo cuando se está creando un Objetivo nuevo */}
              {!linkedObjective && (
                <>
                  <div className="obj-ready-card">
                    <span className="obj-ready-card__label">OBJETIVO</span>
                    <span className="obj-ready-card__underline" />
                    <textarea
                      className="obj-ready-card__textarea"
                      value={draft.statement}
                      onChange={e => setDraft({ ...draft, statement: e.target.value })}
                      rows={3}
                    />
                  </div>

                  <div className="obj-ready-card">
                    <span className="obj-ready-card__label">MOTIVACIÓN</span>
                    <span className="obj-ready-card__underline" />
                    <textarea
                      className="obj-ready-card__textarea"
                      value={draft.motivation}
                      onChange={e => setDraft({ ...draft, motivation: e.target.value })}
                      rows={3}
                    />
                  </div>
                </>
              )}

              {/* ACTIVIDADES */}
              <div className="obj-ready-card">
                <span className="obj-ready-card__label">ACTIVIDADES</span>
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
                            aria-label="Quitar actividad"
                          >
                            <Icon name="close" size={14} />
                          </button>
                        )}
                      </div>

                      {act.description && (
                        <p className="obj-ready-act-item__desc">{act.description}</p>
                      )}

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
                      placeholder="Agregar otra actividad..."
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
                      + Agregar
                    </button>
                  </div>
                </div>
              </div>

              {/* HOJA DE RUTA SEMANAL (4 Semanas) */}
              {draft.resources.length > 0 && (
                <div className="obj-ready-card">
                  <span className="obj-ready-card__label">GUÍA DE 4 SEMANAS</span>
                  <span className="obj-ready-card__underline" />
                  <div className="obj-ready-resources">
                    {draft.resources.map((res, rIdx) => (
                      <div key={rIdx} className="obj-ready-resource-item">
                        <strong>{res.title}</strong>
                        <p>{res.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* PEDILE UN AJUSTE A CONQUI */}
              <div className="obj-refine-box">
                <span className="obj-refine-box__label">
                  {refiningDraft
                    ? 'Conqui está ajustando tu desafío... ✨'
                    : '¿Querés ajustar algo con Conqui IA?'}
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
                    placeholder="Ej: Cambiá las actividades a martes y jueves..."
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
                disabled={saving || refiningDraft || !draft.title.trim()}
                className={saving ? 'btn--loading' : ''}
                id="btn-save-challenge"
              >
                Comenzar desafío
              </Button>
            </div>
          </div>
        )}

        {/* Fullscreen Figma Conqui Rocket Overlay (Exact vectors & gradients from Inicio _ Boceto 15797.svg #119-#129) */}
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
                  está analizando <strong>tu objetivo...</strong>
                </p>
              )}
              {rocketMode === 'creating' && (
                <p>
                  <strong>Conqui</strong><br />
                  está creando <strong>tu desafío...</strong>
                </p>
              )}
              {rocketMode === 'saved' && (
                <p>
                  ¡Ya tenés<br />
                  tu <strong>desafío cargado!</strong>
                </p>
              )}
            </div>

            <div className="obj-rocket-assembly" aria-hidden="true">
              <svg
                className="obj-rocket-ship-svg"
                viewBox="123 293 148 559"
                fill="none"
              >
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

                {/* Exact 148px glowing vertical propulsion beam (paint2_linear_2198_174758) */}
                <rect x="123" y="413" width="148" height="439" fill="url(#conqui-rocket-beam)" />

                {/* Nose cone (#129) */}
                <path
                  d="M196.116 296.632L185.304 318.249C183.721 321.417 186.023 325.14 189.559 325.14H211.163C214.698 325.14 217 321.417 215.418 318.249L204.605 296.632C202.858 293.115 197.843 293.115 196.095 296.632H196.116Z"
                  fill="#1A1A1A"
                />
                {/* Lime iris (#123) */}
                <circle cx="197.391" cy="412.473" r="55.14" fill="#D1FF74" />
                {/* Black outer ring (#124) */}
                <path
                  d="M197 338.818C156.136 338.818 123 371.974 123 412.864C123 453.753 156.136 486.909 197 486.909C237.864 486.909 271 453.753 271 412.864C271 371.974 237.864 338.818 197 338.818ZM197 450.874C176.013 450.874 159.013 433.864 159.013 412.864C159.013 391.864 176.013 374.854 197 374.854C217.987 374.854 234.987 391.864 234.987 412.864C234.987 433.864 217.987 450.874 197 450.874Z"
                  fill="#1A1A1A"
                />
                {/* Black inner pupil (#125) */}
                <circle cx="197.001" cy="412.864" r="25.35" fill="#1A1A1A" />
                {/* 3 rounded exhaust trails (#126-#128) */}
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
