/* ==========================================================================
   Conqui Agent Orchestrator — Orquestador de los 3 Agentes de Objetivos
   Enruta cada flujo al agente especialista dueño de su área:
   - `relaciones` -> `relacionesAgent` (Vínculos Conscientes y Límites Sanos)
   - `bienestar`  -> `bienestarAgent`  (Energía, Calma y Hábitos Sostenibles)
   - `finanzas`   -> `finanzasAgent`   (Finanzas Conscientes y Prioridad Financiera)
   ========================================================================== */

import {
  createObjectiveSkill,
  getAreaLabel,
  resolveObjectiveDisplayTitle,
  type AreaSlug,
  type BuiltinAreaSlug,
  type Challenge,
  type ConquiMessage,
  type Objective,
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

/** Registro central de los 3 agentes especialistas dueños de cada área vital */
export const OBJECTIVE_AGENTS: Record<BuiltinAreaSlug, AreaObjectiveAgent> = {
  relaciones: relacionesAgent,
  bienestar: bienestarAgent,
  finanzas: finanzasAgent,
};

const INTERVIEW_PERSONALIZATION_RULES = `REGLAS DE PERSONALIZACIÓN REAL (OBLIGATORIAS EN PREGUNTAS 1 A 5 Y EN CHIPS):
- Anclá cada pregunta y los 3 "quickSuggestions" directamente en el objetivo literal que escribió el usuario (no hables en abstracto del área si el usuario nombró una actividad, habilidad o meta puntual).
- Adaptá el enfoque de forma implícita según el tipo de objetivo (sin mostrar etiquetas técnicas):
  • Si quiere aprender una habilidad o proyecto práctico (ej. andar en moto, idioma, instrumento, programar): explorá nivel actual, si ya cuenta con equipo/escuela/recursos, qué habilidad o temor clave necesita destrabar y qué formato de práctica le sirve.
  • Si quiere iniciar una actividad, hobby o taller externo (ej. taller de arte, deporte, curso): explorá si ya eligió lugar/modalidad/disciplina, qué le falta resolver para inscribirse o arrancar, qué podría frenarlo y cuánto tiempo real puede comprometer.
  • Si busca un hábito cotidiano de salud, calma o foco (ej. dormir mejor, bajar estrés, leer a diario): explorá su rutina/disparador actual, el cambio buscado, la fricción cotidiana y la versión mínima sostenible.
  • Si es proactivo/constructivo en Relaciones o Finanzas (ej. hacer nuevos amigos, aprender a invertir, generar un ingreso extra): NO asumas conflicto, vacío, culpa ni desorden financiero; enfocá en punto de partida, estrategia y próximo paso concreto.
- PROHIBIDO repetir frases plantilla como "desgaste o ruido mental", "al cerrar la notebook", "amistad vacía" o "fugas/desorden" salvo que el usuario las haya mencionado o encajen literalmente con su meta.
- Memoria progresiva (turnos 2 a 5): retomá detalles de las respuestas previas, nunca repreguntes algo que ya contó o quedó implícito, y si aparece una habilidad por aprender o duda técnica, registrála para orientar el plan y las skills a aprender.`;

/**
 * Construye dinámicamente un agente especialista de Conqui para cualquier categoría
 * personalizada creada por el usuario (+ Nueva Categoría).
 */
function buildCustomAreaAgent(area: AreaSlug, customLabel?: string): AreaObjectiveAgent {
  const label = customLabel || getAreaLabel(area);
  const defaultGuide = {
    focus: `Convertir tu intención en ${label} en micro-acciones semanales sostenibles y medibles.`,
    commonPitfall: `Plantear metas vagas o demasiado exigentes desde el día uno en ${label.toLowerCase()}.`,
    starterExamples: [
      `Quiero dedicar al menos 3 bloques semanales enfocados a avanzar en ${label.toLowerCase()}.`,
      `Quiero sostener un hábito concreto cada semana que me acerque a mi meta en ${label.toLowerCase()}.`,
      `Quiero organizar mis prioridades y lograr avances visibles en ${label.toLowerCase()} durante estas 4 semanas.`,
    ],
  };

  return {
    area,
    specialistTitle: `Coach Consciente de ${label}`,
    methodologySummary: `Diseño conductual progresivo y micro-hábitos sostenibles aplicados a ${label}`,
    systemPrompt: `Sos el Coach Especialista de Conqui para el área personalizada "${label}".
Ayudás al usuario a aterrizar objetivos claros, motivadores y 100% bajo su control consciente dentro de "${label}", diseñando hábitos semanales realistas y libres de fricción.`,
    subtopicGuides: { default: defaultGuide },
    interviewStepGuides: {
      1: `Explorá el punto de partida real del usuario con ESTE objetivo concreto en ${label} (nivel actual, qué ya tiene encaminado o qué necesita elegir/resolver primero).`,
      2: `Definí qué avance visible o resultado concreto le gustaría haber logrado con este objetivo en ${label} en las próximas 4 semanas.`,
      3: `Detectá el principal freno, duda o habilidad clave que hoy necesita destrabar para avanzar en la práctica.`,
      4: `Definí qué formato y primer paso realista (clase, bloques de práctica o micro-hábito) siente que sí puede sostener incluso en una semana cargada.`,
      5: `Definí en qué días y horarios reales de su semana tiene mejor espacio para proteger este objetivo.`,
    },
    fourWeekBlueprint: [
      `Semana 1 · Arranque liviano: instalar el espacio y el primer hábito mínimo en ${label}.`,
      `Semana 2 · Constancia: sostener el ritmo elegido reduciendo fricciones del entorno.`,
      `Semana 3 · Profundidad: dar un paso de mayor calidad e intención en ${label}.`,
      `Semana 4 · Consolidación: evaluar logros y dejar instalado tu sistema sostenible.`,
    ],
    fallbackQuestions: {
      2: {
        q: `¿Cómo describirías hoy tu punto de partida en ${label.toLowerCase()}?`,
        chips: ['Recién arranco', 'Avanzo de a ratos', 'Quiero retomar constancia'],
        tip: 'Partir de tu realidad actual hace que el plan funcione de verdad.',
      },
      3: {
        q: '¿Qué suele interponerse cuando intentás sostener este hábito en la semana?',
        chips: ['Falta de tiempo', 'Cansancio al final del día', 'No tener un horario fijo'],
        tip: 'Anticipar el freno principal nos permite diseñar un plan a prueba de imprevistos.',
      },
      4: {
        q: '¿Qué días de la semana sentís más realistas para dedicarle un bloque concreto?',
        chips: ['Lunes, miércoles y viernes', 'Martes y jueves', 'Fines de semana'],
        tip: 'Tres bloques breves bien elegidos superan a una meta diaria imposible.',
      },
      5: {
        q: '¿Cuál sería una primera acción pequeña de 15–20 minutos para arrancar esta misma semana?',
        chips: ['Bloquear 20 min en agenda', 'Preparar todo la noche anterior', 'Dar el primer paso práctico'],
        tip: 'Empezar liviano garantiza tu primera victoria semanal.',
      },
    },
    getSubtopicGuide: (topic: string) => ({
      ...defaultGuide,
      starterExamples: [
        `Quiero avanzar con constancia semanal en ${topic.toLowerCase()} (${label}).`,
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

/** Devuelve ideas iniciales curadas por el agente del área y subtema elegidos */
export function getSubtopicStarterIdeas(
  area: AreaSlug,
  topic: string,
  customLabel?: string
): string[] {
  return getObjectiveAgent(area, customLabel).getSubtopicGuide(topic).starterExamples;
}

/** Detecta qué agente(s) especialista(s) activar ante una consulta libre en ConquiTab */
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
    /(salud|dormir|sueño|sueno|ansiedad|estrés|estres|energía|energia|entrenar|gimnasio|caminar|descans|pantalla|celular|tiempo libre|hobby|hábito|habito|lectura|foco|bienestar)/.test(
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
 * Step 2 Helper: El agente especialista del área pule el borrador escrito por el usuario
 * corrigiendo la trampa típica del subtema (`commonPitfall`) hacia acción consciente propia.
 */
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

Reformulalo en primera persona ("Quiero..."), en positivo, humano, claro y 100% bajo el control consciente de ${params.firstName}, evitando la trampa común del subtema y respetando fielmente su intención original (máximo 24 palabras).
En "reason", explicá en 1 oración cálida por qué esta formulación le va a ayudar a sostener mejor el objetivo.`,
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
    temperature: 0.45,
  });
}

/**
 * Construye el contexto del Objetivo padre cuando el usuario está sumando un
 * nuevo Desafío complementario (2.º, 3.º, etc.) a un Objetivo que ya existe.
 */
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
              `  • "${c.title}" (${c.status}) — Actividades actuales: ${
                c.activities.map(a => a.title).join('; ') || 'ninguna'
              }`
          )
          .join('\n')
      : '  • (Sin desafíos activos previos)';

  return `CONTEXTO IMPORTANTE — NUEVO DESAFÍO COMPLEMENTARIO PARA UN OBJETIVO EXISTENTE:
- Este usuario YA TIENE creado el Objetivo padre "${objTitle}": "${parentObjective.statement}".
- Desafíos que ya existen dentro de este mismo objetivo:
${siblingsSummary}
- Tu misión NO es volver a definir el objetivo general desde cero, sino diseñar un NUEVO DESAFÍO DE 4 SEMANAS (etapa o foco específico) que complemente lo anterior sin repetir el mismo título ni duplicar las mismas actividades.`;
}

/**
 * Step 3 Start: El agente especialista del área analiza el objetivo inicial + portafolio activo
 * y abre la entrevista personalizada con la Pregunta 1 de 5.
 */
export async function startObjectiveInterviewWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<ConquiInterviewStart> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const subGuide = agent.getSubtopicGuide(params.topic);
  const portfolio = agent.diagnosePortfolio(params.existingChallenges);
  const parentCtx = buildParentObjectiveContext(params.parentObjective, params.existingChallenges);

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
Agente activo: ${agent.specialistTitle} (${agent.methodologySummary})
Área: ${areaLabel} — Subtema: ${params.topic}
Foco experto del subtema: ${subGuide.focus}
Trampa habitual a detectar: ${subGuide.commonPitfall}
${params.parentObjective ? `Nuevo enfoque de desafío que quiere sumar ${params.firstName}` : `Objetivo inicial escrito por ${params.firstName}`}: "${params.rawObjective.trim()}"

${parentCtx ? `${parentCtx}\n\n` : ''}${portfolio.schedulingDirective}

${INTERVIEW_PERSONALIZATION_RULES}

TAREA — APERTURA DE ENTREVISTA DEL AGENTE DE ${areaLabel.toUpperCase()} (PREGUNTA 1 DE ${TOTAL_INTERVIEW_QUESTIONS}):
1. En "greeting": Saludá a ${params.firstName} ("Hola ${params.firstName}! 👋✨"), validá con criterio experto un detalle puntual de lo que escribió sobre "${params.rawObjective.trim()}" (demostrando comprensión real) y contale que vas a hacerle ${TOTAL_INTERVIEW_QUESTIONS} preguntas clave para diseñar su desafío a medida ("Van ${TOTAL_INTERVIEW_QUESTIONS} preguntas clave: 👇"). Usá saltos de línea limpios.
2. En "question": Formulá ÚNICAMENTE la Pregunta 1 (sin emoji numérico adelante, la interfaz ya lo agrega) siguiendo esta directriz de tu especialidad:
   ${agent.interviewStepGuides[1]}
   Debe referirse explícitamente a lo que escribió ${params.firstName}. Máximo 26 palabras, cercana y concreta.
3. En "quickSuggestions": 3 respuestas breves en primera persona (máx 9 palabras c/u) que mencionen la situación real de "${params.rawObjective.trim()}".
4. En "coachTip": 1 oración breve desde tu rol de ${agent.specialistTitle} explicando qué destraba esta pregunta.`,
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
    temperature: 0.55,
  });

  if (aiResult && aiResult.question) {
    return {
      greeting: aiResult.greeting,
      question: aiResult.question.replace(/^[1-5]️⃣\s*/, '').trim(),
      quickSuggestions: (aiResult.quickSuggestions || []).slice(0, 3),
      coachTip: aiResult.coachTip,
      agentBadge: agent.specialistTitle,
    };
  }

  const cleanGoal = params.rawObjective.trim();
  const goalSnippet = cleanGoal.length > 52 ? `${cleanGoal.slice(0, 49)}...` : cleanGoal;

  return {
    greeting: `Hola ${params.firstName}! 👋✨\n\n¡Qué buen objetivo te propusiste: "${goalSnippet}"! 🚀\n\nDesde mi mirada en ${areaLabel.toLowerCase()}, quiero entender bien tu punto de partida para armar un desafío realmente a tu medida.\n\nVan ${TOTAL_INTERVIEW_QUESTIONS} preguntas clave: 👇`,
    question: `Pensando en "${goalSnippet}", ¿cómo es hoy tu punto de partida y qué sentís que ya tenés resuelto o te falta definir para arrancar?`,
    quickSuggestions: [
      'Arranco de cero y necesito ordenarme',
      'Ya investigué un poco pero no empecé',
      'Ya di un primer paso y quiero constancia',
    ],
    coachTip: `Entender tu punto de partida real nos permite diseñar pasos concretos y sin fricción.`,
    agentBadge: agent.specialistTitle,
  };
}

/**
 * Step 3 Adaptive Turn: El agente especialista del área conduce las preguntas 2 a 5
 * siguiendo su propio arco diagnóstico (`interviewStepGuides[2..5]`).
 */
export async function nextObjectiveQuestionWithConqui(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  completedTurns: InterviewTurnItem[];
  currentStepNumber: number;
  currentQuestion: string;
  userMessage: string;
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<ConquiInterviewNext> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const subGuide = agent.getSubtopicGuide(params.topic);
  const portfolio = agent.diagnosePortfolio(params.existingChallenges);
  const parentCtx = buildParentObjectiveContext(params.parentObjective, params.existingChallenges);

  const nextStepTarget = Math.min(params.currentStepNumber + 1, 5) as 2 | 3 | 4 | 5;
  const isFinalAnswer = params.currentStepNumber >= TOTAL_INTERVIEW_QUESTIONS;

  const transcript = params.completedTurns
    .map(
      t =>
        `Pregunta ${t.stepNumber}: ${t.question}\nRespuesta de ${params.firstName}: ${t.answer}`
    )
    .join('\n\n');

  const aiResult = await callGeminiStructured<ConquiInterviewNext>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Usuario: ${params.firstName}
Agente especialista activo: ${agent.specialistTitle}
Área: ${areaLabel} — Subtema: ${params.topic} (${subGuide.focus})
Enfoque del usuario: "${params.rawObjective.trim()}"
${parentCtx ? `${parentCtx}\n` : ''}${portfolio.schedulingDirective}

${INTERVIEW_PERSONALIZATION_RULES}

HISTORIAL PREVIO DE LA ENTREVISTA:
${transcript || '(Sin turnos previos)'}

PREGUNTA ACTUAL (${params.currentStepNumber} de ${TOTAL_INTERVIEW_QUESTIONS}): "${params.currentQuestion}"
NUEVO MENSAJE DE ${params.firstName}: "${params.userMessage.trim()}"

INSTRUCCIONES PARA TU RESPUESTA JSON:
1. Analizá si "${params.userMessage.trim()}" responde a la pregunta actual o si ${params.firstName} está pidiendo orientación/ejemplos ("no sé", "¿cómo sería?", etc.):
   - Si pidió ayuda sin responder todavía: poné "advanceStep": false, "isComplete": false, orientalo con calidez y ejemplos concretos de ${areaLabel.toLowerCase()} en "acknowledgment", y reformulá simple la pregunta ${params.currentStepNumber} en "question".
   - Si respondió: poné "advanceStep": true.
2. Si "advanceStep" es true:
   ${
     isFinalAnswer
       ? `- Acaba de responder la pregunta ${TOTAL_INTERVIEW_QUESTIONS} de ${TOTAL_INTERVIEW_QUESTIONS}: poné "isComplete": true, "question": "", "quickSuggestions": [], "coachTip": "". En "acknowledgment" validá con calidez su respuesta final en 1 oración corta.`
       : `- Poné "isComplete": false.
   - En "acknowledgment": Validá con criterio experto de ${areaLabel.toLowerCase()} en 1 sola oración breve (máx 16 palabras) lo que acaba de compartir ${params.firstName}.
   - En "question": Formulá la Pregunta ${nextStepTarget} de ${TOTAL_INTERVIEW_QUESTIONS} (SIN emoji numérico adelante) aplicando la directriz de tu especialidad:
     ${agent.interviewStepGuides[nextStepTarget]}
     Adaptala directamente a lo que ${params.firstName} acaba de decir. Máximo 24 palabras.
   - En "quickSuggestions": 3 respuestas breves en primera persona (máx 9 palabras c/u) a medida de esta pregunta.
   - En "coachTip": 1 oración breve explicando por qué este punto es clave en ${areaLabel.toLowerCase()}.`
   }`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        acknowledgment: { type: 'STRING' },
        advanceStep: { type: 'BOOLEAN' },
        isComplete: { type: 'BOOLEAN' },
        question: { type: 'STRING' },
        quickSuggestions: { type: 'ARRAY', items: { type: 'STRING' } },
        coachTip: { type: 'STRING' },
      },
      required: [
        'acknowledgment',
        'advanceStep',
        'isComplete',
        'question',
        'quickSuggestions',
        'coachTip',
      ],
    },
    temperature: 0.55,
  });

  if (aiResult) {
    const cleanQuestion = (aiResult.question || '').replace(/^[1-5]️⃣\s*/, '').trim();
    const forceComplete = aiResult.advanceStep && isFinalAnswer;
    return {
      acknowledgment: aiResult.acknowledgment || '',
      advanceStep: aiResult.advanceStep,
      isComplete: forceComplete || aiResult.isComplete,
      question: forceComplete ? '' : cleanQuestion,
      quickSuggestions: forceComplete ? [] : (aiResult.quickSuggestions || []).slice(0, 3),
      coachTip: aiResult.coachTip || '',
    };
  }

  if (isFinalAnswer) {
    return {
      acknowledgment: '¡Excelente claridad! Ya tengo todo lo necesario para diseñar tu plan.',
      advanceStep: true,
      isComplete: true,
      question: '',
      quickSuggestions: [],
      coachTip: '',
    };
  }

  const fb = agent.fallbackQuestions[nextStepTarget];
  return {
    acknowledgment: 'Clarísimo, ese detalle nos marca muy bien el rumbo.',
    advanceStep: true,
    isComplete: false,
    question: fb.q,
    quickSuggestions: fb.chips,
    coachTip: fb.tip,
  };
}

function buildFallbackSkillsForArea(
  area: AreaSlug,
  topic?: string,
  existingSkills: string[] = []
): { name: string; why: string }[] {
  const existingSet = new Set(existingSkills.map(s => s.trim().toLowerCase()).filter(Boolean));
  const label = topic?.trim() || getAreaLabel(area);

  const pool: Record<BuiltinAreaSlug, { name: string; why: string }[]> = {
    relaciones: [
      {
        name: 'Escucha activa',
        why: 'Te ayuda a comprender el trasfondo antes de responder y reducir malentendidos.',
      },
      {
        name: 'Comunicación asertiva',
        why: 'Permite expresar necesidades y acuerdos claros sin caer en el conflicto o el silencio.',
      },
      {
        name: 'Poner límites sanos',
        why: 'Sostiene vínculos equilibrados cuidando tu tiempo y tu energía emocional.',
      },
      {
        name: 'Gestión emocional',
        why: 'Facilita pausar antes de reaccionar en conversaciones difíciles.',
      },
    ],
    bienestar: [
      {
        name: 'Gestión de energía',
        why: 'Organizás tus hábitos según tus momentos reales de foco y descanso.',
      },
      {
        name: 'Diseño de micro-hábitos',
        why: 'Te permite sostener la constancia incluso en días de baja motivación.',
      },
      {
        name: 'Regulación del estrés',
        why: 'Evita abandonar el plan cuando sube la presión o el cansancio.',
      },
      {
        name: 'Planificación semanal',
        why: 'Asegura bloques reales en tu agenda antes de que se llenen con urgencias.',
      },
    ],
    finanzas: [
      {
        name: 'Presupuesto consciente',
        why: 'Te da claridad inmediata sobre dónde va tu plata y qué podés priorizar.',
      },
      {
        name: 'Registro y análisis de gastos',
        why: 'Permite detectar fugas silenciosas y tomar decisiones con datos reales.',
      },
      {
        name: 'Criterio de ahorro e inversión',
        why: 'Ordena cómo resguardar e invertir tu excedente según tu horizonte.',
      },
      {
        name: 'Control de impulsos de compra',
        why: 'Alinea tus decisiones de consumo con tus objetivos de mediano plazo.',
      },
    ],
  };

  const base =
    area in pool
      ? pool[area as BuiltinAreaSlug]
      : [
          {
            name: `Fundamentos de ${label.slice(0, 28)}`,
            why: `Te da la base práctica para avanzar con seguridad en ${label.toLowerCase()}.`,
          },
          {
            name: 'Planificación semanal',
            why: 'Convierte tu intención en bloques concretos y sostenibles en tu agenda.',
          },
          {
            name: 'Práctica deliberada',
            why: 'Acelera tu aprendizaje enfocándote en lo que mayor impacto genera.',
          },
          {
            name: 'Revisión y feedback',
            why: 'Permite ajustar rápido lo que no funciona y consolidar lo que sí.',
          },
        ];

  return base.filter(s => !existingSet.has(s.name.toLowerCase())).slice(0, 4);
}

/**
 * Identifica con Conqui IA (o fallback experto del área) 3 a 4 skills concretas
 * que el usuario necesita aprender o reforzar para lograr un Objetivo.
 */
export async function suggestSkillsForObjective(params: {
  firstName: string;
  area: AreaSlug;
  topic?: string;
  title: string;
  statement: string;
  motivation?: string | null;
  existingSkills?: string[];
}): Promise<{ name: string; why: string }[]> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const existing = (params.existingSkills || []).map(s => s.trim()).filter(Boolean);
  const existingSet = new Set(existing.map(s => s.toLowerCase()));

  const aiRes = await callGeminiStructured<{ skills: { name: string; why: string }[] }>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Usuario: ${params.firstName}
Área: ${areaLabel}${params.topic ? ` · Tema: ${params.topic}` : ''}
Objetivo: "${params.title}"
Descripción: "${params.statement}"
${params.motivation ? `Motivación: "${params.motivation}"` : ''}
${existing.length > 0 ? `Skills YA agregadas (NO repetir): ${existing.join(', ')}` : ''}

Identificá exactamente 3 o 4 skills/habilidades concretas que ${params.firstName} necesita aprender o entrenar para lograr este objetivo con éxito.
Reglas:
- "name": nombre corto y accionable de la skill (máx 45 caracteres, ej: "Comunicación asertiva", "Excel financiero", "Lectura rápida").
- "why": 1 oración breve y práctica explicando cómo esa skill destraba este objetivo (máx 115 caracteres).
- Sin repetir skills ya agregadas ni usar generalidades vacías.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        skills: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              why: { type: 'STRING' },
            },
            required: ['name', 'why'],
          },
        },
      },
      required: ['skills'],
    },
    temperature: 0.45,
  });

  if (aiRes && Array.isArray(aiRes.skills)) {
    const seen = new Set<string>(existingSet);
    const cleaned: { name: string; why: string }[] = [];
    for (const s of aiRes.skills) {
      const name = typeof s?.name === 'string' ? s.name.trim().slice(0, 48) : '';
      const why = typeof s?.why === 'string' ? s.why.trim().slice(0, 120) : '';
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push({ name, why });
      if (cleaned.length >= 4) break;
    }
    if (cleaned.length > 0) return cleaned;
  }

  return buildFallbackSkillsForArea(params.area, params.topic, existing);
}

/**
 * Step 4 Synthesis: El agente especialista del área construye el Desafío de 4 Semanas
 * aplicando su propio `fourWeekBlueprint`, evitando trampas comunes y balanceando días.
 */
export async function generateChallengeDraftWithAI(params: {
  firstName: string;
  area: AreaSlug;
  topic: string;
  rawObjective: string;
  qaHistory: { question: string; answer: string }[];
  existingChallenges?: Challenge[];
  parentObjective?: Objective;
}): Promise<GeneratedChallengeDraft> {
  const agent = getObjectiveAgent(params.area);
  const areaLabel = getAreaLabel(params.area);
  const subGuide = agent.getSubtopicGuide(params.topic);
  const portfolio = agent.diagnosePortfolio(params.existingChallenges);
  const parentCtx = buildParentObjectiveContext(params.parentObjective, params.existingChallenges);

  const qaText = params.qaHistory
    .map(
      (item, idx) =>
        `${idx + 1}. Pregunta: ${item.question}\n   Respuesta de ${params.firstName}: ${item.answer}`
    )
    .join('\n');

  const blueprintText = agent.fourWeekBlueprint
    .map((line, i) => `- Semana ${i + 1}: ${line}`)
    .join('\n');

  const aiDraft = await callGeminiStructured<GeneratedChallengeDraft>({
    systemInstruction: agent.systemPrompt,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Como ${agent.specialistTitle}, diseñá el Plan de Desafío Consciente de 4 semanas para ${params.firstName}.

DATOS DEL OBJETIVO:
- Área: ${areaLabel} · Subtema: ${params.topic}
- Foco experto del subtema: ${subGuide.focus}
- Trampa común que tu diseño DEBE evitar: ${subGuide.commonPitfall}
- ${params.parentObjective ? 'Enfoque específico para este nuevo desafío' : 'Enunciado inicial del usuario'}: "${params.rawObjective.trim()}"
${qaText ? `\nENTREVISTA DIAGNÓSTICA COMPLETADA:\n${qaText}` : '\n(Diseño directo en 1 clic a partir del enfoque indicado)'}

${parentCtx ? `${parentCtx}\n\n` : ''}${portfolio.schedulingDirective}

ARQUITECTURA DE PROGRESIÓN DE 4 SEMANAS DE TU ESPECIALIDAD:
${blueprintText}

REGLAS ESTRICTAS DE SALIDA:
1. "title": Título personal, inspirador y accionable (3 a 5 palabras, ej. "Mi relación con Andrea", "Corte laboral y calma nocturna", "Ahorro consciente al cobrar").
2. "statement": El objetivo final definido con precisión en 1 oración positiva, medible y 100% bajo control de ${params.firstName}.
3. "motivation": Frase emocional en segunda persona ("Hacer esto te va a dar...") conectada con lo que ${params.firstName} busca sentir.
4. "coachSummary": Devolución breve (1 a 2 oraciones cálidas a ${params.firstName}) desde tu mirada de ${agent.specialistTitle}, explicando por qué elegiste estas 3 micro-acciones y esta frecuencia para superar su freno principal.
5. "activities": Exactamente 3 micro-actividades semanales concretas y sin duplicados respecto a sus otros desafíos activos:
   - "title": Acción clara y específica (máx 65 caracteres).
   - "description": Micro-guía práctica de 1 oración sobre cómo ejecutarla con mínima fricción.
   - "days_of_week": Array de enteros (0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb) respetando sus días preferidos o los días más livianos (${portfolio.leastLoadedDays.join(', ')}).
   - "target_per_week": Cantidad de días en "days_of_week".
6. "resources": Exactamente 4 guías semanales siguiendo la Arquitectura de Progresión de 4 Semanas de ${areaLabel} adaptada al caso puntual de ${params.firstName}.
7. "skills_to_learn": 2 o 3 skills/habilidades concretas que ${params.firstName} necesita aprender o entrenar para lograr este objetivo ("name" corto máx 45 caracteres + "why" de 1 oración práctica máx 115 caracteres), incorporando cualquier habilidad, duda técnica o aprendizaje que haya surgido en las 5 respuestas de la entrevista.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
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
            },
            required: ['title', 'description', 'days_of_week', 'target_per_week'],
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
        skills_to_learn: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              why: { type: 'STRING' },
            },
            required: ['name', 'why'],
          },
        },
      },
      required: ['title', 'statement', 'motivation', 'coachSummary', 'activities', 'resources'],
    },
    temperature: 0.5,
  });

  if (aiDraft && aiDraft.title && Array.isArray(aiDraft.activities) && aiDraft.activities.length > 0) {
    return sanitizeChallengeDraft(aiDraft);
  }

  const siblingCount = params.parentObjective
    ? (params.existingChallenges || []).filter(c => c.objective_id === params.parentObjective!.id)
        .length
    : 0;
  const fallbackFocusShort = params.rawObjective.trim().slice(0, 38);

  return sanitizeChallengeDraft({
    title: params.parentObjective
      ? fallbackFocusShort || `${params.topic} · Etapa ${siblingCount + 1}`
      : `${params.topic}: acción consciente`,
    statement: params.parentObjective?.statement || params.rawObjective.trim(),
    motivation: `Sostener estos pasos en ${params.topic.toLowerCase()} te va a dar la tranquilidad, claridad y coherencia que buscás.`,
    coachSummary: `${params.firstName}, desde ${agent.specialistTitle} armé 3 micro-acciones distribuidas en tus días más livianos para empezar sin fricción.`,
    activities: [
      {
        title: `Dedicar 20 min de foco real a: ${params.rawObjective.trim().slice(0, 42)}`,
        description: 'Elegí un horario fijo y eliminá distracciones antes de arrancar.',
        days_of_week: portfolio.leastLoadedDays,
        target_per_week: portfolio.leastLoadedDays.length,
      },
      {
        title: `Aplicar una decisión consciente en ${params.topic.toLowerCase()}`,
        description: 'Priorizá lo que depende 100% de tu elección cotidiana.',
        days_of_week: [2, 4],
        target_per_week: 2,
      },
      {
        title: 'Revisión breve de cierre semanal (10 min)',
        description: 'Registrá en Mi Diario qué funcionó y qué ajustar.',
        days_of_week: [6],
        target_per_week: 1,
      },
    ],
    resources: agent.fourWeekBlueprint.map((desc, idx) => ({
      title: `Semana ${idx + 1}`,
      content: desc,
    })),
    skills_to_learn: buildFallbackSkillsForArea(params.area, params.topic)
      .slice(0, 3)
      .map(s => createObjectiveSkill(s.name, s.why)),
  });
}

/**
 * Step 4 Interactive Refinement: El agente especialista del área ajusta el plan en vivo.
 */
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
PLAN ACTUAL:
${JSON.stringify(params.currentDraft, null, 2)}

PEDIDO DE AJUSTE DE ${params.firstName}:
"${params.instruction.trim()}"

Devolvé el plan completo actualizado aplicando ese pedido con criterio experto de ${areaLabel}, y actualizá "coachSummary" explicándole brevemente a ${params.firstName} qué ajustaste.`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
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
            },
            required: ['title', 'description', 'days_of_week', 'target_per_week'],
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
        skills_to_learn: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              name: { type: 'STRING' },
              why: { type: 'STRING' },
            },
            required: ['name', 'why'],
          },
        },
      },
      required: ['title', 'statement', 'motivation', 'coachSummary', 'activities', 'resources'],
    },
    temperature: 0.5,
  });

  return refined
    ? sanitizeChallengeDraft({
        ...refined,
        skills_to_learn:
          Array.isArray(refined.skills_to_learn) && refined.skills_to_learn.length > 0
            ? refined.skills_to_learn
            : params.currentDraft.skills_to_learn,
      })
    : null;
}

