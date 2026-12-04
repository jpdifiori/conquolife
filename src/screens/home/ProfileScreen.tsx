import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '../../components/Icon';
import { InstallAppCta } from '../../components/InstallAppBanner';
import { identifyClientDevice } from '../../lib/pwa-install';
import { Modal } from '../../components/Modal';
import { ConquiTab } from './tabs/ConquiTab';
import { animateElementClose } from '../../lib/motion';
import { uploadCompressedAvatar } from '../../lib/media';
import {
  changeConquoUserPassword,
  isRememberEmailEnabled,
  saveRememberedEmail,
  updateConquoAvatar,
  updateConquoUserProfile,
  validatePassword,
} from '../../services/auth';
import {
  calculateAgeFromBirthDate,
  formatCompactSlashDate,
  formatSlashDate,
  getLocalDateStr,
  getMonthCalendarGrid,
  parseLocalDate,
  shiftDateByDays,
  SUBSCRIPTION_BENEFITS,
  SUBSCRIPTION_PLANS,
  type Challenge,
  type ConquoUser,
  type SubscriptionPlanId,
  type UserGamification,
  type UserPermissionsConfig,
  type UserPreferences,
} from '../../types/conquo';

type ProfileSheetId =
  | null
  | 'email'
  | 'about'
  | 'settings'
  | 'help'
  | 'faqs'
  | 'support'
  | 'subscription'
  | 'password'
  | 'permissions'
  | 'pause'
  | 'privacy'
  | 'terms';

interface ProfileFeedbackModal {
  title: string;
  message: React.ReactNode;
  icon: string;
  accentColor: string;
}

interface ProfileScreenProps {
  user?: ConquoUser | null;
  userId?: string;
  authId?: string;
  firstName: string;
  lastName?: string;
  email?: string;
  avatarUrl?: string | null;
  preferences?: UserPreferences;
  challenges?: Challenge[];
  gamification?: UserGamification;
  initialSheet?: ProfileSheetId;
  onClose: () => void;
  onUpdateAvatar?: (url: string) => void;
  onUserUpdated?: (user: ConquoUser) => void;
  onExportCalendar?: () => void;
  onPushToast?: (message: string) => void;
  onLogout?: () => void;
}

const GENDER_OPTIONS = ['Femenino', 'Masculino', 'Binario', 'Otro'] as const;

const CONQUI_TONE_OPTIONS: NonNullable<UserPreferences['conqui_tone']>[] = [
  'Adecuado',
  'Empático',
  'Directo',
  'Motivador',
];

const LANGUAGE_OPTIONS: NonNullable<UserPreferences['native_language']>[] = [
  'Español',
  'English',
  'Português',
];

const LOCATION_PERM_OPTIONS: NonNullable<UserPermissionsConfig['location']>[] = [
  'No permitir',
  'Al usar la app',
  'Siempre',
];

const PHOTOS_PERM_OPTIONS: NonNullable<UserPermissionsConfig['photos_media']>[] = [
  'No permitir',
  'Fotos seleccionadas',
  'Permitir todo',
];

const HEALTH_PERM_OPTIONS: NonNullable<UserPermissionsConfig['health_activity']>[] = [
  'No permitir',
  'Permitir lectura',
];

const PAUSE_DURATION_OPTIONS = [
  { label: '1 semana', days: 7 },
  { label: '2 semanas', days: 14 },
  { label: '1 mes', days: 30 },
  { label: 'Hasta que yo decida', days: null },
] as const;

const PAUSE_REASON_OPTIONS = [
  'Falta de tiempo en este momento',
  'Vacaciones o viaje',
  'Necesito descansar y recargar energía',
  'Ya cumplí mis metas por ahora',
  'Otro motivo',
] as const;

