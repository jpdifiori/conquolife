export type BuiltinAreaSlug = 'relaciones' | 'bienestar' | 'finanzas';
export type BuiltinAreaLabel = 'Relaciones' | 'Bienestar' | 'Finanzas';

export type AreaSlug = BuiltinAreaSlug | (string & {});
export type AreaLabel = BuiltinAreaLabel | (string & {});

/** Paleta Primaria y Secundaria Oficial — Manual de Marca Conquo v1.0 (Págs. 19 y 21) */
export const CONQUO_BRAND_PALETTE = {
  coreBlack: '#1A1A1A',
  limeLift: '#D1FF74',
  lavenderFlow: '#D2B3FF',
  greyCalm: '#F2F2F2',
  white: '#FFFFFF',
  yellowGlow: '#FFF073',
  orangePulse: '#FFB273',
  coralKick: '#FF7973',
  pinkDrift: '#FF8DB2',
  blueDrive: '#3D9AFF',
  skyRipple: '#73BEFF',
  aquaBreeze: '#73EAFF',
  mintFlash: '#73FFB6',
} as const;

export const CONQUO_CATEGORY_COLOR_OPTIONS: readonly { hex: string; name: string }[] = [
  { hex: CONQUO_BRAND_PALETTE.lavenderFlow, name: 'Lavender Flow' },
  { hex: CONQUO_BRAND_PALETTE.blueDrive, name: 'Blue Drive' },
  { hex: CONQUO_BRAND_PALETTE.skyRipple, name: 'Sky Ripple' },
  { hex: CONQUO_BRAND_PALETTE.aquaBreeze, name: 'Aqua Breeze' },
  { hex: CONQUO_BRAND_PALETTE.mintFlash, name: 'Mint Flash' },
  { hex: CONQUO_BRAND_PALETTE.yellowGlow, name: 'Yellow Glow' },
  { hex: CONQUO_BRAND_PALETTE.orangePulse, name: 'Orange Pulse' },
  { hex: CONQUO_BRAND_PALETTE.coralKick, name: 'Coral Kick' },
  { hex: CONQUO_BRAND_PALETTE.pinkDrift, name: 'Pink Drift' },
];

export interface UserCategory {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  subtopics?: SubtopicOption[];
  created_at: string;
}

export interface UserPermissionsConfig {
  location?: 'No permitir' | 'Al usar la app' | 'Siempre';
  camera?: boolean;
  photos_media?: 'No permitir' | 'Fotos seleccionadas' | 'Permitir todo';
  microphone?: boolean;
  contacts?: boolean;
  bluetooth?: boolean;
  health_activity?: 'No permitir' | 'Permitir lectura';
  biometrics?: boolean;
  app_tracking?: boolean;
}

export interface UserLastDeviceInfo {
  kind: 'desktop' | 'tablet' | 'mobile';
  os: string;
  label: string;
  is_standalone: boolean;
  detected_at: string;
}

export interface UserPreferences {
  daily_reminders?: boolean;
  weekly_summary?: boolean;
  conqui_proactive?: boolean;
  conqui_tone?: 'Adecuado' | 'Empático' | 'Directo' | 'Motivador';
  sound_effects?: boolean;
  native_language?: 'Español' | 'English' | 'Português';
  timezone?: string;
  permissions?: UserPermissionsConfig;
  last_device?: UserLastDeviceInfo;
}

export type SubscriptionPlanId = 'free' | 'monthly' | 'annual';

export interface SubscriptionPlanOption {
  id: Exclude<SubscriptionPlanId, 'free'>;
  name: string;
  priceUsd: number;
  priceFormatted: string;
  currencyCode: 'USD';
  periodLabel: string;
  periodUnit: string;
  monthlyEquivalentFormatted?: string;
  savingsPct?: number;
  savingsBadge?: string;
  bestBanner?: string;
  ctaLabel: string;
  landingTagline: string;
}

export const SUBSCRIPTION_PLANS: Record<
  Exclude<SubscriptionPlanId, 'free'>,
  SubscriptionPlanOption
> = {
  monthly: {
    id: 'monthly',
    name: 'Mensual',
    priceUsd: 6.99,
    priceFormatted: '$6.99',
    currencyCode: 'USD',
    periodLabel: 'Mensual',
    periodUnit: 'USD / mes',
    ctaLabel: 'Vamos por el Mensual',
    landingTagline: 'Flexibilidad mes a mes, sin permanencia. Pausá o cancelá cuando quieras.',
  },
  annual: {
    id: 'annual',
    name: 'Anual',
    priceUsd: 73.0,
    priceFormatted: '$73.00',
    currencyCode: 'USD',
    periodLabel: 'Anual',
    periodUnit: 'USD / año',
    monthlyEquivalentFormatted: 'USD $6.08 / mes',
    savingsPct: 13,
    savingsBadge: 'Ahorra 13%',
    bestBanner: 'MEJOR OPCIÓN',
    ctaLabel: 'Vamos por el Anual',
    landingTagline: 'Tu año completo de evolución consciente al mejor valor.',
  },
};

