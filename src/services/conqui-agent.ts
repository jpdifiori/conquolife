/* ==========================================================================
   Conqui Agent Orchestrator — Orquestador de los 3 Agentes de Objetivos
   Enruta cada flujo al agente especialista dueño de su área:
   - `relaciones` -> `relacionesAgent` (Vínculos Conscientes y Límites Sanos)
   - `bienestar`  -> `bienestarAgent`  (Energía, Calma y Hábitos Sostenibles)
   - `finanzas`   -> `finanzasAgent`   (Finanzas Conscientes y Prioridad Financiera)
   + Categorías personalizadas (`+`)

   Reglas operativas clave:
   1. Separa resultado deseado (Objetivo) del hábito/bloque mensual de 4 semanas (Desafío).
   2. Pregunta SOLO por los datos que falten entre: fecha o plazo, punto de partida y disponibilidad.
   3. Anti-alucinación estricta: si falta el volumen actual, deja `planned_quantity = null`
      ("por definir"); NUNCA inventa una carga de entrenamiento, peso objetivo ni pauta nutricional.
   4. En chat y revisión semanal, responde con los registros vivos ("Hoy" + "Esta semana")
      sin modificar automáticamente el plan aprobado.
   ========================================================================== */

import {
  buildDayAgenda,
  buildLiveConquiExecutionContext,
  computeWeeklyExecutionReport,
  formatMetricNumber,
  getOccurrenceStatusPresentation,
  inferActivityDiscipline,
  resolveChallengeBlockTimeline,
} from '../lib/execution-engine';
import {
  getAreaLabel,
  getLocalDateStr,
  resolveObjectiveDisplayTitle,
  type ActivityLog,
  type AreaSlug,
  type BuiltinAreaSlug,
  type Challenge,
  type ConquiMessage,
  type ConquoTask,
  type Objective,
  type UserCategory,
  type UserGamification,
} from '../types/conquo';
import { bienestarAgent } from './agents/bienestar-agent';
import { finanzasAgent } from './agents/finanzas-agent';
import {
  buildAreaPortfolioDiagnosis,
  callGeminiStructured,
  callGeminiText,
  sanitizeChallengeDraft,
} from './agents/gemini-client';
import { relacionesAgent } from './agents/relaciones-agent';
import {
  TOTAL_INTERVIEW_QUESTIONS,
  type AreaObjectiveAgent,
  type ConquiInterviewNext,
  type ConquiInterviewStart,
  type GeneratedChallengeDraft,
  type InterviewTurnItem,
  type ObjectiveRefinementSuggestion,
} from './agents/types';

export {
  TOTAL_INTERVIEW_QUESTIONS,
  bienestarAgent,
  finanzasAgent,
  relacionesAgent,
  type AreaObjectiveAgent,
  type ConquiInterviewNext,
  type ConquiInterviewStart,
  type GeneratedChallengeDraft,
  type InterviewTurnItem,
  type ObjectiveRefinementSuggestion,
};

export type MissingCreatorField = 'deadline' | 'baseline' | 'availability';

export interface CreatorIntakeSnapshot {
  rawObjective: string;
  supportingHabit?: string;
  frontLabel?: string;
  successCriteria?: string;
  targetDate?: string | null;
  targetDateTbd?: boolean;
  targetPeriodLabel?: string | null;
  baselineNote?: string;
  baselineValue?: number | null;
  availabilityNote?: string;
  parentObjective?: Objective;
}

/** Registro central de los 3 agentes especialistas dueños de cada área vital */
export const OBJECTIVE_AGENTS: Record<BuiltinAreaSlug, AreaObjectiveAgent> = {
  relaciones: relacionesAgent,
  bienestar: bienestarAgent,
  finanzas: finanzasAgent,
};

function buildCustomAreaAgent(area: AreaSlug, customLabel?: string): AreaObjectiveAgent {
  const label = customLabel || getAreaLabel(area);
  const defaultGuide = {
    focus: `Convertir tu intención en ${label} en micro-acciones semanales sostenibles y medibles.`,
    commonPitfall: `Plantear metas vagas o demasiado exigentes desde el día uno en ${label.toLowerCase()}.`,
    starterExamples: [
      `Lograr un avance concreto y verificable en ${label.toLowerCase()} este trimestre.`,
      `Consolidar un resultado claro en ${label.toLowerCase()} sosteniendo bloques semanales.`,
      `Completar mi próximo hito importante en ${label.toLowerCase()}.`,
    ],
  };

  return {
    area,
    specialistTitle: `Coach Consciente de ${label}`,
    methodologySummary: `Diseño conductual progresivo y bloques de 4 semanas aplicados a ${label}`,
    systemPrompt: `Sos el Coach Especialista de Conqui para el área personalizada "${label}".
Ayudás al usuario a separar el resultado deseado (Objetivo) del hábito mensual que lo apoya (Desafío de 4 semanas), sin inventar cargas ni metas que el usuario no haya definido.`,
    subtopicGuides: { default: defaultGuide },
    interviewStepGuides: {
      1: `Consultá la fecha objetivo o plazo estimado (o si la fecha está por confirmar).`,
      2: `Consultá cuál es su punto de partida actual en ${label}.`,
      3: `Consultá qué días u horarios de la semana tiene disponibles.`,
      4: `Definí el hábito concreto de apoyo.`,
      5: `Validá cómo registrará cada avance.`,
    },
    fourWeekBlueprint: [
      `Semana 1 · Base y organización inicial en ${label}.`,
      `Semana 2 · Constancia en los días elegidos.`,
      `Semana 3 · Consolidación y registro real.`,
      `Semana 4 · Evaluación del bloque de 4 semanas.`,
    ],
    fallbackQuestions: {
      2: {
        q: `¿Cuál es hoy tu punto de partida actual en ${label.toLowerCase()}?`,
        chips: ['Arranco desde cero', 'Vengo con base irregular', 'Ya tengo constancia previa'],
        tip: 'Conocer tu base real evita inventar cargas o metas irreales.',
      },
      3: {
        q: '¿Qué días de la semana tenés disponibilidad real para sostener este bloque?',
        chips: ['Martes, jueves y sábado', 'Lunes, miércoles y viernes', '2 días entre semana'],
        tip: 'Ajustar el plan a tu agenda real evita reprogramaciones innecesarias.',
      },
      4: {
        q: '¿Tenés una fecha objetivo definida o preferís dejarla por confirmar?',
        chips: ['En 3 meses', 'Este año (fecha por confirmar)', 'Fin de mes'],
        tip: 'Podés indicar una fecha exacta o dejarla por confirmar.',
      },
      5: {
        q: '¿Qué paso puntual previo necesitás destrabar esta semana?',
        chips: ['Organizar materiales', 'Consultar un profesional', 'Ninguno, ir directo a las sesiones'],
        tip: 'Separamos tareas únicas de las sesiones recurrentes.',
      },
    },
    getSubtopicGuide: (topic: string) => ({
      ...defaultGuide,
      starterExamples: [
        `Alcanzar mi meta principal en ${topic.toLowerCase()} (${label}).`,
        ...defaultGuide.starterExamples.slice(0, 2),
      ],
    }),
    diagnosePortfolio: (challenges?: Challenge[]) => buildAreaPortfolioDiagnosis(area, challenges),
  };
}

