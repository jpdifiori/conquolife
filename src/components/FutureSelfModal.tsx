import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import {
  buildVerifiedFutureSelfDataSnapshot,
  findMatchingExistingActionsForPact,
} from '../lib/execution-engine';
import {
  prepareFutureSelfSourceImage,
  resolveFutureSelfPortraitUrl,
  uploadFutureSelfPortrait,
} from '../lib/media';
import {
  isSpeechSynthesisSupported,
  speakFutureSelfSpanish,
  startSpanishSpeechDictation,
  stopFutureSelfSpeech,
  type SpeechSessionHandle,
} from '../lib/speech';
import {
  fetchFutureSelfBundle,
  getLocalFutureSelfMetricsSummary,
  purgeFutureSelfDataInDb,
  recordFutureSelfEncounterStart,
  recordFutureSelfPactChosen,
  saveFutureSelfInProgressDraft,
  saveFutureSelfSessionInDb,
  updateFutureSelfSessionLinksInDb,
  upsertFutureSelfProfileInDb,
} from '../services/conquo-data';
import {
  generateFutureSelfBridgeAndGreeting,
  generateFutureSelfClosure,
  generateFutureSelfConversationTurn,
  generateFutureSelfPortraitAsset,
} from '../services/future-self-agent';
import {
  SUBSCRIPTION_PLANS,
  calculateAgeFromBirthDate,
  formatFutureSelfPactDescription,
  formatShortDayMonth,
  formatSpanishLongDate,
  getAreaLabel,
  getLocalDateStr,
  resolveFutureSelfAccessState,
  resolveObjectiveDisplayTitle,
  type ActivityLog,
  type AreaLabel,
  type AreaSlug,
  type Challenge,
  type ConquoTask,
  type ConquoUser,
  type DiaryNote,
  type FutureSelfClosureBundle,
  type FutureSelfFocusMode,
  type FutureSelfInProgressDraft,
  type FutureSelfProfile,
  type FutureSelfSessionRecord,
  type FutureSelfSubtlety,
  type FutureSelfTurn,
  type FutureSelfVisualMode,
  type Objective,
  type UserCategory,
  type UserGamification,
} from '../types/conquo';
import './FutureSelfModal.css';

type RitualStep =
  | 'loading'
  | 'intro'
  | 'hub'
  | 'setup'
  | 'generating'
  | 'mirror'
  | 'dialogue'
  | 'closure';

const STANFORD_VHIL_URL =
  'https://vhil.stanford.edu/publications/increasing-saving-behavior-through-age-progressed-renderings-future-self';
const FUTURE_U_URL = 'https://www.jmir.org/2026/1/e84420';

const VALUE_SEEDS: readonly string[] = [
  'La montaña y cenar tranquilo con mi familia',
  'Mi salud física sin vivir corriendo',
  'Tranquilidad con mis cuentas y ahorros',
  'Tiempo real con la gente que quiero',
];

const DRIFT_SEEDS: readonly string[] = [
  'Dejar de entrenar cada vez que el trabajo se estira',
  'Estar en la mesa pero con la cabeza en el teléfono',
  'Patear el orden de mis gastos para el mes que viene',
  'Terminar las semanas agotado y sin espacio propio',
];

const SUBTLETY_OPTIONS: readonly {
  id: FutureSelfSubtlety;
  label: string;
  desc: string;
}[] = [
  { id: 'sutil', label: 'Moderado', desc: 'Líneas y primeras canas' },
  { id: 'natural', label: 'Notorio', desc: 'Arrugas y canas claras' },
  { id: 'sabio', label: 'Intenso', desc: 'Madurez profunda' },
];

const HORIZON_OPTIONS: readonly { years: 10 | 20; label: string }[] = [
  { years: 10, label: '+10 años' },
  { years: 20, label: '+20 años' },
];

export interface FutureSelfModalProps {
  user?: ConquoUser | null;
  userId: string;
  authId?: string;
  firstName: string;
  avatarUrl?: string | null;
  todayDateStr: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  diaryNotes: DiaryNote[];
  customCategories?: UserCategory[];
  gamification?: UserGamification;
  onSaveDiaryLetter: (params: {
    title: string;
    content: string;
    category: AreaLabel | null;
    answers: Record<string, string>;
  }) => Promise<DiaryNote | null>;
  onCreatePactTask: (params: {
    title: string;
    description?: string | null;
    area: AreaSlug | null;
    objectiveId: string | null;
    challengeId: string | null;
    dueDate: string;
  }) => Promise<ConquoTask | null>;
  onLinkPactToExistingTask?: (params: {
    taskId: string;
    description: string;
    dueDate?: string | null;
  }) => Promise<ConquoTask | null>;
  onGamificationUpdated?: (gam: UserGamification) => void;
  onOpenDiaryNote?: (noteId: string) => void;
  onOpenProgressTab?: () => void;
  onOpenChallengeRecord?: (challengeId: string) => void;
  onNavigateToDate?: (dateStr?: string) => void;
  onOpenSubscriptionUpgrade?: () => void;
  onProfileChanged?: (profile: FutureSelfProfile | null) => void;
  onClose: () => void;
}

function parseOptionalAgeInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Math.round(Number(trimmed));
  if (!Number.isFinite(n) || n < 14 || n > 110) return null;
  return n;
}