export const SUBSCRIPTION_BENEFITS: readonly string[] = [
  'Objetivos, desafíos y tareas puntuales ilimitadas',
  'Acompañamiento personalizado 24/7 con Conqui IA',
  'Ritual «Tu Yo de +10 Años» y reencuentros mensuales',
  'Diario emocional guiado y Notas Flash por voz',
  'Categorías personalizadas (+), niveles y calendario .ics',
];

export interface ConquoUser {
  id: string;
  auth_id: string;
  email: string;
  first_name: string;
  last_name: string;
  avatar_url: string | null;
  gender?: string | null;
  birth_date?: string | null;
  city?: string | null;
  country?: string | null;
  subscription_plan?: SubscriptionPlanId;
  account_status?: 'active' | 'paused';
  pause_duration?: string | null;
  pause_reason?: string | null;
  pause_start?: string | null;
  paused_until?: string | null;
  onboarding_completed_at: string | null;
  preferences?: UserPreferences;
}

export interface ObjectiveMilestone {
  id: string;
  title: string;
  target_date?: string | null;
  date_tbd?: boolean;
  completed: boolean;
  completed_at?: string | null;
}

export interface Objective {
  id: string;
  user_id: string;
  title?: string | null;
  area: AreaSlug;
  topic: string;
  statement: string;
  motivation: string | null;
  status: 'active' | 'paused' | 'completed' | 'archived';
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
  paused_at?: string | null;
  pause_start?: string | null;
  paused_until?: string | null;
  cancellation_reason?: string | null;
  archived_at?: string | null;
  created_at: string;
}

export interface UserOnboardingState {
  id: string;
  user_id: string;
  selected_area: AreaSlug | null;
  selected_topic: string | null;
  onboarding_step: number;
  draft_state?: ObjectiveDraftSession | null;
  updated_at: string;
}

export interface ObjectiveDraftSession {
  step: 'area' | 'subtopic' | 'statement' | 'conqui' | 'ready';
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  interviewGreeting?: string;
  completedTurns?: {
    stepNumber: number;
    question: string;
    answer: string;
    acknowledgment?: string;
  }[];
  currentStepNumber?: number;
  currentQuestion?: string;
  quickSuggestions?: string[];
  coachTip?: string;
  interviewComplete?: boolean;
  draft?: {
    title: string;
    statement: string;
    motivation: string;
    coachSummary?: string;
    activities: {
      title: string;
      description?: string;
      days_of_week: number[];
      target_per_week: number;
    }[];
    resources: {
      title: string;
      content: string;
    }[];
  } | null;
  savedAt: string;
}

export interface CreatorLaunchConfig {
  /** 'objective' = nuevo objetivo; 'challenge' = nuevo desafío (eligiendo un objetivo existente o creando uno nuevo) */
  intent?: 'objective' | 'challenge';
  /** Objetivo padre existente cuando se suma un nuevo desafío a ese objetivo */
  existingObjective?: Objective;
  area?: AreaSlug;
  initialTopic?: string;
  initialStatement?: string;
  resumeDraft?: ObjectiveDraftSession;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  subject: string;
  message: string;
  attachment_name: string | null;
  attachment_url?: string | null;
  status: 'open' | 'in_progress' | 'resolved';
  created_at: string;
}

export type ActionLogMode = 'distance_note' | 'quantity_note' | 'qualitative_note' | 'check_note';
export type ActionKind =
  | 'run'
  | 'walk'
  | 'strength'
  | 'nutrition'
  | 'hydration'
  | 'finance'
  | 'relationship'
  | 'habit'
  | 'session';
export type OccurrenceStatus = 'scheduled' | 'completed' | 'rescheduled' | 'skipped';

export interface Activity {
  id: string;
  user_id: string;
  challenge_id: string;
  title: string;
  description: string | null;
  frequency_type: 'daily' | 'weekly' | 'custom';
  days_of_week: number[];
  target_per_week: number;
  scheduled_time: string | null;
  action_kind?: ActionKind | string;
  metric_key?: string | null;
  metric_label?: string | null;
  quantity_unit?: string | null;
  planned_quantity?: number | null;
  log_mode?: ActionLogMode | string;
  status: 'active' | 'paused';
  pause_start?: string | null;
  paused_until?: string | null;
  sort_order: number;
  created_at: string;
}

export interface WeeklyResource {
  id: string;
  challenge_id: string;
  title: string;
  resource_type: string;
  content: string | null;
  week_number: number;
  is_completed: boolean;
}

export interface ChallengeWeekPlanItem {
  week_number: number;
  focus: string;
  target_summary?: string | null;
}

