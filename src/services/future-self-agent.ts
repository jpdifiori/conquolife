/* ==========================================================================
   Future Self (+10 Years) Specialist Agent
   Strictly separates:
   1. «Lo que registraste» (pre-calculated via `buildVerifiedFutureSelfDataSnapshot`
      using the exact counting rules of `Mi Progreso`)
   2. «Un futuro posible» (everyday scene, 1st person voseo, short sentences,
      zero fake achievements, 1 question per turn, user's own idea first)
   3. «Tu próximo paso» (independent editable draft: 1 action + 1 moment + 1 plan B)
   ========================================================================== */

import {
  buildVerifiedFutureSelfDataSnapshot,
  type VerifiedFutureSelfSnapshot,
} from '../lib/execution-engine';
import {
  createEditorialAgedPortraitFallback,
  normalizeDataUrlToWebP,
} from '../lib/media';
import {
  getAreaLabel,
  getLocalDateStr,
  resolveObjectiveDisplayTitle,
  type ActivityLog,
  type Challenge,
  type ConquoTask,
  type DiaryNote,
  type FutureSelfClosureBundle,
  type FutureSelfFocusMode,
  type FutureSelfSubtlety,
  type FutureSelfTurn,
  type Objective,
  type UserCategory,
  type UserGamification,
} from '../types/conquo';
import {
  callGeminiFuturePortrait,
  callGeminiStructured,
  callGeminiText,
} from './agents/gemini-client';

export interface FutureSelfRealContextParams {
  firstName: string;
  baseAge: number | null;
  horizonYears: number;
  includeDiary: boolean;
  nonNegotiableValue: string;
  biggestDriftFear: string;
  modeFocus: FutureSelfFocusMode;
  todayDateStr?: string;
  objectives: Objective[];
  challenges: Challenge[];
  activityLogs: ActivityLog[];
  tasks: ConquoTask[];
  diaryNotes: DiaryNote[];
  customCategories?: UserCategory[];
  gamification?: UserGamification;
  verifiedSnapshot?: VerifiedFutureSelfSnapshot;
}

function buildAgeIdentityPhrase(baseAge: number | null, horizonYears: number): string {
  if (baseAge != null && Number.isFinite(baseAge) && baseAge >= 14) {
    return `Tenés hoy ${baseAge} años y hablás imaginándote a tus ${baseAge + horizonYears} años (+${horizonYears} años).`;
  }
  return `El usuario NO indicó una edad numérica: hablá como vos mismo/a dentro de ${horizonYears} años SIN inventar ni nombrar ninguna edad en años.`;
}

function buildLensInstruction(
  modeFocus: FutureSelfFocusMode,
  snapshot: VerifiedFutureSelfSnapshot
): string {
  if (modeFocus === 'contraste_piloto') {
    return `ENFOQUE ACTIVO — PILOTO AUTOMÁTICO VS. SISTEMA:
- Tu tarea en este enfoque es trabajar concretamente LA TRABA que aparece cuando gana el piloto automático (ej. horarios laborales tardíos, cansancio, urgencias) y diseñar un PLAN B realista.
- Nunca insistas en forzar una sesión a la noche si choca con algo que la persona quiere cuidar (como cenar con su familia).
- Preguntale primero qué idea chica se le ocurre para destrabar ese momento o qué plan B le daría tranquilidad. Solo si pide ideas o dice que no sabe, ofrecé hasta 2 opciones chicas.`;
  }

  if (modeFocus === 'reencuentro_mensual') {
    const firstCh = snapshot.challenges[0];
    const exampleFact = firstCh
      ? `Ejemplo real disponible: en "${firstCh.disambiguatedTitle}" (${firstCh.periodLabel}, Objetivo: "${firstCh.objectiveTitle}") registraste ${firstCh.accionesText}${
          firstCh.salidasCarreraText ? `, ${firstCh.salidasCarreraText}` : ''
        }${firstCh.kilometrosCarreraText ? `, ${firstCh.kilometrosCarreraText}` : ''}.`
      : 'No hay desafíos activos registrados en esta semana.';

    return `ENFOQUE ACTIVO — MIRADA SOBRE MI SEMANA (DATOS VERIFICABLES PRIMERO):
- En este enfoque DEBÉS mencionar primero los datos verificables exactos de "LO QUE REGISTRASTE" (separando acciones, salidas, caminatas y kilómetros, indicando período y objetivo/desafío, y diciendo literalmente "No tengo kilómetros registrados" si así figura) ANTES de abrir cualquier reflexión o sugerencia.
- ${exampleFact}
- No inventes sesiones ni conviertas datos faltantes en cero. Cerrá con 1 sola pregunta sobre cómo se sintió esta semana real.`;
  }

  return `ENFOQUE ACTIVO — PERSPECTIVA +10 AÑOS (QUÉ QUERÉS CUIDAR):
- En este enfoque explorás con distancia serena QUÉ QUIERE CUIDAR la persona en una escena cotidiana reconocible (ej. entrenar sin perder la mesa compartida, ordenar cuentas sin vivir con culpa) y cuál es el dilema real hoy.
- Reflejá en sus propias palabras lo que quiere proteger y preguntale qué siente que hoy compite con eso.`;
}