const LEGACY_STATIC_FALLBACK_SNIPPET =
  'Contame si querés enfocar hoy en Relaciones, Bienestar o Finanzas y diseñamos juntos un objetivo claro y sostenible.';

/**
 * Chat General (`ConquiTab`): Orquesta dinámicamente el/los agente(s) especialista(s)
 * relevante(s) según el tema que trae el usuario (Relaciones, Bienestar y/o Finanzas).
 */
export async function generateConquiChatReply(params: {
  firstName: string;
  text: string;
  history: ConquiMessage[];
  challenges?: Challenge[];
  gamification?: UserGamification;
  recentDiarySummary?: string;
}): Promise<string> {
  const relevantAreas = detectRelevantAreasForMessage(params.text);
  const specialistBlocks = relevantAreas
    .map(slug => {
      const a = getObjectiveAgent(slug);
      return `[${a.specialistTitle}] Metodología: ${a.methodologySummary}\n${a.systemPrompt}`;
    })
    .join('\n\n---\n\n');

  const portfolio = buildAreaPortfolioDiagnosis(relevantAreas[0], params.challenges);
  const xpCtx = params.gamification
    ? `Nivel actual: ${params.gamification.level} · XP: ${params.gamification.xp} · Racha activa: ${params.gamification.current_streak} días.`
    : '';
  const diaryCtx = params.recentDiarySummary
    ? `REFLEXIONES RECIENTES EN MI DIARIO:\n${params.recentDiarySummary}`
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
    systemInstruction: `Sos Conqui, la IA de Conquo respaldada por 3 Agentes Especialistas (Relaciones, Bienestar y Finanzas).
Para responder este mensaje de ${params.firstName}, activás el criterio experto de:
${specialistBlocks}

CONTEXTO REAL DE ${params.firstName.toUpperCase()} EN CONQUO:
${portfolio.schedulingDirective}
${xpCtx}
${diaryCtx}

INSTRUCCIONES DE CONVERSACIÓN:
- Respondé SIEMPRE de forma directa, empática y específica a lo que ${params.firstName} acaba de contar (por ejemplo, una nota de su diario, una complicación cotidiana, un vínculo o una duda concreta). NUNCA respondas con un menú genérico ignorando lo que escribió.
- Ayudá a ${params.firstName} a separar qué está bajo su control consciente hoy y qué no, bajar el ruido mental y destrabar un próximo paso simple o hacerle 1 pregunta clara que lo ayude a profundizar.
- Solo cuando surja naturalmente querer armar un objetivo nuevo con seguimiento semanal, recordale que puede tocar el botón del área arriba ("Relaciones", "Bienestar" o "Finanzas") para abrir el creador guiado con su idea pre-cargada.
- Respondé en español rioplatense cálido, claro y concreto (2 a 3 párrafos breves).`,
    contents,
    temperature: 0.65,
  });

  if (reply) {
    return reply;
  }

  return `Hola ${params.firstName}, tuve una demora momentánea de conexión para procesar tu mensaje. ¿Probás enviármelo de nuevo así seguimos charlando sobre esto?`;
}