export interface Challenge {
  id: string;
  user_id: string;
  objective_id: string;
  title: string;
  area: AreaSlug;
  status: 'active' | 'paused' | 'completed';
  duration_weeks: number;
  front_label?: string | null;
  verifiable_outcome?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  weekly_plan?: ChallengeWeekPlanItem[];
  started_at: string;
  paused_at: string | null;
  pause_start?: string | null;
  paused_until?: string | null;
  completed_at: string | null;
  created_at: string;
  objective?: Objective;
  activities: Activity[];
  resources: WeeklyResource[];
}

export interface PausePeriodPayload {
  pause_start: string;
  paused_until: string | null;
}

export interface ObjectiveEditPatch {
  title: string;
  statement: string;
  motivation: string;
  area: AreaSlug;
  topic: string;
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
}

export interface ChallengeEditPatch extends ObjectiveEditPatch {
  duration_weeks: number;
  front_label?: string | null;
  verifiable_outcome?: string | null;
  start_date?: string | null;
  end_date?: string | null;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  challenge_id: string;
  activity_id: string;
  log_date: string; // YYYY-MM-DD
  completed: boolean;
  occurrence_status?: 'completed' | 'rescheduled' | 'skipped';
  actual_quantity?: number | null;
  quantity_unit?: string | null;
  metric_key?: string | null;
  original_scheduled_date?: string | null;
  rescheduled_to_date?: string | null;
  session_group_id?: string | null;
  notes: string | null;
  completed_at: string;
}

export interface DiaryNote {
  id: string;
  user_id: string;
  note_type: 'guided' | 'flash';
  category: AreaLabel | null;
  title: string | null;
  content: string | null;
  answers: Record<string, string>;
  intensity: 'baja' | 'media' | 'alta' | null;
  is_favorite: boolean;
  note_date: string;
  created_at: string;
}