export function getObjectiveAgent(area: AreaSlug, customLabel?: string): AreaObjectiveAgent {
  if (area === 'relaciones' || area === 'bienestar' || area === 'finanzas') {
    return OBJECTIVE_AGENTS[area as BuiltinAreaSlug];
  }
  return buildCustomAreaAgent(area, customLabel);
}

export function getSubtopicStarterIdeas(
  area: AreaSlug,
  topic: string,
  customLabel?: string
): string[] {
  return getObjectiveAgent(area, customLabel).getSubtopicGuide(topic).starterExamples;
}

export function detectRelevantAreasForMessage(text: string): AreaSlug[] {
  const lower = text.toLowerCase();
  const matched: AreaSlug[] = [];

  if (
    /(pareja|novi[oa]|espos[oa]|familia|hij[oa]|padres|amig[oa]|vínculo|vinculo|jefe|equipo|límites|limites|comunicaci|discusi|relaci)/.test(
      lower
    )
  ) {
    matched.push('relaciones');
  }
  if (
    /(salud|dormir|sueño|sueno|ansiedad|estrés|estres|energía|energia|entrenar|correr|carrera|cruce|fuerza|nutrici|alimentaci|gimnasio|caminar|descans|hábito|habito|bienestar)/.test(
      lower
    )
  ) {
    matched.push('bienestar');
  }
  if (
    /(plata|dinero|gasto|ahorr|inversi|sueldo|ingreso|deuda|tarjeta|presupuesto|cuota|finanza|cobrar|cliente|precio|comprar)/.test(
      lower
    )
  ) {
    matched.push('finanzas');
  }

  return matched.length > 0 ? matched : ['relaciones', 'bienestar', 'finanzas'];
}

/**
 * Determina exactamente cuáles de los 3 datos clave faltan:
 * 1) `deadline` (fecha o plazo)
 * 2) `baseline` (punto de partida / volumen actual)
 * 3) `availability` (disponibilidad semanal)
 */
export function computeMissingCreatorFields(
  intake: CreatorIntakeSnapshot
): MissingCreatorField[] {
  const combined = `${intake.rawObjective || ''} ${intake.supportingHabit || ''} ${
    intake.baselineNote || ''
  } ${intake.availabilityNote || ''} ${intake.targetPeriodLabel || ''}`.toLowerCase();

  const hasDeadline =
    Boolean(intake.targetDate) ||
    Boolean(intake.targetDateTbd) ||
    Boolean(intake.targetPeriodLabel?.trim()) ||
    Boolean(intake.parentObjective?.target_date) ||
    Boolean(intake.parentObjective?.target_date_tbd) ||
    Boolean(intake.parentObjective?.target_period_label) ||
    /\b(202[6-9]|203\d|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|por confirmar|en \d+\s*(mes|meses|semanas|año|años)|este mes|este año|fin de año)\b/.test(
      combined
    );

  const hasBaseline =
    Boolean(intake.baselineNote?.trim()) ||
    intake.baselineValue != null ||
    intake.parentObjective?.baseline_value != null ||
    /\b(arranco de cero|desde cero|sin experiencia|actualmente|hoy corro|hoy hago|vengo corriendo|vengo haciendo|\d+\s*(km|k\b|veces por semana|sesiones|usd|pesos|horas|min))\b/.test(
      combined
    );

  const hasAvailability =
    Boolean(intake.availabilityNote?.trim()) ||
    /\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|fines de semana|entre semana|\d+\s*(d[ií]as|veces)\s*(por|a la)\s*semana|mañana|tarde|noche)\b/.test(
      combined
    );

  const missing: MissingCreatorField[] = [];
  if (!hasDeadline) missing.push('deadline');
  if (!hasBaseline) missing.push('baseline');
  if (!hasAvailability) missing.push('availability');
  return missing;
}

export function buildMissingFieldPrompt(
  field: MissingCreatorField,
  area: AreaSlug,
  topic: string
): { question: string; quickSuggestions: string[]; coachTip: string } {
  if (field === 'deadline') {
    return {
      question:
        '¿Tenés una fecha objetivo o plazo definido, o preferís dejar la fecha por confirmar?',
      quickSuggestions: [
        'Fecha por confirmar (2027)',
        'En 3 meses',
        'Para diciembre de este año',
      ],
      coachTip:
        'Separar el horizonte del objetivo nos permite armar bloques mensuales de 4 semanas realistas.',
    };
  }
  if (field === 'baseline') {
    const isFitness =
      area === 'bienestar' ||
      /correr|carrera|trail|cruce|entrenar|fuerza|deporte|salud/i.test(topic);
    return {
      question: isFitness
        ? '¿Cuál es tu punto de partida hoy? (ej. cuánto corrés o entrenás actualmente, o si preferís dejar el volumen por definir)'
        : `¿Cuál es tu punto de partida actual hoy respecto a ${topic.toLowerCase() || 'este objetivo'}?`,
      quickSuggestions: isFitness
        ? [
            'Aún no sé mi volumen (dejar km por definir)',
            'Corro 2 veces por semana (~10 km totales)',
            'Arranco desde cero sin base reciente',
          ]
        : [
            'Arranco desde cero',
            'Vengo haciéndolo de forma irregular',
            'Ya tengo una base y quiero ordenarla',
          ],
      coachTip:
        'Si todavía no tenés medido tu volumen actual, dejamos las cantidades por definir sin inventar cargas.',
    };
  }
  return {
    question: '¿Qué días de la semana y en qué franja tenés disponibilidad real para accionar?',
    quickSuggestions: [
      'Martes, jueves y domingo',
      'Lunes, miércoles y viernes',
      '2 días entre semana y sábado',
    ],
    coachTip: 'Elegir tus días reales nos permite detectar choques en tu calendario antes de guardar.',
  };
}

