import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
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
  purgeFutureSelfDataInDb,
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

const VALUE_SEEDS: readonly string[] = [
  'Mi salud física y energía vital',
  'Tiempo presente con mi familia y vínculos',
  'Tranquilidad y libertad financiera',
  'Calma mental y foco sin correr',
];

const DRIFT_SEEDS: readonly string[] = [
  'Postergar mi cuerpo por falta de tiempo',
  'Vivir apagando incendios urgentes',
  'Desordenar mis ahorros mes a mes',
  'Estar físicamente pero con la cabeza en otro lado',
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
    area: AreaSlug | null;
    objectiveId: string | null;
    challengeId: string | null;
    dueDate: string;
  }) => Promise<ConquoTask | null>;
  onGamificationUpdated?: (gam: UserGamification) => void;
  onOpenDiaryNote?: (noteId: string) => void;
  onNavigateInicio?: () => void;
  onOpenSubscriptionUpgrade?: () => void;
  onProfileChanged?: (profile: FutureSelfProfile | null) => void;
  onClose: () => void;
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
  onGamificationUpdated,
  onOpenDiaryNote,
  onNavigateInicio,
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
  const [horizonYears, setHorizonYears] = useState<10 | 20>(10);
  const futureYear = presentYear + horizonYears;

  const inferredAge = useMemo(
    () => calculateAgeFromBirthDate(user?.birth_date) ?? 34,
    [user?.birth_date]
  );

  // Persisted bundle state
  const [profile, setProfile] = useState<FutureSelfProfile | null>(null);
  const [sessions, setSessions] = useState<FutureSelfSessionRecord[]>([]);
  const [step, setStep] = useState<RitualStep>('loading');

  // Setup & visual state
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [visualMode, setVisualMode] = useState<FutureSelfVisualMode>('photo');
  const [baseAge, setBaseAge] = useState<number>(inferredAge);
  const [subtlety, setSubtlety] = useState<FutureSelfSubtlety>('natural');
  const [nonNegotiableValue, setNonNegotiableValue] = useState<string>('');
  const [biggestDriftFear, setBiggestDriftFear] = useState<string>('');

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
  const [modeFocus, setModeFocus] = useState<FutureSelfFocusMode>('encuentro');
  const [syntheticBackstory, setSyntheticBackstory] = useState<string>('');
  const [turns, setTurns] = useState<FutureSelfTurn[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<string[]>([]);
  const [readyForClosure, setReadyForClosure] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>('');
  const [sendingTurn, setSendingTurn] = useState<boolean>(false);
  const [synthesizingClosure, setSynthesizingClosure] = useState<boolean>(false);

  // Voice Input & Voice Playback
  const [voicePlaybackEnabled, setVoicePlaybackEnabled] = useState<boolean>(false);
  const [dictatingField, setDictatingField] = useState<'value' | 'drift' | 'chat' | null>(null);
  const speechRecRef = useRef<SpeechSessionHandle | null>(null);
  const canSpeakTts = useMemo(() => isSpeechSynthesisSupported(), []);

  // Closure / Keepsake state
  const [closureBundle, setClosureBundle] = useState<FutureSelfClosureBundle | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [pactTitleInput, setPactTitleInput] = useState<string>('');
  const [pactObjectiveId, setPactObjectiveId] = useState<string>('');
  const [savingLetter, setSavingLetter] = useState<boolean>(false);
  const [savedDiaryNoteId, setSavedDiaryNoteId] = useState<string | null>(null);
  const [savingPact, setSavingPact] = useState<boolean>(false);
  const [savedTaskId, setSavedTaskId] = useState<string | null>(null);

  // Pro gate & delete confirmation in Hub
  const [showProGateBanner, setShowProGateBanner] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [deletingData, setDeletingData] = useState<boolean>(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const access = useMemo(
    () => resolveFutureSelfAccessState(user?.subscription_plan, profile),
    [user?.subscription_plan, profile]
  );

  const activeObjectives = useMemo(
    () => objectives.filter(o => o.status === 'active'),
    [objectives]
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
        setBaseAge(bundle.profile.base_age || inferredAge);
        setHorizonYears(bundle.profile.horizon_years === 20 ? 20 : 10);
        setSubtlety(bundle.profile.subtlety || 'natural');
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
        setStep('hub');
      } else {
        setStep('intro');
      }
    });

    return () => {
      active = false;
    };
  }, [userId, inferredAge]);

  // Auto-scroll conversation stream
  useEffect(() => {
    if (step === 'dialogue') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [step, turns.length, sendingTurn]);

  // Sync range slider custom properties for cross-browser fill (`modern-web-guidance` `slider`)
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

  // Smooth slow reveal animation when entering `mirror`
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
      setSetupError('No pudimos procesar esa imagen. Probá con otra foto nítida de frente.');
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

  const handleStartSilhouetteMode = () => {
    setVisualMode('editorial_silhouette');
    setPreparedSource(null);
    setStep('setup');
  };

  const buildPreviousSessionsSummary = useCallback(() => {
    if (sessions.length === 0) return undefined;
    return sessions
      .slice(0, 2)
      .map(
        s =>
          `Encuentro #${s.session_number} (${s.created_at.slice(0, 10)}): Pacto "${s.pact_title || 'sin pacto'}" · Idea clave: "${s.key_insight || ''}"`
      )
      .join(' | ');
  }, [sessions]);

  /**
   * Executes Portrait Age-Progression (+10y) + Synthetic Future Memories Bridge in parallel
   */
  const handleGenerateMirrorAndEncounter = async () => {
    setSetupError(null);
    setStep('generating');
    setGeneratingStatus(
      visualMode === 'photo'
        ? `Revelando tu retrato sereno a los ${baseAge + horizonYears} años (${futureYear})...`
        : `Construyendo el puente de memorias hacia ${futureYear}...`
    );

    try {
      let nextSourcePath = profile?.source_photo_path ?? null;
      let nextAgedPath = profile?.aged_photo_path ?? null;
      let nextSourceDataUrl = profile?.source_photo_data_url ?? sourcePreviewUrl ?? null;
      let nextAgedDataUrl = profile?.aged_photo_data_url ?? agedPreviewUrl ?? null;
      let nextPortraitsCount = profile?.portraits_generated_count ?? 0;

      const bridgePromise = generateFutureSelfBridgeAndGreeting({
        firstName,
        baseAge,
        horizonYears,
        nonNegotiableValue:
          nonNegotiableValue.trim() || 'Mi salud, mis vínculos y mi tranquilidad personal',
        biggestDriftFear:
          biggestDriftFear.trim() || 'Seguir en piloto automático postergando lo importante',
        modeFocus,
        todayDateStr,
        objectives,
        challenges,
        activityLogs,
        tasks,
        diaryNotes,
        customCategories,
        gamification,
        existingBackstory: profile?.synthetic_backstory,
        previousSessionsSummary: buildPreviousSessionsSummary(),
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
            baseAge,
            horizonYears,
            subtlety,
            genderHint: user?.gender,
          }),
        ]);

        setGeneratingStatus('Entrelazando tus objetivos actuales con tu perspectiva de 2036...');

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

      const savedProfile = await upsertFutureSelfProfileInDb(userId, {
        base_age: baseAge,
        horizon_years: horizonYears,
        visual_mode: visualMode,
        subtlety,
        source_photo_path: nextSourcePath,
        aged_photo_path: nextAgedPath,
        source_photo_data_url: nextSourceDataUrl,
        aged_photo_data_url: nextAgedDataUrl,
        non_negotiable_value:
          nonNegotiableValue.trim() || 'Mi salud, mis vínculos y mi tranquilidad personal',
        biggest_drift_fear:
          biggestDriftFear.trim() || 'Seguir en piloto automático postergando lo importante',
        synthetic_backstory: bridge.syntheticBackstory,
        portraits_generated_count: nextPortraitsCount,
        consent_accepted_at: profile?.consent_accepted_at || new Date().toISOString(),
      });

      setProfile(savedProfile);
      onProfileChanged?.(savedProfile);
      setSyntheticBackstory(bridge.syntheticBackstory);
      setTurns([
        {
          id: `fs-open-${Date.now()}`,
          role: 'future_self',
          content: bridge.openingMessage,
          created_at: new Date().toISOString(),
        },
      ]);
      setQuickPrompts(bridge.quickPrompts);
      setReadyForClosure(false);
      setClosureBundle(null);
      setSavedDiaryNoteId(null);
      setSavedTaskId(null);
      setActiveSessionId(null);

      setStep(visualMode === 'photo' ? 'mirror' : 'dialogue');
      if (visualMode !== 'photo') {
        maybeSpeakReply(bridge.openingMessage);
      }
    } catch {
      setSetupError('Ocurrió una demora al preparar el encuentro. Intentá nuevamente.');
      setStep('setup');
    }
  };

  /**
   * Launches a new encounter directly from `hub` for returning users
   */
  const handleStartEncounterFromHub = async (chosenMode: FutureSelfFocusMode) => {
    if (!access.canStartNewEncounter) {
      setShowProGateBanner(true);
      return;
    }
    setShowProGateBanner(false);
    setModeFocus(chosenMode);
    setStep('generating');
    setGeneratingStatus(`Conectando con tu versión de ${futureYear}...`);

    const bridge = await generateFutureSelfBridgeAndGreeting({
      firstName,
      baseAge: profile?.base_age || baseAge,
      horizonYears,
      nonNegotiableValue:
        profile?.non_negotiable_value || nonNegotiableValue || 'Mi bienestar y vínculos',
      biggestDriftFear:
        profile?.biggest_drift_fear || biggestDriftFear || 'Vivir en piloto automático',
      modeFocus: chosenMode,
      todayDateStr,
      objectives,
      challenges,
      activityLogs,
      tasks,
      diaryNotes,
      customCategories,
      gamification,
      existingBackstory: profile?.synthetic_backstory,
      previousSessionsSummary: buildPreviousSessionsSummary(),
    });

    setSyntheticBackstory(bridge.syntheticBackstory);
    setTurns([
      {
        id: `fs-open-${Date.now()}`,
        role: 'future_self',
        content: bridge.openingMessage,
        created_at: new Date().toISOString(),
      },
    ]);
    setQuickPrompts(bridge.quickPrompts);
    setReadyForClosure(false);
    setClosureBundle(null);
    setSavedDiaryNoteId(null);
    setSavedTaskId(null);
    setActiveSessionId(null);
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
      const effectiveBaseAge = profile?.base_age || baseAge;
      const agedAsset = await generateFutureSelfPortraitAsset({
        sourceDataUrl: prep.dataUrl,
        sourceBase64: prep.base64,
        mimeType: prep.mimeType,
        baseAge: effectiveBaseAge,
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
        base_age: effectiveBaseAge,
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
      created_at: new Date().toISOString(),
    };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);

    const response = await generateFutureSelfConversationTurn({
      firstName,
      baseAge: profile?.base_age || baseAge,
      horizonYears,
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
      syntheticBackstory,
      history: turns,
      userMessage: text,
    });

    const aiTurn: FutureSelfTurn = {
      id: `f-${Date.now()}`,
      role: 'future_self',
      content: response.reply,
      created_at: new Date().toISOString(),
    };

    setTurns(prev => [...prev, aiTurn]);
    setQuickPrompts(response.quickPrompts);
    setReadyForClosure(response.readyForClosure);
    setSendingTurn(false);
    maybeSpeakReply(response.reply);
  };

  const handleFinishAndSynthesizeClosure = async () => {
    if (synthesizingClosure) return;
    stopFutureSelfSpeech();
    setSynthesizingClosure(true);

    const closure = await generateFutureSelfClosure({
      firstName,
      baseAge: profile?.base_age || baseAge,
      horizonYears,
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
      syntheticBackstory,
      history: turns,
    });

    const nextSessionNum = (profile?.encounters_completed_count ?? 0) + 1;
    const savedSess = await saveFutureSelfSessionInDb(userId, {
      session_number: nextSessionNum,
      horizon_years: horizonYears,
      mode_focus: modeFocus,
      turns,
      key_insight: closure.keyInsight,
      letter_title: closure.letterTitle,
      letter_body: closure.letterBody,
      pact_title: closure.pactSuggestion.title,
    });

    const updatedProfile = await upsertFutureSelfProfileInDb(userId, {
      base_age: profile?.base_age || baseAge,
      encounters_completed_count: nextSessionNum,
      last_encounter_at: new Date().toISOString(),
    });

    setProfile(updatedProfile);
    onProfileChanged?.(updatedProfile);
    setSessions(prev => [savedSess.session, ...prev]);
    setActiveSessionId(savedSess.session.id);
    onGamificationUpdated?.(savedSess.gamification);

    setClosureBundle(closure);
    setPactTitleInput(closure.pactSuggestion.title);
    setPactObjectiveId(closure.pactSuggestion.objectiveId || '');
    setSynthesizingClosure(false);
    setStep('closure');
  };

  const handleSaveLetterToDiary = async () => {
    if (!closureBundle || savingLetter || savedDiaryNoteId) return;
    setSavingLetter(true);

    const linkedObj = activeObjectives.find(o => o.id === pactObjectiveId) || null;
    const areaLabel = linkedObj
      ? (getAreaLabel(linkedObj.area, customCategories) as AreaLabel)
      : ('Bienestar' as AreaLabel);

    const createdNote = await onSaveDiaryLetter({
      title: closureBundle.letterTitle,
      content: closureBundle.letterBody,
      category: areaLabel,
      answers: {
        Origen: `Ritual Tu Yo de +10 Años (${futureYear})`,
        'Sensaciones y etiquetas': `Yo Futuro +10, Carta ${futureYear}, Perspectiva`,
        'Aprendizaje puente': closureBundle.keyInsight,
      },
    });

    setSavingLetter(false);
    if (createdNote) {
      setSavedDiaryNoteId(createdNote.id);
      if (activeSessionId) {
        void updateFutureSelfSessionLinksInDb(userId, activeSessionId, {
          saved_diary_note_id: createdNote.id,
        });
      }
    }
  };

  const handleCommitPactInHoy = async () => {
    if (!pactTitleInput.trim() || savingPact || savedTaskId) return;
    setSavingPact(true);

    const linkedObj = activeObjectives.find(o => o.id === pactObjectiveId) || null;
    const linkedCh = linkedObj
      ? challenges.find(c => c.objective_id === linkedObj.id && c.status === 'active') || null
      : null;

    const createdTask = await onCreatePactTask({
      title: pactTitleInput.trim(),
      area: linkedObj?.area || closureBundle?.pactSuggestion.area || 'bienestar',
      objectiveId: linkedObj?.id || null,
      challengeId: linkedCh?.id || null,
      dueDate: todayDateStr,
    });

    setSavingPact(false);
    if (createdTask) {
      setSavedTaskId(createdTask.id);
      if (activeSessionId) {
        void updateFutureSelfSessionLinksInDb(userId, activeSessionId, {
          created_task_id: createdTask.id,
        });
      }
    }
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
    setConfirmDeleteOpen(false);
    setDeletingData(false);
    setStep('intro');
  };

  const targetAge = (profile?.base_age || baseAge) + horizonYears;
  const userTurnCount = turns.filter(t => t.role === 'user').length;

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
                alt={`${firstName} hoy en ${presentYear}`}
                className="fs-mirror-img"
              />
              <img
                src={agedPreviewUrl!}
                alt={`${firstName} proyectado a ${futureYear} (${targetAge} años)`}
                className="fs-mirror-img fs-mirror-img--future"
              />
              <div className="fs-mirror-divider" aria-hidden="true" />
              <div className="fs-mirror-tags">
                <span className="fs-mirror-tag">
                  Hoy · {profile?.base_age || baseAge} años
                </span>
                <span className="fs-mirror-tag fs-mirror-tag--future">
                  {futureYear} · {targetAge} años
                </span>
              </div>
            </>
          ) : (
            <div className="fs-silhouette-stage">
              <div className="fs-silhouette-orb" aria-hidden="true">
                {firstName.slice(0, 1).toUpperCase()}
              </div>
              <strong>
                {firstName} · {futureYear} ({targetAge} años)
              </strong>
              <span style={{ fontSize: '12px', opacity: 0.8 }}>
                Modo íntimo de presencia interior
              </span>
            </div>
          )}
        </div>

        {hasBothPhotos && (
          <div className="fs-slider-control">
            <div className="fs-slider-labels">
              <label htmlFor={mirrorSliderId}>Espejo temporal: Hoy ↔ {futureYear}</label>
              <span>{revealPct}% futuro</span>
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
              aria-valuetext={`${revealPct}% revelado hacia tu versión de ${futureYear} a los ${targetAge} años`}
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
                  ? `Envejeciendo retrato hacia ${futureYear} (${targetAge} años)...`
                  : !usedAiPortrait
                    ? 'Vista preliminar · Tocá Regenerar para aplicar IA:'
                    : 'Intensidad del envejecimiento y horizonte:'}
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

            {access.canGeneratePortrait && (
              <button
                type="button"
                id="btn-fs-regenerate-portrait"
                className="fs-secondary-btn"
                style={{ minHeight: '38px', fontSize: '12.5px' }}
                disabled={regeneratingPortrait}
                onClick={() => void handleRegeneratePortrait(subtlety, horizonYears)}
              >
                <Icon name="sparkle-star" size={15} />
                <span>
                  {regeneratingPortrait
                    ? 'Generando retrato envejecido...'
                    : `Regenerar retrato (+${horizonYears} años · ${
                        SUBTLETY_OPTIONS.find(o => o.id === subtlety)?.label || 'Notorio'
                      })`}
                </span>
              </button>
            )}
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
                  aria-label="Volver al resumen de Tu Yo +10"
                >
                  <Icon name="arrow-left" size={18} />
                </button>
              )}

            <div className="fs-topbar__title-wrap">
              <span className="fs-topbar__eyebrow">Ritual Stanford · Continuidad Temporal</span>
              <h1 id={dialogTitleId} className="fs-topbar__h1">
                Tu Yo de {futureYear} (+{horizonYears} años)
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
                  } else if (step === 'closure' && closureBundle) {
                    speakFutureSelfSpanish(closureBundle.letterBody);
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

        {/* Hidden Camera / Gallery Input */}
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

        {/* Body */}
        <div className={`fs-body ${step === 'dialogue' ? 'fs-body--dialogue' : ''}`}>
          {step === 'loading' && (
            <div className="fs-generating-box">
              <div className="fs-generating-orb" aria-hidden="true" />
              <p className="fs-lead">Abriendo tu espacio de perspectiva a 10 años...</p>
            </div>
          )}

          {/* ================================================================
              1. INTRO (First-time experience + Biometric Privacy Consent)
              ================================================================ */}
          {step === 'intro' && (
            <div className="fs-container-narrow">
              <div className="fs-hero-card">
                <div className="fs-badge-row">
                  <span className="fs-badge fs-badge--lime">1 encuentro incluido</span>
                  <span className="fs-badge fs-badge--lavender">Inspirado en Stanford VHIL</span>
                </div>

                <h2 className="fs-serif-display">
                  Dejá de ver a tu futuro<br />
                  <strong>como si fuera un extraño.</strong>
                </h2>

                <p className="fs-lead">
                  Investigaciones de neurociencia en la Universidad de Stanford demostraron que, al
                  imaginar nuestro futuro, el cerebro suele desconectarse emocionalmente. Mirar a
                  los ojos a tu versión de <strong>{futureYear}</strong> y conversar anclado en tus
                  objetivos reales transforma cómo decidís hoy.
                </p>

                <div className="fs-steps-grid">
                  <div className="fs-step-tile">
                    <span className="fs-step-tile__num">1</span>
                    <strong>El Espejo +10</strong>
                    <span>Retrato sereno y fiel a tus rasgos en {futureYear}.</span>
                  </div>
                  <div className="fs-step-tile">
                    <span className="fs-step-tile__num">2</span>
                    <strong>Diálogo Real</strong>
                    <span>Conectado a tus objetivos, hábitos y Mi Diario.</span>
                  </div>
                  <div className="fs-step-tile">
                    <span className="fs-step-tile__num">3</span>
                    <strong>Carta y Pacto</strong>
                    <span>Guardá su carta y sellá 1 acción concreta en Hoy.</span>
                  </div>
                </div>

                <label className="fs-consent-box">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={e => setConsentChecked(e.target.checked)}
                  />
                  <span>
                    Acepto usar mi imagen únicamente para generar mi retrato privado +10 años en mi
                    cuenta de Conquo. Nunca es público y puedo eliminarlo en 1 clic cuando quiera.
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
                    <span>Tomar o subir una foto de frente</span>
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
                      <span>Usar mi foto de perfil actual</span>
                    </button>
                  )}

                  <button
                    type="button"
                    id="btn-fs-silhouette-mode"
                    className="fs-ghost-btn"
                    onClick={handleStartSilhouetteMode}
                  >
                    Prefiero continuar sin foto (modo silueta interior)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              2. SETUP (Context Bridge: Age + Subtlety + 2 Reflective Seeds)
              ================================================================ */}
          {step === 'setup' && (
            <div className="fs-container-narrow">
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
                      {visualMode === 'photo' ? 'Tu foto base lista' : 'Modo silueta editorial'}
                    </strong>
                    <span className="fs-field-sub">
                      {visualMode === 'photo'
                        ? 'Luz natural · Preservación de identidad activa'
                        : 'Encuentro centrado en voz y reflexión escrita'}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="fs-secondary-btn"
                    style={{ width: 'auto', minHeight: '36px', padding: '6px 12px', fontSize: '12px' }}
                    onClick={() => {
                      setConsentChecked(true);
                      fileInputRef.current?.click();
                    }}
                  >
                    {visualMode === 'photo' ? 'Cambiar foto' : 'Usar foto'}
                  </button>
                </div>

                <div className="fs-age-row">
                  <div>
                    <span className="fs-field-label">¿Qué edad tenés hoy?</span>
                    <span className="fs-field-sub" style={{ display: 'block' }}>
                      En {futureYear} nos encontraremos a tus <strong>{baseAge + horizonYears} años</strong>
                    </span>
                  </div>

                  <div className="fs-age-stepper">
                    <button
                      type="button"
                      onClick={() => setBaseAge(a => Math.max(16, a - 1))}
                      aria-label="Restar un año"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={16}
                      max={95}
                      aria-label="Tu edad actual"
                      value={baseAge}
                      onChange={e => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) setBaseAge(Math.max(16, Math.min(95, n)));
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setBaseAge(a => Math.min(95, a + 1))}
                      aria-label="Sumar un año"
                    >
                      +
                    </button>
                  </div>
                </div>

                {visualMode === 'photo' && (
                  <div style={{ marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <span className="fs-field-label">Horizonte temporal</span>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        {HORIZON_OPTIONS.map(h => (
                          <button
                            key={h.years}
                            type="button"
                            className={`fs-lens-pill ${
                              horizonYears === h.years ? 'fs-lens-pill--active' : ''
                            }`}
                            onClick={() => setHorizonYears(h.years)}
                          >
                            {h.label} ({presentYear + h.years})
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="fs-field-label" style={{ display: 'block', marginBottom: '6px' }}>
                        Intensidad del envejecimiento facial
                      </span>
                      <div className="fs-subtlety-pills">
                        {SUBTLETY_OPTIONS.map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`fs-subtlety-pill ${
                              subtlety === opt.id ? 'fs-subtlety-pill--active' : ''
                            }`}
                            onClick={() => setSubtlety(opt.id)}
                          >
                            <strong>{opt.label}</strong>
                            <span>{opt.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="fs-field-card">
                <label htmlFor="fs-seed-value" className="fs-field-label">
                  1. Si mirás a 10 años, ¿qué es lo único que NO querés haber negociado en el camino?
                </label>
                <div className="fs-textarea-wrap">
                  <textarea
                    id="fs-seed-value"
                    rows={2}
                    className="fs-textarea"
                    placeholder="Ej: Mi salud para disfrutar la montaña, cenar tranquilo en familia..."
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

              <div className="fs-field-card">
                <label htmlFor="fs-seed-drift" className="fs-field-label">
                  2. Si siguieras en piloto automático, ¿qué postergación de hoy te pesaría más en {futureYear}?
                </label>
                <div className="fs-textarea-wrap">
                  <textarea
                    id="fs-seed-drift"
                    rows={2}
                    className="fs-textarea"
                    placeholder="Ej: Dejar mi entrenamiento cada vez que tengo una semana cargada..."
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
                <span>
                  {visualMode === 'photo'
                    ? `Revelar mi Yo de ${futureYear} y comenzar`
                    : `Abrir encuentro con mi Yo de ${futureYear}`}
                </span>
              </button>
            </div>
          )}

          {/* ================================================================
              3. GENERATING (Poetic Loading Transition)
              ================================================================ */}
          {step === 'generating' && (
            <div className="fs-generating-box" role="status" aria-live="polite">
              <div className="fs-generating-orb" aria-hidden="true" />
              <h2 className="fs-serif-display" style={{ fontSize: '21px' }}>
                Viajando de {presentYear} a <strong>{futureYear}</strong>...
              </h2>
              <p className="fs-lead">{generatingStatus}</p>
            </div>
          )}

          {/* ================================================================
              4. MIRROR REVEAL (Slow Temporal Slider + Synthetic Memories)
              ================================================================ */}
          {step === 'mirror' && (
            <div className="fs-split-layout">
              {renderMirrorCard(true)}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="fs-backstory-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lavender">
                      Memorias puente · {presentYear} → {futureYear}
                    </span>
                  </div>
                  <p className="fs-backstory-quote">{syntheticBackstory}</p>
                  <span className="fs-field-sub">
                    Proyección reflexiva basada en tus objetivos reales en Conquo (no determinista).
                  </span>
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
                  <span>Escuchar qué tiene para decirme hoy</span>
                  <Icon name="arrow-right" size={18} color="#D1FF74" />
                </button>
              </div>
            </div>
          )}

          {/* ================================================================
              5. HUB (Returning User: Mirror + Modes + Past Letters + Privacy)
              ================================================================ */}
          {step === 'hub' && profile && (
            <div className="fs-split-layout">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {renderMirrorCard(true)}

                <button
                  type="button"
                  className="fs-secondary-btn"
                  onClick={() => {
                    if (!access.canGeneratePortrait && !access.isPro) {
                      setShowProGateBanner(true);
                      return;
                    }
                    setStep('setup');
                  }}
                >
                  <Icon name="camera" size={16} />
                  <span>Actualizar foto o contexto semilla</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="fs-backstory-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lime">{access.statusBadge}</span>
                    {access.daysSinceLastEncounter !== null && (
                      <span className="fs-badge fs-badge--neutral">
                        {access.daysSinceLastEncounter === 0
                          ? 'Último encuentro hoy'
                          : `Hace ${access.daysSinceLastEncounter} día${
                              access.daysSinceLastEncounter === 1 ? '' : 's'
                            }`}
                      </span>
                    )}
                  </div>
                  <p className="fs-backstory-quote">{profile.synthetic_backstory}</p>
                </div>

                {showProGateBanner && !access.isPro && (
                  <div className="fs-pro-card">
                    <span className="fs-badge fs-badge--lime" style={{ alignSelf: 'flex-start' }}>
                      CONQUO PRO
                    </span>
                    <h3>Desbloqueá tus Reencuentros Mensuales con {futureYear}</h3>
                    <p>
                      Ya viviste tu primer encuentro incluido. Con <strong>Conquo Pro</strong>{' '}
                      desbloqueás cápsulas de reencuentro cada mes comparando tu avance real, el
                      modo contraste contra el piloto automático y actualizaciones de retrato (desde{' '}
                      {SUBSCRIPTION_PLANS.annual.monthlyEquivalentFormatted} en el plan Anual).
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
                    onClick={() =>
                      void handleStartEncounterFromHub(
                        profile.encounters_completed_count > 0 ? 'reencuentro_mensual' : 'encuentro'
                      )
                    }
                  >
                    <div className="fs-mode-card__info">
                      <strong>
                        {profile.encounters_completed_count > 0
                          ? 'Cápsula de Reencuentro con 2036'
                          : 'Iniciar mi primer diálogo con 2036'}
                      </strong>
                      <span>
                        Conversá sobre tu semana real, tus objetivos activos y recibí una nueva carta.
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
                      <strong>Contraste: Piloto Automático vs. Tu Sistema</strong>
                      <span>
                        Explorá con calma cómo cambian estos 10 años según lo que hoy decidas sostener.
                      </span>
                    </div>
                    <Icon name="sparkle-star" size={18} color="#6E3BD0" />
                  </button>
                </div>

                {sessions.length > 0 && (
                  <div className="fs-history-list">
                    <span className="fs-field-label">Tus cartas y encuentros guardados</span>
                    {sessions.map(sess => {
                      const isExpanded = expandedSessionId === sess.id;
                      return (
                        <div key={sess.id} className="fs-history-item">
                          <div className="fs-history-item__top">
                            <strong>
                              {sess.letter_title || `Encuentro #${sess.session_number}`}
                            </strong>
                            <span>{formatSpanishLongDate(sess.created_at)}</span>
                          </div>
                          {sess.key_insight && <p>«{sess.key_insight}»</p>}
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
                                {isExpanded ? 'Ocultar carta' : 'Leer carta completa'}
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
                                Ver en Mi Diario →
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!confirmDeleteOpen ? (
                  <button
                    type="button"
                    className="fs-ghost-btn fs-ghost-btn--danger"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    Privacidad: Eliminar mi retrato y datos de Yo Futuro
                  </button>
                ) : (
                  <div className="fs-field-card" style={{ border: '1px solid #FFD2CF' }}>
                    <strong style={{ fontSize: '13.5px', color: '#B42318' }}>
                      ¿Eliminar permanentemente tu retrato y encuentros de Yo Futuro?
                    </strong>
                    <span className="fs-field-sub">
                      Se borrarán al instante tus imágenes del almacenamiento privado y tu historial
                      de este ritual (las notas que ya guardaste en Mi Diario se conservan).
                    </span>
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
                        {deletingData ? 'Eliminando...' : 'Sí, eliminar todo'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              6. IMMERSIVE DIALOGUE (First-Person Conversation with 2036 Self)
              ================================================================ */}
          {step === 'dialogue' && (
            <div className="fs-split-layout fs-split-layout--dialogue">
              {/* Presence Portrait Panel */}
              <div className="fs-dialogue-presence">
                <div className="fs-presence-avatar-ring">
                  {agedPreviewUrl ? (
                    <img
                      src={agedPreviewUrl}
                      alt={`${firstName} en ${futureYear}`}
                    />
                  ) : (
                    <div className="fs-presence-avatar-fallback">
                      {firstName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="fs-presence-meta">
                  <strong>
                    Vos en {futureYear} · {targetAge} años
                  </strong>
                  <span>
                    {userTurnCount === 0
                      ? 'Te está escuchando en primera persona'
                      : `Intercambio ${userTurnCount} · Hablá o escribí con honestidad`}
                  </span>
                </div>
                {visualMode === 'photo' && agedPreviewUrl && (
                  <button
                    type="button"
                    className="fs-secondary-btn"
                    style={{ minHeight: '36px', padding: '6px 12px', fontSize: '12px', width: 'auto' }}
                    onClick={() => setStep('mirror')}
                    aria-label="Comparar espejo Hoy y 2036"
                  >
                    <Icon name="eye" size={15} />
                    <span>Espejo Hoy ↔ {futureYear}</span>
                  </button>
                )}
                {syntheticBackstory && (
                  <p className="fs-presence-backstory">{syntheticBackstory}</p>
                )}
              </div>

              {/* Conversation Column */}
              <div className="fs-dialogue-column">
                <div className="fs-lens-strip" role="tablist" aria-label="Enfoque de la charla">
                  {(
                    [
                      { id: 'encuentro', label: 'Perspectiva +10 años' },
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
                      onClick={() => setModeFocus(lens.id)}
                    >
                      {lens.label}
                    </button>
                  ))}
                </div>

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
                          ? `${firstName} en ${futureYear} (${targetAge} años)`
                          : `Vos hoy (${presentYear})`}
                      </span>
                      <div className="fs-msg__bubble">{t.content}</div>
                    </div>
                  ))}

                  {sendingTurn && (
                    <div className="fs-msg fs-msg--future">
                      <span className="fs-msg__sender">
                        {firstName} en {futureYear} está reflexionando...
                      </span>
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
                      dictatingField === 'chat' ? 'Detener micrófono' : 'Hablarle por voz'
                    }
                  >
                    <Icon name="mic" size={17} />
                  </button>

                  <label htmlFor="fs-dialogue-input" className="sr-only">
                    Decile algo a tu versión de {futureYear}
                  </label>
                  <input
                    id="fs-dialogue-input"
                    type="text"
                    placeholder={
                      dictatingField === 'chat'
                        ? 'Escuchándote...'
                        : `Hablale a tu yo de ${futureYear}...`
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

                {userTurnCount >= 1 && (
                  <div className="fs-closure-bar">
                    <button
                      type="button"
                      id="btn-fs-finish-closure"
                      className={
                        readyForClosure || userTurnCount >= 3
                          ? 'fs-primary-btn fs-primary-btn--lime'
                          : 'fs-ghost-btn'
                      }
                      disabled={synthesizingClosure || sendingTurn}
                      onClick={() => void handleFinishAndSynthesizeClosure()}
                    >
                      {synthesizingClosure
                        ? `Escribiendo tu Carta desde ${futureYear}...`
                        : `Cerrar encuentro y recibir mi Carta de ${futureYear} + Pacto de Hoy ✨`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================
              7. CLOSURE (Keepsake Letter in Mi Diario + Actionable Pact in Hoy)
              ================================================================ */}
          {step === 'closure' && closureBundle && (
            <div className="fs-split-layout">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {renderMirrorCard(false)}

                <div className="fs-insight-banner">
                  <strong>Claridad puente (+60 XP ganados):</strong> {closureBundle.keyInsight}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {/* Carta desde 2036 */}
                <article className="fs-letter-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lavender">
                      CARTA DESDE {futureYear} · {targetAge} AÑOS
                    </span>
                    {canSpeakTts && (
                      <button
                        type="button"
                        className="fs-voice-pill"
                        onClick={() => speakFutureSelfSpanish(closureBundle.letterBody)}
                      >
                        <Icon name="headphones" size={14} />
                        <span>Escuchar carta</span>
                      </button>
                    )}
                  </div>

                  <h2 className="fs-letter-title">{closureBundle.letterTitle}</h2>
                  <div className="fs-letter-body">{closureBundle.letterBody}</div>

                  {!savedDiaryNoteId ? (
                    <button
                      type="button"
                      id="btn-fs-save-letter-diary"
                      className="fs-primary-btn"
                      disabled={savingLetter}
                      onClick={() => void handleSaveLetterToDiary()}
                    >
                      <Icon name="star-solid" size={16} color="#D1FF74" />
                      <span>
                        {savingLetter
                          ? 'Guardando en Mi Diario...'
                          : 'Guardar Carta como Favorita en Mi Diario'}
                      </span>
                    </button>
                  ) : (
                    <div className="fs-saved-pill">
                      <span>✓ Carta guardada en tus Favoritos de Mi Diario</span>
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

                {/* El Pacto de Hoy */}
                <section className="fs-pact-card">
                  <div className="fs-badge-row">
                    <span className="fs-badge fs-badge--lime">EL PACTO DE HOY</span>
                  </div>
                  <strong style={{ fontSize: '15px', color: '#1A1A1A' }}>
                    Convertí la emoción en una decisión real hoy
                  </strong>
                  <span className="fs-field-sub">
                    En Stanford, el cambio duradero ocurría cuando la persona tomaba una decisión
                    concreta inmediatamente después de verse.
                  </span>

                  <label htmlFor="fs-pact-title-input" className="fs-field-label">
                    Acción concreta para hoy ({todayDateStr})
                  </label>
                  <input
                    id="fs-pact-title-input"
                    type="text"
                    className="fs-pact-input"
                    value={pactTitleInput}
                    disabled={Boolean(savedTaskId)}
                    onChange={e => setPactTitleInput(e.target.value)}
                  />

                  {activeObjectives.length > 0 && (
                    <>
                      <label htmlFor="fs-pact-obj-select" className="fs-field-label">
                        Vincular a uno de tus objetivos activos (opcional)
                      </label>
                      <select
                        id="fs-pact-obj-select"
                        className="fs-pact-select"
                        value={pactObjectiveId}
                        disabled={Boolean(savedTaskId)}
                        onChange={e => setPactObjectiveId(e.target.value)}
                      >
                        <option value="">Acción personal libre</option>
                        {activeObjectives.map(obj => (
                          <option key={obj.id} value={obj.id}>
                            {resolveObjectiveDisplayTitle(obj)} ({getAreaLabel(obj.area, customCategories)})
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  {!savedTaskId ? (
                    <button
                      type="button"
                      id="btn-fs-commit-pact"
                      className="fs-primary-btn fs-primary-btn--lime"
                      disabled={savingPact || !pactTitleInput.trim()}
                      onClick={() => void handleCommitPactInHoy()}
                    >
                      <Icon name="check-circle" size={18} />
                      <span>
                        {savingPact ? 'Agendando en Hoy...' : 'Sellar Pacto y sumar a mi agenda de Hoy'}
                      </span>
                    </button>
                  ) : (
                    <div className="fs-saved-pill">
                      <span>✓ Pacto sumado a tu agenda de Hoy</span>
                      {onNavigateInicio && (
                        <button
                          type="button"
                          onClick={() => {
                            requestCloseModal();
                            onNavigateInicio();
                          }}
                        >
                          Ver en Hoy
                        </button>
                      )}
                    </div>
                  )}
                </section>

                <button
                  type="button"
                  className="fs-secondary-btn"
                  onClick={() => setStep('hub')}
                >
                  Ir al resumen de Tu Yo +10
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