export interface ConquiMessage {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface UserGamification {
  user_id: string;
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  last_activity_date: string | null;
}

export interface SubtopicOption {
  id: string;
  title: string;
  description: string;
}

export const AREA_LABELS: Record<string, string> = {
  relaciones: 'Relaciones',
  bienestar: 'Bienestar',
  finanzas: 'Finanzas',
};

export const AREA_SUBTOPICS: Record<string, SubtopicOption[]> = {
  relaciones: [
    { id: 'pareja', title: 'Tu pareja', description: 'Relación, convivencia y tiempo compartido de a dos.' },
    { id: 'familia', title: 'Tu familia', description: 'Vínculos cercanos, hogar y entorno familiar.' },
    { id: 'amistades', title: 'Tus amistades', description: 'Vida social, salidas y conexión con tus amigos.' },
    { id: 'laboral', title: 'Tu entorno laboral', description: 'Comunicación, límites y vínculos en el trabajo.' },
  ],
  bienestar: [
    { id: 'salud_fisica', title: 'Salud física', description: 'Movimiento, descanso, alimentación y energía diaria.' },
    { id: 'salud_mental', title: 'Salud mental', description: 'Calma, manejo del estrés y claridad emocional.' },
    { id: 'tiempo_libre', title: 'Tiempo libre', description: 'Espacios propios, disfrute, hobbies y desconexión.' },
    { id: 'desarrollo', title: 'Desarrollo personal', description: 'Hábitos conscientes, aprendizaje y foco personal.' },
  ],
  finanzas: [
    { id: 'ingresos', title: 'Ingresos económicos', description: 'Crecimiento profesional, proyectos y nuevas fuentes.' },
    { id: 'gastos', title: 'Control de gastos', description: 'Compras conscientes, orden mensual y prioridades.' },
    { id: 'ahorros', title: 'Ahorros', description: 'Fondo de tranquilidad y metas con propósito.' },
    { id: 'inversiones', title: 'Inversiones', description: 'Hacer crecer tus recursos con constancia y visión.' },
  ],
};

const BUILTIN_AREA_ICONS: Record<string, string> = {
  bienestar: 'heart',
  finanzas: 'coin',
  relaciones: 'chat-bubbles',
};

/** Centralized slugifier for user-created categories */
export function slugifyCategoryName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/** Centralized resolver for human-readable category label (built-in or user-created) */
export function getAreaLabel(
  slug?: string | null,
  customCategories?: UserCategory[]
): string {
  if (!slug) return 'Bienestar';
  if (AREA_LABELS[slug]) return AREA_LABELS[slug];
  const found = customCategories?.find(c => c.slug === slug);
  if (found?.name) return found.name;
  const humanized = slug.replace(/[_-]+/g, ' ').trim();
  return humanized ? humanized.charAt(0).toUpperCase() + humanized.slice(1) : slug;
}

/** Centralized resolver for category SVG sprite icon */
export function getAreaIcon(
  slug: string,
  customCategories?: UserCategory[]
): string {
  if (BUILTIN_AREA_ICONS[slug]) return BUILTIN_AREA_ICONS[slug];
  const found = customCategories?.find(c => c.slug === slug);
  return found?.icon || 'sparkle-star';
}

/** Centralized resolver for subtopics of any built-in or custom category */
export function getAreaSubtopics(
  slug: string,
  customCategories?: UserCategory[]
): SubtopicOption[] {
  if (AREA_SUBTOPICS[slug]) return AREA_SUBTOPICS[slug];
  const found = customCategories?.find(c => c.slug === slug);
  if (found?.subtopics && found.subtopics.length > 0) {
    return found.subtopics;
  }
  const catLabel = getAreaLabel(slug, customCategories);
  return [
    {
      id: `${slug}_habitos`,
      title: `Hábitos en ${catLabel}`,
      description: `Acciones semanales sostenibles para avanzar con constancia en ${catLabel.toLowerCase()}.`,
    },
    {
      id: `${slug}_proyectos`,
      title: `Proyectos y metas`,
      description: `Objetivos concretos y medibles dentro de ${catLabel.toLowerCase()}.`,
    },
    {
      id: `${slug}_aprendizaje`,
      title: `Aprendizaje y práctica`,
      description: `Tiempo dedicado a mejorar habilidades y claridad en ${catLabel.toLowerCase()}.`,
    },
  ];
}

/** Centralized builder for filter pill strips (TODOS + built-ins + custom categories) */
export function buildCategoryFilterPills(
  customCategories: UserCategory[] = []
): { id: 'all' | AreaSlug; label: string }[] {
  const base: { id: 'all' | AreaSlug; label: string }[] = [
    { id: 'all', label: 'TODOS' },
    { id: 'relaciones', label: 'RELACIONES' },
    { id: 'bienestar', label: 'BIENESTAR' },
    { id: 'finanzas', label: 'FINANZAS' },
  ];
  for (const cat of customCategories) {
    if (!base.some(b => b.id === cat.slug)) {
      base.push({ id: cat.slug, label: cat.name.toUpperCase() });
    }
  }
  return base;
}

export type LevelIconKey = 'despertar' | 'constructor' | 'arquitecto' | 'maestro';

export interface LevelDefinition {
  level: number;
  name: string;
  subtitle: string;
  minXp: number;
  iconKey: LevelIconKey;
}

export const GAMIFICATION_LEVELS: LevelDefinition[] = [
  { level: 1, name: 'Despertar', subtitle: 'Empieza a tomar conciencia', minXp: 0, iconKey: 'despertar' },
  { level: 2, name: 'Constructor', subtitle: 'Empieza a actuar', minXp: 4500, iconKey: 'constructor' },
  { level: 3, name: 'Arquitecto', subtitle: 'Diseña su vida', minXp: 15000, iconKey: 'arquitecto' },
  { level: 4, name: 'Maestro', subtitle: 'Domina múltiples áreas', minXp: 45000, iconKey: 'maestro' },
];

export function resolveLevelFromXp(xp: number): LevelDefinition {
  let current = GAMIFICATION_LEVELS[0];
  for (const lvl of GAMIFICATION_LEVELS) {
    if (xp >= lvl.minXp) current = lvl;
  }
  return current;
}

export function resolveNextLevelProgress(xp: number): {
  currentLevel: LevelDefinition;
  nextLevel: LevelDefinition | null;
  xpToNext: number;
  progressPct: number;
} {
  const currentLevel = resolveLevelFromXp(xp);
  const nextIdx = GAMIFICATION_LEVELS.findIndex(l => l.level === currentLevel.level) + 1;
  const nextLevel = nextIdx < GAMIFICATION_LEVELS.length ? GAMIFICATION_LEVELS[nextIdx] : null;
  if (!nextLevel) {
    return { currentLevel, nextLevel: null, xpToNext: 0, progressPct: 100 };
  }
  const span = Math.max(1, nextLevel.minXp - currentLevel.minXp);
  const gained = Math.max(0, xp - currentLevel.minXp);
  return {
    currentLevel,
    nextLevel,
    xpToNext: Math.max(0, nextLevel.minXp - xp),
    progressPct: Math.min(100, Math.round((gained / span) * 100)),
  };
}

/** Resolves IANA user timezone (preferences -> runtime browser -> Buenos Aires fallback) */
export function resolveUserTimeZone(preferences?: Pick<UserPreferences, 'timezone'> | null): string {
  const fromPref = preferences?.timezone?.trim();
  if (fromPref) return fromPref;
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) return detected;
  } catch {
    // ignore
  }
  return 'America/Argentina/Buenos_Aires';
}

export function getLocalDateStr(date: Date = new Date(), timeZone?: string): string {
  const tz = timeZone?.trim();
  if (tz) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const y = parts.find(p => p.type === 'year')?.value;
      const m = parts.find(p => p.type === 'month')?.value;
      const d = parts.find(p => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fall back to local Date getters if an invalid timezone string was supplied
    }
  }
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DAYS_ES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const DAYS_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
const MONTHS_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** Parses YYYY-MM-DD at local noon to prevent UTC midnight timezone drift */
export function parseLocalDate(dateInput?: string | Date): Date {
  if (!dateInput) return new Date();
  if (dateInput instanceof Date) return dateInput;
  return new Date(dateInput.length === 10 ? `${dateInput}T12:00:00` : dateInput);
}