/**
 * Guardrail determinístico anti-alucinación (Sección 4.2):
 * - Si el usuario NO indicó un volumen numérico explícito (ej. km actuales/semanales, monto, minutos),
 *   deja `planned_quantity = null` ("por definir") en lugar de inventar cargas (ej. 8 km, 15 km),
 *   pesos objetivo o prescripciones nutricionales.
 */
export function enforceAntiHallucinationOnDraft(
  draft: GeneratedChallengeDraft,
  userCorpus: string,
  hasExplicitNumericVolume: boolean
): GeneratedChallengeDraft {
  const lowerCorpus = userCorpus.toLowerCase();
  const userStatedDistance =
    hasExplicitNumericVolume ||
    /\b\d+([.,]\d+)?\s*(km|kil[oó]metros|k\b)\b/i.test(lowerCorpus);
  const userExplicitlySaidTbd =
    /\b(por definir|no s[eé] mi volumen|sin volumen|a definir)\b/i.test(lowerCorpus);

  const userStatedWeight = /\b\d+([.,]\d+)?\s*(kg|kilos)\b/i.test(lowerCorpus);

  const safeActivities = draft.activities.map(act => {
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
      { title: draft.title, front_label: draft.frontLabel || null, area: 'bienestar' }
    );

    let nextPlannedQty = act.planned_quantity ?? null;
    let nextUnit = act.quantity_unit || disc.quantityUnit || null;

    if (disc.metricKey === 'carrera' || disc.actionKind === 'run') {
      nextUnit = nextUnit || 'km';
      if (!userStatedDistance || userExplicitlySaidTbd) {
        nextPlannedQty = null; // Leave km por definir!
      }
    } else if (disc.metricKey === 'alimentacion' || disc.actionKind === 'nutrition') {
      // Never invent clinical grams/calories unless user explicitly wrote them
      if (!/\b\d+\s*(kcal|calor[ií]as|g\b|gramos)\b/i.test(lowerCorpus)) {
        nextPlannedQty = null;
        nextUnit = null;
      }
    } else if (!hasExplicitNumericVolume && nextPlannedQty != null) {
      const unitRegex = nextUnit
        ? new RegExp(`\\b\\d+([.,]\\d+)?\\s*${nextUnit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
        : null;
      if (!unitRegex || !unitRegex.test(lowerCorpus)) {
        nextPlannedQty = null;
      }
    }

    return {
      ...act,
      action_kind: act.action_kind || disc.actionKind,
      metric_key: act.metric_key || disc.metricKey,
      metric_label: act.metric_label || disc.metricLabel,
      quantity_unit: nextUnit,
      planned_quantity: nextPlannedQty,
      log_mode: act.log_mode || disc.logMode,
    };
  });

  // Never invent target weight if user didn't state one
  const safeTargetValue =
    !userStatedWeight && draft.metricUnit?.toLowerCase() === 'kg'
      ? null
      : draft.targetValue ?? null;

  return {
    ...draft,
    targetValue: safeTargetValue,
    activities: safeActivities,
  };
}

export async function refineObjectiveStatementWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
}): Promise<ObjectiveRefinementSuggestion | null> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const subGuide = agent.getSubtopicGuide(params.topic);

  return callGeminiStructured<ObjectiveRefinementSuggestion>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Usuario: ${params.firstName}
Área: ${areaLabel} — Subtema: ${params.topic}
Foco experto del subtema: ${subGuide.focus}
Trampa común a evitar: ${subGuide.commonPitfall}

Borrador escrito por ${params.firstName}: "${params.rawObjective.trim()}"

Reformulalo definiendo el RESULTADO DESEADO del objetivo (no el hábito diario ni horarios tempranos que no sean requisito del resultado), claro y conciso (máximo 22 palabras).
En "reason", explicá en 1 oración por qué separar el resultado deseado de los hábitos semanales da claridad.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        refinedStatement: { type: 'STRING' },
        reason: { type: 'STRING' },
      },
      required: ['refinedStatement', 'reason'],
    },
    temperature: 0.4,
  });
}

function buildParentObjectiveContext(
  parentObjective?: Objective,
  existingChallenges: Challenge[] = []
): string {
  if (!parentObjective) return '';
  const siblingChallenges = existingChallenges.filter(
    c => c.objective_id === parentObjective.id
  );
  const objTitle = resolveObjectiveDisplayTitle(parentObjective, siblingChallenges[0]);
  const siblingsSummary =
    siblingChallenges.length > 0
      ? siblingChallenges
          .map(
            c =>
              `  • "${c.title}"${c.front_label ? ` [Frente: ${c.front_label}]` : ''} (${c.status}) — Sesiones: ${
                c.activities
                  .map(a => `${a.title} (días: ${a.days_of_week.join(',')})`)
                  .join('; ') || 'ninguna'
              }`
          )
          .join('\n')
      : '  • (Sin desafíos activos previos)';

  return `OBJETIVO DESTINO VINCULADO:
- Objetivo padre: "${objTitle}" — "${parentObjective.statement}"${
    parentObjective.success_criteria ? ` (Éxito: ${parentObjective.success_criteria})` : ''
  }
- Otros bloques de 4 semanas que ya corren en paralelo para este objetivo:
${siblingsSummary}
- Diseñá un bloque mensual de 4 semanas para el nuevo frente evitando duplicar sesiones de la misma disciplina el mismo día.`;
}

/**
 * Inicia la consulta adaptativa de Conqui pidiendo ÚNICAMENTE el primer dato faltante
 * entre: fecha/plazo, punto de partida y disponibilidad.
 */
export async function startObjectiveInterviewWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  missingFields?: MissingCreatorField[];
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<ConquiInterviewStart> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const missing =
    params.missingFields && params.missingFields.length > 0
      ? params.missingFields
      : computeMissingCreatorFields({
          rawObjective: params.rawObjective,
          parentObjective: params.parentObjective,
        });

  const firstField = missing[0] || 'availability';
  const fallbackPrompt = buildMissingFieldPrompt(firstField, params.area, params.topic);
  const totalMissing = Math.max(1, missing.length);

  const fieldLabelMap: Record<MissingCreatorField, string> = {
    deadline: 'fecha objetivo o plazo (permitiendo "fecha por confirmar")',
    baseline: 'punto de partida o volumen actual (aclarando que si no lo sabe dejamos la cantidad por definir)',
    availability: 'días y disponibilidad semanal real',
  };

  const aiResult = await callGeminiStructured<{
    greeting: string;
    question: string;
    quickSuggestions: string[];
    coachTip: string;
  }>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Usuario: ${params.firstName}
Área: ${areaLabel} — Subtema: ${params.topic}
Lo que ingresó ${params.firstName}: "${params.rawObjective.trim()}"
Datos que todavía faltan confirmar (${totalMissing}): ${missing.map(f => fieldLabelMap[f]).join(' | ')}

REGLA ESTRICTA:
- Preguntá SOLO por el dato #1 faltante: ${fieldLabelMap[firstField]}.
- NO hagas preguntas de relleno ni inventes cargas, pesos ni pautas nutricionales.
- En "greeting": saludá breve a ${params.firstName} validando la diferencia entre su resultado deseado y el plan de 4 semanas, e indicá que solo necesitás ${totalMissing} ${
              totalMissing === 1 ? 'dato puntual' : 'datos puntuales'
            } antes de mostrarle su semana editable.
- En "question": formulá solo esa pregunta en máximo 22 palabras.
- En "quickSuggestions": 3 opciones cortas y realistas.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        greeting: { type: 'STRING' },
        question: { type: 'STRING' },
        quickSuggestions: { type: 'ARRAY', items: { type: 'STRING' } },
        coachTip: { type: 'STRING' },
      },
      required: ['greeting', 'question', 'quickSuggestions', 'coachTip'],
    },
    temperature: 0.45,
  });

  if (aiResult && aiResult.question) {
    return {
      greeting: aiResult.greeting,
      question: aiResult.question.replace(/^[1-5]️⃣\s*/, '').trim(),
      quickSuggestions:
        aiResult.quickSuggestions?.length > 0
          ? aiResult.quickSuggestions.slice(0, 3)
          : fallbackPrompt.quickSuggestions,
      coachTip: aiResult.coachTip || fallbackPrompt.coachTip,
      agentBadge: agent.specialistTitle,
    };
  }

  return {
    greeting: `¡Hola ${params.firstName}! 👋 Separemos el destino del plan semanal. Solo me ${
      totalMissing === 1 ? 'falta 1 dato puntual' : `faltan ${totalMissing} datos puntuales`
    } para armar tu vista previa editable:`,
    question: fallbackPrompt.question,
    quickSuggestions: fallbackPrompt.quickSuggestions,
    coachTip: fallbackPrompt.coachTip,
    agentBadge: agent.specialistTitle,
  };
}

/**
 * Avanza únicamente por los datos faltantes (`missingFields`), sin estirar a 5 preguntas fijas.
 */
export async function nextObjectiveQuestionWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  completedTurns: InterviewTurnItem[];
  currentStepNumber: number;
  totalQuestions?: number;
  remainingFields?: MissingCreatorField[];
  currentQuestion: string;
  userMessage: string;
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<ConquiInterviewNext> {
  const totalQ = params.totalQuestions || Math.max(1, params.completedTurns.length + 1);
  const isFinalAnswer = params.currentStepNumber >= totalQ;
  const nextField = params.remainingFields?.[0];

  if (isFinalAnswer || !nextField) {
    return {
      acknowledgment: '¡Perfecto! Con estos datos ya puedo proponerte una semana editable.',
      advanceStep: true,
      isComplete: true,
      question: '',
      quickSuggestions: [],
      coachTip: '',
    };
  }

  const fallbackNext = buildMissingFieldPrompt(nextField, params.area, params.topic);
  return {
    acknowledgment: 'Anotado.',
    advanceStep: true,
    isComplete: false,
    question: fallbackNext.question,
    quickSuggestions: fallbackNext.quickSuggestions,
    coachTip: fallbackNext.coachTip,
  };
}

/**
 * Construye la propuesta de Bloque Mensual de 4 Semanas + Semana Editable,
 * separando sesiones recurrentes de tareas puntuales y respetando anti-alucinación.
 */
export async function generateChallengeDraftWithAI(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  supportingHabit?: string;
  frontLabel?: string;
  successCriteria?: string;
  targetDate?: string | null;
  targetDateTbd?: boolean;
  targetPeriodLabel?: string | null;
  baselineNote?: string;
  availabilityNote?: string;
  isMeasurable?: boolean;
  metricName?: string | null;
  metricUnit?: string | null;
  baselineValue?: number | null;
  targetValue?: number | null;
  startDate?: string | null;
  qaHistory: { question: string; answer: string }[];
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<GeneratedChallengeDraft> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const portfolio = agent.diagnosePortfolio(params.existingChallenges);
  const parentCtx = buildParentObjectiveContext(params.parentObjective, params.existingChallenges);

  const qaText = params.qaHistory
    .map((item, idx) => `${idx + 1}. ${item.question} -> "${item.answer}"`)
    .join('\n');

  const userCorpus = [
    params.rawObjective,
    params.supportingHabit || '',
    params.frontLabel || '',
    params.baselineNote || '',
    params.availabilityNote || '',
    params.baselineValue != null ? `${params.baselineValue} ${params.metricUnit || ''}` : '',
    ...params.qaHistory.map(q => q.answer),
  ].join(' ');

  const hasExplicitNumericVolume =
    params.baselineValue != null ||
    /\b\d+([.,]\d+)?\s*(km|kil[oó]metros|k\b|min|minutos|usd|pesos|horas)\b/i.test(userCorpus);

  const aiDraft = await callGeminiStructured<GeneratedChallengeDraft>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Como ${agent.specialistTitle}, proponé una SEMANA EDITABLE para un BLOQUE MENSUAL DE 4 SEMANAS para ${params.firstName}.

DATOS DEL DESTINO Y EJECUCIÓN:
- Categoría: ${areaLabel} · Tema: ${params.topic}
- ${params.parentObjective ? 'Objetivo padre existente' : 'Resultado deseado (Objetivo)'}: "${
              params.parentObjective
                ? resolveObjectiveDisplayTitle(params.parentObjective)
                : params.rawObjective.trim()
            }"
${params.supportingHabit ? `- Hábito / foco del bloque mensual: "${params.supportingHabit.trim()}"` : ''}
${params.frontLabel ? `- Frente del desafío: "${params.frontLabel.trim()}"` : ''}
${params.successCriteria ? `- Criterio de éxito del objetivo: "${params.successCriteria.trim()}"` : ''}
${params.baselineNote ? `- Punto de partida informado: "${params.baselineNote.trim()}"` : ''}
${params.availabilityNote ? `- Disponibilidad semanal informada: "${params.availabilityNote.trim()}"` : ''}
${qaText ? `\nRESPUESTAS ADICIONALES DE ${params.firstName.toUpperCase()}:\n${qaText}` : ''}

${parentCtx ? `${parentCtx}\n\n` : ''}${portfolio.schedulingDirective}

REGLAS ESTRICTAS E INNEGOCIABLES:
1. SEPARÁ DESTINO DE EJECUCIÓN:
   - "objectiveTitle": título corto del resultado deseado (ej: "Completar El Cruce 2027").
   - "statement": descripción clara del resultado deseado (NO mezcles horarios ni hábitos acá).
   - "successCriteria": qué hecho concreto define haber logrado el objetivo (ej: "Terminar la carrera").
   - "title": título del bloque mensual de 4 semanas (ej: "Base de Carrera · Bloque 1").
   - "frontLabel": frente corto de ejecución (ej: "Carrera", "Fuerza", "Alimentación", "Ahorro", "Vínculo").
   - "verifiableOutcome": resultado verificable al cerrar estas 4 semanas.
2. ANTI-ALUCINACIÓN (MUY IMPORTANTE):
   - ${
     hasExplicitNumericVolume
       ? 'Usá únicamente referencias de volumen coherentes con el punto de partida que informó el usuario.'
       : 'EL USUARIO NO INFORMÓ VOLUMEN NUMÉRICO ACTUAL: poné obligatoriamente "planned_quantity": null en las actividades de distancia/carga para que queden "por definir". PROHIBIDO inventar kilómetros (ej. 5 km, 10 km), pesos objetivo en kg o pautas nutricionales médicas/gramos.'
   }
3. DIFERENCIÁ SESIONES RECURRENTES DE TAREAS PUNTUALES:
   - En "activities": poné SOLO sesiones recurrentes semanales (2 a 3 sesiones).
     - "action_kind": uno entre "run", "strength", "nutrition", "walk", "hydration", "finance", "relationship", "session".
     - "metric_key": "carrera", "fuerza", "alimentacion", "caminata", "hidratacion", "finanzas", "relaciones" o "sesiones".
     - "metric_label": plural claro (ej: "salidas", "sesiones de fuerza", "pruebas de alimentación").
     - "quantity_unit": "km" para carrera, o unidad si aplica, o null.
     - "planned_quantity": número si el usuario dio base real, o null si está por definir.
     - "scheduled_time": horario sugerido "HH:MM" si el usuario mencionó franja, o "08:00" / "19:00".
     - "days_of_week": enteros (0=Dom..6=Sáb) respetando la disponibilidad del usuario y evitando chocar con otros desafíos del mismo objetivo.
   - En "oneOffTasks": poné tareas puntuales únicas si corresponden (ej: "Acordar estrategia nutricional con un profesional", "Revisar calzado/equipamiento", "Abrir cuenta separada de ahorro"). NO metas tareas únicas como sesiones recurrentes.
4. "weeklyPlan": 4 ítems (week_number 1..4) con el foco progresivo de cada semana.
5. "resources": 4 consejos breves de acompañamiento (no cuentan como sesiones).`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        objectiveTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        frontLabel: { type: 'STRING' },
        verifiableOutcome: { type: 'STRING' },
        statement: { type: 'STRING' },
        motivation: { type: 'STRING' },
        successCriteria: { type: 'STRING' },
        coachSummary: { type: 'STRING' },
        weeklyPlan: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              week_number: { type: 'INTEGER' },
              focus: { type: 'STRING' },
              target_summary: { type: 'STRING' },
            },
            required: ['week_number', 'focus'],
          },
        },
        activities: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              description: { type: 'STRING' },
              days_of_week: { type: 'ARRAY', items: { type: 'INTEGER' } },
              target_per_week: { type: 'INTEGER' },
              scheduled_time: { type: 'STRING' },
              action_kind: { type: 'STRING' },
              metric_key: { type: 'STRING' },
              metric_label: { type: 'STRING' },
              quantity_unit: { type: 'STRING', nullable: true },
              planned_quantity: { type: 'NUMBER', nullable: true },
              log_mode: { type: 'STRING' },
            },
            required: ['title', 'description', 'days_of_week', 'target_per_week'],
          },
        },
        oneOffTasks: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
            },
            required: ['title'],
          },
        },
        resources: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              content: { type: 'STRING' },
            },
            required: ['title', 'content'],
          },
        },
      },
      required: ['title', 'statement', 'motivation', 'coachSummary', 'activities', 'resources'],
    },
    temperature: 0.4,
  });

  const applyIntakeMeta = (base: GeneratedChallengeDraft): GeneratedChallengeDraft => {
    const withAntiHallucination = enforceAntiHallucinationOnDraft(
      sanitizeChallengeDraft(base),
      userCorpus,
      hasExplicitNumericVolume
    );
    return {
      ...withAntiHallucination,
      objectiveTitle:
        params.parentObjective?.title ||
        withAntiHallucination.objectiveTitle ||
        params.rawObjective.trim().slice(0, 72),
      frontLabel: params.frontLabel?.trim() || withAntiHallucination.frontLabel || params.topic,
      successCriteria:
        params.successCriteria?.trim() || withAntiHallucination.successCriteria || null,
      targetDate: params.targetDateTbd ? null : params.targetDate ?? null,
      targetDateTbd: Boolean(params.targetDateTbd),
      targetPeriodLabel: params.targetPeriodLabel?.trim() || null,
      isMeasurable: Boolean(params.isMeasurable),
      metricName: params.isMeasurable ? params.metricName || null : null,
      metricUnit: params.isMeasurable ? params.metricUnit || null : null,
      baselineValue: params.isMeasurable ? params.baselineValue ?? null : null,
      targetValue: params.isMeasurable ? params.targetValue ?? null : null,
      startDate: params.startDate || getLocalDateStr(),
    };
  };

  if (
    aiDraft &&
    aiDraft.title &&
    Array.isArray(aiDraft.activities) &&
    aiDraft.activities.length > 0
  ) {
    return applyIntakeMeta(aiDraft);
  }

  // Deterministic offline/timeout fallback (also strictly respects anti-hallucination!)
  const inferredFront = params.frontLabel?.trim() || params.topic || 'Ejecución';
  const isRunFallback = /carrera|correr|trail|cruce|running/i.test(
    `${inferredFront} ${params.supportingHabit || ''} ${params.rawObjective}`
  );
  const isStrengthFallback = /fuerza|gimnasio|pesas|core/i.test(
    `${inferredFront} ${params.supportingHabit || ''}`
  );
  const isNutritionFallback = /alimentaci|nutrici/i.test(
    `${inferredFront} ${params.supportingHabit || ''}`
  );

  const fallbackActivities = isRunFallback
    ? [
        {
          title: 'Salida suave aeróbica',
          description: 'Registrar fecha real, km realizados y sensaciones.',
          days_of_week: [2, 4],
          target_per_week: 2,
          scheduled_time: '07:30',
          action_kind: 'run' as const,
          metric_key: 'carrera',
          metric_label: 'salidas',
          quantity_unit: 'km',
          planned_quantity: null,
          log_mode: 'distance_note' as const,
        },
        {
          title: 'Salida larga de fin de semana',
          description: 'Ritmo cómodo conversacional; volumen por definir según tu base.',
          days_of_week: [0],
          target_per_week: 1,
          scheduled_time: '08:30',
          action_kind: 'run' as const,
          metric_key: 'carrera',
          metric_label: 'salidas',
          quantity_unit: 'km',
          planned_quantity: null,
          log_mode: 'distance_note' as const,
        },
      ]
    : isStrengthFallback
      ? [
          {
            title: 'Sesión de fuerza y estabilidad',
            description: 'Tren inferior, core y prevención; registrar sesión realizada.',
            days_of_week: [1, 5],
            target_per_week: 2,
            scheduled_time: '18:30',
            action_kind: 'strength' as const,
            metric_key: 'fuerza',
            metric_label: 'sesiones de fuerza',
            quantity_unit: null,
            planned_quantity: null,
            log_mode: 'check_note' as const,
          },
        ]
      : isNutritionFallback
        ? [
            {
              title: 'Probar estrategia de hidratación/energía y registrar resultado',
              description: 'Anotar tolerancia y energía real durante el entrenamiento.',
              days_of_week: [6],
              target_per_week: 1,
              scheduled_time: '09:00',
              action_kind: 'nutrition' as const,
              metric_key: 'alimentacion',
              metric_label: 'pruebas de alimentación',
              quantity_unit: null,
              planned_quantity: null,
              log_mode: 'qualitative_note' as const,
            },
          ]
        : [
            {
              title: params.supportingHabit?.trim() || `Sesión enfocada de ${inferredFront}`,
              description: 'Registrar fecha real y breve nota al finalizar.',
              days_of_week: portfolio.leastLoadedDays,
              target_per_week: portfolio.leastLoadedDays.length,
              scheduled_time: '09:00',
              action_kind: 'session' as const,
              metric_key: 'sesiones',
              metric_label: 'sesiones',
              quantity_unit: null,
              planned_quantity: null,
              log_mode: 'check_note' as const,
            },
          ];

  return applyIntakeMeta({
    objectiveTitle: params.rawObjective.trim(),
    title: `${inferredFront} · Bloque 4 semanas`,
    frontLabel: inferredFront,
    verifiableOutcome: `Completar las 4 semanas registrando las sesiones reales de ${inferredFront.toLowerCase()}.`,
    statement: params.parentObjective?.statement || params.rawObjective.trim(),
    motivation: `Sostener este bloque de 4 semanas acerca paso a paso tu resultado principal.`,
    successCriteria: params.successCriteria || 'Cumplir el resultado objetivo definido.',
    coachSummary: `${params.firstName}, armé una propuesta semanal editable separando sesiones recurrentes de tareas puntuales. Si falta tu volumen actual, dejé las cantidades por definir para que no partas de números inventados.`,
    weeklyPlan: [
      { week_number: 1, focus: 'Semana 1 · Adaptación y registro de base real' },
      { week_number: 2, focus: 'Semana 2 · Sostener frecuencia acordada' },
      { week_number: 3, focus: 'Semana 3 · Consolidación sin sobrecarga' },
      { week_number: 4, focus: 'Semana 4 · Revisión del bloque y ajuste' },
    ],
    activities: fallbackActivities,
    oneOffTasks: isNutritionFallback
      ? [{ title: 'Acordar estrategia nutricional con un profesional' }]
      : [],
    resources: agent.fourWeekBlueprint.map((desc, idx) => ({
      title: `Semana ${idx + 1}`,
      content: desc,
    })),
  });
}