/**
 * Deterministic post-processor enforcing:
 * 1) Clean plain text (no markdown bold/headers)
 * 2) At most ONE question per turn ("Hacé una pregunta por turno")
 */
export function enforceSingleQuestionAndCleanTone(raw: string): string {
  let text = raw
    .replace(/\*\*/g, '')
    .replace(/^#+\s+/gm, '')
    .trim();

  // Split into sentences keeping punctuation; if >1 question exists, keep only the last question (or first question if at end)
  const qCount = (text.match(/\?/g) || []).length;
  if (qCount > 1) {
    const sentences = text.match(/[^.!?¿]+(?:¿[^?]+\?|[.!])?/g) || [text];
    let seenQuestions = 0;
    const totalQuestions = sentences.filter(s => s.includes('?')).length;
    const filtered = sentences.filter(s => {
      if (!s.includes('?')) return true;
      seenQuestions += 1;
      // Keep only the final question so reflection statements remain intact and turn ends with 1 clear question
      return seenQuestions === totalQuestions;
    });
    text = filtered.join(' ').replace(/\s+/g, ' ').trim();
  }

  return text;
}

function buildContextualPrompts(params: {
  modeFocus: FutureSelfFocusMode;
  turnCount: number;
}): string[] {
  if (params.modeFocus === 'reencuentro_mensual') {
    return [
      '¿Qué ves en lo que registré esta semana?',
      'Prefiero bajar un cambio y descansar hoy',
      'Quiero pensar un ajuste chico para los días complicados',
    ];
  }
  if (params.modeFocus === 'contraste_piloto') {
    return [
      'Lo que me traba es salir tarde de trabajar y querer estar en casa',
      'Todavía no se me ocurre cómo resolverlo, ¿qué opciones ves?',
      'Prefiero reprogramar sin culparme cuando pasa eso',
    ];
  }
  if (params.turnCount === 0) {
    return [
      'Quiero sostener el hábito, pero si salgo tarde priorizo mi familia',
      'Me cuesta frenar el piloto automático en los días largos',
      'Prefiero ir despacio y elegir algo muy chico',
    ];
  }
  return [
    'Se me ocurre dejar todo listo la noche anterior con un plan B',
    'No se me ocurre ninguna idea todavía, ¿qué harías?',
    'Hoy prefiero descansar o terminar sin compromiso',
  ];
}

/**
 * Generates an identity-preserving aged portrait via Gemini Image in `conqui-ai`,
 * falling back cleanly to the deterministic warm editorial Canvas aging if offline.
 */
export async function generateFutureSelfPortraitAsset(params: {
  sourceDataUrl: string;
  sourceBase64: string;
  mimeType: string;
  baseAge: number | null;
  horizonYears: number;
  subtlety: FutureSelfSubtlety;
  genderHint?: string | null;
}): Promise<{
  blob: Blob;
  dataUrl: string;
  usedAiModel: boolean;
  modelName: string;
}> {
  const effectiveVisualBase = params.baseAge ?? 35;
  const aiResult = await callGeminiFuturePortrait({
    imageBase64: params.sourceBase64,
    mimeType: params.mimeType,
    baseAge: effectiveVisualBase,
    targetAge: effectiveVisualBase + params.horizonYears,
    subtlety: params.subtlety,
    genderHint: params.genderHint,
  });

  if (aiResult?.dataUrl) {
    try {
      const normalized = await normalizeDataUrlToWebP(aiResult.dataUrl, 896);
      return {
        blob: normalized.blob,
        dataUrl: normalized.dataUrl,
        usedAiModel: true,
        modelName: aiResult.model,
      };
    } catch {
      // Fall through to deterministic canvas fallback
    }
  }

  const editorial = await createEditorialAgedPortraitFallback(
    params.sourceDataUrl,
    params.subtlety
  );
  return {
    blob: editorial.blob,
    dataUrl: editorial.dataUrl,
    usedAiModel: false,
    modelName: 'editorial-preview',
  };
}

/**
 * Builds the everyday possible-future scene + brief opening message (1 single question, zero fake facts).
 */
export async function generateFutureSelfBridgeAndGreeting(
  params: FutureSelfRealContextParams
): Promise<{
  syntheticBackstory: string;
  openingMessage: string;
  quickPrompts: string[];
}> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const snapshot =
    params.verifiedSnapshot ||
    buildVerifiedFutureSelfDataSnapshot({
      todayDateStr: todayStr,
      objectives: params.objectives,
      challenges: params.challenges,
      activityLogs: params.activityLogs,
      tasks: params.tasks,
      diaryNotes: params.diaryNotes,
      includeDiary: params.includeDiary,
      customCategories: params.customCategories,
    });

  const ageRule = buildAgeIdentityPhrase(params.baseAge, params.horizonYears);
  const lensRule = buildLensInstruction(params.modeFocus, snapshot);
  const careText = params.nonNegotiableValue.trim() || 'lo que me hace bien y mis vínculos cercanos';
  const driftText = params.biggestDriftFear.trim() || 'dejar lo importante para después por la urgencia diaria';

  const structured = await callGeminiStructured<{
    possibleFutureScene: string;
    openingMessage: string;
    quickPrompts: string[];
  }>({
    voiceMode: 'future_self',
    temperature: 0.5,
    systemInstruction: `Estás explorando UN FUTURO POSIBLE en primera persona junto al usuario (${params.firstName}).
${ageRule}
${lensRule}

RESPUESTAS DEL USUARIO ANTES DE ABRIR EL CHAT:
- "¿Qué no querés perder en el camino?": "${careText}"
- "Si seguís en piloto automático, ¿qué te pesaría haber postergado?": "${driftText}"

${snapshot.promptBlock}

INSTRUCCIONES DE APERTURA (ESTRICTAS):
1. "possibleFutureScene" (Etiqueta "Un futuro posible"): Imaginá una escena cotidiana simple y reconocible (2 a 3 oraciones cortas en primera persona y voseo), basada en lo que quiere conservar ("${careText}") y evitar postergar ("${driftText}"). Ejemplo de tono y brevedad: "Me imagino volviendo de entrenar y llegando a cenar tranquilo. Lo que quiero conservar es eso: la montaña y la gente con la que comparto la mesa."
2. PROHIBIDO decir "corrimos la carrera", "logramos libertad financiera", "cruzamos la meta" o dar por ocurridos logros futuros como hechos. Evitá elogios genéricos ("qué orgullo verte", "qué emoción") y tono de gurú.
3. "openingMessage": Mensaje breve de apertura (2 a 3 oraciones cortas + UNA SOLA pregunta abierta al final). Si el enfoque es "reencuentro_mensual" (Mirada sobre mi semana), incluí primero el dato verificable principal de LO QUE REGISTRASTE antes de tu única pregunta. En los otros enfoques, abrí desde esa escena cotidiana y hacé UNA sola pregunta para entender qué decisión o traba tiene hoy en mente.
4. "quickPrompts": 3 respuestas breves en primera persona desde el lugar del usuario hoy (máx. 68 caracteres).`,
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Abramos el encuentro respetando qué quiero cuidar y los datos reales.' }],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        possibleFutureScene: { type: 'STRING' },
        openingMessage: { type: 'STRING' },
        quickPrompts: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
      },
      required: ['possibleFutureScene', 'openingMessage', 'quickPrompts'],
    },
  });

  const fallbackPrompts = buildContextualPrompts({
    modeFocus: params.modeFocus,
    turnCount: 0,
  });

  if (structured?.openingMessage?.trim()) {
    const prompts = (structured.quickPrompts || [])
      .map(p => p.trim())
      .filter(Boolean)
      .slice(0, 3);
    return {
      syntheticBackstory: enforceSingleQuestionAndCleanTone(
        structured.possibleFutureScene?.trim() ||
          `Me imagino un día común cuidando ${careText.toLowerCase()}, sin dejar que la rutina me lleve puesto.`
      ),
      openingMessage: enforceSingleQuestionAndCleanTone(structured.openingMessage),
      quickPrompts: prompts.length >= 2 ? prompts : fallbackPrompts,
    };
  }

  const defaultScene = `Me imagino cerrando un día normal habiendo protegido ${careText.toLowerCase()}, sin sentir que se me fue la semana apagando urgencias.`;
  const firstChallenge = snapshot.challenges[0];
  const defaultOpening =
    params.modeFocus === 'reencuentro_mensual' && firstChallenge
      ? `Mirando lo que registraste en ${firstChallenge.periodLabel} para "${firstChallenge.disambiguatedTitle}", llevás ${firstChallenge.accionesText}${
          firstChallenge.kilometrosCarreraText
            ? ` (${firstChallenge.kilometrosCarreraText})`
            : ''
        }. Pensando en cuidar ${careText.toLowerCase()}, ¿qué fue lo que más te ayudó o te trabó esta semana?`
      : `${defaultScene} Cuando hoy pensás en no postergar eso por el piloto automático, ¿qué situación concreta de tu rutina es la que más te traba?`;

  return {
    syntheticBackstory: defaultScene,
    openingMessage: enforceSingleQuestionAndCleanTone(defaultOpening),
    quickPrompts: fallbackPrompts,
  };
}