export function formatSpanishLongDate(dateInput?: string | Date): string {
  const d = parseLocalDate(dateInput);
  return `${DAYS_ES[d.getDay()]} ${d.getDate()} de ${MONTHS_ES[d.getMonth()]} de ${d.getFullYear()}`;
}

export function formatDayMonthYear(dateInput?: string | Date): string {
  const d = parseLocalDate(dateInput);
  return `${d.getDate()} de ${MONTHS_ES[d.getMonth()]} de ${d.getFullYear()}`;
}

export function formatShortDayMonth(dateInput: string | Date): string {
  const d = parseLocalDate(dateInput);
  return `${DAYS_SHORT_ES[d.getDay()]} ${d.getDate()} de ${MONTHS_ES[d.getMonth()]}`;
}

export function formatMonthYearLabel(dateInput: string | Date): string {
  const d = parseLocalDate(dateInput);
  const m = MONTHS_ES[d.getMonth()];
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${d.getFullYear()}`;
}

export function formatSlashDate(dateStr?: string | null): string {
  if (!dateStr || dateStr.length < 10) return '--/--/----';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Formats YYYY-MM-DD as D/M/YYYY matching Figma Flow 16 ("11/5/1982") */
export function formatCompactSlashDate(dateStr?: string | null): string {
  if (!dateStr || dateStr.length < 10) return '';
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${Number(d)}/${Number(m)}/${y}`;
}

/** Centralized age calculator from YYYY-MM-DD birth_date (reuses parseLocalDate) */
export function calculateAgeFromBirthDate(
  birthDateStr?: string | null,
  referenceDate: Date = new Date()
): number | null {
  if (!birthDateStr || birthDateStr.length < 10) return null;
  const birth = parseLocalDate(birthDateStr.slice(0, 10));
  if (Number.isNaN(birth.getTime())) return null;
  let age = referenceDate.getFullYear() - birth.getFullYear();
  const monthDiff = referenceDate.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && referenceDate.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

export interface MonthDayCell {
  dateStr: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

/** Centralized Monday–Sunday month grid builder for embedded date pickers (Flow 7 & Flow 10) */
export function getMonthCalendarGrid(year: number, monthIndex: number): MonthDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const firstDow = firstOfMonth.getDay();
  const leadingOffset = firstDow === 0 ? 6 : firstDow - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: MonthDayCell[] = [];
  for (let i = leadingOffset - 1; i >= 0; i--) {
    const prevDate = new Date(year, monthIndex, -i, 12, 0, 0);
    cells.push({
      dateStr: getLocalDateStr(prevDate),
      dayNumber: prevDate.getDate(),
      inCurrentMonth: false,
    });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const cur = new Date(year, monthIndex, day, 12, 0, 0);
    cells.push({
      dateStr: getLocalDateStr(cur),
      dayNumber: day,
      inCurrentMonth: true,
    });
  }
  while (cells.length % 7 !== 0) {
    const nextIdx = cells.length - (leadingOffset + daysInMonth) + 1;
    const nextDate = new Date(year, monthIndex + 1, nextIdx, 12, 0, 0);
    cells.push({
      dateStr: getLocalDateStr(nextDate),
      dayNumber: nextDate.getDate(),
      inCurrentMonth: false,
    });
  }
  return cells;
}

export function shiftDateByDays(dateStr: string, deltaDays: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateStr(d);
}

export interface WeekDaySlot {
  dateStr: string;
  dayOfWeek: number;
  number: number;
  shortLabel: string;
  pillLabel: string;
  fullLabel: string;
}

const DAY_PILL_ES = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

/** Centralized Monday–Sunday week builder for any selected YYYY-MM-DD date */
export function getWeekRangeForDate(anchorDateStr?: string): {
  mondayStr: string;
  sundayStr: string;
  days: WeekDaySlot[];
} {
  const anchor = parseLocalDate(anchorDateStr || getLocalDateStr());
  const dow = anchor.getDay();
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() + (dow === 0 ? -6 : 1 - dow));

  const days: WeekDaySlot[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dateStr = getLocalDateStr(d);
    const w = d.getDay();
    days.push({
      dateStr,
      dayOfWeek: w,
      number: d.getDate(),
      shortLabel: DAYS_SHORT_ES[w],
      pillLabel: DAY_PILL_ES[w],
      fullLabel: formatSpanishLongDate(d),
    });
  }

  return {
    mondayStr: days[0].dateStr,
    sundayStr: days[6].dateStr,
    days,
  };
}

export function resolveObjectiveDisplayTitle(
  obj: Objective,
  linkedChallenge?: Challenge
): string {
  return (
    obj.title?.trim() ||
    linkedChallenge?.title?.trim() ||
    obj.topic?.trim() ||
    obj.statement.slice(0, 60)
  );
}