export async function refineChallengeDraftWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  currentDraft: GeneratedChallengeDraft;
  instruction: string;
}): Promise<GeneratedChallengeDraft | null> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);

  const refined = await callGeminiStructured<GeneratedChallengeDraft>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Usuario: ${params.firstName} · Agente: ${agent.specialistTitle} · Área: ${areaLabel} (${params.topic})
VISTA PREVIA SEMANAL ACTUAL:
${JSON.stringify(params.currentDraft, null, 2)}

PEDIDO DE AJUSTE DE ${params.firstName}:
"${params.instruction.trim()}"

REGLAS:
- Aplicá únicamente el ajuste pedido por ${params.firstName}.
- NO inventes kilómetros, cargas, pesos objetivo ni prescripciones nutricionales que ${params.firstName} no haya indicado (mantené planned_quantity en null si estaba por definir y no dio un número).
- Actualizá "coachSummary" explicando en 1 oración qué ajustaste.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        objectiveTitle: { type: 'STRING' },
        title: { type: 'STRING' },
        frontLabel: { type: 'STRING' },
        verifiableOutcome: { type: 'STRING' },
        statement: { type: 'STRING' },
        motivation: { type: 'STRING' },
        coachSummary: { type: 'STRING' },
        activities: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              description: { type: 'STRING' },
              days_of_week: { type: 'ARRAY', items: { type: 'INTEGER' } },
              target_per_week: { type: 'INTEGER' },
              scheduled_time: { type: 'STRING' },
              action_kind: { type: 'STRING' },
              metric_key: { type: 'STRING' },
              metric_label: { type: 'STRING' },
              quantity_unit: { type: 'STRING', nullable: true },
              planned_quantity: { type: 'NUMBER', nullable: true },
              log_mode: { type: 'STRING' },
            },
            required: ['title', 'description', 'days_of_week', 'target_per_week'],
          },
        },
        oneOffTasks: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
            },
            required: ['title'],
          },
        },
        resources: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              content: { type: 'STRING' },
            },
            required: ['title', 'content'],
          },
        },
      },
      required: ['title', 'statement', 'motivation', 'coachSummary', 'activities', 'resources'],
    },
    temperature: 0.4,
  });

  if (!refined) return null;
  const sanitized = sanitizeChallengeDraft(refined);
  return {
    ...params.currentDraft,
    ...sanitized,
  };
}