export function FutureSelfModal({
  user,
  userId,
  authId,
  firstName,
  avatarUrl,
  todayDateStr,
  objectives,
  challenges,
  activityLogs,
  tasks,
  diaryNotes,
  customCategories = [],
  gamification,
  onSaveDiaryLetter,
  onCreatePactTask,
  onLinkPactToExistingTask,
  onGamificationUpdated,
  onOpenDiaryNote,
  onOpenProgressTab,
  onOpenChallengeRecord,
  onNavigateToDate,
  onOpenSubscriptionUpgrade,
  onProfileChanged,
  onClose,
}: FutureSelfModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dialogTitleId = useId();
  const mirrorSliderId = useId();

  const presentYear = useMemo(() => {
    const y = Number((todayDateStr || getLocalDateStr()).slice(0, 4));
    return Number.isFinite(y) && y >= 2024 ? y : new Date().getFullYear();
  }, [todayDateStr]);

  // Real profile age ONLY if birth_date exists — NEVER invent a default age
  const profileAge = useMemo(
    () => calculateAgeFromBirthDate(user?.birth_date),
    [user?.birth_date]
  );

  // Persisted bundle state
  const [profile, setProfile] = useState<FutureSelfProfile | null>(null);
  const [sessions, setSessions] = useState<FutureSelfSessionRecord[]>([]);
  const [step, setStep] = useState<RitualStep>('loading');

  // Intro & Setup state
  const [showPhotoUploadOptions, setShowPhotoUploadOptions] = useState<boolean>(false);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [visualMode, setVisualMode] = useState<FutureSelfVisualMode>('editorial_silhouette');
  const [ageInput, setAgeInput] = useState<string>(profileAge != null ? String(profileAge) : '');
  const [horizonYears, setHorizonYears] = useState<10 | 20>(10);
  const [subtlety, setSubtlety] = useState<FutureSelfSubtlety>('natural');
  const [includeDiary, setIncludeDiary] = useState<boolean>(true);
  const [nonNegotiableValue, setNonNegotiableValue] = useState<string>('');
  const [biggestDriftFear, setBiggestDriftFear] = useState<string>('');

  const resolvedBaseAge = useMemo(() => parseOptionalAgeInput(ageInput), [ageInput]);
  const futureYear = presentYear + horizonYears;
  const resolvedTargetAge =
    resolvedBaseAge != null ? resolvedBaseAge + horizonYears : null;

  // Portrait URLs & raw prepared image
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [agedPreviewUrl, setAgedPreviewUrl] = useState<string | null>(null);
  const [preparedSource, setPreparedSource] = useState<{
    blob: Blob;
    dataUrl: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [usedAiPortrait, setUsedAiPortrait] = useState<boolean>(true);
  const [revealPct, setRevealPct] = useState<number>(85);
  const [generatingStatus, setGeneratingStatus] = useState<string>('');
  const [regeneratingPortrait, setRegeneratingPortrait] = useState<boolean>(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Encounter / Dialogue state
  const [encounterId, setEncounterId] = useState<string>('');
  const [encounterStartedAt, setEncounterStartedAt] = useState<string>('');
  const [modeFocus, setModeFocus] = useState<FutureSelfFocusMode>('encuentro');
  const [showVerifiedPanel, setShowVerifiedPanel] = useState<boolean>(false);
  const [syntheticBackstory, setSyntheticBackstory] = useState<string>('');
  const [turns, setTurns] = useState<FutureSelfTurn[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [dilemmaUnderstood, setDilemmaUnderstood] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [sendingTurn, setSendingTurn] = useState<boolean>(false);
  const [synthesizingClosure, setSynthesizingClosure] = useState<boolean>(false);

  // Voice Input & Voice Playback
  const [voicePlaybackEnabled, setVoicePlaybackEnabled] = useState<boolean>(false);
  const [dictatingField, setDictatingField] = useState<'value' | 'drift' | 'chat' | null>(null);
  const speechRecRef = useRef<SpeechSessionHandle | null>(null);
  const canSpeakTts = useMemo(() => isSpeechSynthesisSupported(), []);

  // Closure Independent Drafts (NOTHING saved until confirmed!)
  const [closureBundle, setClosureBundle] = useState<FutureSelfClosureBundle | null>(null);
  const [letterTitleInput, setLetterTitleInput] = useState<string>('');
  const [letterBodyInput, setLetterBodyInput] = useState<string>('');
  const [pactTitleInput, setPactTitleInput] = useState<string>('');
  const [pactMomentInput, setPactMomentInput] = useState<string>('');
  const [pactPlanBInput, setPactPlanBInput] = useState<string>('');
  const [pactDueDate, setPactDueDate] = useState<string>(todayDateStr);
  const [pactObjectiveId, setPactObjectiveId] = useState<string>('');

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const sessionSaveChainRef = useRef<Promise<string>>(Promise.resolve(''));
  const [savingLetter, setSavingLetter] = useState<boolean>(false);
  const [savedDiaryNoteId, setSavedDiaryNoteId] = useState<string | null>(null);
  const [savingPact, setSavingPact] = useState<boolean>(false);
  const [savedTaskId, setSavedTaskId] = useState<string | null>(null);
  const [linkedExistingLabel, setLinkedExistingLabel] = useState<string | null>(null);
  const [choseRestOrNoPact, setChoseRestOrNoPact] = useState<boolean>(false);

  // Pro gate, Metrics & Delete confirmation in Hub
  const [showProGateBanner, setShowProGateBanner] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [deletingData, setDeletingData] = useState<boolean>(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [metricsTick, setMetricsTick] = useState<number>(0);

  const access = useMemo(
    () => resolveFutureSelfAccessState(user?.subscription_plan, profile),
    [user?.subscription_plan, profile]
  );

  const activeObjectives = useMemo(
    () => objectives.filter(o => o.status === 'active'),
    [objectives]
  );

  // Single Source of Truth Verified Data Snapshot (100% parity with Mi Progreso)
  const verifiedSnapshot = useMemo(
    () =>
      buildVerifiedFutureSelfDataSnapshot({
        todayDateStr,
        objectives,
        challenges,
        activityLogs,
        tasks,
        diaryNotes,
        includeDiary,
        customCategories,
      }),
    [todayDateStr, objectives, challenges, activityLogs, tasks, diaryNotes, includeDiary, customCategories]
  );

  // Live duplicate / existing action detection for the Pact draft
  const existingActionMatches = useMemo(
    () =>
      findMatchingExistingActionsForPact({
        proposedTitle: pactTitleInput,
        dueDate: pactDueDate || todayDateStr,
        objectiveId: pactObjectiveId || null,
        tasks,
        challenges,
        objectives,
      }),
    [pactTitleInput, pactDueDate, pactObjectiveId, tasks, challenges, objectives]
  );

  const metricsSummary = useMemo(
    () => getLocalFutureSelfMetricsSummary(userId).summary,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, metricsTick, savedTaskId]
  );

  // Native <dialog> open + clean close handling (modern-web-guidance `dialog` Rule 1)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const handleDialogClose = () => {
      speechRecRef.current?.stop();
      stopFutureSelfSpeech();
      onClose();
    };
    dialog?.addEventListener('close', handleDialogClose);
    return () => {
      dialog?.removeEventListener('close', handleDialogClose);
      speechRecRef.current?.stop();
      stopFutureSelfSpeech();
    };
  }, [onClose]);

  const requestCloseModal = useCallback(() => {
    speechRecRef.current?.stop();
    stopFutureSelfSpeech();
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    } else {
      onClose();
    }
  }, [onClose]);

  // Load existing Future Self profile & sessions on mount
  useEffect(() => {
    let active = true;
    fetchFutureSelfBundle(userId).then(async bundle => {
      if (!active) return;
      setProfile(bundle.profile);
      setSessions(bundle.sessions);

      if (bundle.profile) {
        setConsentChecked(Boolean(bundle.profile.consent_accepted_at));
        setVisualMode(bundle.profile.visual_mode);
        const storedAge = bundle.profile.base_age ?? profileAge;
        setAgeInput(storedAge != null ? String(storedAge) : '');
        setHorizonYears(bundle.profile.horizon_years === 20 ? 20 : 10);
        setSubtlety(bundle.profile.subtlety || 'natural');
        setIncludeDiary(bundle.profile.include_diary ?? true);
        setNonNegotiableValue(bundle.profile.non_negotiable_value || '');
        setBiggestDriftFear(bundle.profile.biggest_drift_fear || '');
        setSyntheticBackstory(bundle.profile.synthetic_backstory || '');

        const [srcUrl, agedUrl] = await Promise.all([
          resolveFutureSelfPortraitUrl(
            bundle.profile.source_photo_path,
            bundle.profile.source_photo_data_url
          ),
          resolveFutureSelfPortraitUrl(
            bundle.profile.aged_photo_path,
            bundle.profile.aged_photo_data_url
          ),
        ]);
        if (!active) return;
        setSourcePreviewUrl(srcUrl);
        setAgedPreviewUrl(agedUrl);
        setStep(
          bundle.profile.encounters_completed_count > 0 ||
            bundle.profile.aged_photo_path ||
            bundle.profile.aged_photo_data_url ||
            bundle.profile.in_progress_draft
            ? 'hub'
            : 'intro'
        );
      } else {
        setAgeInput(profileAge != null ? String(profileAge) : '');
        setStep('intro');
      }
    });

    return () => {
      active = false;
    };
  }, [userId, profileAge]);

  // Persist in-progress conversation / closure draft automatically so interruptions can always resume
  useEffect(() => {
    if (!encounterId || (step !== 'dialogue' && step !== 'closure' && step !== 'mirror')) {
      return;
    }
    const draftSnapshot: FutureSelfInProgressDraft = {
      encounterId,
      startedAt: encounterStartedAt || new Date().toISOString(),
      visualMode,
      baseAge: resolvedBaseAge,
      horizonYears,
      includeDiary,
      nonNegotiableValue,
      biggestDriftFear,
      modeFocus,
      syntheticBackstory,
      turns,
      quickPrompts,
      dilemmaUnderstood,
      closureDraft: closureBundle
        ? {
            letterTitle: letterTitleInput,
            letterBody: letterBodyInput,
            keyInsight: closureBundle.keyInsight,
            pactSuggestion: {
              ...closureBundle.pactSuggestion,
              title: pactTitleInput,
              moment: pactMomentInput,
              planB: pactPlanBInput,
              dueDate: pactDueDate,
              objectiveId: pactObjectiveId || null,
            },
          }
        : null,
      savedDiaryNoteId,
      savedTaskId,
      linkedExistingActionLabel: linkedExistingLabel,
      savedSessionId: activeSessionId,
    };
    void saveFutureSelfInProgressDraft(userId, draftSnapshot);
  }, [
    userId,
    step,
    encounterId,
    encounterStartedAt,
    visualMode,
    resolvedBaseAge,
    horizonYears,
    includeDiary,
    nonNegotiableValue,
    biggestDriftFear,
    modeFocus,
    syntheticBackstory,
    turns,
    quickPrompts,
    dilemmaUnderstood,
    closureBundle,
    letterTitleInput,
    letterBodyInput,
    pactTitleInput,
    pactMomentInput,
    pactPlanBInput,
    pactDueDate,
    pactObjectiveId,
    savedDiaryNoteId,
    savedTaskId,
    linkedExistingLabel,
    activeSessionId,
  ]);

  // Auto-scroll conversation stream
  useEffect(() => {
    if (step === 'dialogue') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [step, turns.length, sendingTurn]);

  const syncRangeElementVars = useCallback((el: HTMLInputElement | null, val: number) => {
    if (!el) return;
    el.style.setProperty('--attr-min', '0');
    el.style.setProperty('--attr-max', '100');
    el.style.setProperty('--control-value', String(val));
  }, []);

  const rangeCallbackRef = useCallback(
    (el: HTMLInputElement | null) => {
      syncRangeElementVars(el, revealPct);
    },
    [revealPct, syncRangeElementVars]
  );

  useEffect(() => {
    if (step !== 'mirror') return;
    setRevealPct(18);
    const t1 = window.setTimeout(() => setRevealPct(88), 260);
    return () => window.clearTimeout(t1);
  }, [step]);

  const toggleDictationFor = (field: 'value' | 'drift' | 'chat') => {
    if (dictatingField === field) {
      speechRecRef.current?.stop();
      setDictatingField(null);
      return;
    }
    speechRecRef.current?.stop();
    const handle = startSpanishSpeechDictation({
      onTranscript: txt => {
        if (field === 'value') {
          setNonNegotiableValue(prev => (prev ? `${prev} ${txt}` : txt));
        } else if (field === 'drift') {
          setBiggestDriftFear(prev => (prev ? `${prev} ${txt}` : txt));
        } else {
          setChatInput(prev => (prev ? `${prev} ${txt}` : txt));
        }
      },
      onEnd: () => setDictatingField(null),
    });
    if (handle) {
      speechRecRef.current = handle;
      setDictatingField(field);
    }
  };

  const maybeSpeakReply = useCallback(
    (text: string) => {
      if (voicePlaybackEnabled && canSpeakTts) {
        speakFutureSelfSpanish(text);
      }
    },
    [voicePlaybackEnabled, canSpeakTts]
  );

  const handleSelectPhotoFile = async (file: File | null) => {
    if (!file) return;
    setSetupError(null);
    try {
      const prep = await prepareFutureSelfSourceImage(file);
      setPreparedSource(prep);
      setSourcePreviewUrl(prep.dataUrl);
      setVisualMode('photo');
      setStep('setup');
    } catch {
      setSetupError('No pudimos procesar esa imagen. Probá con otra foto de frente o continuá sin foto.');
    }
  };

  const handleUseCurrentAvatar = async () => {
    if (!avatarUrl) return;
    setSetupError(null);
    try {
      const prep = await prepareFutureSelfSourceImage(avatarUrl);
      setPreparedSource(prep);
      setSourcePreviewUrl(prep.dataUrl);
      setVisualMode('photo');
      setStep('setup');
    } catch {
      fileInputRef.current?.click();
    }
  };

  const handleStartWithoutPhoto = () => {
    setSetupError(null);
    setVisualMode('editorial_silhouette');
    setPreparedSource(null);
    setStep('setup');
  };

  const handleResumeInProgressDraft = (draft: FutureSelfInProgressDraft) => {
    setEncounterId(draft.encounterId);
    setEncounterStartedAt(draft.startedAt);
    setVisualMode(draft.visualMode);
    setAgeInput(draft.baseAge != null ? String(draft.baseAge) : '');
    setHorizonYears(draft.horizonYears === 20 ? 20 : 10);
    setIncludeDiary(draft.includeDiary);
    setNonNegotiableValue(draft.nonNegotiableValue);
    setBiggestDriftFear(draft.biggestDriftFear);
    setModeFocus(draft.modeFocus);
    setShowVerifiedPanel(draft.modeFocus === 'reencuentro_mensual');
    setSyntheticBackstory(draft.syntheticBackstory);
    setTurns(draft.turns);
    setQuickPrompts(draft.quickPrompts);
    setDilemmaUnderstood(Boolean(draft.dilemmaUnderstood));
    setSavedDiaryNoteId(draft.savedDiaryNoteId ?? null);
    setSavedTaskId(draft.savedTaskId ?? null);
    setLinkedExistingLabel(draft.linkedExistingActionLabel ?? null);
    activeSessionIdRef.current = draft.savedSessionId ?? null;
    setActiveSessionId(draft.savedSessionId ?? null);
    setChoseRestOrNoPact(false);

    if (draft.closureDraft) {
      setClosureBundle(draft.closureDraft);
      setLetterTitleInput(draft.closureDraft.letterTitle);
      setLetterBodyInput(draft.closureDraft.letterBody);
      setPactTitleInput(draft.closureDraft.pactSuggestion.title);
      setPactMomentInput(draft.closureDraft.pactSuggestion.moment);
      setPactPlanBInput(draft.closureDraft.pactSuggestion.planB);
      setPactDueDate(draft.closureDraft.pactSuggestion.dueDate || todayDateStr);
      setPactObjectiveId(draft.closureDraft.pactSuggestion.objectiveId || '');
      setStep('closure');
    } else {
      setClosureBundle(null);
      setStep('dialogue');
    }
  };

  const handleDiscardInProgressDraft = async () => {
    await saveFutureSelfInProgressDraft(userId, null);
    setProfile(prev => (prev ? { ...prev, in_progress_draft: null } : null));
    setEncounterId('');
    setClosureBundle(null);
  };

  const handleSwitchLensInDialogue = (nextLens: FutureSelfFocusMode) => {
    setModeFocus(nextLens);
    if (nextLens === 'reencuentro_mensual') {
      setShowVerifiedPanel(true);
      setQuickPrompts([
        '¿Qué ves en lo que registré esta semana?',
        'Quiero ajustar el ritmo sin cambiar todo el plan',
        'Prefiero descansar o reprogramar sin culpa',
      ]);
    } else if (nextLens === 'contraste_piloto') {
      setQuickPrompts([
        'Lo que me traba es salir tarde de trabajar y querer cenar en familia',
        'Todavía no se me ocurre qué hacer esos días, ¿qué opciones ves?',
        'Prefiero un plan B chico para no abandonar toda la semana',
      ]);
    } else {
      setQuickPrompts([
        'Quiero cuidar mi meta sin descuidar a mi gente en el día a día',
        'Se me ocurre probar un cambio chico antes que forzar horarios',
        'Hoy prefiero ir despacio o descansar',
      ]);
    }
  };

  /**
   * Starts the encounter from Setup (Portrait optional + Everyday Scene + Zero-PII Start Metric)
   */
  const handleGenerateMirrorAndEncounter = async () => {
    setSetupError(null);
    const newEncId = `enc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    setEncounterId(newEncId);
    setEncounterStartedAt(nowIso);
    setStep('generating');
    setGeneratingStatus(
      visualMode === 'photo'
        ? `Preparando retrato y escena cotidiana (+${horizonYears} años)...`
        : `Preparando encuentro (+${horizonYears} años)...`
    );

    try {
      let nextSourcePath = profile?.source_photo_path ?? null;
      let nextAgedPath = profile?.aged_photo_path ?? null;
      let nextSourceDataUrl = profile?.source_photo_data_url ?? sourcePreviewUrl ?? null;
      let nextAgedDataUrl = profile?.aged_photo_data_url ?? agedPreviewUrl ?? null;
      let nextPortraitsCount = profile?.portraits_generated_count ?? 0;

      const freshSnapshot = buildVerifiedFutureSelfDataSnapshot({
        todayDateStr,
        objectives,
        challenges,
        activityLogs,
        tasks,
        diaryNotes,
        includeDiary,
        customCategories,
      });

      const bridgePromise = generateFutureSelfBridgeAndGreeting({
        firstName,
        baseAge: resolvedBaseAge,
        horizonYears,
        includeDiary,
        nonNegotiableValue,
        biggestDriftFear,
        modeFocus,
        todayDateStr,
        objectives,
        challenges,
        activityLogs,
        tasks,
        diaryNotes,
        customCategories,
        gamification,
        verifiedSnapshot: freshSnapshot,
      });

      if (visualMode === 'photo' && preparedSource) {
        const [sourceUpload, agedAsset] = await Promise.all([
          uploadFutureSelfPortrait(
            authId,
            preparedSource.blob,
            preparedSource.dataUrl,
            'source'
          ),
          generateFutureSelfPortraitAsset({
            sourceDataUrl: preparedSource.dataUrl,
            sourceBase64: preparedSource.base64,
            mimeType: preparedSource.mimeType,
            baseAge: resolvedBaseAge,
            horizonYears,
            subtlety,
            genderHint: user?.gender,
          }),
        ]);

        const agedUpload = await uploadFutureSelfPortrait(
          authId,
          agedAsset.blob,
          agedAsset.dataUrl,
          'aged'
        );

        nextSourcePath = sourceUpload.storagePath;
        nextAgedPath = agedUpload.storagePath;
        nextSourceDataUrl = preparedSource.dataUrl;
        nextAgedDataUrl = agedAsset.dataUrl;
        nextPortraitsCount += 1;
        setUsedAiPortrait(agedAsset.usedAiModel);
        setSourcePreviewUrl(sourceUpload.displayUrl);
        setAgedPreviewUrl(agedUpload.displayUrl);
      }

      const bridge = await bridgePromise;

      const initialTurns: FutureSelfTurn[] = [
        {
          id: `fs-open-${Date.now()}`,
          role: 'future_self',
          content: bridge.openingMessage,
          focusMode: modeFocus,
          created_at: nowIso,
        },
      ];

      const savedProfile = await upsertFutureSelfProfileInDb(userId, {
        base_age: resolvedBaseAge,
        horizon_years: horizonYears,
        visual_mode: visualMode,
        subtlety,
        include_diary: includeDiary,
        source_photo_path: nextSourcePath,
        aged_photo_path: nextAgedPath,
        source_photo_data_url: nextSourceDataUrl,
        aged_photo_data_url: nextAgedDataUrl,
        non_negotiable_value: nonNegotiableValue.trim(),
        biggest_drift_fear: biggestDriftFear.trim(),
        synthetic_backstory: bridge.syntheticBackstory,
        portraits_generated_count: nextPortraitsCount,
        consent_accepted_at:
          visualMode === 'photo' ? profile?.consent_accepted_at || nowIso : profile?.consent_accepted_at ?? null,
      });

      await recordFutureSelfEncounterStart({
        userId,
        encounterId: newEncId,
        visualMode,
        diaryIncluded: includeDiary,
        startedAt: nowIso,
      });
      setMetricsTick(t => t + 1);

      setProfile(savedProfile);
      onProfileChanged?.(savedProfile);
      setSyntheticBackstory(bridge.syntheticBackstory);
      setTurns(initialTurns);
      setQuickPrompts(bridge.quickPrompts);
      setDilemmaUnderstood(false);
      setShowVerifiedPanel(modeFocus === 'reencuentro_mensual');
      setClosureBundle(null);
      setSavedDiaryNoteId(null);
      setSavedTaskId(null);
      setLinkedExistingLabel(null);
      activeSessionIdRef.current = null;
      setActiveSessionId(null);
      setChoseRestOrNoPact(false);

      setStep(visualMode === 'photo' && nextAgedDataUrl ? 'mirror' : 'dialogue');
      if (visualMode !== 'photo') {
        maybeSpeakReply(bridge.openingMessage);
      }
    } catch {
      setSetupError('Ocurrió una demora al preparar el encuentro. Intentá nuevamente.');
      setStep('setup');
    }
  };

  /**
   * Starts a new encounter directly from Hub
   */
  const handleStartEncounterFromHub = async (chosenMode: FutureSelfFocusMode) => {
    if (!access.canStartNewEncounter) {
      setShowProGateBanner(true);
      return;
    }
    setShowProGateBanner(false);
    const newEncId = `enc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    setEncounterId(newEncId);
    setEncounterStartedAt(nowIso);
    setModeFocus(chosenMode);
    setShowVerifiedPanel(chosenMode === 'reencuentro_mensual');
    setStep('generating');
    setGeneratingStatus('Preparando conversación...');

    const effectiveVisual = profile?.visual_mode || visualMode;
    const effectiveIncludeDiary = includeDiary;
    const freshSnapshot = buildVerifiedFutureSelfDataSnapshot({
      todayDateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      diaryNotes,
      includeDiary: effectiveIncludeDiary,
      customCategories,
    });

    const bridge = await generateFutureSelfBridgeAndGreeting({
      firstName,
      baseAge: resolvedBaseAge,
      horizonYears,
      includeDiary: effectiveIncludeDiary,
      nonNegotiableValue: profile?.non_negotiable_value || nonNegotiableValue,
      biggestDriftFear: profile?.biggest_drift_fear || biggestDriftFear,
      modeFocus: chosenMode,
      todayDateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      diaryNotes,
      customCategories,
      gamification,
      verifiedSnapshot: freshSnapshot,
    });

    await recordFutureSelfEncounterStart({
      userId,
      encounterId: newEncId,
      visualMode: effectiveVisual,
      diaryIncluded: effectiveIncludeDiary,
      startedAt: nowIso,
    });
    setMetricsTick(t => t + 1);

    setSyntheticBackstory(bridge.syntheticBackstory);
    setTurns([
      {
        id: `fs-open-${Date.now()}`,
        role: 'future_self',
        content: bridge.openingMessage,
        focusMode: chosenMode,
        created_at: nowIso,
      },
    ]);
    setQuickPrompts(bridge.quickPrompts);
    setDilemmaUnderstood(false);
    setClosureBundle(null);
    setSavedDiaryNoteId(null);
    setSavedTaskId(null);
    setLinkedExistingLabel(null);
    activeSessionIdRef.current = null;
    setActiveSessionId(null);
    setChoseRestOrNoPact(false);
    setStep('dialogue');
    maybeSpeakReply(bridge.openingMessage);
  };

  const handleRegeneratePortrait = async (
    nextSubtlety: FutureSelfSubtlety = subtlety,
    nextHorizon: 10 | 20 = horizonYears
  ) => {
    setSubtlety(nextSubtlety);
    setHorizonYears(nextHorizon);
    if (!sourcePreviewUrl || regeneratingPortrait || !access.canGeneratePortrait) return;
    setRegeneratingPortrait(true);
    try {
      const prep = preparedSource || (await prepareFutureSelfSourceImage(sourcePreviewUrl));
      setPreparedSource(prep);
      const agedAsset = await generateFutureSelfPortraitAsset({
        sourceDataUrl: prep.dataUrl,
        sourceBase64: prep.base64,
        mimeType: prep.mimeType,
        baseAge: resolvedBaseAge,
        horizonYears: nextHorizon,
        subtlety: nextSubtlety,
        genderHint: user?.gender,
      });
      const agedUpload = await uploadFutureSelfPortrait(
        authId,
        agedAsset.blob,
        agedAsset.dataUrl,
        'aged'
      );
      setAgedPreviewUrl(agedUpload.displayUrl);
      setUsedAiPortrait(agedAsset.usedAiModel);
      setRevealPct(90);

      const updated = await upsertFutureSelfProfileInDb(userId, {
        base_age: resolvedBaseAge,
        horizon_years: nextHorizon,
        subtlety: nextSubtlety,
        aged_photo_path: agedUpload.storagePath,
        aged_photo_data_url: agedAsset.dataUrl,
        portraits_generated_count: (profile?.portraits_generated_count ?? 1) + 1,
      });
      setProfile(updated);
      onProfileChanged?.(updated);
    } finally {
      setRegeneratingPortrait(false);
    }
  };

  const handleSendDialogueTurn = async (rawMessage?: string) => {
    const text = (rawMessage ?? chatInput).trim();
    if (!text || sendingTurn) return;

    speechRecRef.current?.stop();
    setDictatingField(null);
    stopFutureSelfSpeech();
    setChatInput('');
    setSendingTurn(true);

    const userTurn: FutureSelfTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      focusMode: modeFocus,
      created_at: new Date().toISOString(),
    };
    const priorTurns = turns;
    setTurns([...priorTurns, userTurn]);

    const response = await generateFutureSelfConversationTurn({
      firstName,
      baseAge: resolvedBaseAge,
      horizonYears,
      includeDiary,
      nonNegotiableValue: profile?.non_negotiable_value || nonNegotiableValue,
      biggestDriftFear: profile?.biggest_drift_fear || biggestDriftFear,
      modeFocus,
      todayDateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      diaryNotes,
      customCategories,
      gamification,
      verifiedSnapshot,
      syntheticBackstory,
      history: priorTurns,
      userMessage: text,
    });

    const aiTurn: FutureSelfTurn = {
      id: `f-${Date.now()}`,
      role: 'future_self',
      content: response.reply,
      focusMode: modeFocus,
      created_at: new Date().toISOString(),
    };

    setTurns(prev => [...prev, aiTurn]);
    setQuickPrompts(response.quickPrompts);
    if (response.dilemmaUnderstood) {
      setDilemmaUnderstood(true);
    }
    setSendingTurn(false);
    maybeSpeakReply(response.reply);
  };

  /**
   * Prepares Closure IN-MEMORY drafts ONLY — does NOT write to Diary, Tasks, or completed sessions!
   * Cancelling or closing saves nothing.
   */
  const handlePrepareClosureDrafts = async () => {
    if (synthesizingClosure) return;
    stopFutureSelfSpeech();
    setSynthesizingClosure(true);

    const closure = await generateFutureSelfClosure({
      firstName,
      baseAge: resolvedBaseAge,
      horizonYears,
      includeDiary,
      nonNegotiableValue: profile?.non_negotiable_value || nonNegotiableValue,
      biggestDriftFear: profile?.biggest_drift_fear || biggestDriftFear,
      modeFocus,
      todayDateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      diaryNotes,
      customCategories,
      gamification,
      verifiedSnapshot,
      syntheticBackstory,
      history: turns,
    });

    setClosureBundle(closure);
    setLetterTitleInput(closure.letterTitle);
    setLetterBodyInput(closure.letterBody);
    setPactTitleInput(closure.pactSuggestion.title);
    setPactMomentInput(closure.pactSuggestion.moment);
    setPactPlanBInput(closure.pactSuggestion.planB);
    setPactDueDate(closure.pactSuggestion.dueDate || todayDateStr);
    setPactObjectiveId(closure.pactSuggestion.objectiveId || '');
    setSynthesizingClosure(false);
    setStep('closure');
  };

  /**
   * Ensures a single idempotent session record is persisted ONLY when the user explicitly confirms
   * saving the letter, confirming/linking the pact, or completing without commitment.
   */
  const ensureConfirmedSessionSaved = (patch: {
    saved_diary_note_id?: string | null;
    created_task_id?: string | null;
    pact_title?: string | null;
    letter_title?: string | null;
    letter_body?: string | null;
  }): Promise<string> => {
    const run = async (): Promise<string> => {
      const currentSid = activeSessionIdRef.current;
      const isFirstSaveForEncounter = !currentSid;
      const nextCount = isFirstSaveForEncounter
        ? (profile?.encounters_completed_count ?? 0) + 1
        : (profile?.encounters_completed_count ?? 1);

      const res = await saveFutureSelfSessionInDb(userId, {
        existing_session_id: currentSid,
        session_number: nextCount,
        horizon_years: horizonYears,
        mode_focus: modeFocus,
        turns,
        key_insight: closureBundle?.keyInsight || '',
        letter_title: patch.letter_title ?? (savedDiaryNoteId ? letterTitleInput : null),
        letter_body: patch.letter_body ?? (savedDiaryNoteId ? letterBodyInput : null),
        pact_title: patch.pact_title ?? (savedTaskId ? pactTitleInput : null),
        saved_diary_note_id: patch.saved_diary_note_id,
        created_task_id: patch.created_task_id,
      });

      activeSessionIdRef.current = res.session.id;
      setActiveSessionId(res.session.id);

      if (isFirstSaveForEncounter) {
        if (res.gamification) onGamificationUpdated?.(res.gamification);
        const updatedProf = await upsertFutureSelfProfileInDb(userId, {
          base_age: resolvedBaseAge,
          include_diary: includeDiary,
          encounters_completed_count: nextCount,
          last_encounter_at: new Date().toISOString(),
        });
        setProfile(updatedProf);
        onProfileChanged?.(updatedProf);
      }

      setSessions(prev => [
        res.session,
        ...prev.filter(s => s.id !== res.session.id),
      ]);
      return res.session.id;
    };

    const chained = sessionSaveChainRef.current.then(run, run);
    sessionSaveChainRef.current = chained;
    return chained;
  };

  const handleSaveLetterToFavorites = async () => {
    if (!letterBodyInput.trim() || savingLetter || savedDiaryNoteId) return;
    setSavingLetter(true);

    const linkedObj = activeObjectives.find(o => o.id === pactObjectiveId) || null;
    const areaLabel = linkedObj
      ? (getAreaLabel(linkedObj.area, customCategories) as AreaLabel)
      : ('Bienestar' as AreaLabel);

    const createdNote = await onSaveDiaryLetter({
      title: letterTitleInput.trim() || 'Carta desde un futuro posible (+10 años)',
      content: letterBodyInput.trim(),
      category: areaLabel,
      answers: {
        Origen: 'Tu Yo de +10 Años (Un futuro posible)',
        'Sensaciones y etiquetas': 'Tu Yo de +10 Años, Perspectiva',
      },
    });

    setSavingLetter(false);
    if (createdNote) {
      setSavedDiaryNoteId(createdNote.id);
      const sid = await ensureConfirmedSessionSaved({
        saved_diary_note_id: createdNote.id,
        letter_title: letterTitleInput.trim(),
        letter_body: letterBodyInput.trim(),
      });
      await updateFutureSelfSessionLinksInDb(userId, sid, {
        saved_diary_note_id: createdNote.id,
      });
    }
  };

  const handleConfirmPactAction = async () => {
    if (!pactTitleInput.trim() || savingPact || savedTaskId || linkedExistingLabel) return;
    setSavingPact(true);

    const linkedObj = activeObjectives.find(o => o.id === pactObjectiveId) || null;
    const linkedCh = linkedObj
      ? challenges.find(c => c.objective_id === linkedObj.id && c.status === 'active') || null
      : null;

    const description = formatFutureSelfPactDescription({
      moment: pactMomentInput,
      planB: pactPlanBInput,
    });

    const createdTask = await onCreatePactTask({
      title: pactTitleInput.trim(),
      description,
      area: linkedObj?.area || closureBundle?.pactSuggestion.area || 'bienestar',
      objectiveId: linkedObj?.id || null,
      challengeId: linkedCh?.id || null,
      dueDate: pactDueDate || todayDateStr,
    });

    setSavingPact(false);
    if (createdTask) {
      setSavedTaskId(createdTask.id);
      const sid = await ensureConfirmedSessionSaved({
        created_task_id: createdTask.id,
        pact_title: `${pactTitleInput.trim()} (${pactMomentInput.trim() || 'Hoy'})`,
      });
      await updateFutureSelfSessionLinksInDb(userId, sid, {
        created_task_id: createdTask.id,
      });
      await recordFutureSelfPactChosen({
        userId,
        encounterId: encounterId || `enc-${Date.now()}`,
        visualMode,
        diaryIncluded: includeDiary,
        pactTaskId: createdTask.id,
      });
      setMetricsTick(t => t + 1);
    }
  };

  const handleLinkToExistingAction = async (
    candidate: (typeof existingActionMatches)[number]
  ) => {
    if (savingPact || savedTaskId || linkedExistingLabel) return;
    setSavingPact(true);

    const description = formatFutureSelfPactDescription({
      moment: pactMomentInput,
      planB: pactPlanBInput,
    });

    let linkedTaskId: string | null = null;
    if (candidate.kind === 'task' && onLinkPactToExistingTask) {
      const updated = await onLinkPactToExistingTask({
        taskId: candidate.id,
        description,
        dueDate: pactDueDate || undefined,
      });
      linkedTaskId = updated?.id || candidate.id;
      setSavedTaskId(linkedTaskId);
    }

    setLinkedExistingLabel(candidate.title);
    await ensureConfirmedSessionSaved({
      created_task_id: linkedTaskId,
      pact_title: `Vinculado a: ${candidate.title}`,
    });
    await recordFutureSelfPactChosen({
      userId,
      encounterId: encounterId || `enc-${Date.now()}`,
      visualMode,
      diaryIncluded: includeDiary,
      pactTaskId: linkedTaskId,
    });
    setMetricsTick(t => t + 1);
    setSavingPact(false);
  };

  const handleChooseRestOrCloseWithoutCommitment = async () => {
    setChoseRestOrNoPact(true);
    await saveFutureSelfInProgressDraft(userId, null);
    setProfile(prev => (prev ? { ...prev, in_progress_draft: null } : null));
    requestCloseModal();
  };

  const handleCancelClosureWithoutSaving = async () => {
    // Discard unconfirmed drafts so neither letter nor pact is persisted upon cancel
    if (!savedDiaryNoteId && !savedTaskId && !linkedExistingLabel) {
      await saveFutureSelfInProgressDraft(userId, null);
      setProfile(prev => (prev ? { ...prev, in_progress_draft: null } : null));
    }
    requestCloseModal();
  };

  const handlePurgeAllFutureSelfData = async () => {
    if (deletingData) return;
    setDeletingData(true);
    await purgeFutureSelfDataInDb(userId, authId);
    setProfile(null);
    onProfileChanged?.(null);
    setSessions([]);
    setSourcePreviewUrl(null);
    setAgedPreviewUrl(null);
    setPreparedSource(null);
    setEncounterId('');
    setConfirmDeleteOpen(false);
    setDeletingData(false);
    setStep('intro');
  };

  const userTurnCount = turns.filter(t => t.role === 'user').length;
  const futureIdentityShortLabel =
    resolvedTargetAge != null
      ? `${futureYear} · ${resolvedTargetAge} años`
      : `Dentro de ${horizonYears} años (${futureYear})`;

  const renderResearchSecondaryLinks = () => (
    <p className="fs-research-links">
      Inspirado en investigaciones sobre la conexión con el yo futuro:{' '}
      <a href={STANFORD_VHIL_URL} target="_blank" rel="noopener noreferrer">
        estudio de Stanford
      </a>{' '}
      y{' '}
      <a href={FUTURE_U_URL} target="_blank" rel="noopener noreferrer">
        ensayo FutureU
      </a>
      .
    </p>
  );

  const renderVerifiedDataBox = () => (
    <section
      className="fs-verified-box"
      id="fs-verified-data-panel"
      aria-label="Lo que registraste"
    >
      <div className="fs-badge-row" style={{ justifyContent: 'space-between' }}>
        <span className="fs-badge fs-badge--neutral">
          LO QUE REGISTRASTE · {verifiedSnapshot.periodLabel}
        </span>
        {onOpenProgressTab && (
          <button
            type="button"
            className="fs-inline-link-btn"
            onClick={onOpenProgressTab}
          >
            Comparar en Mi Progreso →
          </button>
        )}
      </div>

      {verifiedSnapshot.challenges.length === 0 ? (
        <p className="fs-field-sub">
          No tenés desafíos registrados en este período ({verifiedSnapshot.mondayStr} al{' '}
          {verifiedSnapshot.sundayStr}).
        </p>
      ) : (
        verifiedSnapshot.challenges.map(ch => (
          <div key={ch.challengeId} className="fs-verified-row">
            <div className="fs-verified-row__head">
              <strong>{ch.disambiguatedTitle}</strong>
              <span className="fs-verified-row__meta">
                Objetivo: {ch.objectiveTitle} · {ch.periodLabel}
              </span>
            </div>

            <div className="fs-verified-metrics-list">
              <span className="fs-verified-pill">
                Mi Progreso: {ch.accionesCompleted} de {ch.accionesTarget} acciones
              </span>
              <span className="fs-verified-pill">{ch.accionesExplanation}</span>
              {ch.salidasCarreraText && (
                <span className="fs-verified-pill">Salidas: {ch.salidasCarreraText}</span>
              )}
              {ch.kilometrosCarreraText && (
                <span className="fs-verified-pill">
                  Kilómetros: {ch.kilometrosCarreraText}
                </span>
              )}
              {ch.caminatasText && (
                <span className="fs-verified-pill">Caminatas: {ch.caminatasText}</span>
              )}
              {ch.kilometrosCaminataText && (
                <span className="fs-verified-pill">
                  Km caminata: {ch.kilometrosCaminataText}
                </span>
              )}
              {ch.otrasDisciplinasText.map(ot => (
                <span key={ot} className="fs-verified-pill">
                  {ot}
                </span>
              ))}
            </div>

            <div className="fs-verified-links">
              {onOpenChallengeRecord && (
                <button
                  type="button"
                  className="fs-inline-link-btn"
                  onClick={() => onOpenChallengeRecord(ch.challengeId)}
                >
                  Ver registro del desafío «{ch.challengeTitle}» →
                </button>
              )}
            </div>
          </div>
        ))
      )}

      <span className="fs-field-sub">
        Fuente: conteo directo de tus registros semanales (misma regla que Mi Progreso).{' '}
        {includeDiary
          ? 'Mi Diario incluido solo como contexto fechado.'
          : 'Mi Diario excluido en este encuentro.'}
      </span>
    </section>
  );

  const renderMirrorCard = (showSubtletyControls = false) => {
    const hasBothPhotos =
      visualMode === 'photo' && Boolean(sourcePreviewUrl) && Boolean(agedPreviewUrl);

    return (
      <div className="fs-mirror-card">
        <div
          className="fs-mirror-stage"
          style={{ ['--reveal-pct' as string]: `${revealPct}%` }}
        >
          {hasBothPhotos ? (
            <>
              <img
                src={sourcePreviewUrl!}
                alt={`${firstName} hoy`}
                className="fs-mirror-img"
              />
              <img
                src={agedPreviewUrl!}
                alt={`${firstName} en un futuro posible (+${horizonYears} años)`}
                className="fs-mirror-img fs-mirror-img--future"
              />
              <div className="fs-mirror-divider" aria-hidden="true" />
              <div className="fs-mirror-tags">
                <span className="fs-mirror-tag">
                  {resolvedBaseAge != null ? `Hoy · ${resolvedBaseAge} años` : 'Hoy'}
                </span>
                <span className="fs-mirror-tag fs-mirror-tag--future">
                  {futureIdentityShortLabel}
                </span>
              </div>
            </>
          ) : (
            <div className="fs-silhouette-stage">
              <div className="fs-silhouette-orb" aria-hidden="true">
                {firstName.slice(0, 1).toUpperCase()}
              </div>
              <strong>
                {firstName} · {futureIdentityShortLabel}
              </strong>
              <span style={{ fontSize: '12px', opacity: 0.84 }}>
                Encuentro sin foto · Un futuro posible
              </span>
            </div>
          )}
        </div>

        {hasBothPhotos && (
          <div className="fs-slider-control">
            <div className="fs-slider-labels">
              <label htmlFor={mirrorSliderId}>Espejo: Hoy ↔ +{horizonYears} años</label>
              <span>{revealPct}%</span>
            </div>
            <input
              ref={rangeCallbackRef}
              id={mirrorSliderId}
              type="range"
              className="fs-range-slider"
              min={0}
              max={100}
              step={1}
              value={revealPct}
              aria-valuetext={`${revealPct}% hacia un futuro posible en +${horizonYears} años`}
              onChange={e => {
                const nextVal = Number(e.currentTarget.value);
                setRevealPct(nextVal);
                syncRangeElementVars(e.currentTarget, nextVal);
              }}
            />
          </div>
        )}

        {showSubtletyControls && hasBothPhotos && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span className="fs-field-sub">
                {regeneratingPortrait
                  ? 'Ajustando retrato...'
                  : !usedAiPortrait
                    ? 'Vista preliminar · Tocá Regenerar:'
                    : 'Intensidad y horizonte:'}
              </span>
              <div style={{ display: 'inline-flex', gap: '4px' }}>
                {HORIZON_OPTIONS.map(h => (
                  <button
                    key={h.years}
                    type="button"
                    disabled={regeneratingPortrait || !access.canGeneratePortrait}
                    className={`fs-lens-pill ${horizonYears === h.years ? 'fs-lens-pill--active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: '11px' }}
                    onClick={() => void handleRegeneratePortrait(subtlety, h.years)}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="fs-subtlety-pills">
              {SUBTLETY_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={regeneratingPortrait || !access.canGeneratePortrait}
                  className={`fs-subtlety-pill ${
                    subtlety === opt.id ? 'fs-subtlety-pill--active' : ''
                  }`}
                  onClick={() => void handleRegeneratePortrait(opt.id, horizonYears)}
                >
                  <strong>{opt.label}</strong>
                  <span>{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      className="future-self-dialog"
      aria-labelledby={dialogTitleId}
    >
      <div className="fs-shell">
        {/* Top Bar */}
        <header className="fs-topbar">
          <div className="fs-topbar__left">
            {(step === 'setup' ||
              step === 'mirror' ||
              step === 'dialogue' ||
              step === 'closure') &&
              profile && (
                <button
                  type="button"
                  className="fs-icon-btn"
                  onClick={() => {
                    stopFutureSelfSpeech();
                    setStep('hub');
                  }}
                  aria-label="Volver al inicio de Tu Yo de +10 Años"
                >
                  <Icon name="arrow-left" size={18} />
                </button>
              )}

            <div className="fs-topbar__title-wrap">
              <span className="fs-topbar__eyebrow">Un futuro posible</span>
              <h1 id={dialogTitleId} className="fs-topbar__h1">
                Tu Yo de +10 Años
              </h1>
            </div>
          </div>

          <div className="fs-topbar__right">
            {(step === 'dialogue' || step === 'closure') && canSpeakTts && (
              <button
                type="button"
                className={`fs-voice-pill ${voicePlaybackEnabled ? 'fs-voice-pill--active' : ''}`}
                onClick={() => {
                  const next = !voicePlaybackEnabled;
                  setVoicePlaybackEnabled(next);
                  if (!next) {
                    stopFutureSelfSpeech();
                  } else if (step === 'closure') {
                    speakFutureSelfSpanish(letterBodyInput);
                  } else {
                    const lastFuture = [...turns].reverse().find(t => t.role === 'future_self');
                    if (lastFuture) speakFutureSelfSpanish(lastFuture.content);
                  }
                }}
              >
                <Icon name="headphones" size={14} />
                <span>{voicePlaybackEnabled ? 'Voz activa' : 'Escuchar voz'}</span>
              </button>
            )}

            <button
              type="button"
              className="fs-icon-btn"
              onClick={requestCloseModal}
              aria-label="Cerrar Tu Yo de +10 Años"
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        </header>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={e => {
            const f = e.target.files?.[0] || null;
            void handleSelectPhotoFile(f);
            e.currentTarget.value = '';
          }}
        />

        <div className={`fs-body ${step === 'dialogue' ? 'fs-body--dialogue' : ''}`}>
          {step === 'loading' && (
            <div className="fs-generating-box">
              <div className="fs-generating-orb" aria-hidden="true" />
              <p className="fs-lead">Cargando Tu Yo de +10 Años...</p>
            </div>
          )}

          {/* ================================================================
              1. INTRO (Equal Photo / No-Photo Options + Research Citations)
              ================================================================ */}
          {step === 'intro' && (
            <div className="fs-container-narrow">
              <div className="fs-hero-card">
                <h2 className="fs-serif-display">
                  <strong>Tu Yo de +10 Años</strong>
                </h2>

                {renderResearchSecondaryLinks()}

                <div className="fs-disclaimer-banner" role="note">
                  Estás por explorar un futuro posible, no una predicción.
                </div>

                <p className="fs-lead">
                  Un espacio breve para mirar una decisión cotidiana con distancia, separar lo que
                  registraste de lo que imaginás y elegir por tu cuenta si querés sostener un paso
                  chico hoy.
                </p>

                <div className="fs-equal-choice-grid">
                  <button
                    type="button"
                    id="btn-fs-silhouette-mode"
                    className="fs-choice-card-btn"
                    onClick={handleStartWithoutPhoto}
                  >
                    <strong>Continuar sin foto</strong>
                    <span>
                      Ir directo a las dos preguntas y conversar en texto o voz, sin subir ninguna
                      imagen.
                    </span>
                  </button>

                  <button
                    type="button"
                    id="btn-fs-choose-photo-mode"
                    className="fs-choice-card-btn"
                    onClick={() => setShowPhotoUploadOptions(prev => !prev)}
                  >
                    <strong>Usar una foto (opcional)</strong>
                    <span>
                      Generar un retrato envejecido orientativo en tu cuenta privada antes de abrir
                      el chat.
                    </span>
                  </button>
                </div>

                {showPhotoUploadOptions && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      paddingTop: '6px',
                      borderTop: '1px solid #EEEEEE',
                    }}
                  >
                    <label className="fs-consent-box">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={e => setConsentChecked(e.target.checked)}
                      />
                      <span>
                        Acepto usar esta foto únicamente para generar un retrato privado en mi
                        cuenta. Nunca es público y puedo eliminarlo cuando quiera.
                      </span>
                    </label>

                    {setupError && (
                      <p style={{ color: '#C93B33', fontSize: '12.5px', fontWeight: 600 }}>
                        {setupError}
                      </p>
                    )}

                    <div className="fs-capture-actions">
                      <button
                        type="button"
                        id="btn-fs-upload-photo"
                        className="fs-primary-btn"
                        disabled={!consentChecked}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Icon name="camera" size={18} color="#D1FF74" />
                        <span>Subir o tomar una foto</span>
                      </button>

                      {avatarUrl && (
                        <button
                          type="button"
                          id="btn-fs-use-avatar"
                          className="fs-secondary-btn"
                          disabled={!consentChecked}
                          onClick={() => void handleUseCurrentAvatar()}
                        >
                          <Icon name="user" size={16} />
                          <span>Usar mi foto de perfil</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              2. SETUP (2 Brief Questions + Optional Non-Invented Age + Sources)
              ================================================================ */}
          {step === 'setup' && (
            <div className="fs-container-narrow">
              <div className="fs-disclaimer-banner" role="note">
                Estás por explorar un futuro posible, no una predicción.
              </div>

              <div className="fs-field-card">
                <div className="fs-setup-header-photo">
                  {visualMode === 'photo' && sourcePreviewUrl ? (
                    <img
                      src={sourcePreviewUrl}
                      alt="Vista previa actual"
                      className="fs-setup-thumb"
                    />
                  ) : (
                    <div className="fs-silhouette-avatar" aria-hidden="true">
                      {firstName.slice(0, 1).toUpperCase()}
                    </div>
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ fontSize: '14px', display: 'block' }}>
                      {visualMode === 'photo' ? 'Con retrato opcional' : 'Modo sin foto'}
                    </strong>
                    <span className="fs-field-sub">
                      {visualMode === 'photo'
                        ? 'Podés pasar a modo sin foto en cualquier momento'
                        : 'Igual de completo, centrado en tu reflexión'}
                    </span>
                  </div>

                  {visualMode === 'photo' ? (
                    <button
                      type="button"
                      className="fs-secondary-btn"
                      style={{ width: 'auto', minHeight: '36px', padding: '6px 12px', fontSize: '12px' }}
                      onClick={() => {
                        setVisualMode('editorial_silhouette');
                        setPreparedSource(null);
                      }}
                    >
                      Seguir sin foto
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="fs-secondary-btn"
                      style={{ width: 'auto', minHeight: '36px', padding: '6px 12px', fontSize: '12px' }}
                      onClick={() => {
                        setConsentChecked(true);
                        fileInputRef.current?.click();
                      }}
                    >
                      Agregar foto
                    </button>
                  )}
                </div>

                {/* Optional Age — NEVER pre-populated with a fabricated number */}
                <div className="fs-age-row">
                  <div style={{ flex: 1, minWidth: '200px' }}>
                    <label htmlFor="fs-optional-age-input" className="fs-field-label">
                      Tu edad actual (opcional)
                    </label>
                    <span className="fs-field-sub" style={{ display: 'block' }}>
                      {profileAge != null
                        ? 'Tomada de tu fecha de nacimiento en el perfil (podés corregirla o vaciarla).'
                        : resolvedBaseAge != null
                          ? `Hablaremos imaginando tus ${resolvedBaseAge + horizonYears} años.`
                          : 'Si lo dejás vacío, continuamos sin nombrar una edad.'}
                    </span>
                  </div>

                  <input
                    id="fs-optional-age-input"
                    type="number"
                    min={14}
                    max={110}
                    placeholder="Sin edad"
                    className="fs-pact-input"
                    style={{ width: '112px', textAlign: 'center' }}
                    value={ageInput}
                    onChange={e => setAgeInput(e.target.value)}
                  />
                </div>
              </div>

              {/* Question 1 */}
              <div className="fs-field-card">
                <label htmlFor="fs-seed-value" className="fs-field-label">
                  1. ¿Qué no querés perder en el camino?
                </label>
                <div className="fs-textarea-wrap">
                  <textarea
                    id="fs-seed-value"
                    rows={2}
                    className="fs-textarea"
                    placeholder="Ej: La montaña y llegar a cenar tranquilo con mi familia..."
                    value={nonNegotiableValue}
                    onChange={e => setNonNegotiableValue(e.target.value)}
                  />
                  <button
                    type="button"
                    className={`fs-textarea-mic ${
                      dictatingField === 'value' ? 'fs-textarea-mic--active' : ''
                    }`}
                    onClick={() => toggleDictationFor('value')}
                    aria-label="Dictar respuesta por voz"
                  >
                    <Icon name="mic" size={16} />
                  </button>
                </div>
                <div className="fs-chip-wrap">
                  {VALUE_SEEDS.map(seed => (
                    <button
                      key={seed}
                      type="button"
                      className={`fs-seed-chip ${
                        nonNegotiableValue === seed ? 'fs-seed-chip--selected' : ''
                      }`}
                      onClick={() => setNonNegotiableValue(seed)}
                    >
                      {seed}
                    </button>
                  ))}
                </div>
              </div>

              {/* Question 2 */}
              <div className="fs-field-card">
                <label htmlFor="fs-seed-drift" className="fs-field-label">
                  2. Si seguís en piloto automático, ¿qué te pesaría haber postergado?
                </label>
                <div className="fs-textarea-wrap">
                  <textarea
                    id="fs-seed-drift"
                    rows={2}
                    className="fs-textarea"
                    placeholder="Ej: Dejar mi entrenamiento cada vez que el trabajo se estira..."
                    value={biggestDriftFear}
                    onChange={e => setBiggestDriftFear(e.target.value)}
                  />
                  <button
                    type="button"
                    className={`fs-textarea-mic ${
                      dictatingField === 'drift' ? 'fs-textarea-mic--active' : ''
                    }`}
                    onClick={() => toggleDictationFor('drift')}
                    aria-label="Dictar respuesta por voz"
                  >
                    <Icon name="mic" size={16} />
                  </button>
                </div>
                <div className="fs-chip-wrap">
                  {DRIFT_SEEDS.map(seed => (
                    <button
                      key={seed}
                      type="button"
                      className={`fs-seed-chip ${
                        biggestDriftFear === seed ? 'fs-seed-chip--selected' : ''
                      }`}
                      onClick={() => setBiggestDriftFear(seed)}
                    >
                      {seed}
                    </button>
                  ))}
                </div>
              </div>

              {/* Data Sources Transparency + Exclude Mi Diario */}
              <div className="fs-sources-box" id="fs-sources-box">
                <strong style={{ fontSize: '13px', color: '#1A1A1A' }}>
                  Fuentes que se usarán en este encuentro
                </strong>
                <ul className="fs-sources-list">
                  <li>• Tus respuestas de arriba.</li>
                  <li>
                    • Tus objetivos, desafíos y conteos semanales verificados (misma fuente y reglas
                    que Mi Progreso: {verifiedSnapshot.challenges.length} desafío
                    {verifiedSnapshot.challenges.length === 1 ? '' : 's'} en{' '}
                    {verifiedSnapshot.periodLabel}).
                  </li>
                </ul>

                <label
                  className="fs-consent-box"
                  style={{ background: '#FFFFFF', border: '1px solid #E5E5E5', padding: '10px 12px' }}
                >
                  <input
                    id="chk-fs-include-diary"
                    type="checkbox"
                    checked={includeDiary}
                    onChange={e => setIncludeDiary(e.target.checked)}
                  />
                  <span>
                    Incluir notas recientes de <strong>Mi Diario</strong> ({diaryNotes.length}{' '}
                    disponible{diaryNotes.length === 1 ? '' : 's'}). Desmarcalo si preferís
                    excluir Mi Diario de este encuentro.
                  </span>
                </label>
              </div>

              {setupError && (
                <p style={{ color: '#C93B33', fontSize: '12.5px', fontWeight: 600 }}>
                  {setupError}
                </p>
              )}

              <button
                type="button"
                id="btn-fs-generate-encounter"
                className="fs-primary-btn fs-primary-btn--lime"
                onClick={() => void handleGenerateMirrorAndEncounter()}
              >
                <Icon name="sparkle-star" size={18} />
                <span>Abrir encuentro</span>
              </button>
            </div>
          )}

          {/* ================================================================
              3. GENERATING
              ================================================================ */}
          {step === 'generating' && (
            <div className="fs-generating-box" role="status" aria-live="polite">
              <div className="fs-generating-orb" aria-hidden="true" />
              <p className="fs-lead">{generatingStatus}</p>
            </div>
          )}

          {/* ================================================================
              4. MIRROR PREVIEW (Before Chat — Shows Disclaimer + Labels)
              ================================================================ */}
          {step === 'mirror' && (
            <div className="fs-split-layout">
              {renderMirrorCard(true)}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="fs-disclaimer-banner" role="note">
                  Estás por explorar un futuro posible, no una predicción.
                </div>

                <div className="fs-backstory-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lavender">Un futuro posible</span>
                  </div>
                  <p className="fs-backstory-quote">{syntheticBackstory}</p>
                </div>

                <button
                  type="button"
                  id="btn-fs-enter-dialogue"
                  className="fs-primary-btn"
                  onClick={() => {
                    setStep('dialogue');
                    if (turns[0]) maybeSpeakReply(turns[0].content);
                  }}
                >
                  <span>Abrir conversación</span>
                  <Icon name="arrow-right" size={18} color="#D1FF74" />
                </button>
              </div>
            </div>
          )}

          {/* ================================================================
              5. HUB (Returning User + Resume Interrupted Conversation + Metrics)
              ================================================================ */}
          {step === 'hub' && profile && (
            <div className="fs-split-layout">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {renderMirrorCard(true)}

                <button
                  type="button"
                  className="fs-secondary-btn"
                  onClick={() => setStep('setup')}
                >
                  <span>Editar respuestas, edad, foto o fuentes (Mi Diario)</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {renderResearchSecondaryLinks()}

                <div className="fs-disclaimer-banner" role="note">
                  Estás por explorar un futuro posible, no una predicción.
                </div>

                {/* Resume Interrupted Conversation Banner */}
                {profile.in_progress_draft && profile.in_progress_draft.turns.length > 0 && (
                  <div className="fs-resume-banner" id="fs-resume-draft-banner">
                    <div style={{ flex: 1, minWidth: '200px' }}>
                      <strong style={{ fontSize: '14px', display: 'block' }}>
                        Tenés una conversación sin cerrar
                      </strong>
                      <span className="fs-field-sub">
                        {profile.in_progress_draft.turns.length} mensaje
                        {profile.in_progress_draft.turns.length === 1 ? '' : 's'} guardados en
                        borrador · Podés retomarla donde quedaste.
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        id="btn-fs-resume-draft"
                        className="fs-primary-btn fs-primary-btn--lime"
                        style={{ width: 'auto', minHeight: '38px', padding: '6px 14px', fontSize: '12.5px' }}
                        onClick={() => handleResumeInProgressDraft(profile.in_progress_draft!)}
                      >
                        Retomar
                      </button>
                      <button
                        type="button"
                        id="btn-fs-discard-draft"
                        className="fs-secondary-btn"
                        style={{ width: 'auto', minHeight: '38px', padding: '6px 12px', fontSize: '12.5px' }}
                        onClick={() => void handleDiscardInProgressDraft()}
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                )}

                {profile.synthetic_backstory && (
                  <div className="fs-backstory-card">
                    <div className="fs-badge-row">
                      <span className="fs-badge fs-badge--lavender">Un futuro posible</span>
                      <span className="fs-badge fs-badge--neutral">{access.statusBadge}</span>
                    </div>
                    <p className="fs-backstory-quote">{profile.synthetic_backstory}</p>
                  </div>
                )}

                <label
                  className="fs-consent-box"
                  style={{ background: '#FFFFFF', border: '1px solid #E5E5E5', padding: '10px 14px' }}
                >
                  <input
                    type="checkbox"
                    checked={includeDiary}
                    onChange={e => setIncludeDiary(e.target.checked)}
                  />
                  <span>
                    Permitir usar notas recientes de <strong>Mi Diario</strong> en el próximo
                    encuentro.
                  </span>
                </label>

                {showProGateBanner && !access.isPro && (
                  <div className="fs-pro-card">
                    <span className="fs-badge fs-badge--lime" style={{ alignSelf: 'flex-start' }}>
                      CONQUO PRO
                    </span>
                    <h3>Reencuentros mensuales en Conquo Pro</h3>
                    <p>
                      Ya completaste tu primer encuentro incluido. En <strong>Conquo Pro</strong>{' '}
                      podés abrir nuevos reencuentros cada mes ({SUBSCRIPTION_PLANS.annual.monthlyEquivalentFormatted}{' '}
                      en el plan Anual). Tus cartas y espejo actuales siguen siempre disponibles.
                    </p>
                    {onOpenSubscriptionUpgrade && (
                      <button
                        type="button"
                        className="fs-primary-btn fs-primary-btn--lime"
                        onClick={() => {
                          requestCloseModal();
                          onOpenSubscriptionUpgrade();
                        }}
                      >
                        <span>Ver planes de Conquo Pro</span>
                        <Icon name="arrow-right" size={17} />
                      </button>
                    )}
                  </div>
                )}

                <div className="fs-mode-list">
                  <button
                    type="button"
                    id="btn-fs-mode-reunion"
                    className="fs-mode-card"
                    onClick={() => void handleStartEncounterFromHub('encuentro')}
                  >
                    <div className="fs-mode-card__info">
                      <strong>Perspectiva +10 · Qué quiero cuidar</strong>
                      <span>
                        Explorar una decisión con distancia y elegir si vale la pena un cambio chico.
                      </span>
                    </div>
                    <Icon name="arrow-right" size={18} />
                  </button>

                  <button
                    type="button"
                    id="btn-fs-mode-contrast"
                    className="fs-mode-card"
                    onClick={() => void handleStartEncounterFromHub('contraste_piloto')}
                  >
                    <div className="fs-mode-card__info">
                      <strong>Piloto automático vs. Sistema</strong>
                      <span>
                        Trabajar una traba concreta de horario o energía y pensar un plan B realista.
                      </span>
                    </div>
                    <Icon name="arrow-right" size={18} />
                  </button>

                  <button
                    type="button"
                    id="btn-fs-mode-weekly"
                    className="fs-mode-card"
                    onClick={() => void handleStartEncounterFromHub('reencuentro_mensual')}
                  >
                    <div className="fs-mode-card__info">
                      <strong>Mirada sobre mi semana</strong>
                      <span>
                        Revisar primero lo que registraste en Mi Progreso antes de sugerir un ajuste.
                      </span>
                    </div>
                    <Icon name="arrow-right" size={18} />
                  </button>
                </div>

                {sessions.length > 0 && (
                  <div className="fs-history-list">
                    <span className="fs-field-label">Encuentros confirmados</span>
                    {sessions.map(sess => {
                      const isExpanded = expandedSessionId === sess.id;
                      return (
                        <div key={sess.id} className="fs-history-item">
                          <div className="fs-history-item__top">
                            <strong>
                              {sess.letter_title ||
                                sess.pact_title ||
                                `Encuentro #${sess.session_number}`}
                            </strong>
                            <span>{formatSpanishLongDate(sess.created_at)}</span>
                          </div>
                          {sess.pact_title && (
                            <p>
                              <strong>Tu próximo paso:</strong> {sess.pact_title}
                            </p>
                          )}
                          {isExpanded && sess.letter_body && (
                            <p
                              style={{
                                marginTop: '6px',
                                paddingTop: '8px',
                                borderTop: '1px solid #EFEFEF',
                                fontFamily: 'var(--font-noto-serif)',
                                whiteSpace: 'pre-wrap',
                              }}
                            >
                              {sess.letter_body}
                            </p>
                          )}
                          <div style={{ display: 'flex', gap: '12px', marginTop: '4px' }}>
                            {sess.letter_body && (
                              <button
                                type="button"
                                className="fs-ghost-btn"
                                style={{ padding: 0, alignSelf: 'flex-start' }}
                                onClick={() =>
                                  setExpandedSessionId(isExpanded ? null : sess.id)
                                }
                              >
                                {isExpanded ? 'Ocultar carta' : 'Leer carta'}
                              </button>
                            )}
                            {sess.saved_diary_note_id && onOpenDiaryNote && (
                              <button
                                type="button"
                                className="fs-ghost-btn"
                                style={{ padding: 0, color: '#6E3BD0' }}
                                onClick={() => {
                                  requestCloseModal();
                                  onOpenDiaryNote(sess.saved_diary_note_id!);
                                }}
                              >
                                Ver en Favoritos →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Zero-PII Descriptive Product Metrics */}
                <details className="fs-sources-box" id="fs-metrics-details">
                  <summary style={{ cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>
                    Resumen descriptivo de uso (sin fotos ni textos personales)
                  </summary>
                  <table className="fs-metrics-table">
                    <thead>
                      <tr>
                        <th>Modalidad</th>
                        <th>Inicios</th>
                        <th>Pacto elegido</th>
                        <th>Completado ≤7d</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Con foto</td>
                        <td>{metricsSummary.withPhoto.starts}</td>
                        <td>{metricsSummary.withPhoto.pactsChosen}</td>
                        <td>{metricsSummary.withPhoto.pactsCompletedWithin7d}</td>
                      </tr>
                      <tr>
                        <td>Sin foto</td>
                        <td>{metricsSummary.withoutPhoto.starts}</td>
                        <td>{metricsSummary.withoutPhoto.pactsChosen}</td>
                        <td>{metricsSummary.withoutPhoto.pactsCompletedWithin7d}</td>
                      </tr>
                    </tbody>
                  </table>
                </details>

                {!confirmDeleteOpen ? (
                  <button
                    type="button"
                    className="fs-ghost-btn fs-ghost-btn--danger"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    Eliminar retrato y datos de Tu Yo de +10 Años
                  </button>
                ) : (
                  <div className="fs-field-card" style={{ border: '1px solid #FFD2CF' }}>
                    <strong style={{ fontSize: '13.5px', color: '#B42318' }}>
                      ¿Eliminar tu retrato y datos de Tu Yo de +10 Años?
                    </strong>
                    <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                      <button
                        type="button"
                        className="fs-secondary-btn"
                        onClick={() => setConfirmDeleteOpen(false)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="fs-primary-btn"
                        style={{ background: '#C93B33' }}
                        disabled={deletingData}
                        onClick={() => void handlePurgeAllFutureSelfData()}
                      >
                        {deletingData ? 'Eliminando...' : 'Sí, eliminar'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              6. DIALOGUE (Separated Labels: «Lo que registraste» vs «Un futuro posible»)
              ================================================================ */}
          {step === 'dialogue' && (
            <div className="fs-split-layout fs-split-layout--dialogue">
              {/* Left Presence Column */}
              <div className="fs-dialogue-presence">
                <div className="fs-presence-avatar-ring">
                  {visualMode === 'photo' && agedPreviewUrl ? (
                    <img
                      src={agedPreviewUrl}
                      alt={`${firstName} en un futuro posible`}
                    />
                  ) : (
                    <div className="fs-presence-avatar-fallback">
                      {firstName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="fs-presence-meta">
                  <strong>{futureIdentityShortLabel}</strong>
                  <span>Un futuro posible · No es una predicción</span>
                </div>
                {visualMode === 'photo' && agedPreviewUrl && (
                  <button
                    type="button"
                    className="fs-secondary-btn"
                    style={{ minHeight: '36px', padding: '6px 12px', fontSize: '12px', width: 'auto' }}
                    onClick={() => setStep('mirror')}
                  >
                    <Icon name="eye" size={15} />
                    <span>Ver retrato</span>
                  </button>
                )}
                {syntheticBackstory && (
                  <div className="fs-presence-backstory">
                    <span
                      className="fs-badge fs-badge--lavender"
                      style={{ marginBottom: '6px', display: 'inline-flex' }}
                    >
                      Un futuro posible
                    </span>
                    <div>{syntheticBackstory}</div>
                  </div>
                )}
              </div>

              {/* Conversation Column */}
              <div className="fs-dialogue-column">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    marginBottom: '8px',
                  }}
                >
                  <div className="fs-lens-strip" role="tablist" aria-label="Enfoque de la charla" style={{ marginBottom: 0, borderBottom: 'none', paddingBottom: 0 }}>
                    {(
                      [
                        { id: 'encuentro', label: 'Perspectiva +10' },
                        { id: 'contraste_piloto', label: 'Piloto automático vs. Sistema' },
                        { id: 'reencuentro_mensual', label: 'Mirada sobre mi semana' },
                      ] as const
                    ).map(lens => (
                      <button
                        key={lens.id}
                        type="button"
                        role="tab"
                        aria-selected={modeFocus === lens.id}
                        className={`fs-lens-pill ${
                          modeFocus === lens.id ? 'fs-lens-pill--active' : ''
                        }`}
                        onClick={() => handleSwitchLensInDialogue(lens.id)}
                      >
                        {lens.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    id="btn-fs-toggle-verified-data"
                    className="fs-voice-pill"
                    onClick={() => setShowVerifiedPanel(prev => !prev)}
                  >
                    <span>
                      {showVerifiedPanel ? 'Ocultar Lo que registraste' : 'Ver Lo que registraste'}
                    </span>
                  </button>
                </div>

                {/* Verified Data Panel («Lo que registraste») — auto-open in Mirada sobre mi semana */}
                {(showVerifiedPanel || modeFocus === 'reencuentro_mensual') &&
                  renderVerifiedDataBox()}

                <div className="fs-messages-scroll">
                  {turns.map(t => (
                    <div
                      key={t.id}
                      className={`fs-msg ${
                        t.role === 'future_self' ? 'fs-msg--future' : 'fs-msg--user'
                      }`}
                    >
                      <span className="fs-msg__sender">
                        {t.role === 'future_self'
                          ? `Un futuro posible · ${futureIdentityShortLabel}`
                          : `Vos hoy`}
                      </span>
                      <div className="fs-msg__bubble">{t.content}</div>
                    </div>
                  ))}

                  {sendingTurn && (
                    <div className="fs-msg fs-msg--future">
                      <span className="fs-msg__sender">Un futuro posible · pensando...</span>
                      <div className="fs-msg__bubble">• • •</div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {!sendingTurn && quickPrompts.length > 0 && (
                  <div className="fs-quick-prompts">
                    {quickPrompts.map(qp => (
                      <button
                        key={qp}
                        type="button"
                        className="fs-quick-prompt-btn"
                        onClick={() => void handleSendDialogueTurn(qp)}
                      >
                        {qp}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  className="fs-composer"
                  onSubmit={e => {
                    e.preventDefault();
                    void handleSendDialogueTurn();
                  }}
                >
                  <button
                    type="button"
                    className={`fs-icon-btn ${
                      dictatingField === 'chat' ? 'fs-textarea-mic--active' : ''
                    }`}
                    onClick={() => toggleDictationFor('chat')}
                    aria-label={
                      dictatingField === 'chat' ? 'Detener micrófono' : 'Hablar por voz'
                    }
                  >
                    <Icon name="mic" size={17} />
                  </button>

                  <label htmlFor="fs-dialogue-input" className="sr-only">
                    Escribir respuesta
                  </label>
                  <input
                    id="fs-dialogue-input"
                    type="text"
                    placeholder={
                      dictatingField === 'chat'
                        ? 'Escuchándote...'
                        : 'Contame qué te traba o qué idea se te ocurre...'
                    }
                    value={chatInput}
                    disabled={sendingTurn || synthesizingClosure}
                    onChange={e => setChatInput(e.target.value)}
                  />

                  <button
                    type="submit"
                    className="fs-icon-btn"
                    style={{
                      background: chatInput.trim() ? '#1A1A1A' : '#E2E2E2',
                      color: chatInput.trim() ? '#D1FF74' : '#888888',
                    }}
                    disabled={!chatInput.trim() || sendingTurn || synthesizingClosure}
                    aria-label="Enviar mensaje"
                  >
                    <Icon name="send" size={16} />
                  </button>
                </form>

                {/* Non-pushy closure controls: only emphasize after dilemma + obstacle are understood */}
                <div
                  className="fs-closure-bar"
                  style={{ gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}
                >
                  {userTurnCount >= 1 && (
                    <button
                      type="button"
                      id="btn-fs-finish-closure"
                      className={
                        dilemmaUnderstood
                          ? 'fs-primary-btn fs-primary-btn--lime'
                          : 'fs-secondary-btn'
                      }
                      style={{ width: 'auto' }}
                      disabled={synthesizingClosure || sendingTurn}
                      onClick={() => void handlePrepareClosureDrafts()}
                    >
                      {synthesizingClosure
                        ? 'Preparando borradores editables...'
                        : 'Pasar al borrador de carta y próximo paso'}
                    </button>
                  )}

                  <button
                    type="button"
                    id="btn-fs-finish-no-pact"
                    className="fs-ghost-btn"
                    onClick={() => void handleChooseRestOrCloseWithoutCommitment()}
                  >
                    Elegir descansar o terminar sin compromiso
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              7. CLOSURE (2 Independent Editable Drafts — Save ONLY What Is Confirmed)
              ================================================================ */}
          {step === 'closure' && closureBundle && (
            <div className="fs-split-layout">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {renderMirrorCard(false)}

                <div className="fs-disclaimer-banner" role="note">
                  Borradores independientes: solo se guarda lo que confirmes abajo.
                </div>

                {renderVerifiedDataBox()}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* DRAFT 1: Short Editable Letter */}
                <article className="fs-letter-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lavender">
                      UN FUTURO POSIBLE · BORRADOR DE CARTA BREVE
                    </span>
                    {canSpeakTts && (
                      <button
                        type="button"
                        className="fs-voice-pill"
                        onClick={() => speakFutureSelfSpanish(letterBodyInput)}
                      >
                        <Icon name="headphones" size={14} />
                        <span>Escuchar</span>
                      </button>
                    )}
                  </div>

                  <label htmlFor="fs-letter-title-input" className="fs-field-label">
                    Título de la carta
                  </label>
                  <input
                    id="fs-letter-title-input"
                    type="text"
                    className="fs-pact-input"
                    value={letterTitleInput}
                    disabled={Boolean(savedDiaryNoteId)}
                    onChange={e => setLetterTitleInput(e.target.value)}
                  />

                  <label htmlFor="fs-letter-body-input" className="fs-field-label">
                    Texto (podés editarlo antes de guardar)
                  </label>
                  <textarea
                    id="fs-letter-body-input"
                    rows={6}
                    className="fs-textarea"
                    style={{ paddingRight: '14px', fontFamily: 'var(--font-noto-serif)' }}
                    value={letterBodyInput}
                    disabled={Boolean(savedDiaryNoteId)}
                    onChange={e => setLetterBodyInput(e.target.value)}
                  />

                  {!savedDiaryNoteId ? (
                    <button
                      type="button"
                      id="btn-fs-save-letter-diary"
                      className="fs-primary-btn"
                      disabled={savingLetter || !letterBodyInput.trim()}
                      onClick={() => void handleSaveLetterToFavorites()}
                    >
                      <Icon name="star-solid" size={16} color="#D1FF74" />
                      <span>
                        {savingLetter ? 'Guardando...' : 'Guardar carta en Favoritos'}
                      </span>
                    </button>
                  ) : (
                    <div className="fs-saved-pill" id="fs-letter-saved-pill">
                      <span>✓ Carta guardada en Favoritos</span>
                      {onOpenDiaryNote && (
                        <button
                          type="button"
                          onClick={() => {
                            requestCloseModal();
                            onOpenDiaryNote(savedDiaryNoteId);
                          }}
                        >
                          Abrir nota
                        </button>
                      )}
                    </div>
                  )}
                </article>

                {/* DRAFT 2: Editable Pact («Tu próximo paso»: 1 Action + 1 Moment + 1 Plan B) */}
                <section className="fs-pact-card" id="fs-next-step-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lime">TU PRÓXIMO PASO · BORRADOR EDITABLE</span>
                  </div>

                  <span className="fs-field-sub">
                    Una sola acción chica, un momento concreto y un plan B por si el día se complica.
                    No cambia tu plan aprobado ni activa avisos automáticos.
                  </span>

                  <label htmlFor="fs-pact-title-input" className="fs-field-label">
                    Acción elegida
                  </label>
                  <input
                    id="fs-pact-title-input"
                    type="text"
                    className="fs-pact-input"
                    value={pactTitleInput}
                    disabled={Boolean(savedTaskId || linkedExistingLabel)}
                    onChange={e => setPactTitleInput(e.target.value)}
                  />

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px', gap: '10px' }}>
                    <div>
                      <label htmlFor="fs-pact-moment-input" className="fs-field-label">
                        Momento
                      </label>
                      <input
                        id="fs-pact-moment-input"
                        type="text"
                        className="fs-pact-input"
                        placeholder="Ej: Después de cenar"
                        value={pactMomentInput}
                        disabled={Boolean(savedTaskId || linkedExistingLabel)}
                        onChange={e => setPactMomentInput(e.target.value)}
                      />
                    </div>

                    <div>
                      <label htmlFor="fs-pact-date-input" className="fs-field-label">
                        Fecha
                      </label>
                      <input
                        id="fs-pact-date-input"
                        type="date"
                        className="fs-pact-input"
                        value={pactDueDate}
                        disabled={Boolean(savedTaskId || linkedExistingLabel)}
                        onChange={e => setPactDueDate(e.target.value || todayDateStr)}
                      />
                    </div>
                  </div>

                  <label htmlFor="fs-pact-planb-input" className="fs-field-label">
                    Plan B
                  </label>
                  <input
                    id="fs-pact-planb-input"
                    type="text"
                    className="fs-pact-input"
                    placeholder="Ej: Si mañana dormí mal, corro la salida a otro día"
                    value={pactPlanBInput}
                    disabled={Boolean(savedTaskId || linkedExistingLabel)}
                    onChange={e => setPactPlanBInput(e.target.value)}
                  />

                  {activeObjectives.length > 0 && (
                    <>
                      <label htmlFor="fs-pact-obj-select" className="fs-field-label">
                        Objetivo relacionado (opcional)
                      </label>
                      <select
                        id="fs-pact-obj-select"
                        className="fs-pact-select"
                        value={pactObjectiveId}
                        disabled={Boolean(savedTaskId || linkedExistingLabel)}
                        onChange={e => setPactObjectiveId(e.target.value)}
                      >
                        <option value="">Sin vincular a un objetivo</option>
                        {activeObjectives.map(obj => (
                          <option key={obj.id} value={obj.id}>
                            {resolveObjectiveDisplayTitle(obj)} ({getAreaLabel(obj.area, customCategories)})
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {/* Duplicate / Existing Action Offer to Link Instead of Duplicating */}
                  {!savedTaskId &&
                    !linkedExistingLabel &&
                    existingActionMatches.length > 0 && (
                      <div className="fs-existing-match-box" id="fs-existing-action-match">
                        <strong style={{ fontSize: '12.5px', color: '#3F1D85' }}>
                          Ya tenés una acción parecida registrada: «{existingActionMatches[0].title}»
                        </strong>
                        <span className="fs-field-sub">
                          {existingActionMatches[0].subtitle}. Podés vincular tu momento y plan B a
                          esa acción existente para no duplicarla.
                        </span>
                        <button
                          type="button"
                          id="btn-fs-link-existing-action"
                          className="fs-secondary-btn"
                          style={{ minHeight: '38px', fontSize: '12.5px' }}
                          disabled={savingPact}
                          onClick={() => void handleLinkToExistingAction(existingActionMatches[0])}
                        >
                          Vincular a «{existingActionMatches[0].title}» sin duplicar
                        </button>
                      </div>
                    )}

                  {!savedTaskId && !linkedExistingLabel ? (
                    <button
                      type="button"
                      id="btn-fs-commit-pact"
                      className="fs-primary-btn fs-primary-btn--lime"
                      disabled={savingPact || !pactTitleInput.trim()}
                      onClick={() => void handleConfirmPactAction()}
                    >
                      <Icon name="check-circle" size={18} />
                      <span>
                        {savingPact
                          ? 'Guardando...'
                          : pactDueDate === todayDateStr
                            ? 'Agregar acción a Hoy'
                            : `Agregar acción al ${formatShortDayMonth(pactDueDate)}`}
                      </span>
                    </button>
                  ) : (
                    <div className="fs-saved-pill" id="fs-pact-saved-pill">
                      <span>
                        ✓{' '}
                        {linkedExistingLabel
                          ? `Vinculado a «${linkedExistingLabel}»`
                          : pactDueDate === todayDateStr
                            ? 'Acción agregada a Hoy'
                            : `Acción agregada al ${formatShortDayMonth(pactDueDate)}`}
                      </span>
                      {onNavigateToDate && (
                        <button
                          type="button"
                          onClick={() => {
                            requestCloseModal();
                            onNavigateToDate(pactDueDate || todayDateStr);
                          }}
                        >
                          Ir a {pactDueDate === todayDateStr ? 'Hoy' : formatShortDayMonth(pactDueDate)}
                        </button>
                      )}
                    </div>
                  )}
                </section>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    className="fs-secondary-btn"
                    style={{ flex: 1 }}
                    onClick={() => setStep('dialogue')}
                  >
                    Volver al chat
                  </button>

                  {!savedDiaryNoteId && !savedTaskId && !linkedExistingLabel && !choseRestOrNoPact ? (
                    <button
                      type="button"
                      id="btn-fs-cancel-drafts"
                      className="fs-secondary-btn"
                      style={{ flex: 1 }}
                      onClick={() => void handleCancelClosureWithoutSaving()}
                    >
                      Cancelar y salir sin guardar
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="btn-fs-done-close"
                      className="fs-primary-btn"
                      style={{ flex: 1 }}
                      onClick={async () => {
                        await saveFutureSelfInProgressDraft(userId, null);
                        setProfile(prev => (prev ? { ...prev, in_progress_draft: null } : null));
                        requestCloseModal();
                      }}
                    >
                      Finalizar encuentro
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