/** Resolves canonical YYYY-MM-DD date key for a DiaryNote */
export function getDiaryNoteDateStr(note: Pick<DiaryNote, 'note_date' | 'created_at'>): string {
  if (note.note_date && note.note_date.length >= 10) {
    return note.note_date.slice(0, 10);
  }
  return getLocalDateStr(parseLocalDate(note.created_at));
}

/* ==========================================================================
   TAREAS PUNTUALES — Types + Centralized Visibility & Weekly Progress Math
   ========================================================================== */

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'pending' | 'paused' | 'completed';
export type TaskLinkMode = 'free' | 'objective' | 'challenge';

export interface ConquoTask {
  id: string;
  user_id: string;
  objective_id: string | null;
  challenge_id: string | null;
  area: AreaSlug | null;
  title: string;
  description: string | null;
  due_date: string | null;
  scheduled_time: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  pause_start?: string | null;
  paused_until?: string | null;
  completed_date?: string | null;
  completed_at?: string | null;
  created_at: string;
}

export interface TaskCreatorLaunchConfig {
  mode?: TaskLinkMode;
  objectiveId?: string | null;
  challengeId?: string | null;
  initialTitle?: string;
  initialArea?: AreaSlug | null;
  initialDueDate?: string | null;
  editingTask?: ConquoTask | null;
}

/** Resolves canonical local YYYY-MM-DD completion date for a completed task */
export function getTaskCompletedDateStr(task: ConquoTask): string | null {
  if (task.status !== 'completed') return null;
  if (task.completed_date && task.completed_date.length >= 10) {
    return task.completed_date.slice(0, 10);
  }
  if (task.completed_at) {
    const parsed = new Date(task.completed_at);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalDateStr(parsed);
    }
  }
  return null;
}

/**
 * Centralized active-list rule for Tasks across Inicio, Objetivos, Desafíos & Tareas:
 * - Pending and paused tasks remain in management lists.
 * - Completed tasks remain visible ONLY on the day they were completed (`completedDay === todayDateStr`)
 *   and disappear automatically from active lists starting the next day.
 */
export function isTaskVisibleInActiveList(
  task: ConquoTask,
  todayDateStr: string = getLocalDateStr()
): boolean {
  if (task.status !== 'completed') return true;
  const completedDay = getTaskCompletedDateStr(task);
  return Boolean(completedDay && completedDay === todayDateStr);
}

/**
 * Visibility rule in Inicio:
 * - Paused tasks do not clutter Inicio.
 * - Completed tasks stay visible ONLY during the day they were completed, disappearing the next day.
 * - Dated pending tasks (`due_date !== null`) appear on that exact `selectedDate`.
 * - Undated pending tasks (`due_date === null`) appear every day until completed.
 */
export function isTaskVisibleOnInicioDate(
  task: ConquoTask,
  selectedDate: string,
  todayDateStr: string = getLocalDateStr()
): boolean {
  if (task.status === 'paused') {
    const pactMeta = parseFutureSelfPactMeta(task.description);
    if (pactMeta?.notUsefulDate) {
      return pactMeta.notUsefulDate === todayDateStr && pactMeta.notUsefulDate === selectedDate;
    }
    return false;
  }
  if (task.status === 'completed') {
    const completedDay = getTaskCompletedDateStr(task);
    return Boolean(completedDay && completedDay === todayDateStr && completedDay === selectedDate);
  }
  if (task.due_date) {
    return task.due_date.slice(0, 10) === selectedDate;
  }
  return true;
}

/** Checks whether a non-paused task belongs to the `[mondayStr, sundayStr]` weekly window */
export function isTaskInWeeklyWindow(
  task: ConquoTask,
  mondayStr: string,
  sundayStr: string
): boolean {
  if (task.status === 'paused') return false;
  if (task.status === 'completed') {
    const cDate = getTaskCompletedDateStr(task);
    return Boolean(cDate && cDate >= mondayStr && cDate <= sundayStr);
  }
  if (task.due_date) {
    const d = task.due_date.slice(0, 10);
    return d >= mondayStr && d <= sundayStr;
  }
  return true;
}

/** Centralized weekly progress percentage for an Area (combines Challenge Habits + Area Tasks) */
export function computeAreaWeeklyProgressPct(params: {
  area: AreaSlug;
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  mondayStr: string;
  sundayStr: string;
}): number {
  const { area, challenges, activityLogs, tasks, mondayStr, sundayStr } = params;
  const areaChallenges = challenges.filter(c => c.area === area && c.status !== 'paused');
  const habitTarget = areaChallenges.reduce(
    (sum, c) =>
      sum +
      c.activities.reduce(
        (s, a) => s + (a.status === 'active' ? a.target_per_week || a.days_of_week.length || 1 : 0),
        0
      ),
    0
  );
  const habitCompleted = activityLogs.filter(
    l =>
      l.completed &&
      l.log_date >= mondayStr &&
      l.log_date <= sundayStr &&
      areaChallenges.some(c => c.id === l.challenge_id)
  ).length;

  const weekAreaTasks = tasks.filter(
    t => t.area === area && isTaskInWeeklyWindow(t, mondayStr, sundayStr)
  );
  const taskTarget = weekAreaTasks.length;
  const taskCompleted = weekAreaTasks.filter(t => t.status === 'completed').length;

  const totalUnits = habitTarget + taskTarget;
  if (totalUnits === 0) return 0;
  return Math.min(100, Math.round(((habitCompleted + taskCompleted) / totalUnits) * 100));
}