const LEGACY_STATIC_FALLBACK_SNIPPET =
  'Contame si querés enfocar hoy en Relaciones, Bienestar o Finanzas y diseñamos juntos un objetivo claro y sostenible.';

/**
 * Fallback determinístico basado 100% en registros vivos cuando el usuario pregunta
 * "¿qué me toca hoy?", "¿qué desafíos tengo?" o pide "revisión semanal" y la red demora.
 */
function buildDeterministicGroundedReply(params: {
  firstName: string;
  text: string;
  todayDateStr: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  customCategories?: UserCategory[];
}): string | null {
  const q = params.text.toLowerCase();
  const asksToday =
    /(qu[eé]\s+me\s+toca\s+hoy|agenda\s+de\s+hoy|para\s+hoy|entrenar\s+hoy|acciones\s+de\s+hoy)/.test(
      q
    );
  const asksChallenges =
    /(qu[eé]\s+desaf[ií]os\s+tengo|mis\s+desaf[ií]os|qu[eé]\s+objetivos\s+tengo|bloques\s+activos)/.test(
      q
    );
  const asksWeeklyReview =
    /(revisi[oó]n\s+semanal|c[oó]mo\s+voy\s+esta\s+semana|previsto\s+vs|balance\s+de\s+la\s+semana)/.test(
      q
    );

  if (!asksToday && !asksChallenges && !asksWeeklyReview) return null;

  if (asksToday) {
    const agenda = buildDayAgenda({
      dateStr: params.todayDateStr,
      objectives: params.objectives,
      challenges: params.challenges,
      activityLogs: params.activityLogs,
      tasks: params.tasks,
      todayDateStr: params.todayDateStr,
    });

    if (agenda.items.length === 0) {
      return agenda.isPlannedRestDay
        ? `Hoy (${params.todayDateStr}) tenés día de descanso planificado: no te toca ninguna sesión programada. Descansar hoy es parte del plan y no cuenta como incumplimiento.${
            agenda.undatedTasks.length > 0
              ? `\n\nPor separado, tenés ${agenda.undatedTasks.length} tarea(s) puntual(es) sin fecha asignada.`
              : ''
          }`
        : `Para hoy (${params.todayDateStr}) no tenés sesiones ni tareas con fecha programadas.${
            agenda.undatedTasks.length > 0
              ? ` Tenés ${agenda.undatedTasks.length} pendiente(s) en «Sin fecha».`
              : ''
          }`;
    }

    const lines = agenda.items.map(it => {
      const st = getOccurrenceStatusPresentation(it.status);
      if (it.kind === 'session') {
        const qty =
          it.status === 'completed'
            ? it.actualQuantity != null
              ? ` · ${formatMetricNumber(it.actualQuantity)} ${it.quantityUnit || ''} reales`
              : it.quantityUnit
                ? ` · ${it.quantityUnit} sin registrar`
                : ''
            : it.plannedQuantity != null
              ? ` · ${formatMetricNumber(it.plannedQuantity)} ${it.quantityUnit || ''} previstos`
              : '';
        return `• ${st.shortSymbol} ${st.label}${
          it.scheduledTime ? ` (${it.scheduledTime} h)` : ''
        }: ${it.activity.title} — ${it.objectiveTitle} · ${it.frontLabel}${qty}`;
      }
      return `• ${st.shortSymbol} ${st.label} [Tarea puntual]: ${it.task.title}${
        it.objectiveTitle ? ` — ${it.objectiveTitle}` : ''
      }`;
    });

    return `Esto es lo que figura en tus registros para hoy (${params.todayDateStr}):\n\n${lines.join(
      '\n'
    )}\n\nPodés registrar o reprogramar cada acción directo desde Inicio → Hoy sin cambiar el plan aprobado.`;
  }

  if (asksChallenges) {
    if (params.challenges.length === 0 && params.objectives.length === 0) {
      return `Todavía no tenés objetivos ni desafíos activos cargados, ${params.firstName}. Podés crear uno desde Inicio o Mis Desafíos.`;
    }
    const lines = params.challenges.map(ch => {
      const tl = resolveChallengeBlockTimeline(ch, params.todayDateStr);
      const objTitle = ch.objective
        ? resolveObjectiveDisplayTitle(ch.objective, ch)
        : 'Objetivo';
      return `• ${ch.title}${ch.front_label ? ` (Frente: ${ch.front_label})` : ''} → Objetivo: ${objTitle} · ${tl.rangeLabel} · Semana ${tl.currentWeekNumber} de ${tl.durationWeeks} (${ch.status})`;
    });
    return `Estos son tus desafíos actuales registrados:\n\n${lines.join('\n')}`;
  }

  // Weekly review fallback
  const report = computeWeeklyExecutionReport({
    anchorDateStr: params.todayDateStr,
    objectives: params.objectives,
    challenges: params.challenges,
    activityLogs: params.activityLogs,
    tasks: params.tasks,
    customCategories: params.customCategories,
    todayDateStr: params.todayDateStr,
  });

  const rangeTxt = `${report.mondayStr} al ${report.sundayStr}`;
  if (report.byObjective.length === 0) {
    return `Todavía no hay bloques activos para comparar esta semana (${rangeTxt}).`;
  }

  const summaryLines = report.byObjective.map(obj => {
    const metricsTxt = obj.metrics.map(m => m.formattedSummary).join(' | ');
    return `• ${obj.objectiveTitle}: ${metricsTxt}`;
  });

  return `📊 Revisión semanal (${rangeTxt}) — Real vs. Previsto:\n\n${summaryLines.join(
    '\n'
  )}\n\nSugerencia: mantené los días donde ya pudiste cumplir y, si te queda alguna sesión pendiente esta semana, reprogramala a un día libre sin duplicarla. Tu plan aprobado se mantiene intacto hasta que decidas editarlo.`;
}