/**
 * Generates the next conversational turn:
 * - 1 question per turn
 * - Reflects dilemma in user's words
 * - Asks for user's own idea BEFORE offering options (max 2 realistic options if stuck)
 * - Allows resting, rescheduling, or finishing without commitment
 * - Does NOT push to the pact before understanding what they care about + their obstacle
 */
export async function generateFutureSelfConversationTurn(
  params: FutureSelfRealContextParams & {
    syntheticBackstory: string;
    history: FutureSelfTurn[];
    userMessage: string;
  }
): Promise<{
  reply: string;
  quickPrompts: string[];
  dilemmaUnderstood: boolean;
}> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const snapshot =
    params.verifiedSnapshot ||
    buildVerifiedFutureSelfDataSnapshot({
      todayDateStr: todayStr,
      objectives: params.objectives,
      challenges: params.challenges,
      activityLogs: params.activityLogs,
      tasks: params.tasks,
      diaryNotes: params.diaryNotes,
      includeDiary: params.includeDiary,
      customCategories: params.customCategories,
    });

  const ageRule = buildAgeIdentityPhrase(params.baseAge, params.horizonYears);
  const lensRule = buildLensInstruction(params.modeFocus, snapshot);
  const userTurnsSoFar = params.history.filter(t => t.role === 'user').length + 1;
  const msgLower = params.userMessage.toLowerCase();
  const userAskedOptionsOrStuck =
    /(no s[eé]|no se me ocurre|qu[eé] opciones|qu[eé] me suger[ií]s|ayudame|alguna idea|no encuentro)/.test(
      msgLower
    );
  const userWantsRestOrNoPact =
    /(descansar|sin compromiso|terminar as[ií]|reprogramar|hoy paso|no quiero agregar)/.test(
      msgLower
    );

  const mappedHistory = params.history.slice(-10).map(t => ({
    role: (t.role === 'future_self' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: t.content }],
  }));

  const structured = await callGeminiStructured<{
    reply: string;
    quickPrompts: string[];
    dilemmaUnderstood: boolean;
  }>({
    voiceMode: 'future_self',
    temperature: 0.48,
    systemInstruction: `Estás conversando en primera persona como un futuro posible (+${params.horizonYears} años) de ${params.firstName}.
${ageRule}
${lensRule}

CONTEXTO DECLARADO POR EL USUARIO:
- Quiere conservar: "${params.nonNegotiableValue || 'No especificado'}"
- Le pesaría postergar: "${params.biggestDriftFear || 'No especificado'}"
- Escena cotidiana posible: "${params.syntheticBackstory}"

${snapshot.promptBlock}

REGLAS DE DIÁLOGO EN ESTE TURNO (#${userTurnsSoFar}):
1. UNA SOLA PREGUNTA POR TURNO (máximo un signo "?" en toda tu respuesta). Frases cortas, primera persona, voseo, cero tono de gurú y cero elogios genéricos.
2. Reflejale el dilema usando sus propias palabras. Por ejemplo, si quiere entrenar pero si sale de trabajar después de las 19 quiere cenar con su familia, validá ese límite: NUNCA insistas en que entrene esa noche ni inventes salidas que no figuran en LO QUE REGISTRASTE.
3. ${
      userWantsRestOrNoPact
        ? 'El usuario expresó que prefiere descansar, reprogramar o cerrar sin compromiso: validalo con total respeto y preguntale si quiere cerrar así tranquilamente o dejar anotada la reflexión.'
        : userAskedOptionsOrStuck
          ? 'El usuario pidió ideas o dijo que está trabado: ofrecé HASTA DOS opciones chicas, concretas y realistas (incluyendo un plan B para días complicados, reprogramar o descansar), y preguntale cuál siente más suya.'
          : 'Pedile PRIMERO su propia idea antes de darle soluciones ("¿Qué cambio chico se te ocurre probar para esos días?" o "¿Qué es lo que más te traba ahí?"). No le impongas tareas.'
    }
4. NO empujes al pacto antes de haber entendido qué quiere cuidar y qué obstáculo concreto enfrenta. Marcá "dilemmaUnderstood" en true SOLO si ya quedaron claros tanto lo que quiere cuidar como el obstáculo/elección concreta (${userTurnsSoFar >= 2 ? 'evaluá según lo conversado' : 'en el turno 1 debe ser false salvo que ya haya definido todo el dilema y su propia acción'}).
5. Devolvé 2 o 3 "quickPrompts" breves en primera persona para ayudar al usuario a responder (incluyendo siempre al menos una alternativa autónoma como proponer su idea, pedir 2 opciones o preferir descansar).`,
    contents: [
      ...mappedHistory,
      { role: 'user', parts: [{ text: params.userMessage.trim() }] },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        reply: { type: 'STRING' },
        quickPrompts: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
        dilemmaUnderstood: { type: 'BOOLEAN' },
      },
      required: ['reply', 'quickPrompts', 'dilemmaUnderstood'],
    },
  });

  const fallbackPrompts = buildContextualPrompts({
    modeFocus: params.modeFocus,
    turnCount: userTurnsSoFar,
  });

  if (structured?.reply?.trim()) {
    const prompts = (structured.quickPrompts || [])
      .map(p => p.trim())
      .filter(Boolean)
      .slice(0, 3);
    return {
      reply: enforceSingleQuestionAndCleanTone(structured.reply),
      quickPrompts: prompts.length >= 2 ? prompts : fallbackPrompts,
      dilemmaUnderstood: Boolean(structured.dilemmaUnderstood && userTurnsSoFar >= 2),
    };
  }

  const textFallback = await callGeminiText({
    voiceMode: 'future_self',
    temperature: 0.45,
    systemInstruction: `Hablás en primera persona como un futuro posible (+${params.horizonYears} años). ${ageRule}. Reflejá en 2 frases cortas lo que dijo el usuario sin juzgar ni inventar datos, y hacé UNA SOLA pregunta pidiéndole primero su propia idea.`,
    contents: [
      ...mappedHistory,
      { role: 'user', parts: [{ text: params.userMessage.trim() }] },
    ],
  });

  return {
    reply: enforceSingleQuestionAndCleanTone(
      textFallback ||
        `Tiene todo el sentido cuidar las dos cosas sin forzar la noche cuando salís tarde. Pensando en esos días reales, ¿qué ajuste chico sentís que podrías probar vos para no quedar tironeado?`
    ),
    quickPrompts: fallbackPrompts,
    dilemmaUnderstood: userTurnsSoFar >= 2,
  };
}