/** Centralized weekly stats for a single Challenge (combines its Habits + its Linked Tasks) */
export function computeChallengeWeeklyStats(params: {
  challenge: Challenge;
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  mondayStr: string;
  sundayStr: string;
}): { completedUnits: number; targetUnits: number; pct: number; earnedXp: number } {
  const { challenge, activityLogs, tasks, mondayStr, sundayStr } = params;
  const habitTarget = challenge.activities.reduce(
    (acc, a) => acc + (a.status === 'active' ? a.target_per_week || a.days_of_week.length || 1 : 0),
    0
  );
  const habitCompleted = activityLogs.filter(
    l =>
      l.challenge_id === challenge.id &&
      l.completed &&
      l.log_date >= mondayStr &&
      l.log_date <= sundayStr
  ).length;

  const linkedWeekTasks = tasks.filter(
    t => t.challenge_id === challenge.id && isTaskInWeeklyWindow(t, mondayStr, sundayStr)
  );
  const taskCompleted = linkedWeekTasks.filter(t => t.status === 'completed').length;

  const targetUnits = Math.max(1, habitTarget + linkedWeekTasks.length);
  const completedUnits = habitCompleted + taskCompleted;
  const pct = Math.min(100, Math.round((completedUnits / targetUnits) * 100));
  const earnedXp = habitCompleted * 50 + taskCompleted * 25;

  return { completedUnits, targetUnits, pct, earnedXp };
}

/* ==========================================================================
   RITUAL «TU YO DE +10 AÑOS» (Stanford VHIL + MIT Future You)
   Centralized Domain Types & Subscription Access Rules
   ========================================================================== */

export type FutureSelfSubtlety = 'sutil' | 'natural' | 'sabio';
export type FutureSelfVisualMode = 'photo' | 'editorial_silhouette';
export type FutureSelfFocusMode = 'encuentro' | 'reencuentro_mensual' | 'contraste_piloto';
export type FutureSelfPactResolution = 'pending' | 'completed' | 'rescheduled' | 'not_useful';

export interface FutureSelfTurn {
  id: string;
  role: 'user' | 'future_self';
  content: string;
  focusMode?: FutureSelfFocusMode;
  created_at: string;
}

export interface FutureSelfPactDraft {
  title: string;
  moment: string;
  planB: string;
  area: AreaSlug | null;
  objectiveId: string | null;
  challengeId: string | null;
  dueDate: string;
  linkedExistingTaskId?: string | null;
  linkedExistingActivityId?: string | null;
}

export interface FutureSelfClosureBundle {
  letterTitle: string;
  letterBody: string;
  keyInsight: string;
  pactSuggestion: FutureSelfPactDraft;
}

export interface FutureSelfInProgressDraft {
  encounterId: string;
  startedAt: string;
  visualMode: FutureSelfVisualMode;
  baseAge: number | null;
  horizonYears: number;
  includeDiary: boolean;
  nonNegotiableValue: string;
  biggestDriftFear: string;
  modeFocus: FutureSelfFocusMode;
  syntheticBackstory: string;
  turns: FutureSelfTurn[];
  quickPrompts: string[];
  dilemmaUnderstood?: boolean;
  closureDraft?: FutureSelfClosureBundle | null;
  savedDiaryNoteId?: string | null;
  savedTaskId?: string | null;
  linkedExistingActionLabel?: string | null;
  savedSessionId?: string | null;
}

export interface FutureSelfProfile {
  id: string;
  user_id: string;
  base_age: number | null;
  horizon_years: number;
  visual_mode: FutureSelfVisualMode;
  subtlety: FutureSelfSubtlety;
  include_diary?: boolean;
  source_photo_path: string | null;
  aged_photo_path: string | null;
  source_photo_data_url?: string | null;
  aged_photo_data_url?: string | null;
  non_negotiable_value: string;
  biggest_drift_fear: string;
  synthetic_backstory: string;
  in_progress_draft?: FutureSelfInProgressDraft | null;
  portraits_generated_count: number;
  encounters_completed_count: number;
  last_encounter_at: string | null;
  consent_accepted_at: string | null;
  updated_at: string;
}

export interface FutureSelfSessionRecord {
  id: string;
  user_id: string;
  session_number: number;
  horizon_years: number;
  mode_focus: FutureSelfFocusMode;
  turns: FutureSelfTurn[];
  key_insight: string | null;
  letter_title: string | null;
  letter_body: string | null;
  pact_title: string | null;
  saved_diary_note_id: string | null;
  created_task_id: string | null;
  created_at: string;
}

