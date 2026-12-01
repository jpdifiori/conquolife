/* ==========================================================================
   Centralized Gemini Client & Portfolio Analyzer for Conqui Specialist Agents
   Routes all AI calls through the authenticated `conqui-ai` Supabase Edge
   Function so GEMINI_API_KEY never touches the client bundle.
   ========================================================================== */

import { supabase } from '../../lib/supabase';
import { getAreaLabel, type AreaSlug, type Challenge } from '../../types/conquo';
import type { GeneratedChallengeDraft, PortfolioDiagnosis } from './types';

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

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

function withBrandVoice(systemInstruction: string): string {
  if (systemInstruction.includes('IDENTIDAD Y VOZ OFICIAL DE CONQUO')) {
    return systemInstruction;
  }
  return `${systemInstruction.trim()}\n\n${CONQUO_BRAND_VOICE_DIRECTIVE}`;
}

export async function callGeminiStructured<T>(params: {
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  responseSchema: Record<string, unknown>;
  temperature?: number;
}): Promise<T | null> {
  try {
    const { data, error } = await supabase.functions.invoke('conqui-ai', {
      body: {
        mode: 'structured',
        systemInstruction: withBrandVoice(params.systemInstruction),
        contents: params.contents,
        responseSchema: params.responseSchema,
        temperature: params.temperature ?? 0.55,
      },
    });

    if (error || !data?.success || !data?.data) {
      if (error) {
        console.warn('[Conqui Agent] Edge Function structured fallback:', error.message);
      }
      return null;
    }

    return data.data as T;
  } catch (err) {
    console.warn('[Conqui Agent] Error invocando conqui-ai (structured):', err);
    return null;
  }
}

export async function callGeminiText(params: {
  systemInstruction: string;
  contents: { role: 'user' | 'model'; parts: { text: string }[] }[];
  temperature?: number;
}): Promise<string | null> {
  try {
    const { data, error } = await supabase.functions.invoke('conqui-ai', {
      body: {
        mode: 'text',
        systemInstruction: withBrandVoice(params.systemInstruction),
        contents: params.contents,
        temperature: params.temperature ?? 0.65,
      },
    });

    if (error || !data?.success || typeof data?.text !== 'string') {
      if (error) {
        console.warn('[Conqui Agent] Edge Function text fallback:', error.message);
      }
      return null;
    }

    return data.text.trim() || null;
  } catch (err) {
    console.warn('[Conqui Agent] Error invocando conqui-ai (text):', err);
    return null;
  }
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
  const normalizedActivities = (draft.activities || []).slice(0, 5).map(act => {
    const validDays = Array.from(
      new Set((act.days_of_week || []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))
    );
    const safeDays = validDays.length > 0 ? validDays : [1, 3, 5];
    return {
      title: (act.title || 'Acción consciente').trim(),
      description: (act.description || '').trim(),
      days_of_week: safeDays,
      target_per_week: safeDays.length,
    };
  });

  return {
    title: (draft.title || 'Mi nuevo desafío').trim(),
    statement: (draft.statement || '').trim(),
    motivation: (draft.motivation || '').trim(),
    coachSummary: (draft.coachSummary || '').trim(),
    activities: normalizedActivities,
    resources: (draft.resources || []).slice(0, 4).map(r => ({
      title: (r.title || 'Recurso semanal').trim(),
      content: (r.content || '').trim(),
    })),
  };
}
