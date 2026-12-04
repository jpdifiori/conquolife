/* ==========================================================================
   Centralized Gemini Client & Portfolio Analyzer for Conqui Specialist Agents
   Routes all AI calls through the authenticated `conqui-ai` Supabase Edge
   Function so GEMINI_API_KEY never touches the client bundle.
   ========================================================================== */

import { supabase } from '../../lib/supabase';
import {
  getAreaLabel,
  type AreaSlug,
  type Challenge,
  type FutureSelfSubtlety,
} from '../../types/conquo';
import type { GeneratedChallengeDraft, PortfolioDiagnosis } from './types';

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export type ConquiVoiceMode = 'conqui_coach' | 'future_self';

/**
 * Directiva centralizada de Personalidad y Valores Oficiales de Marca
 * (Manual de Marca Conquo v1.0 — Págs. 6 y 7).
 * Se inyecta automáticamente en todas las llamadas estructuradas y conversacionales de Conqui IA.
 */
export const CONQUO_BRAND_VOICE_DIRECTIVE = `IDENTIDAD Y VOZ OFICIAL DE CONQUO (Manual de Marca v1.0):
- Esencia: "Salir del piloto automático. Conquo hace foco. Escucha. Acompaña. Impulsa."
- Personalidad (5 rasgos):
  1. Amigable: cercana, cálida y accesible; acompaña como un aliado cotidiano, nunca distante.
  2. Clara: traduce lo complejo en pasos simples, concretos y accionables.
  3. Empoderadora: devuelve el control al usuario sobre sus decisiones diarias.
  4. Exigente pero sin juicio: invita al compromiso real sin culpa, presión tóxica ni castigo.
  5. Moderna: actual, fresca, humana y consciente.
- Valores irrenunciables (6 pilares):
  1. Autoconciencia (observar antes de actuar).
  2. Acción diaria ("Win the day, every day": pequeños pasos sostenidos).
  3. Responsabilidad personal (enfocar en lo que depende 100% del usuario).
  4. Claridad y foco (menos ruido, más intención).
  5. Progreso sostenible (constancia realista sobre rachas extremas).
  6. Sistema sobre motivación (diseñar estructura que funcione incluso sin ganas).`;

/**
 * Directiva ética y psicológica para el Ritual «Tu Yo de +10 Años»
 * (Stanford VHIL Future Self-Continuity + MIT Future You + Valores Conquo).
 */
export const CONQUO_FUTURE_SELF_ETHICS_DIRECTIVE = `REGLAS DE VOZ, DATOS Y AUTONOMÍA — «TU YO DE +10 AÑOS»:
- Punto de vista y tono: Primera persona, voseo argentino natural y frases cortas. Imaginás un futuro cotidiano posible, NO una predicción ni una vida perfecta. Prohibido el tono de gurú, autoayuda grandilocuente o elogios genéricos ("qué orgullo enorme", "qué emoción verte").
- CERO HECHOS INVENTADOS: Prohibido afirmar logros futuros como hechos consumados (nunca digas "corrimos la carrera", "cruzamos la meta", "logramos libertad financiera"). Hablá de una escena cotidiana posible ("Me imagino volviendo de entrenar y llegando a cenar tranquilo...").
- EDAD: Si no se informó una edad numérica, NO inventes ni menciones ninguna edad.
- AUTONOMÍA Y UNA PREGUNTA POR TURNO: Ayudá a elegir, no a obedecer. Hacé UNA SOLA pregunta por mensaje (máximo un signo "?"). Reflejá el dilema en las palabras del usuario, preguntá qué lo traba y pedile PRIMERO su propia idea. Solo si dice que no sabe o pide opciones, ofrecé hasta 2 opciones chicas y realistas (incluyendo descansar, reprogramar o cerrar sin compromiso).
- SEPARACIÓN ESTRICTA DE DATOS: Nunca calcules ni deduzcas métricas desde el Diario ni desde el nombre de un hábito. Usá únicamente los valores ya calculados provistos en "LO QUE REGISTRASTE". Si falta un dato numérico, decí literalmente "No tengo kilómetros registrados" sin convertirlo en cero ni asumir que no entrenó. Nunca atribuyas una nota antigua del Diario a lo que pasó hoy ni traigas detalles íntimos ajenos al dilema.`;