export interface FutureSelfMetricRecord {
  encounterId: string;
  visualMode: FutureSelfVisualMode;
  diaryIncluded: boolean;
  startedAt: string;
  pactChosenAt: string | null;
  pactTaskId: string | null;
  pactResolution: FutureSelfPactResolution | null;
  pactCompletedAt: string | null;
  completedWithin7d: boolean;
}

export interface FutureSelfCohortMetrics {
  starts: number;
  pactsChosen: number;
  pactsCompletedWithin7d: number;
}

export interface FutureSelfDescriptiveSummary {
  withPhoto: FutureSelfCohortMetrics;
  withoutPhoto: FutureSelfCohortMetrics;
  total: FutureSelfCohortMetrics;
}

export interface ParsedFutureSelfPactMeta {
  isFutureSelfPact: true;
  moment: string | null;
  planB: string | null;
  notUsefulDate: string | null;
  cleanSummary: string;
}

const PACT_MARKER = '[Pacto +10]';

export function formatFutureSelfPactDescription(params: {
  moment?: string | null;
  planB?: string | null;
  notUsefulDate?: string | null;
}): string {
  const parts: string[] = [];
  if (params.moment?.trim()) {
    parts.push(`Momento: ${params.moment.trim()}`);
  }
  if (params.planB?.trim()) {
    parts.push(`Plan B: ${params.planB.trim()}`);
  }
  parts.push(PACT_MARKER);
  if (params.notUsefulDate?.trim()) {
    parts.push(`[No me sirvió:${params.notUsefulDate.trim().slice(0, 10)}]`);
  }
  return parts.join(' · ');
}

export function parseFutureSelfPactMeta(
  description?: string | null
): ParsedFutureSelfPactMeta | null {
  if (!description || !description.includes(PACT_MARKER)) return null;
  const notUsefulMatch = description.match(/\[No me sirvi[oó]:(\d{4}-\d{2}-\d{2})\]/i);
  const withoutTags = description
    .replace(PACT_MARKER, '')
    .replace(/\[No me sirvi[oó]:\d{4}-\d{2}-\d{2}\]/gi, '')
    .replace(/\s*·\s*$/, '')
    .trim();

  const momentMatch = withoutTags.match(/Momento:\s*([^·]+)/i);
  const planBMatch = withoutTags.match(/Plan B:\s*([^·]+)/i);

  const moment = momentMatch?.[1]?.trim() || null;
  const planB = planBMatch?.[1]?.trim() || null;
  const summaryParts = [
    moment ? `Momento: ${moment}` : null,
    planB ? `Plan B: ${planB}` : null,
  ].filter(Boolean);

  return {
    isFutureSelfPact: true,
    moment,
    planB,
    notUsefulDate: notUsefulMatch?.[1] || null,
    cleanSummary: summaryParts.join(' · ') || withoutTags,
  };
}

export interface FutureSelfAccessState {
  isPro: boolean;
  canStartNewEncounter: boolean;
  canGeneratePortrait: boolean;
  remainingPortraits: number;
  daysSinceLastEncounter: number | null;
  statusBadge: string;
}

/**
 * Centralized Free vs. Conquo Pro access rule for «Tu Yo de +10 Años»:
 * - Free plan: 1 full encounter included (with up to 2 portrait generations so user can adjust subtlety once).
 * - Conquo Pro (monthly/annual): Monthly re-encounters, autopilot contrast mode & up to 8 portraits.
 */
export function resolveFutureSelfAccessState(
  subscriptionPlan?: SubscriptionPlanId | null,
  profile?: FutureSelfProfile | null
): FutureSelfAccessState {
  const isPro = subscriptionPlan === 'monthly' || subscriptionPlan === 'annual';
  const encounters = profile?.encounters_completed_count ?? 0;
  const portraitsUsed = profile?.portraits_generated_count ?? 0;
  const maxPortraits = isPro ? 24 : 6;
  const remainingPortraits = Math.max(0, maxPortraits - portraitsUsed);

  let daysSinceLastEncounter: number | null = null;
  if (profile?.last_encounter_at) {
    const lastMs = new Date(profile.last_encounter_at).getTime();
    if (!Number.isNaN(lastMs)) {
      daysSinceLastEncounter = Math.max(0, Math.floor((Date.now() - lastMs) / 86_400_000));
    }
  }

  const canStartNewEncounter = isPro || encounters < 1;
  const canGeneratePortrait = remainingPortraits > 0;

  let statusBadge = '1 encuentro incluido';
  if (encounters > 0) {
    statusBadge = isPro ? `Conquo Pro · ${encounters} encuentro${encounters === 1 ? '' : 's'}` : 'Tu espejo +10 listo';
  } else if (isPro) {
    statusBadge = 'Incluido en Pro';
  }

  return {
    isPro,
    canStartNewEncounter,
    canGeneratePortrait,
    remainingPortraits,
    daysSinceLastEncounter,
    statusBadge,
  };
}