/**
 * Chat General y Revisión Semanal (`ConquiTab`):
 * Responde usando los registros reales de `Hoy` + `Esta semana`, compara previsto vs. realizado
 * en revisiones semanales y NUNCA modifica automáticamente el plan aprobado.
 */
export async function generateConquiChatReply(params: {
  firstName: string;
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
}): Promise<string> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const objectives = params.objectives || [];
  const challenges = params.challenges || [];
  const activityLogs = params.activityLogs || [];
  const tasks = params.tasks || [];

  const relevantAreas = detectRelevantAreasForMessage(params.text);
  const specialistBlocks = relevantAreas
    .map(slug => {
      const a = getObjectiveAgent(slug);
      return `[${a.specialistTitle}] Metodología: ${a.methodologySummary}`;
    })
    .join('\n');

  const liveExecutionSnapshot = buildLiveConquiExecutionContext({
    todayDateStr: todayStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    customCategories: params.customCategories,
  });

  const xpCtx = params.gamification
    ? `Nivel actual: ${params.gamification.level} · XP: ${params.gamification.xp} · Racha: ${params.gamification.current_streak} días.`
    : '';
  const diaryCtx = params.recentDiarySummary
    ? `NOTAS RECIENTES EN MI DIARIO:\n${params.recentDiarySummary}`
    : '';

  const cleanHistory = params.history
    .filter(
      m =>
        Boolean(m.content?.trim()) &&
        !(m.role === 'assistant' && m.content.includes(LEGACY_STATIC_FALLBACK_SNIPPET))
    )
    .slice(-10);

  const contents = [
    ...cleanHistory.map(m => ({
      role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
      parts: [{ text: m.content.trim() }],
    })),
    { role: 'user' as const, parts: [{ text: params.text.trim() }] },
  ];

  const reply = await callGeminiText({
    systemInstruction: `Sos Conqui, copiloto de ejecución y objetivos conscientes de Conquo.
Especialistas activos:
${specialistBlocks}

REGISTROS EN VIVO DE ${params.firstName.toUpperCase()} (ÚNICA FUENTE DE VERDAD):
${liveExecutionSnapshot}
${xpCtx}
${diaryCtx}

REGLAS OBLIGATORIAS DE RESPUESTA:
1. Si ${params.firstName} pregunta "¿qué me toca hoy?", "¿qué tengo hoy?" o "¿qué desafíos tengo?", respondé DIRECTAMENTE enumerando los datos exactos de AGENDA DE HOY u OBJETIVOS Y BLOQUES DE 4 SEMANAS ACTIVOS de arriba. NUNCA respondas con un saludo genérico ni inventes actividades que no estén en el registro. Si hoy es día de descanso planificado, decilo explícitamente.
2. Si ${params.firstName} pide una REVISIÓN SEMANAL o pregunta "¿cómo voy esta semana?":
   - Compará explícitamente LO PREVISTO vs. LO REALIZADO por métrica (citando los números reales del bloque SEMANA EN CURSO — REAL VS. PREVISTO, y respetando "sin registrar" cuando falte el dato numérico sin decir cero).
   - Sugerí concretamente qué mantener y qué ajustar para los próximos días o la próxima semana.
   - Aclará que NO modificás automáticamente el plan aprobado (cualquier cambio lo confirma el usuario).
3. Prohibido inventar cargas de entrenamiento, kilómetros realizados, pesos objetivo o prescripciones nutricionales clínicas.
4. Respondé en español rioplatense claro, directo y accionable (máximo 3 bloques breves con viñetas "•"), en texto limpio SIN asteriscos ni encabezados Markdown crudos (no uses "**", "###" ni "---").`,
    contents,
    temperature: 0.45,
  });

  if (reply) {
    return reply;
  }

  const deterministic = buildDeterministicGroundedReply({
    firstName: params.firstName,
    text: params.text,
    todayDateStr: todayStr,
    objectives,
    challenges,
    activityLogs,
    tasks,
    customCategories: params.customCategories,
  });

  if (deterministic) {
    return deterministic;
  }

  return `Hola ${params.firstName}, tuve una demora momentánea de conexión para procesar tu mensaje. ¿Probás enviármelo de nuevo así seguimos revisando tu plan?`;
}