function applyVoiceDirective(
  systemInstruction: string,
  voiceMode: ConquiVoiceMode = 'conqui_coach'
): string {
  if (voiceMode === 'future_self') {
    if (systemInstruction.includes('REGLAS DE VOZ, DATOS Y AUTONOMÍA')) {
      return systemInstruction;
    }
    return `${systemInstruction.trim()}\n\n${CONQUO_FUTURE_SELF_ETHICS_DIRECTIVE}`;
  }
  if (systemInstruction.includes('IDENTIDAD Y VOZ OFICIAL DE CONQUO')) {
    return systemInstruction;
  }
  return `${systemInstruction.trim()}\n\n${CONQUO_BRAND_VOICE_DIRECTIVE}`;
}

async function invokeConquiEdge(
  payload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await supabase.functions.invoke('conqui-ai', {
        body: payload,
      });

      if (!error && data?.success) {
        return data as Record<string, unknown>;
      }

      if (attempt === 0) {
        await supabase.auth.refreshSession().catch(() => null);
        continue;
      }

      if (error) {
        console.warn('[Conqui Agent] Edge Function fallback:', error.message);
      }
      return null;
    } catch (err) {
      if (attempt === 0) {
        await supabase.auth.refreshSession().catch(() => null);
        continue;
      }
      console.warn('[Conqui Agent] Error invocando conqui-ai:', err);
      return null;
    }
  }
  return null;
}

export async function callGeminiStructured<T>(params: {
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  responseSchema: Record<string, unknown>;
  temperature?: number;
  voiceMode?: ConquiVoiceMode;
}): Promise<T | null> {
  const res = await invokeConquiEdge({
    mode: 'structured',
    systemInstruction: applyVoiceDirective(params.systemInstruction, params.voiceMode),
    contents: params.contents,
    responseSchema: params.responseSchema,
    temperature: params.temperature ?? 0.55,
  });

  if (!res?.data) return null;
  return res.data as T;
}

export async function callGeminiText(params: {
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  temperature?: number;
  voiceMode?: ConquiVoiceMode;
}): Promise<string | null> {
  const res = await invokeConquiEdge({
    mode: 'text',
    systemInstruction: applyVoiceDirective(params.systemInstruction, params.voiceMode),
    contents: params.contents,
    temperature: params.temperature ?? 0.65,
  });

  if (typeof res?.text !== 'string') return null;
  return res.text.trim() || null;
}

export async function callGeminiFuturePortrait(params: {
  imageBase64: string;
  mimeType: string;
  baseAge: number;
  targetAge: number;
  subtlety: FutureSelfSubtlety;
  genderHint?: string | null;
}): Promise<{ dataUrl: string; mimeType: string; model: string } | null> {
  const res = await invokeConquiEdge({
    mode: 'future_portrait',
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
    baseAge: params.baseAge,
    targetAge: params.targetAge,
    subtlety: params.subtlety,
    genderHint: params.genderHint || undefined,
  });

  if (typeof res?.imageBase64 !== 'string' || !res.imageBase64) {
    return null;
  }
  const mime = typeof res.mimeType === 'string' && res.mimeType ? res.mimeType : 'image/png';
  return {
    dataUrl: `data:${mime};base64,${res.imageBase64}`,
    mimeType: mime,
    model: typeof res.model === 'string' ? res.model : 'gemini-image',
  };
}

/**
 * Shared deterministic portfolio analyzer used by all 3 specialist agents
 * to compute weekly load balance, detect existing challenges in the same area,
 * and prevent duplicate habits.
 */