/**
 * Generates an IN-MEMORY editable draft of:
 * 1) Short grounded Letter (what matters, what was understood, what was decided — zero fake memories)
 * 2) Editable Pact (1 single action + 1 moment + 1 plan B)
 * Nothing is saved automatically by this function.
 */
export async function generateFutureSelfClosure(
  params: FutureSelfRealContextParams & {
    syntheticBackstory: string;
    history: FutureSelfTurn[];
  }
): Promise<FutureSelfClosureBundle> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const ageRule = buildAgeIdentityPhrase(params.baseAge, params.horizonYears);
  const activeObjectives = params.objectives.filter(o => o.status === 'active');
  const activeChallenges = params.challenges.filter(c => c.status === 'active');
  const primaryObjective = activeObjectives[0] || params.objectives[0] || null;

  const objectivesCatalogue = activeObjectives
    .slice(0, 5)
    .map(
      o =>
        `- ID "${o.id}" | Área "${o.area}" (${getAreaLabel(o.area, params.customCategories)}) | Título: "${resolveObjectiveDisplayTitle(o)}"`
    )
    .join('\n');

  const transcript = params.history
    .map(
      t =>
        `${t.role === 'future_self' ? 'Futuro posible (+10)' : 'Usuario hoy'}: ${t.content}`
    )
    .join('\n');

  const structured = await callGeminiStructured<{
    letterTitle: string;
    letterBody: string;
    keyInsight: string;
    pactAction: string;
    pactMoment: string;
    pactPlanB: string;
    pactArea: string;
    pactObjectiveId: string | null;
  }>({
    voiceMode: 'future_self',
    temperature: 0.42,
    systemInstruction: `Prepará el BORRADOR DE CIERRE (editable por el usuario, nada se guarda sin su confirmación).
${ageRule}

RESPUESTAS INICIALES DEL USUARIO:
- Qué no quiere perder: "${params.nonNegotiableValue}"
- Qué le pesaría postergar: "${params.biggestDriftFear}"

CONVERSACIÓN REAL:
${transcript}

OBJETIVOS ACTIVOS DISPONIBLES:
${objectivesCatalogue || '(Sin objetivos activos)'}

REGLAS ESTRICTAS PARA LOS DOS BORRADORES:
1. CARTA BREVE ("letterTitle" y "letterBody"):
   - Recoge ÚNICAMENTE tres cosas de lo conversado: qué le importa cuidar, qué entendió sobre su dilema/traba hoy, y qué eligió probar (o descansar).
   - PROHIBIDO agregar recuerdos inventados, escenas que no se hablaron o dar por cumplidas carreras/metas futuras ("cuando cruzamos la meta", "hoy que ya logramos...").
   - Breve: 1 a 2 párrafos cortos en primera persona y voseo, tono sereno y honesto, sin asteriscos.
2. PACTO EDITABLE ("Tu próximo paso"):
   - "pactAction": UNA sola acción chica y concreta elegida o conversada (máx. 75 caracteres, ej. "Dejar lista la ropa de entrenar").
   - "pactMoment": UN momento claro (máx. 55 caracteres, ej. "Después de cenar").
   - "pactPlanB": UN plan B realista por si se complica (máx. 85 caracteres, ej. "Si mañana dormí mal o salí después de las 19, corro la salida a otro día").
   - "pactArea": área asociada ("bienestar", "finanzas", "relaciones" u otra activa).
   - "pactObjectiveId": ID exacto del objetivo activo relacionado o null.
3. "keyInsight": 1 oración breve y sobria resumiendo lo que eligió cuidar.`,
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Armá los borradores independientes de carta breve y próximo paso editable.' }],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        letterTitle: { type: 'STRING' },
        letterBody: { type: 'STRING' },
        keyInsight: { type: 'STRING' },
        pactAction: { type: 'STRING' },
        pactMoment: { type: 'STRING' },
        pactPlanB: { type: 'STRING' },
        pactArea: { type: 'STRING' },
        pactObjectiveId: { type: 'STRING', nullable: true },
      },
      required: [
        'letterTitle',
        'letterBody',
        'keyInsight',
        'pactAction',
        'pactMoment',
        'pactPlanB',
        'pactArea',
      ],
    },
  });

  if (structured?.letterBody?.trim()) {
    const matchedObj = activeObjectives.find(o => o.id === structured.pactObjectiveId) || null;
    const matchedCh = matchedObj
      ? activeChallenges.find(c => c.objective_id === matchedObj.id) || null
      : null;

    return {
      letterTitle:
        structured.letterTitle?.replace(/\*\*/g, '').trim() ||
        'Nota desde un futuro posible (+10 años)',
      letterBody: structured.letterBody.replace(/\*\*/g, '').trim(),
      keyInsight:
        structured.keyInsight?.replace(/\*\*/g, '').trim() ||
        `Cuidar ${params.nonNegotiableValue || 'lo importante'} con un paso chico y un plan B realista.`,
      pactSuggestion: {
        title:
          structured.pactAction?.replace(/\*\*/g, '').trim() ||
          'Dejar preparado el próximo paso sin forzar el horario',
        moment:
          structured.pactMoment?.replace(/\*\*/g, '').trim() || 'Después de cenar',
        planB:
          structured.pactPlanB?.replace(/\*\*/g, '').trim() ||
          'Si el día termina tarde o dormí mal, lo reprogramo a otro día de la semana',
        area: matchedObj?.area || structured.pactArea || primaryObjective?.area || 'bienestar',
        objectiveId: matchedObj?.id || primaryObjective?.id || null,
        challengeId: matchedCh?.id || null,
        dueDate: todayStr,
      },
    };
  }

  return {
    letterTitle: 'Lo que elijo cuidar mirando a 10 años',
    letterBody: `Hoy frené un momento para mirar con distancia qué no quiero perder en el camino: ${
      params.nonNegotiableValue || 'mi bienestar y mis espacios importantes'
    }.\n\nEntendí que cuando la rutina aprieta no hace falta elegir todo o nada ni forzar horarios que chocan con lo que valoro, sino apoyarme en una acción chica y un plan B amable.`,
    keyInsight: 'Elegir una acción chica propia con margen para reprogramar cuando hace falta.',
    pactSuggestion: {
      title: 'Dejar lista la ropa para mi próxima sesión',
      moment: 'Después de cenar',
      planB: 'Si mañana dormí mal o salí tarde, corro la salida a otro día',
      area: primaryObjective?.area || 'bienestar',
      objectiveId: primaryObjective?.id || null,
      challengeId:
        (primaryObjective &&
          activeChallenges.find(c => c.objective_id === primaryObjective.id)?.id) ||
        null,
      dueDate: todayStr,
    },
  };
}