const MONTHS_TITLE_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const FAQ_CATEGORIES: { id: string; title: string; items: { q: string; a: string }[] }[] = [
  {
    id: 'onboarding',
    title: 'Onboarding y Cuenta (Primeros Pasos)',
    items: [
      {
        q: '¿Cómo edito mis datos personales o mi foto de perfil?',
        a: 'Desde Mi Perfil tocá el ícono de cámara sobre tu avatar para subir una nueva foto o entrá en "Sobre ti" para actualizar nombre, apellido, género, cumpleaños y ubicación.',
      },
      {
        q: '¿Puedo ingresar tanto con Gmail como con email y contraseña?',
        a: 'Sí. Podés crear o iniciar sesión con tu cuenta de Google o configurar una contraseña desde "Contraseña" para ingresar con cualquiera de los dos métodos.',
      },
    ],
  },
  {
    id: 'saas',
    title: 'Suscripciones, Pagos y Cancelaciones (SaaS / Premium)',
    items: [
      {
        q: '¿Qué diferencia hay entre el plan Mensual y el Anual?',
        a: `Ambos planes desbloquean objetivos, desafíos y tareas puntuales ilimitadas, Conqui IA 24/7 y analíticas completas. El plan Anual (${SUBSCRIPTION_PLANS.annual.currencyCode} ${SUBSCRIPTION_PLANS.annual.priceFormatted}/año) incluye un ahorro del ${SUBSCRIPTION_PLANS.annual.savingsPct} % frente al pago mensual (${SUBSCRIPTION_PLANS.monthly.currencyCode} ${SUBSCRIPTION_PLANS.monthly.priceFormatted}/mes).`,
      },
      {
        q: '¿Qué pasa con mi suscripción si pauso mi cuenta?',
        a: 'Mientras tu cuenta está en pausa congelamos tu progreso, tu racha y tu plan activo para que retomes exactamente desde donde dejaste.',
      },
    ],
  },
  {
    id: 'app',
    title: 'Funcionalidades y Uso de la App',
    items: [
      {
        q: '¿Cómo funcionan los Objetivos, Desafíos y Actividades?',
        a: 'Definís un objetivo en Bienestar, Relaciones o Finanzas junto a Conqui IA, que lo transforma en un desafío semanal con actividades concretas que marcás día a día.',
      },
      {
        q: '¿Puedo pausar o editar un desafío sin perder lo logrado?',
        a: 'Sí. En "Mis Desafíos" podés editar título, motivación, área y duración o pausar el desafío por un período específico sin afectar tu historial.',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacidad y Seguridad',
    items: [
      {
        q: '¿Quién puede leer las notas de Mi Diario y mis charlas con Conqui?',
        a: 'Nadie más que vos. Tus notas y conversaciones se almacenan protegidas con políticas de seguridad por usuario (RLS) y cifrado en tránsito y en reposo.',
      },
    ],
  },
  {
    id: 'support',
    title: 'Soporte Técnico y Errores',
    items: [
      {
        q: '¿Cómo reporto un inconveniente o envío una captura?',
        a: 'Volvé atrás a "Ayuda y comentarios" y tocá "Soporte" para enviarnos tu consulta adjuntando una captura de pantalla.',
      },
    ],
  },
];

function SectionBrushBadge({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <div className="profile-screen__section-badge-container">
      <div
        className={`profile-screen__section-badge ${
          compact ? 'profile-screen__section-badge--compact' : ''
        }`}
      >
        <svg viewBox="0 0 240 42" fill="none" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M8 10C48 4 192 4 232 9C238 12 236 26 230 34C224 39 184 38 120 38C56 38 18 39 11 33C4 26 2 13 8 10Z"
            fill="#D1FF74"
          />
        </svg>
        <span>{label}</span>
      </div>
    </div>
  );
}

function ConquoSwitch({
  id,
  name,
  checked,
  onChange,
}: {
  id: string;
  name: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <input
      id={id}
      name={name}
      type="checkbox"
      role="switch"
      {...({ switch: '' } as Record<string, string>)}
      className="profile-switch-input"
      checked={checked}
      onChange={e => onChange(e.target.checked)}
    />
  );
}

export function ProfileScreen({
  user,
  userId,
  authId,
  firstName,
  lastName = '',
  email = '',
  avatarUrl,
  preferences,
  challenges = [],
  gamification,
  initialSheet = null,
  onClose,
  onUpdateAvatar,
  onUserUpdated,
  onExportCalendar,
  onPushToast,
  onLogout,
}: ProfileScreenProps) {
  const resolvedUserId = user?.id || userId;
  const resolvedAuthId = user?.auth_id || authId;
  const resolvedFirstName = user?.first_name || firstName;
  const resolvedLastName = user?.last_name ?? lastName;
  const resolvedEmail = user?.email || email;
  const resolvedAvatar = user?.avatar_url ?? avatarUrl;
  const resolvedPrefs = user?.preferences || preferences;

  const screenRef = useRef<HTMLDivElement>(null);
  const subsheetRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeSheet, setActiveSheet] = useState<ProfileSheetId>(initialSheet);
  useEffect(() => {
    if (initialSheet) setActiveSheet(initialSheet);
  }, [initialSheet]);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedbackModal, setFeedbackModal] = useState<ProfileFeedbackModal | null>(null);

  // 1. Email Sheet state
  const [rememberEmail, setRememberEmail] = useState<boolean>(() => isRememberEmailEnabled());
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);

  // 2. "Sobre ti" ("Contame sobre vos.") state — Figma Flow 16
  const [editFirstName, setEditFirstName] = useState<string>(resolvedFirstName);
  const [editLastName, setEditLastName] = useState<string>(resolvedLastName);
  const [editGender, setEditGender] = useState<string>(user?.gender || '');
  const [editBirthDate, setEditBirthDate] = useState<string>(user?.birth_date || '');
  const [editCity, setEditCity] = useState<string>(user?.city || '');
  const [editCountry, setEditCountry] = useState<string>(user?.country || '');
  const [aboutExpanded, setAboutExpanded] = useState<null | 'gender' | 'birthday'>(null);
  const [aboutFirstNameErr, setAboutFirstNameErr] = useState<string>('');
  const firstNameInputRef = useRef<HTMLInputElement>(null);

  const initialCalDate = useMemo(
    () => parseLocalDate(user?.birth_date || getLocalDateStr()),
    [user?.birth_date]
  );
  const [calYear, setCalYear] = useState<number>(initialCalDate.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(initialCalDate.getMonth());

  // 3. "Configuración" ("Personalizá tu experiencia.") state — Figma 2198:175828
  const [cfgNotifications, setCfgNotifications] = useState<boolean>(
    resolvedPrefs?.daily_reminders ?? true
  );
  const [cfgWeeklySummary, setCfgWeeklySummary] = useState<boolean>(
    resolvedPrefs?.weekly_summary ?? true
  );
  const [cfgTone, setCfgTone] = useState<NonNullable<UserPreferences['conqui_tone']>>(
    resolvedPrefs?.conqui_tone || 'Adecuado'
  );
  const [cfgSound, setCfgSound] = useState<boolean>(resolvedPrefs?.sound_effects ?? false);
  const [cfgLanguage, setCfgLanguage] = useState<NonNullable<UserPreferences['native_language']>>(
    resolvedPrefs?.native_language || 'Español'
  );
  const [cfgExpanded, setCfgExpanded] = useState<null | 'tone' | 'language'>(null);

  // 4. "FAQs" state — Figma 2198:176053
  const [openFaqCategory, setOpenFaqCategory] = useState<string | null>('onboarding');

  // 5. "Suscripción" ("Elegí un plan.") state — Figma 2198:175919
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'annual'>(
    user?.subscription_plan === 'monthly' ? 'monthly' : 'annual'
  );

  // 6. "Contraseña" ("Cambiá tu contraseña.") state — Figma 2198:175925
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [repeatPassword, setRepeatPassword] = useState<string>('');
  const [showCurrentPw, setShowCurrentPw] = useState<boolean>(false);
  const [showNewPw, setShowNewPw] = useState<boolean>(false);
  const [showRepeatPw, setShowRepeatPw] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string>('');
  const newPwInputRef = useRef<HTMLInputElement>(null);
  const repeatPwInputRef = useRef<HTMLInputElement>(null);

  // 7. "Permisos" ("Seleccioná tus permisos.") state — Figma 2198:175846
  const [permLocation, setPermLocation] = useState<NonNullable<UserPermissionsConfig['location']>>(
    resolvedPrefs?.permissions?.location || 'No permitir'
  );
  const [permCamera, setPermCamera] = useState<boolean>(
    resolvedPrefs?.permissions?.camera ?? false
  );
  const [permPhotos, setPermPhotos] = useState<NonNullable<UserPermissionsConfig['photos_media']>>(
    resolvedPrefs?.permissions?.photos_media || 'No permitir'
  );
  const [permMic, setPermMic] = useState<boolean>(resolvedPrefs?.permissions?.microphone ?? false);
  const [permContacts, setPermContacts] = useState<boolean>(
    resolvedPrefs?.permissions?.contacts ?? false
  );
  const [permBluetooth, setPermBluetooth] = useState<boolean>(
    resolvedPrefs?.permissions?.bluetooth ?? false
  );
  const [permHealth, setPermHealth] = useState<
    NonNullable<UserPermissionsConfig['health_activity']>
  >(resolvedPrefs?.permissions?.health_activity || 'No permitir');
  const [permBiometrics, setPermBiometrics] = useState<boolean>(
    resolvedPrefs?.permissions?.biometrics ?? false
  );
  const [permTracking, setPermTracking] = useState<boolean>(
    resolvedPrefs?.permissions?.app_tracking ?? false
  );
  const [permExpanded, setPermExpanded] = useState<null | 'location' | 'photos' | 'health'>(null);

  // 8. "Pausar cuenta" ("Tomate un respiro.") state — Figma 2198:175913
  const [pauseDuration, setPauseDuration] = useState<string>(user?.pause_duration || '');
  const [pauseReason, setPauseReason] = useState<string>(user?.pause_reason || '');
  const [pauseExpanded, setPauseExpanded] = useState<null | 'duration' | 'reason'>(null);
  const [pauseError, setPauseError] = useState<string>('');

  const closeScreen = useCallback(() => {
    void animateElementClose(screenRef.current, onClose);
  }, [onClose]);

  const closeSheet = useCallback(() => {
    void animateElementClose(subsheetRef.current, () => {
      setActiveSheet(null);
      setAboutExpanded(null);
      setCfgExpanded(null);
      setPermExpanded(null);
      setPauseExpanded(null);
      setPasswordError('');
      setPauseError('');
      setAboutFirstNameErr('');
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || feedbackModal || e.defaultPrevented) return;
      if (activeSheet && activeSheet !== 'support') {
        e.preventDefault();
        closeSheet();
      } else if (!activeSheet) {
        e.preventDefault();
        closeScreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, feedbackModal, closeSheet, closeScreen]);

  const handlePhotoFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const uploadedUrl = await uploadCompressedAvatar(resolvedAuthId, file);
      onUpdateAvatar?.(uploadedUrl);
      if (resolvedUserId) {
        await updateConquoAvatar(resolvedUserId, uploadedUrl);
      }
      onPushToast?.('Foto de perfil actualizada.');
    },
    [resolvedAuthId, onUpdateAvatar, resolvedUserId, onPushToast]
  );

  const openAboutSheet = () => {
    setEditFirstName(resolvedFirstName);
    setEditLastName(resolvedLastName);
    setEditGender(user?.gender || '');
    setEditBirthDate(user?.birth_date || '');
    setEditCity(user?.city || '');
    setEditCountry(user?.country || '');
    const anchor = parseLocalDate(user?.birth_date || getLocalDateStr());
    setCalYear(anchor.getFullYear());
    setCalMonth(anchor.getMonth());
    setAboutExpanded(null);
    setAboutFirstNameErr('');
    setActiveSheet('about');
  };

  const openSettingsSheet = () => {
    setCfgNotifications(resolvedPrefs?.daily_reminders ?? true);
    setCfgWeeklySummary(resolvedPrefs?.weekly_summary ?? true);
    setCfgTone(resolvedPrefs?.conqui_tone || 'Adecuado');
    setCfgSound(resolvedPrefs?.sound_effects ?? false);
    setCfgLanguage(resolvedPrefs?.native_language || 'Español');
    setCfgExpanded(null);
    setActiveSheet('settings');
  };

  const openPermissionsSheet = () => {
    const p = resolvedPrefs?.permissions;
    setPermLocation(p?.location || 'No permitir');
    setPermCamera(p?.camera ?? false);
    setPermPhotos(p?.photos_media || 'No permitir');
    setPermMic(p?.microphone ?? false);
    setPermContacts(p?.contacts ?? false);
    setPermBluetooth(p?.bluetooth ?? false);
    setPermHealth(p?.health_activity || 'No permitir');
    setPermBiometrics(p?.biometrics ?? false);
    setPermTracking(p?.app_tracking ?? false);
    setPermExpanded(null);
    setActiveSheet('permissions');
  };

  const openPasswordSheet = () => {
    setCurrentPassword('');
    setNewPassword('');
    setRepeatPassword('');
    setShowCurrentPw(false);
    setShowNewPw(false);
    setShowRepeatPw(false);
    setPasswordError('');
    setActiveSheet('password');
  };

  const openPauseSheet = () => {
    setPauseDuration(user?.pause_duration || '');
    setPauseReason(user?.pause_reason || '');
    setPauseExpanded(null);
    setPauseError('');
    setActiveSheet('pause');
  };

  const computedAge = useMemo(
    () => calculateAgeFromBirthDate(editBirthDate),
    [editBirthDate]
  );

  const monthCells = useMemo(
    () => getMonthCalendarGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const birthYears = useMemo(() => {
    const currentY = new Date().getFullYear();
    const list: number[] = [];
    for (let y = currentY; y >= 1930; y--) {
      list.push(y);
    }
    return list;
  }, []);

  const stepBirthMonth = (delta: -1 | 1) => {
    const next = new Date(calYear, calMonth + delta, 1, 12, 0, 0);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const aboutDirty =
    editFirstName.trim() !== resolvedFirstName.trim() ||
    editLastName.trim() !== resolvedLastName.trim() ||
    editGender !== (user?.gender || '') ||
    editBirthDate !== (user?.birth_date || '') ||
    editCity.trim() !== (user?.city || '') ||
    editCountry.trim() !== (user?.country || '');

  const settingsDirty =
    cfgNotifications !== (resolvedPrefs?.daily_reminders ?? true) ||
    cfgWeeklySummary !== (resolvedPrefs?.weekly_summary ?? true) ||
    cfgTone !== (resolvedPrefs?.conqui_tone || 'Adecuado') ||
    cfgSound !== (resolvedPrefs?.sound_effects ?? false) ||
    cfgLanguage !== (resolvedPrefs?.native_language || 'Español');

  const permsDirty =
    permLocation !== (resolvedPrefs?.permissions?.location || 'No permitir') ||
    permCamera !== (resolvedPrefs?.permissions?.camera ?? false) ||
    permPhotos !== (resolvedPrefs?.permissions?.photos_media || 'No permitir') ||
    permMic !== (resolvedPrefs?.permissions?.microphone ?? false) ||
    permContacts !== (resolvedPrefs?.permissions?.contacts ?? false) ||
    permBluetooth !== (resolvedPrefs?.permissions?.bluetooth ?? false) ||
    permHealth !== (resolvedPrefs?.permissions?.health_activity || 'No permitir') ||
    permBiometrics !== (resolvedPrefs?.permissions?.biometrics ?? false) ||
    permTracking !== (resolvedPrefs?.permissions?.app_tracking ?? false);

  const pwReady =
    newPassword.length >= 8 &&
    repeatPassword.length >= 8 &&
    newPassword === repeatPassword &&
    validatePassword(newPassword).isValid;

  const pauseReady = Boolean(pauseDuration && pauseReason);

  const fullName = `${resolvedFirstName} ${resolvedLastName}`.trim();
  const isAccountPaused = user?.account_status === 'paused';

  const handleReactivateAccount = async () => {
    if (!resolvedUserId || saving) return;
    setSaving(true);
    const updated = await updateConquoUserProfile(resolvedUserId, {
      account_status: 'active',
      pause_duration: null,
      pause_reason: null,
      pause_start: null,
      paused_until: null,
    });
    setSaving(false);
    if (updated) {
      onUserUpdated?.(updated);
      setActiveSheet(null);
      setFeedbackModal({
        title: 'Cuenta activa',
        message: (
          <>
            Qué bueno tenerte de vuelta.<br />
            <strong>Tu progreso sigue intacto.</strong>
          </>
        ),
        icon: 'check-circle',
        accentColor: '#08B84F',
      });
    }
  };

  return (
    <div className="profile-screen" id="profile-screen" ref={screenRef}>
      <header className="profile-screen__header">
        <button
          type="button"
          className="profile-screen__back"
          id="btn-profile-back"
          onClick={closeScreen}
          aria-label="Volver"
        >
          <Icon name="arrow-left" size={22} />
        </button>
        <h1 className="profile-screen__title">Mi Perfil</h1>
      </header>

      <div className="profile-screen__body">
        <div className="profile-screen__avatar-container">
          <svg
            className="profile-screen__avatar-blob"
            viewBox="0 0 180 180"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M66 14C96 5 138 16 158 44C178 72 178 114 158 143C138 171 96 180 62 170C28 160 6 130 8 94C10 58 36 28 66 20C63 17 64 15 66 14Z"
              fill="#D2B3FF"
            />
          </svg>

          <div className="profile-screen__avatar">
            {resolvedAvatar ? (
              <img src={resolvedAvatar} alt={fullName} draggable={false} />
            ) : (
              <Icon name="user-outline-lg" size={64} color="#1A1A1A" />
            )}
          </div>

          <button
            type="button"
            className="profile-screen__camera-badge"
            id="btn-profile-camera"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Cambiar foto de perfil"
          >
            <Icon name="camera-plus" size={18} color="#1A1A1A" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoFile}
            hidden
          />
        </div>

        <h2 className="profile-screen__name">{fullName}</h2>

        <InstallAppCta variant="profile" id="btn-install-app-profile" />

        {isAccountPaused && (
          <div className="profile-screen__paused-banner" role="status">
            <span>
              Cuenta en pausa
              {user?.paused_until
                ? ` · hasta ${formatSlashDate(user.paused_until)}`
                : user?.pause_duration
                  ? ` · ${user.pause_duration}`
                  : ''}
            </span>
            <button
              type="button"
              id="btn-reactivate-account-banner"
              onClick={() => void handleReactivateAccount()}
            >
              Reactivar
            </button>
          </div>
        )}

        {/* Card 1: Email */}
        <div className="profile-screen__card">
          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-email"
            onClick={() => {
              setRememberEmail(isRememberEmailEnabled());
              setCopiedEmail(false);
              setActiveSheet('email');
            }}
          >
            <span className="profile-screen__row-label">Email</span>
            <span className="profile-screen__row-value profile-screen__row-value--truncate">
              {resolvedEmail}
            </span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>
        </div>

        {/* Card 2: Sobre ti / Configuración / Ayuda y Comentarios */}
        <div className="profile-screen__card">
          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-about"
            onClick={openAboutSheet}
          >
            <span className="profile-screen__row-label">Sobre ti</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-settings"
            onClick={openSettingsSheet}
          >
            <span className="profile-screen__row-label">Configuración</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-support"
            onClick={() => setActiveSheet('help')}
          >
            <span className="profile-screen__row-label">Ayuda y Comentarios</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>
        </div>

        {/* Section 1: CUENTA Y SUSCRIPCIÓN */}
        <SectionBrushBadge label="CUENTA Y SUSCRIPCIÓN" />

        {/* Card 3: Suscripción / Contraseña / Permisos / Pausar cuenta */}
        <div className="profile-screen__card">
          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-subscription"
            onClick={() => {
              setSelectedPlan(user?.subscription_plan === 'monthly' ? 'monthly' : 'annual');
              setActiveSheet('subscription');
            }}
          >
            <span className="profile-screen__row-label">Suscripción</span>
            {user?.subscription_plan && user.subscription_plan !== 'free' && (
              <span className="profile-screen__row-pill">
                {user.subscription_plan === 'annual'
                  ? `Anual · USD ${SUBSCRIPTION_PLANS.annual.priceFormatted}`
                  : `Mensual · USD ${SUBSCRIPTION_PLANS.monthly.priceFormatted}`}
              </span>
            )}
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-password"
            onClick={openPasswordSheet}
          >
            <span className="profile-screen__row-label">Contraseña</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-permissions"
            onClick={openPermissionsSheet}
          >
            <span className="profile-screen__row-label">Permisos</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-pause"
            onClick={openPauseSheet}
          >
            <span className="profile-screen__row-label">Pausar cuenta</span>
            {isAccountPaused && (
              <span className="profile-screen__row-pill profile-screen__row-pill--paused">
                En pausa
              </span>
            )}
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>
        </div>

        {/* Section 2: APLICACIÓN */}
        <SectionBrushBadge label="APLICACIÓN" compact />

        {/* Card 4: Dispositivo actual / Política de privacidad / Condiciones del servicio */}
        <div className="profile-screen__card">
          <div
            className="profile-screen__row"
            id="profile-device-row"
            style={{ cursor: 'default' }}
          >
            <span className="profile-screen__row-label">Dispositivo actual</span>
            <span className="profile-screen__row-pill">
              {(() => {
                const dev = identifyClientDevice();
                return `${dev.label}${dev.isStandalone ? ' · App' : ''}`;
              })()}
            </span>
          </div>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-privacy"
            onClick={() => setActiveSheet('privacy')}
          >
            <span className="profile-screen__row-label">Política de privacidad</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>

          <div className="profile-screen__divider" />

          <button
            type="button"
            className="profile-screen__row"
            id="btn-profile-terms"
            onClick={() => setActiveSheet('terms')}
          >
            <span className="profile-screen__row-label">Condiciones del servicio</span>
            <Icon name="arrow-right" size={18} className="profile-screen__row-arrow" />
          </button>
        </div>

        {/* Standalone Dark Pill Logout Button (Figma 2198:175797) */}
        <div className="profile-screen__logout-wrap">
          <button
            type="button"
            className="profile-screen__logout-pill"
            id="btn-logout"
            onClick={() => onLogout?.()}
          >
            <span>Cerrar sesión</span>
            <Icon name="logout-circle" size={20} />
          </button>
        </div>
      </div>

      {/* ====================================================================
         1. EMAIL SHEET
         ==================================================================== */}
      {activeSheet === 'email' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet"
            id="profile-email-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 className="profile-sheet__serif-title">
              Tu <strong>email.</strong>
            </h3>

            <div className="profile-inline-stack">
              <div className="profile-field-card">
                <span className="profile-field-card__label">Cuenta verificada</span>
                <span className="profile-field-card__value">{resolvedEmail}</span>
              </div>

              <div className="profile-field-card">
                <label htmlFor="switch-remember-device" className="profile-field-card__label">
                  Recordar email al iniciar sesión
                </label>
                <ConquoSwitch
                  id="switch-remember-device"
                  name="remember_email"
                  checked={rememberEmail}
                  onChange={next => {
                    setRememberEmail(next);
                    saveRememberedEmail(resolvedEmail, next);
                  }}
                />
              </div>
            </div>

            <div className="profile-sheet__actions">
              <button
                type="button"
                className="profile-cta-pill profile-cta-pill--ready"
                id="btn-copy-profile-email"
                onClick={() => {
                  void navigator.clipboard?.writeText(resolvedEmail);
                  setCopiedEmail(true);
                  onPushToast?.('Email copiado al portapapeles.');
                }}
              >
                {copiedEmail ? '✓ Email copiado' : 'Copiar dirección de email'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
         2. SOBRE TI ("Contame sobre vos." — Figma Flow 16 s2..s8)
         ==================================================================== */}
      {activeSheet === 'about' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-about-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-about-heading" className="profile-sheet__serif-title">
              Contame<br />
              <strong>sobre vos.</strong>
            </h3>

            <form
              className="profile-about-form"
              aria-labelledby="profile-about-heading"
              noValidate
              onSubmit={async e => {
                e.preventDefault();
                if (!editFirstName.trim()) {
                  setAboutFirstNameErr('Ingresá tu nombre para guardar tu perfil.');
                  firstNameInputRef.current?.focus();
                  return;
                }
                if (!resolvedUserId || saving) return;
                setSaving(true);
                const updated = await updateConquoUserProfile(resolvedUserId, {
                  first_name: editFirstName.trim(),
                  last_name: editLastName.trim(),
                  gender: editGender || null,
                  birth_date: editBirthDate || null,
                  city: editCity.trim() || null,
                  country: editCountry.trim() || null,
                });
                setSaving(false);
                if (updated) {
                  onUserUpdated?.(updated);
                  setActiveSheet(null);
                  setFeedbackModal({
                    title: 'Perfil guardado',
                    message: (
                      <>
                        Gracias por contarme<br />
                        <strong>sobre vos.</strong>
                      </>
                    ),
                    icon: 'user-outline-lg',
                    accentColor: '#08B84F',
                  });
                }
              }}
            >
              <div className="profile-inline-stack">
                {/* Nombre */}
                <div className="profile-field-card">
                  <label htmlFor="about-first-name" className="profile-field-card__label">
                    Nombre
                  </label>
                  <input
                    ref={firstNameInputRef}
                    id="about-first-name"
                    name="first_name"
                    type="text"
                    required
                    autoComplete="given-name"
                    placeholder="Tu nombre"
                    className="profile-field-card__input"
                    value={editFirstName}
                    aria-invalid={aboutFirstNameErr ? 'true' : 'false'}
                    aria-describedby={aboutFirstNameErr ? 'about-first-name-err' : undefined}
                    onBlur={e => {
                      if (!e.currentTarget.value.trim()) {
                        setAboutFirstNameErr('Ingresá tu nombre para guardar tu perfil.');
                      }
                    }}
                    onChange={e => {
                      setEditFirstName(e.target.value);
                      if (aboutFirstNameErr && e.target.value.trim()) {
                        setAboutFirstNameErr('');
                      }
                    }}
                  />
                </div>
                {aboutFirstNameErr && (
                  <p id="about-first-name-err" className="profile-inline-error" role="alert">
                    {aboutFirstNameErr}
                  </p>
                )}

                {/* Apellido */}
                <div className="profile-field-card">
                  <label htmlFor="about-last-name" className="profile-field-card__label">
                    Apellido
                  </label>
                  <input
                    id="about-last-name"
                    name="last_name"
                    type="text"
                    autoComplete="family-name"
                    placeholder="Tu apellido"
                    className="profile-field-card__input"
                    value={editLastName}
                    onChange={e => setEditLastName(e.target.value)}
                  />
                </div>

                {/* Género (inline expandable card with #CEF57A header border — flow_16_s3.png) */}
                <div
                  className={`profile-expand-card ${
                    aboutExpanded === 'gender' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-about-gender"
                    className="profile-expand-card__trigger"
                    aria-expanded={aboutExpanded === 'gender'}
                    aria-controls="about-gender-panel"
                    onClick={() =>
                      setAboutExpanded(prev => (prev === 'gender' ? null : 'gender'))
                    }
                  >
                    <span className="profile-field-card__label">Género</span>
                    {aboutExpanded !== 'gender' && (
                      <span
                        className={`profile-field-card__value ${
                          !editGender ? 'profile-field-card__value--placeholder' : ''
                        }`}
                      >
                        {editGender || 'Tu género'}
                      </span>
                    )}
                  </button>

                  {aboutExpanded === 'gender' && (
                    <div id="about-gender-panel" className="profile-expand-card__options">
                      {GENDER_OPTIONS.map(option => (
                        <button
                          key={option}
                          type="button"
                          className={`profile-expand-option ${
                            editGender === option ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setEditGender(option);
                            setAboutExpanded(null);
                          }}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cumpleaños (inline Month Calendar — flow_16_s5.png) */}
                <div
                  className={`profile-expand-card ${
                    aboutExpanded === 'birthday' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-about-birthday"
                    className="profile-expand-card__trigger"
                    aria-expanded={aboutExpanded === 'birthday'}
                    aria-controls="about-birthday-panel"
                    onClick={() =>
                      setAboutExpanded(prev => (prev === 'birthday' ? null : 'birthday'))
                    }
                  >
                    <span className="profile-field-card__label">Cumpleaños</span>
                    <span
                      className={`profile-field-card__value ${
                        !editBirthDate ? 'profile-field-card__value--placeholder' : ''
                      }`}
                    >
                      {editBirthDate
                        ? formatCompactSlashDate(editBirthDate)
                        : formatCompactSlashDate(getLocalDateStr())}
                    </span>
                  </button>

                  {aboutExpanded === 'birthday' && (
                    <div id="about-birthday-panel" className="profile-bday-calendar">
                      <div className="profile-bday-calendar__bar">
                        <button
                          type="button"
                          className="profile-bday-calendar__today"
                          onClick={() => {
                            const now = new Date();
                            setCalYear(now.getFullYear());
                            setCalMonth(now.getMonth());
                          }}
                        >
                          Hoy
                        </button>

                        <div className="profile-bday-calendar__nav">
                          <button
                            type="button"
                            className="profile-bday-calendar__arrow"
                            onClick={() => stepBirthMonth(-1)}
                            aria-label="Mes anterior"
                          >
                            <Icon name="arrow-left" size={14} />
                          </button>

                          <div className="profile-bday-calendar__month-year">
                            <select
                              aria-label="Mes de cumpleaños"
                              value={calMonth}
                              onChange={e => setCalMonth(Number(e.target.value))}
                            >
                              {MONTHS_TITLE_ES.map((m, idx) => (
                                <option key={m} value={idx}>
                                  {m}
                                </option>
                              ))}
                            </select>

                            <select
                              id="select-birth-year"
                              aria-label="Año de cumpleaños"
                              value={calYear}
                              onChange={e => setCalYear(Number(e.target.value))}
                            >
                              {birthYears.map(yr => (
                                <option key={yr} value={yr}>
                                  {yr}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            className="profile-bday-calendar__arrow"
                            onClick={() => stepBirthMonth(1)}
                            aria-label="Mes siguiente"
                          >
                            <Icon name="arrow-right" size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="profile-bday-calendar__weekdays">
                        {['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom'].map(wd => (
                          <span key={wd}>{wd}</span>
                        ))}
                      </div>

                      <div className="profile-bday-calendar__grid">
                        {monthCells.map(cell => {
                          const isSelected = editBirthDate === cell.dateStr;
                          return (
                            <button
                              key={cell.dateStr}
                              type="button"
                              data-date={cell.dateStr}
                              className={`profile-bday-day ${
                                !cell.inCurrentMonth ? 'profile-bday-day--outside' : ''
                              } ${isSelected ? 'profile-bday-day--selected' : ''}`}
                              onClick={() => {
                                setEditBirthDate(cell.dateStr);
                                setAboutExpanded(null);
                              }}
                            >
                              {isSelected && (
                                <Icon
                                  name="brush-square"
                                  size={34}
                                  color="#D1FF74"
                                  className="profile-bday-day__brush"
                                />
                              )}
                              <span>{cell.dayNumber}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Edad (auto-computed live from Cumpleaños — flow_16_s6..s7.png) */}
                <div className="profile-field-card">
                  <span className="profile-field-card__label">Edad</span>
                  <span
                    id="about-computed-age"
                    className={`profile-field-card__value ${
                      computedAge === null ? 'profile-field-card__value--placeholder' : ''
                    }`}
                  >
                    {computedAge !== null ? `${computedAge} años` : '—'}
                  </span>
                </div>

                {/* Ciudad */}
                <div className="profile-field-card">
                  <label htmlFor="about-city" className="profile-field-card__label">
                    Ciudad
                  </label>
                  <input
                    id="about-city"
                    name="city"
                    type="text"
                    autoComplete="address-level2"
                    placeholder="Tu ciudad"
                    className="profile-field-card__input"
                    value={editCity}
                    onChange={e => setEditCity(e.target.value)}
                  />
                </div>

                {/* País */}
                <div className="profile-field-card">
                  <label htmlFor="about-country" className="profile-field-card__label">
                    País
                  </label>
                  <input
                    id="about-country"
                    name="country"
                    type="text"
                    autoComplete="country-name"
                    placeholder="Tu país"
                    className="profile-field-card__input"
                    value={editCountry}
                    onChange={e => setEditCountry(e.target.value)}
                  />
                </div>
              </div>

              <div className="profile-sheet__actions">
                <button
                  type="submit"
                  id="btn-save-about"
                  disabled={saving}
                  className={`profile-cta-pill ${
                    aboutDirty ? 'profile-cta-pill--ready' : ''
                  }`}
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
         3. CONFIGURACIÓN ("Personalizá tu experiencia." — Figma 2198:175828)
         ==================================================================== */}
      {activeSheet === 'settings' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet"
            id="profile-settings-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-settings-heading" className="profile-sheet__serif-title">
              Personalizá<br />
              <strong>tu experiencia.</strong>
            </h3>

            <form
              aria-labelledby="profile-settings-heading"
              onSubmit={async e => {
                e.preventDefault();
                if (!resolvedUserId || saving) return;
                setSaving(true);
                const nextPrefs: UserPreferences = {
                  ...(resolvedPrefs || {}),
                  daily_reminders: cfgNotifications,
                  weekly_summary: cfgWeeklySummary,
                  conqui_tone: cfgTone,
                  sound_effects: cfgSound,
                  native_language: cfgLanguage,
                };
                const updated = await updateConquoUserProfile(resolvedUserId, {
                  preferences: nextPrefs,
                });
                setSaving(false);
                if (updated) {
                  onUserUpdated?.(updated);
                  setActiveSheet(null);
                  setFeedbackModal({
                    title: 'Configuración guardada',
                    message: (
                      <>
                        Actualizamos la experiencia<br />
                        <strong>a tu medida.</strong>
                      </>
                    ),
                    icon: 'check-circle',
                    accentColor: '#08B84F',
                  });
                }
              }}
            >
              <div className="profile-inline-stack">
                <div className="profile-field-card">
                  <label htmlFor="cfg-notifications" className="profile-field-card__label">
                    Mail matutino diario (07:30 hs)
                  </label>
                  <ConquoSwitch
                    id="cfg-notifications"
                    name="daily_reminders"
                    checked={cfgNotifications}
                    onChange={setCfgNotifications}
                  />
                </div>

                <div className="profile-field-card">
                  <label htmlFor="cfg-weekly-summary" className="profile-field-card__label">
                    Resumen semanal (Lunes)
                  </label>
                  <ConquoSwitch
                    id="cfg-weekly-summary"
                    name="weekly_summary"
                    checked={cfgWeeklySummary}
                    onChange={setCfgWeeklySummary}
                  />
                </div>

                {/* Tono Conqui (IA) */}
                <div
                  className={`profile-expand-card ${
                    cfgExpanded === 'tone' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-cfg-tone"
                    className="profile-expand-card__trigger"
                    aria-expanded={cfgExpanded === 'tone'}
                    onClick={() => setCfgExpanded(prev => (prev === 'tone' ? null : 'tone'))}
                  >
                    <span className="profile-field-card__label">Tono Conqui (IA)</span>
                    <span className="profile-expand-card__right">
                      <span>{cfgTone}</span>
                      <Icon name="chevron-down" size={16} />
                    </span>
                  </button>
                  {cfgExpanded === 'tone' && (
                    <div className="profile-expand-card__options">
                      {CONQUI_TONE_OPTIONS.map(t => (
                        <button
                          key={t}
                          type="button"
                          className={`profile-expand-option ${
                            cfgTone === t ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setCfgTone(t);
                            setCfgExpanded(null);
                          }}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="profile-field-card">
                  <label htmlFor="cfg-sound" className="profile-field-card__label">
                    Efectos de sonido
                  </label>
                  <ConquoSwitch
                    id="cfg-sound"
                    name="sound_effects"
                    checked={cfgSound}
                    onChange={setCfgSound}
                  />
                </div>

                {/* Idioma nativo */}
                <div
                  className={`profile-expand-card ${
                    cfgExpanded === 'language' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-cfg-language"
                    className="profile-expand-card__trigger"
                    aria-expanded={cfgExpanded === 'language'}
                    onClick={() =>
                      setCfgExpanded(prev => (prev === 'language' ? null : 'language'))
                    }
                  >
                    <span className="profile-field-card__label">Idioma nativo</span>
                    <span className="profile-expand-card__right">
                      <span>{cfgLanguage}</span>
                      <Icon name="chevron-down" size={16} />
                    </span>
                  </button>
                  {cfgExpanded === 'language' && (
                    <div className="profile-expand-card__options">
                      {LANGUAGE_OPTIONS.map(lang => (
                        <button
                          key={lang}
                          type="button"
                          className={`profile-expand-option ${
                            cfgLanguage === lang ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setCfgLanguage(lang);
                            setCfgExpanded(null);
                          }}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {onExportCalendar && (
                  <button
                    type="button"
                    id="btn-export-calendar-ics"
                    className="profile-ics-link"
                    onClick={onExportCalendar}
                  >
                    Exportar recordatorios al calendario (.ics)
                  </button>
                )}
              </div>

              <div className="profile-sheet__actions">
                <button
                  type="submit"
                  id="btn-save-settings"
                  disabled={saving}
                  className={`profile-cta-pill ${
                    settingsDirty ? 'profile-cta-pill--ready' : ''
                  }`}
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
         4. AYUDA Y COMENTARIOS (Figma 2198:175840 -> FAQs 2198:176053 & Soporte 2198:175974)
         ==================================================================== */}
      {activeSheet === 'help' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet"
            id="profile-help-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 className="profile-sheet__serif-title">
              Ayuda y<br />
              <strong>comentarios.</strong>
            </h3>

            <div className="profile-inline-stack">
              <button
                type="button"
                id="btn-help-faqs"
                className="profile-nav-row-card"
                onClick={() => setActiveSheet('faqs')}
              >
                <span>FAQs / Preguntas frecuentes</span>
                <Icon name="arrow-right" size={18} />
              </button>

              <button
                type="button"
                id="btn-help-soporte"
                className="profile-nav-row-card"
                onClick={() => setActiveSheet('support')}
              >
                <span>Soporte</span>
                <Icon name="arrow-right" size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4a. FAQs / Preguntas frecuentes. (Figma 2198:176053) */}
      {activeSheet === 'faqs' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-faqs-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top profile-sheet__top--with-back">
              <button
                type="button"
                className="profile-sheet__back"
                onClick={() => setActiveSheet('help')}
                aria-label="Volver a Ayuda y comentarios"
              >
                <Icon name="arrow-left" size={20} />
              </button>
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 className="profile-sheet__serif-title">
              FAQs<br />
              <strong>Preguntas frecuentes.</strong>
            </h3>

            <div className="profile-screen__card profile-faqs-card">
              {FAQ_CATEGORIES.map((cat, idx) => {
                const isOpen = openFaqCategory === cat.id;
                return (
                  <div key={cat.id}>
                    {idx > 0 && <div className="profile-screen__divider" />}
                    <button
                      type="button"
                      className="profile-screen__row"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqCategory(prev => (prev === cat.id ? null : cat.id))}
                    >
                      <span className="profile-screen__row-label">{cat.title}</span>
                      <Icon
                        name={isOpen ? 'chevron-down' : 'arrow-right'}
                        size={18}
                        className="profile-screen__row-arrow"
                      />
                    </button>
                    {isOpen && (
                      <div className="profile-faq-items">
                        {cat.items.map(item => (
                          <div key={item.q} className="profile-faq-item">
                            <h4>{item.q}</h4>
                            <p>{item.a}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4b. Soporte (Reuses ConquiTab initialSupportMode — Figma 2198:175974, zero duplicate logic) */}
      {activeSheet === 'support' && resolvedUserId && (
        <ConquiTab
          userId={resolvedUserId}
          authId={resolvedAuthId}
          firstName={resolvedFirstName}
          challenges={challenges}
          gamification={gamification}
          initialSupportMode={true}
          onClose={() => setActiveSheet('help')}
        />
      )}

      {/* ====================================================================
         5. SUSCRIPCIÓN ("Elegí un plan." — Figma 2198:175919)
         ==================================================================== */}
      {activeSheet === 'subscription' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-subscription-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-plan-heading" className="profile-sheet__serif-title">
              Elegí un <strong>plan.</strong>
            </h3>
            <p className="profile-sheet__subtitle">
              Sumate al plan que mejor se adapte a tu momento actual. Precios expresados en dólares
              (USD).
            </p>

            <form
              aria-labelledby="profile-plan-heading"
              onSubmit={async e => {
                e.preventDefault();
                if (!resolvedUserId || saving) return;
                setSaving(true);
                const nextPlan: SubscriptionPlanId = selectedPlan;
                const planDef = SUBSCRIPTION_PLANS[selectedPlan];
                const updated = await updateConquoUserProfile(resolvedUserId, {
                  subscription_plan: nextPlan,
                });
                setSaving(false);
                if (updated) {
                  onUserUpdated?.(updated);
                  setActiveSheet(null);
                  setFeedbackModal({
                    title: 'Plan actualizado',
                    message: (
                      <>
                        Activaste el plan{' '}
                        <strong>
                          {planDef.name} (USD {planDef.priceFormatted}).
                        </strong>
                      </>
                    ),
                    icon: 'check-circle',
                    accentColor: '#08B84F',
                  });
                }
              }}
            >
              <fieldset className="profile-plans-fieldset">
                <legend className="visually-hidden">Opciones de suscripción</legend>

                {/* Plan Mensual */}
                <label
                  htmlFor="plan-monthly"
                  className={`profile-plan-card ${
                    selectedPlan === 'monthly' ? 'profile-plan-card--selected' : ''
                  }`}
                >
                  <div className="profile-plan-card__top">
                    <input
                      id="plan-monthly"
                      type="radio"
                      name="subscription_plan"
                      value="monthly"
                      checked={selectedPlan === 'monthly'}
                      onChange={() => setSelectedPlan('monthly')}
                    />
                    <span className="profile-plan-card__currency">USD</span>
                  </div>
                  <div className="profile-plan-card__price">
                    {SUBSCRIPTION_PLANS.monthly.priceFormatted}
                  </div>
                  <div className="profile-plan-card__period">
                    {SUBSCRIPTION_PLANS.monthly.periodLabel}
                  </div>
                  <div className="profile-plan-card__note">Por mes · sin permanencia</div>
                </label>

                {/* Plan Anual (Lime card + Ahorra 13% + MEJOR OPCIÓN) */}
                <label
                  htmlFor="plan-annual"
                  className={`profile-plan-card profile-plan-card--annual ${
                    selectedPlan === 'annual' ? 'profile-plan-card--selected' : ''
                  }`}
                >
                  <div className="profile-plan-card__top">
                    <input
                      id="plan-annual"
                      type="radio"
                      name="subscription_plan"
                      value="annual"
                      checked={selectedPlan === 'annual'}
                      onChange={() => setSelectedPlan('annual')}
                    />
                    <span className="profile-plan-card__save-badge">
                      {SUBSCRIPTION_PLANS.annual.savingsBadge}
                    </span>
                  </div>
                  <div className="profile-plan-card__price">
                    {SUBSCRIPTION_PLANS.annual.priceFormatted}
                  </div>
                  <div className="profile-plan-card__period">
                    {SUBSCRIPTION_PLANS.annual.periodLabel} · USD
                  </div>
                  <div className="profile-plan-card__note">
                    Equivale a {SUBSCRIPTION_PLANS.annual.monthlyEquivalentFormatted}
                  </div>
                  <div className="profile-plan-card__best-banner">
                    {SUBSCRIPTION_PLANS.annual.bestBanner}
                  </div>
                </label>
              </fieldset>

              <div className="profile-sheet__actions">
                <button
                  type="submit"
                  id="btn-confirm-subscription"
                  disabled={saving}
                  className="profile-cta-pill profile-cta-pill--ready"
                >
                  {saving ? 'Activando...' : SUBSCRIPTION_PLANS[selectedPlan].ctaLabel}
                </button>
              </div>
            </form>

            <SectionBrushBadge label="INCLUYE" compact />

            <div className="profile-screen__card profile-benefits-card">
              {SUBSCRIPTION_BENEFITS.map((benefit, idx) => (
                <div key={benefit}>
                  {idx > 0 && <div className="profile-screen__divider" />}
                  <div className="profile-benefit-row">
                    <Icon name="check-circle" size={20} color="#08B84F" />
                    <span>{benefit}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
         6. CONTRASEÑA ("Cambiá tu contraseña." — Figma 2198:175925)
         ==================================================================== */}
      {activeSheet === 'password' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-password-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-password-heading" className="profile-sheet__serif-title">
              Cambiá tu<br />
              <strong>contraseña.</strong>
            </h3>

            <p className="profile-sheet__subtitle">
              Para cambiar tu contraseña debes ingresar la actual y luego elegí una nueva, recordá
              que debe ser mínimo de <strong>8 caracteres</strong> y debe incluir{' '}
              <strong>mayúsculas, minúsculas, símbolos y números.</strong>
            </p>

            <form
              className="profile-pw-form"
              aria-labelledby="profile-password-heading"
              noValidate
              onSubmit={async e => {
                e.preventDefault();
                setPasswordError('');
                const check = validatePassword(newPassword);
                if (!check.isValid) {
                  setPasswordError(
                    'La nueva contraseña debe tener mínimo 8 caracteres, mayúsculas, minúsculas y números.'
                  );
                  newPwInputRef.current?.focus();
                  return;
                }
                if (newPassword !== repeatPassword) {
                  setPasswordError('Las contraseñas nuevas no coinciden.');
                  repeatPwInputRef.current?.focus();
                  return;
                }
                if (saving) return;
                setSaving(true);
                const result = await changeConquoUserPassword({
                  email: resolvedEmail,
                  currentPassword,
                  newPassword,
                });
                setSaving(false);
                if (!result.success) {
                  setPasswordError(result.error || 'No se pudo actualizar la contraseña.');
                  return;
                }
                setActiveSheet(null);
                setFeedbackModal({
                  title: 'Contraseña actualizada',
                  message: (
                    <>
                      Tu nueva clave ya está activa<br />
                      <strong>para tu próximo ingreso.</strong>
                    </>
                  ),
                  icon: 'check-circle',
                  accentColor: '#08B84F',
                });
              }}
            >
              <div className="profile-pw-group">
                <label htmlFor="pw-current">Contraseña actual</label>
                <div className="profile-pw-pill">
                  <Icon name="lock" size={18} color="#9E9E9E" />
                  <input
                    id="pw-current"
                    name="current_password"
                    type={showCurrentPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={currentPassword}
                    onChange={e => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                  />
                  <button
                    type="button"
                    className="profile-pw-pill__eye"
                    aria-pressed={showCurrentPw}
                    aria-label={
                      showCurrentPw ? 'Ocultar contraseña actual' : 'Mostrar contraseña actual'
                    }
                    onClick={() => setShowCurrentPw(v => !v)}
                  >
                    <Icon name={showCurrentPw ? 'eye-off' : 'eye'} size={18} color="#9E9E9E" />
                  </button>
                </div>
              </div>

              <div className="profile-pw-group">
                <label htmlFor="pw-new">Nueva contraseña</label>
                <div className="profile-pw-pill">
                  <Icon name="lock" size={18} color="#9E9E9E" />
                  <input
                    ref={newPwInputRef}
                    id="pw-new"
                    name="new_password"
                    type={showNewPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={newPassword}
                    aria-invalid={passwordError ? 'true' : 'false'}
                    onChange={e => {
                      setNewPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                  />
                  <button
                    type="button"
                    className="profile-pw-pill__eye"
                    aria-pressed={showNewPw}
                    aria-label={
                      showNewPw ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'
                    }
                    onClick={() => setShowNewPw(v => !v)}
                  >
                    <Icon name={showNewPw ? 'eye-off' : 'eye'} size={18} color="#9E9E9E" />
                  </button>
                </div>
              </div>

              <div className="profile-pw-group">
                <label htmlFor="pw-repeat">Repetir nueva contraseña</label>
                <div className="profile-pw-pill">
                  <Icon name="lock" size={18} color="#9E9E9E" />
                  <input
                    ref={repeatPwInputRef}
                    id="pw-repeat"
                    name="repeat_password"
                    type={showRepeatPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={repeatPassword}
                    aria-invalid={passwordError ? 'true' : 'false'}
                    onChange={e => {
                      setRepeatPassword(e.target.value);
                      if (passwordError) setPasswordError('');
                    }}
                  />
                  <button
                    type="button"
                    className="profile-pw-pill__eye"
                    aria-pressed={showRepeatPw}
                    aria-label={
                      showRepeatPw
                        ? 'Ocultar repetición de contraseña'
                        : 'Mostrar repetición de contraseña'
                    }
                    onClick={() => setShowRepeatPw(v => !v)}
                  >
                    <Icon name={showRepeatPw ? 'eye-off' : 'eye'} size={18} color="#9E9E9E" />
                  </button>
                </div>
              </div>

              {passwordError && (
                <p className="profile-inline-error" role="alert">
                  {passwordError}
                </p>
              )}

              <div className="profile-sheet__actions profile-sheet__actions--stacked">
                <button
                  type="submit"
                  id="btn-submit-password-change"
                  disabled={saving}
                  className={`profile-cta-pill ${pwReady ? 'profile-cta-pill--ready' : ''}`}
                >
                  {saving ? 'Actualizando...' : 'Cambiar contraseña'}
                </button>

                <button
                  type="button"
                  className="profile-outline-pill"
                  onClick={closeSheet}
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
         7. PERMISOS ("Seleccioná tus permisos." — Figma 2198:175846)
         ==================================================================== */}
      {activeSheet === 'permissions' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-permissions-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-permissions-heading" className="profile-sheet__serif-title">
              Seleccioná<br />
              <strong>tus permisos.</strong>
            </h3>

            <form
              aria-labelledby="profile-permissions-heading"
              onSubmit={async e => {
                e.preventDefault();
                if (!resolvedUserId || saving) return;
                setSaving(true);
                const nextPermissions: UserPermissionsConfig = {
                  location: permLocation,
                  camera: permCamera,
                  photos_media: permPhotos,
                  microphone: permMic,
                  contacts: permContacts,
                  bluetooth: permBluetooth,
                  health_activity: permHealth,
                  biometrics: permBiometrics,
                  app_tracking: permTracking,
                };
                const updated = await updateConquoUserProfile(resolvedUserId, {
                  preferences: {
                    ...(resolvedPrefs || {}),
                    permissions: nextPermissions,
                  },
                });
                setSaving(false);
                if (updated) {
                  onUserUpdated?.(updated);
                  setActiveSheet(null);
                  setFeedbackModal({
                    title: 'Permisos guardados',
                    message: (
                      <>
                        Tus preferencias de privacidad<br />
                        <strong>fueron actualizadas.</strong>
                      </>
                    ),
                    icon: 'check-circle',
                    accentColor: '#08B84F',
                  });
                }
              }}
            >
              <SectionBrushBadge label="PRIVACIDAD" compact />

              <div className="profile-inline-stack">
                {/* Ubicación */}
                <div
                  className={`profile-expand-card ${
                    permExpanded === 'location' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="profile-expand-card__trigger"
                    aria-expanded={permExpanded === 'location'}
                    onClick={() =>
                      setPermExpanded(prev => (prev === 'location' ? null : 'location'))
                    }
                  >
                    <span className="profile-field-card__label">Ubicación</span>
                    <span className="profile-expand-card__right">
                      <span>{permLocation}</span>
                      <Icon name="chevron-down" size={16} />
                    </span>
                  </button>
                  {permExpanded === 'location' && (
                    <div className="profile-expand-card__options">
                      {LOCATION_PERM_OPTIONS.map(opt => (
                        <button
                          key={opt}
                          type="button"
                          className={`profile-expand-option ${
                            permLocation === opt ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setPermLocation(opt);
                            setPermExpanded(null);
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cámara */}
                <div className="profile-field-card">
                  <label htmlFor="perm-camera" className="profile-field-card__label">
                    Cámara
                  </label>
                  <ConquoSwitch
                    id="perm-camera"
                    name="camera"
                    checked={permCamera}
                    onChange={setPermCamera}
                  />
                </div>

                {/* Fotos y Multimedia */}
                <div
                  className={`profile-expand-card ${
                    permExpanded === 'photos' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="profile-expand-card__trigger"
                    aria-expanded={permExpanded === 'photos'}
                    onClick={() =>
                      setPermExpanded(prev => (prev === 'photos' ? null : 'photos'))
                    }
                  >
                    <span className="profile-field-card__label">Fotos y Multimedia</span>
                    <span className="profile-expand-card__right">
                      <span>{permPhotos}</span>
                      <Icon name="chevron-down" size={16} />
                    </span>
                  </button>
                  {permExpanded === 'photos' && (
                    <div className="profile-expand-card__options">
                      {PHOTOS_PERM_OPTIONS.map(opt => (
                        <button
                          key={opt}
                          type="button"
                          className={`profile-expand-option ${
                            permPhotos === opt ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setPermPhotos(opt);
                            setPermExpanded(null);
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Micrófono */}
                <div className="profile-field-card">
                  <label htmlFor="perm-mic" className="profile-field-card__label">
                    Micrófono
                  </label>
                  <ConquoSwitch
                    id="perm-mic"
                    name="microphone"
                    checked={permMic}
                    onChange={setPermMic}
                  />
                </div>
              </div>

              <SectionBrushBadge label="INTERACCIÓN Y CONECTIVIDAD" compact />

              <div className="profile-inline-stack">
                <div className="profile-field-card">
                  <label htmlFor="perm-contacts" className="profile-field-card__label">
                    Contactos
                  </label>
                  <ConquoSwitch
                    id="perm-contacts"
                    name="contacts"
                    checked={permContacts}
                    onChange={setPermContacts}
                  />
                </div>

                <div className="profile-field-card">
                  <label htmlFor="perm-bluetooth" className="profile-field-card__label">
                    Bluetooth
                  </label>
                  <ConquoSwitch
                    id="perm-bluetooth"
                    name="bluetooth"
                    checked={permBluetooth}
                    onChange={setPermBluetooth}
                  />
                </div>
              </div>

              <SectionBrushBadge label="RENDIMIENTO Y DATOS BIOLÓGICOS" compact />

              <div className="profile-inline-stack">
                <div
                  className={`profile-expand-card ${
                    permExpanded === 'health' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    className="profile-expand-card__trigger"
                    aria-expanded={permExpanded === 'health'}
                    onClick={() =>
                      setPermExpanded(prev => (prev === 'health' ? null : 'health'))
                    }
                  >
                    <span className="profile-field-card__label">Actividad Física y Salud</span>
                    <span className="profile-expand-card__right">
                      <span>{permHealth}</span>
                      <Icon name="arrow-right" size={16} />
                    </span>
                  </button>
                  {permExpanded === 'health' && (
                    <div className="profile-expand-card__options">
                      {HEALTH_PERM_OPTIONS.map(opt => (
                        <button
                          key={opt}
                          type="button"
                          className={`profile-expand-option ${
                            permHealth === opt ? 'profile-expand-option--selected' : ''
                          }`}
                          onClick={() => {
                            setPermHealth(opt);
                            setPermExpanded(null);
                          }}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="profile-field-card">
                  <label htmlFor="perm-biometrics" className="profile-field-card__label">
                    Datos Biométricos
                  </label>
                  <ConquoSwitch
                    id="perm-biometrics"
                    name="biometrics"
                    checked={permBiometrics}
                    onChange={setPermBiometrics}
                  />
                </div>

                <div className="profile-field-card">
                  <label htmlFor="perm-tracking" className="profile-field-card__label">
                    Rastreo entre Apps
                  </label>
                  <ConquoSwitch
                    id="perm-tracking"
                    name="app_tracking"
                    checked={permTracking}
                    onChange={setPermTracking}
                  />
                </div>
              </div>

              <div className="profile-sheet__actions">
                <button
                  type="submit"
                  id="btn-save-permissions"
                  disabled={saving}
                  className={`profile-cta-pill ${permsDirty ? 'profile-cta-pill--ready' : ''}`}
                >
                  {saving ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
         8. PAUSAR CUENTA ("Tomate un respiro. Tu progreso te espera." — Figma 2198:175913)
         ==================================================================== */}
      {activeSheet === 'pause' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-pause-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 id="profile-pause-heading" className="profile-sheet__serif-title">
              Tomate un respiro.<br />
              <strong>Tu progreso te espera.</strong>
            </h3>

            <p className="profile-sheet__subtitle">
              Si sentís que es mucho, podés pausar <strong>Conquo</strong>. Congelamos tu plan y tu
              historial exactamente como están hoy, para que retomes cuando estés listo.
            </p>

            <form
              aria-labelledby="profile-pause-heading"
              onSubmit={async e => {
                e.preventDefault();
                if (!pauseDuration || !pauseReason) {
                  setPauseError('Seleccioná por cuánto tiempo y el motivo para confirmar la pausa.');
                  return;
                }
                if (!resolvedUserId || saving) return;
                setSaving(true);
                const today = getLocalDateStr();
                const durationSpec = PAUSE_DURATION_OPTIONS.find(d => d.label === pauseDuration);
                const pausedUntil =
                  durationSpec && durationSpec.days ? shiftDateByDays(today, durationSpec.days) : null;

                const updated = await updateConquoUserProfile(resolvedUserId, {
                  account_status: 'paused',
                  pause_duration: pauseDuration,
                  pause_reason: pauseReason,
                  pause_start: today,
                  paused_until: pausedUntil,
                });
                setSaving(false);
                if (updated) {
                  onUserUpdated?.(updated);
                  setActiveSheet(null);
                  setFeedbackModal({
                    title: 'Cuenta en pausa',
                    message: (
                      <>
                        Congelamos tu plan y tu progreso<br />
                        <strong>hasta que decidas volver.</strong>
                      </>
                    ),
                    icon: 'pause-circle',
                    accentColor: '#F59342',
                  });
                }
              }}
            >
              <div className="profile-inline-stack">
                {/* Dropdown 1: ¿Por cuánto tiempo la pausas? */}
                <div
                  className={`profile-expand-card ${
                    pauseExpanded === 'duration' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-pause-duration"
                    className="profile-expand-card__trigger"
                    aria-expanded={pauseExpanded === 'duration'}
                    onClick={() =>
                      setPauseExpanded(prev => (prev === 'duration' ? null : 'duration'))
                    }
                  >
                    <span className="profile-field-card__label">
                      {pauseDuration || '¿Por cuánto tiempo la pausas?'}
                    </span>
                    <Icon name="chevron-down" size={16} />
                  </button>

                  {pauseExpanded === 'duration' && (
                    <fieldset className="profile-radio-options">
                      <legend className="visually-hidden">Duración de la pausa</legend>
                      {PAUSE_DURATION_OPTIONS.map(opt => (
                        <label key={opt.label} className="profile-radio-row">
                          <span>{opt.label}</span>
                          <input
                            type="radio"
                            name="pause_duration"
                            value={opt.label}
                            checked={pauseDuration === opt.label}
                            onChange={() => {
                              setPauseDuration(opt.label);
                              setPauseError('');
                              setPauseExpanded(null);
                            }}
                          />
                        </label>
                      ))}
                    </fieldset>
                  )}
                </div>

                {/* Dropdown 2: ¿Por qué necesitás pausar? */}
                <div
                  className={`profile-expand-card ${
                    pauseExpanded === 'reason' ? 'profile-expand-card--open' : ''
                  }`}
                >
                  <button
                    type="button"
                    id="btn-pause-reason"
                    className="profile-expand-card__trigger"
                    aria-expanded={pauseExpanded === 'reason'}
                    onClick={() =>
                      setPauseExpanded(prev => (prev === 'reason' ? null : 'reason'))
                    }
                  >
                    <span className="profile-field-card__label">
                      {pauseReason || '¿Por qué necesitás pausar?'}
                    </span>
                    <Icon name="chevron-down" size={16} />
                  </button>

                  {pauseExpanded === 'reason' && (
                    <fieldset className="profile-radio-options">
                      <legend className="visually-hidden">Motivo de la pausa</legend>
                      {PAUSE_REASON_OPTIONS.map(reason => (
                        <label key={reason} className="profile-radio-row">
                          <span>{reason}</span>
                          <input
                            type="radio"
                            name="pause_reason"
                            value={reason}
                            checked={pauseReason === reason}
                            onChange={() => {
                              setPauseReason(reason);
                              setPauseError('');
                              setPauseExpanded(null);
                            }}
                          />
                        </label>
                      ))}
                    </fieldset>
                  )}
                </div>
              </div>

              {pauseError && (
                <p className="profile-inline-error" role="alert">
                  {pauseError}
                </p>
              )}

              <div className="profile-pause-info">
                <h4>¿Qué pasa mientras estás en pausa?</h4>
                <ul>
                  <li>No vas a recibir alertas ni notificaciones de Conqui.</li>
                  <li>
                    Tu racha y el progreso de tus gráficos (Tu Pulso) no se pierden ni se
                    penalizan.
                  </li>
                  <li>
                    Si tenés un plan de pago, la suscripción se congela (o se detienen los cobros
                    según la pasarela) y se reactiva al volver.
                  </li>
                </ul>
              </div>

              <div className="profile-sheet__actions profile-sheet__actions--stacked">
                <button
                  type="button"
                  id="btn-keep-going"
                  className="profile-lime-pill"
                  onClick={() => {
                    if (isAccountPaused) {
                      void handleReactivateAccount();
                    } else {
                      closeSheet();
                    }
                  }}
                >
                  {isAccountPaused ? 'Reactivar mi cuenta ahora' : 'Seguir en marcha'}
                </button>

                <button
                  type="submit"
                  id="btn-confirm-account-pause"
                  disabled={saving}
                  className={`profile-cta-pill ${pauseReady ? 'profile-cta-pill--ready' : ''}`}
                >
                  {saving ? 'Confirmando...' : 'Confirmar pausa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
         9. POLÍTICA DE PRIVACIDAD (Figma 2198:175834)
         ==================================================================== */}
      {activeSheet === 'privacy' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-privacy-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 className="profile-sheet__serif-title">
              Política de<br />
              <strong>privacidad.</strong>
            </h3>

            <div className="profile-legal-copy">
              <h4>
                Esta Política de Privacidad explica cómo se procesan y protegen los datos que usted
                comparte con Conquo.
              </h4>
              <p>
                <strong>
                  Una explicación transparente y sin palabras difíciles sobre qué hacemos con tus
                  datos y lo que anotás en tu diario.
                </strong>
              </p>
              <h5>Privacidad absoluta sobre tu diario y tus objetivos</h5>
              <p>
                Tus notas, reflexiones y conversaciones con Conqui IA se almacenan en tu espacio
                personal aislado bajo políticas de seguridad a nivel de fila (Row-Level Security) y
                cifrado seguro. Solo tu cuenta autenticada puede acceder a ellos.
              </p>
              <h5>Uso responsable de Inteligencia Artificial</h5>
              <p>
                Cuando conversás con Conqui IA o diseñás un desafío consciente, los fragmentos
                necesarios se procesan únicamente para brindarte acompañamiento personalizado y no
                se venden ni comparten con terceros con fines publicitarios.
              </p>
              <h5>Control total sobre tu información</h5>
              <p>
                Podés editar tu perfil, gestionar tus permisos, pausar tu cuenta o solicitar la
                eliminación completa de tus registros en cualquier momento desde Mi Perfil o a
                través de Soporte.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
         10. CONDICIONES DEL SERVICIO (Figma 2198:176065)
         ==================================================================== */}
      {activeSheet === 'terms' && (
        <div className="fig-subsheet-backdrop" ref={subsheetRef} onClick={closeSheet}>
          <div
            className="fig-subsheet profile-sheet profile-sheet--tall"
            id="profile-terms-sheet"
            onClick={e => e.stopPropagation()}
          >
            <div className="profile-sheet__top">
              <div className="obj-sheet__handle-pill" />
              <button
                type="button"
                className="profile-sheet__close"
                onClick={closeSheet}
                aria-label="Cerrar"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            <h3 className="profile-sheet__serif-title">
              Condiciones<br />
              del <strong>servicio.</strong>
            </h3>

            <div className="profile-legal-copy">
              <h4>Introducción</h4>
              <p>
                Estos Términos y Condiciones rigen el uso del contenido y los servicios ofrecidos a
                través de la aplicación Conquo («Aplicación Conquo» o «Aplicación»). Al crear una
                cuenta o acceder a nuestros Servicios, usted acepta estos Términos y Condiciones
                junto con nuestra Política de Privacidad.
              </p>
              <h4>Aplicación Conquo</h4>
              <h5>1. Reglas generales y propósito</h5>
              <p>
                Conquo es un sistema de acción consciente diseñado para acompañarte a definir
                objetivos, sostener hábitos semanales y registrar tu evolución personal en las áreas
                de Bienestar, Relaciones y Finanzas. El acompañamiento de Conqui IA es orientativo y
                no sustituye asesoramiento médico, psicológico ni financiero profesional.
              </p>
              <h5>2. Cuenta, seguridad y pausa</h5>
              <p>
                Sos responsable de resguardar tus credenciales de acceso. Podés pausar tu cuenta en
                cualquier momento desde la sección «Pausar cuenta», conservando intactos tu racha,
                tus notas y tus desafíos hasta tu regreso.
              </p>
              <h5>3. Suscripciones y renovación</h5>
              <p>
                Contamos con dos opciones de suscripción: Plan Mensual (USD{' '}
                {SUBSCRIPTION_PLANS.monthly.priceFormatted}/mes) y Plan Anual (USD{' '}
                {SUBSCRIPTION_PLANS.annual.priceFormatted}/año). Ambos otorgan acceso completo a las
                herramientas de la aplicación y pueden administrarse o pausarse desde «Suscripción»
                en Mi Perfil.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Confirmation Modal (e.g., "Perfil guardado" — flow_16_s8.png) */}
      {feedbackModal && (
        <Modal
          title={feedbackModal.title}
          message={feedbackModal.message}
          icon={feedbackModal.icon}
          accentColor={feedbackModal.accentColor}
          onClose={() => setFeedbackModal(null)}
          autoCloseMs={2600}
        />
      )}
    </div>
  );
}