export function buildAreaPortfolioDiagnosis(
  area: AreaSlug,
  challenges: Challenge[] = []
): PortfolioDiagnosis {
  const active = challenges.filter(c => c.status === 'active');
  const activeInSameArea = active.filter(c => c.area === area).length;

  const dayLoad: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const existingLines: string[] = [];
  const existingTitles: string[] = [];

  for (const ch of active) {
    existingTitles.push(ch.title);
    const acts = ch.activities.filter(a => a.status === 'active');
    for (const a of acts) {
      for (const d of a.days_of_week) {
        dayLoad[d] = (dayLoad[d] || 0) + 1;
      }
    }
    existingLines.push(
      `- [${getAreaLabel(ch.area)}] "${ch.title}" (Objetivo: ${ch.objective?.statement || ch.title}) · Actividades: ${
        acts.map(a => a.title).join('; ') || 'ninguna'
      }`
    );
  }

  const sortedDays = [1, 2, 3, 4, 5, 6, 0].sort((a, b) => dayLoad[a] - dayLoad[b]);
  const leastLoadedDays = sortedDays.slice(0, 3);
  const mostLoadedDays = sortedDays.filter(d => dayLoad[d] >= 2);

  if (active.length === 0) {
    return {
      activeInSameArea: 0,
      totalActiveChallenges: 0,
      leastLoadedDays: [1, 3, 5],
      mostLoadedDays: [],
      existingTitles: [],
      schedulingDirective:
        'Este es el primer desafío activo del usuario: tenés libertad total de días, priorizando empezar liviano para garantizar su primera victoria.',
    };
  }

  const loadStr = [1, 2, 3, 4, 5, 6, 0]
    .map(d => `${DAY_NAMES[d]}:${dayLoad[d]}`)
    .join(', ');

  return {
    activeInSameArea,
    totalActiveChallenges: active.length,
    leastLoadedDays,
    mostLoadedDays,
    existingTitles,
    schedulingDirective: `DESAFÍOS ACTIVOS ACTUALES (${active.length} total, ${activeInSameArea} en ${getAreaLabel(area)}):
${existingLines.join('\n')}
Carga semanal actual por día: ${loadStr}.
Días más livianos recomendados para anclar nuevas acciones: ${leastLoadedDays.map(d => DAY_NAMES[d]).join(', ')}.
${
  active.length >= 2
    ? 'ATENCIÓN DE CARGA: El usuario ya sostiene 2 o más desafíos activos; diseñá acciones breves (10-15 min) y de baja fricción para no abrumarlo.'
    : ''
}`,
  };
}

export function sanitizeChallengeDraft(draft: GeneratedChallengeDraft): GeneratedChallengeDraft {
  const normalizedActivities = (draft.activities || []).slice(0, 7).map(act => {
    const validDays = Array.from(
      new Set((act.days_of_week || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    );
    const safeDays = validDays.length > 0 ? validDays : [1, 3, 5];
    const rawPlanned = act.planned_quantity;
    const safePlanned =
      rawPlanned != null && Number.isFinite(Number(rawPlanned)) && Number(rawPlanned) > 0
        ? Number(rawPlanned)
        : null;

    return {
      title: (act.title || 'Acción consciente').trim(),
      description: (act.description || '').trim(),
      days_of_week: safeDays,
      target_per_week: safeDays.length,
      scheduled_time: act.scheduled_time?.trim() || null,
      action_kind: act.action_kind || 'session',
      metric_key: act.metric_key?.trim() || null,
      metric_label: act.metric_label?.trim() || null,
      quantity_unit: act.quantity_unit?.trim() || null,
      planned_quantity: safePlanned,
      log_mode: act.log_mode || (safePlanned != null || act.quantity_unit ? 'quantity_note' : 'check_note'),
    };
  });

  const cleanNumberOrNull = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  return {
    title: (draft.title || 'Mi nuevo desafío').trim(),
    objectiveTitle: draft.objectiveTitle?.trim() || undefined,
    statement: (draft.statement || '').trim(),
    motivation: (draft.motivation || '').trim(),
    coachSummary: (draft.coachSummary || '').trim(),
    frontLabel: draft.frontLabel?.trim() || null,
    verifiableOutcome: draft.verifiableOutcome?.trim() || null,
    startDate: draft.startDate?.trim() || null,
    endDate: draft.endDate?.trim() || null,
    durationWeeks: draft.durationWeeks || 4,
    weeklyPlan: Array.isArray(draft.weeklyPlan) ? draft.weeklyPlan.slice(0, 6) : undefined,
    targetDate: draft.targetDate?.trim() || null,
    targetDateTbd: Boolean(draft.targetDateTbd),
    targetPeriodLabel: draft.targetPeriodLabel?.trim() || null,
    successCriteria: draft.successCriteria?.trim() || null,
    isMeasurable: Boolean(draft.isMeasurable),
    metricName: draft.metricName?.trim() || null,
    metricUnit: draft.metricUnit?.trim() || null,
    baselineValue: cleanNumberOrNull(draft.baselineValue),
    targetValue: cleanNumberOrNull(draft.targetValue),
    milestones: Array.isArray(draft.milestones) ? draft.milestones : undefined,
    activities: normalizedActivities,
    oneOffTasks: Array.isArray(draft.oneOffTasks)
      ? draft.oneOffTasks
          .filter(t => Boolean(t?.title?.trim()))
          .map(t => ({
            title: t.title.trim(),
            due_date: t.due_date?.trim() || null,
          }))
      : undefined,
    resources: (draft.resources || []).slice(0, 4).map(r => ({
      title: (r.title || 'Recurso semanal').trim(),
      content: (r.content || '').trim(),
    })),
  };
}
