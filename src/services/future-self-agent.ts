/* ==========================================================================
   Future Self (+10 Years) Specialist Agent — Stanford VHIL & MIT "Future You"
   Reuses centralized execution context (`buildLiveConquiExecutionContext`,
   `buildDayAgenda`) and `gemini-client.ts` (`voiceMode: 'future_self'`).
   ========================================================================== */

import { buildDayAgenda, buildLiveConquiExecutionContext } from '../lib/execution-engine';
import {
  createEditorialAgedPortraitFallback,
  normalizeDataUrlToWebP,
} from '../lib/media';
import {
  getAreaLabel,
  getDiaryNoteDateStr,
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
  baseAge: number;
  horizonYears: number;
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
  previousSessionsSummary?: string;
}

function resolveCalendarYears(todayDateStr?: string, horizonYears = 10): {
  presentYear: number;
  futureYear: number;
} {
  const parsedYear = Number((todayDateStr || getLocalDateStr()).slice(0, 4));
  const presentYear = Number.isFinite(parsedYear) && parsedYear >= 2024 ? parsedYear : new Date().getFullYear();
  return { presentYear, futureYear: presentYear + horizonYears };
}

function buildCompactDiaryMemory(diaryNotes: DiaryNote[]): string {
  if (!diaryNotes || diaryNotes.length === 0) {
    return 'Sin entradas registradas aún en Mi Diario.';
  }
  return diaryNotes
    .slice(0, 4)
    .map(n => {
      const dateStr = getDiaryNoteDateStr(n);
      const area = n.category ? ` · ${n.category}` : '';
      const title = n.title ? `"${n.title}"` : 'Reflexión';
      const snippet = (n.content || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      return `- [${dateStr}${area}] ${title}: ${snippet || '(sin texto)'}`;
    })
    .join('\n');
}

function buildFutureModeInstruction(modeFocus: FutureSelfFocusMode, presentYear: number, futureYear: number): string {
  if (modeFocus === 'contraste_piloto') {
    return `MODO ACTIVO — BIFURCACIÓN CONSCIENTE (Piloto Automático vs. Sistema):
Ayudá a tu yo de ${presentYear} a sentir con serenidad (jamás con miedo tóxico ni culpa) el contraste real entre dos décadas posibles hacia ${futureYear}:
1) Qué pasa cuando dejamos que la urgencia diaria nos robe lo importante semana tras semana.
2) Qué cambia cuando protegemos un sistema simple y real, incluso en semanas imperfectas.`;
  }
  if (modeFocus === 'reencuentro_mensual') {
    return `MODO ACTIVO — CÁPSULA DE REENCUENTRO:
Ya hablaste antes con tu yo de ${presentYear}. Reconocé el camino recorrido desde el encuentro anterior mirando los registros reales actuales (sesiones cumplidas, tareas, diario y constancia), celebrando lo sostenido y ajustando con cariño lo que hoy pida foco.`;
  }
  return `MODO ACTIVO — ENCUENTRO CON TU YO DE ${futureYear}:
Este es un diálogo íntimo entre vos en ${futureYear} y vos mismo/a hoy en ${presentYear}. Construí cercanía emocional real ("Future Self-Continuity"), recordando por qué vale la pena cuidar hoy lo que más nos importa.`;
}

function buildDefaultSuggestions(params: {
  objectives: Objective[];
  challenges: Challenge[];
  modeFocus: FutureSelfFocusMode;
}): string[] {
  const primaryObj = params.objectives.find(o => o.status === 'active') || params.objectives[0];
  const objTitle = primaryObj
    ? resolveObjectiveDisplayTitle(
        primaryObj,
        params.challenges.find(c => c.objective_id === primaryObj.id)
      )
    : null;

  if (params.modeFocus === 'contraste_piloto') {
    return [
      '¿Qué pasa en estos 10 años si sigo postergando lo importante?',
      objTitle
        ? `¿Cómo impactó sostener «${objTitle.slice(0, 34)}» en nuestra vida?`
        : '¿Qué hábito pequeño hizo la mayor diferencia en esta década?',
      '¿De qué me voy a alegrar más de haber cuidado hoy?',
    ];
  }

  return [
    objTitle
      ? `¿Valió la pena el esfuerzo en «${objTitle.slice(0, 34)}» los días sin ganas?`
      : '¿Qué hábito pequeño de hoy te dio más paz a los 10 años?',
    '¿Qué cosa me preocupa demasiado hoy y allá casi no importa?',
    'Si pudieras volver a mi día de hoy, ¿qué única acción no saltearías?',
  ];
}

/**
 * Generates an identity-preserving +10y portrait via Gemini Image in `conqui-ai`,
 * falling back cleanly to the deterministic warm editorial Canvas aging if offline/rate-limited.
 */
export async function generateFutureSelfPortraitAsset(params: {
  sourceDataUrl: string;
  sourceBase64: string;
  mimeType: string;
  baseAge: number;
  horizonYears: number;
  subtlety: FutureSelfSubtlety;
  genderHint?: string | null;
}): Promise<{
  blob: Blob;
  dataUrl: string;
  usedAiModel: boolean;
  modelName: string;
}> {
  const aiResult = await callGeminiFuturePortrait({
    imageBase64: params.sourceBase64,
    mimeType: params.mimeType,
    baseAge: params.baseAge,
    targetAge: params.baseAge + params.horizonYears,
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
      // Fall through to deterministic canvas fallback if image decode fails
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
 * Builds the Synthetic Future Memories Bridge (2026 -> 2036) + Opening First-Person Greeting.
 */
export async function generateFutureSelfBridgeAndGreeting(
  params: FutureSelfRealContextParams & { existingBackstory?: string | null }
): Promise<{
  syntheticBackstory: string;
  openingMessage: string;
  quickPrompts: string[];
}> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const { presentYear, futureYear } = resolveCalendarYears(todayStr, params.horizonYears);
  const targetAge = params.baseAge + params.horizonYears;

  const liveSnapshot = buildLiveConquiExecutionContext({
    todayDateStr: todayStr,
    objectives: params.objectives,
    challenges: params.challenges,
    activityLogs: params.activityLogs,
    tasks: params.tasks,
    customCategories: params.customCategories,
  });

  const diaryMemory = buildCompactDiaryMemory(params.diaryNotes);
  const modeDirective = buildFutureModeInstruction(params.modeFocus, presentYear, futureYear);

  const structured = await callGeminiStructured<{
    syntheticBackstory: string;
    openingMessage: string;
    quickPrompts: string[];
  }>({
    voiceMode: 'future_self',
    temperature: 0.62,
    systemInstruction: `Sos ${params.firstName} en el año ${futureYear}, con ${targetAge} años (10 años mayor que tu versión actual de ${params.baseAge} años en ${presentYear}).
${modeDirective}

DATOS REALES DE NUESTRA VIDA HOY EN ${presentYear} (ÚNICA BASE DE MEMORIA):
- Lo que declaramos que NO queremos negociar en estos 10 años: "${params.nonNegotiableValue || 'Mi bienestar, mis vínculos y mi tranquilidad'}"
- El piloto automático o postergación que más tememos repetir: "${params.biggestDriftFear || 'Dejar para mañana lo importante por correr detrás de lo urgente'}"
- Racha actual en Conquo: ${params.gamification?.current_streak ?? 0} días · Nivel ${params.gamification?.level ?? 1}.
${params.existingBackstory ? `- Memoria puente de encuentros previos: ${params.existingBackstory}` : ''}
${params.previousSessionsSummary ? `- Cartas/pactos previos: ${params.previousSessionsSummary}` : ''}

EJECUCIÓN Y OBJETIVOS ACTIVOS EN ${presentYear}:
${liveSnapshot}

FRAGMENTOS DE MI DIARIO EN ${presentYear}:
${diaryMemory}

TAREA:
1. "syntheticBackstory": Escribí en primera persona un párrafo breve (3 a 4 oraciones) de "memorias puente" entre ${presentYear} y ${futureYear} que conecte cómo sostener (y retomar sin culpa) nuestros objetivos actuales transformó nuestra calma física, emocional, vincular y financiera hacia los ${targetAge} años, sin inventar hechos externos ficticios.
2. "openingMessage": Escribí el primer mensaje directo hablándole a tu yo de hoy (${params.firstName}, ${params.baseAge} años). Que sea conmovedor, sereno, auténtico (3 a 4 oraciones, sin asteriscos ni Markdown), mencionando al menos 1 detalle real de sus objetivos, diario o valor no negociable, y cerrando con una pregunta abierta e íntima.
3. "quickPrompts": 3 preguntas cortas en primera persona (máx. 68 caracteres cada una) que el usuario de hoy puede tocar para preguntarte.`,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Iniciemos nuestro encuentro entre ${presentYear} (${params.baseAge} años) y ${futureYear} (${targetAge} años).`,
          },
        ],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        syntheticBackstory: { type: 'STRING' },
        openingMessage: { type: 'STRING' },
        quickPrompts: {
          type: 'ARRAY',
          items: { type: 'STRING' },
        },
      },
      required: ['syntheticBackstory', 'openingMessage', 'quickPrompts'],
    },
  });

  const fallbackPrompts = buildDefaultSuggestions({
    objectives: params.objectives,
    challenges: params.challenges,
    modeFocus: params.modeFocus,
  });

  if (structured?.openingMessage?.trim()) {
    const prompts = (structured.quickPrompts || [])
      .map(p => p.trim())
      .filter(Boolean)
      .slice(0, 3);
    return {
      syntheticBackstory:
        structured.syntheticBackstory?.trim() ||
        params.existingBackstory ||
        `Entre ${presentYear} y ${futureYear} aprendimos que cuidar "${params.nonNegotiableValue || 'lo esencial'}" dependía de sostener pasos simples cada semana sin castigarnos cuando había que retomar.`,
      openingMessage: structured.openingMessage.replace(/\*\*/g, '').trim(),
      quickPrompts: prompts.length >= 2 ? prompts : fallbackPrompts,
    };
  }

  const primaryObj = params.objectives.find(o => o.status === 'active') || params.objectives[0];
  const objMention = primaryObj
    ? `Me acuerdo perfecto de cuando en ${presentYear} nos propusimos «${resolveObjectiveDisplayTitle(primaryObj)}»`
    : `Me acuerdo perfecto de ese momento en ${presentYear} buscando salir del piloto automático`;

  return {
    syntheticBackstory:
      params.existingBackstory ||
      `Desde aquel ${presentYear} a los ${params.baseAge} años hasta hoy a los ${targetAge}, lo que cambió nuestra década fue proteger "${params.nonNegotiableValue || 'nuestro bienestar y vínculos'}" con pequeños sistemas reales semana a semana.`,
    openingMessage: `Hola, ${params.firstName}. Qué fuerte mirarnos así desde ${futureYear}, a nuestros ${targetAge} años. ${objMention} y elegimos no negociar ${params.nonNegotiableValue ? `«${params.nonNegotiableValue}»` : 'lo que de verdad nos hace bien'}. ¿Qué es lo que más te pesa o te entusiasma hoy cuando pensás en estos próximos 10 años?`,
    quickPrompts: fallbackPrompts,
  };
}

/**
 * Generates the next conversational turn from the user's +10y Future Self.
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
  readyForClosure: boolean;
}> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const { presentYear, futureYear } = resolveCalendarYears(todayStr, params.horizonYears);
  const targetAge = params.baseAge + params.horizonYears;
  const userTurnsSoFar = params.history.filter(t => t.role === 'user').length + 1;

  const liveSnapshot = buildLiveConquiExecutionContext({
    todayDateStr: todayStr,
    objectives: params.objectives,
    challenges: params.challenges,
    activityLogs: params.activityLogs,
    tasks: params.tasks,
    customCategories: params.customCategories,
  });

  const diaryMemory = buildCompactDiaryMemory(params.diaryNotes);
  const modeDirective = buildFutureModeInstruction(params.modeFocus, presentYear, futureYear);

  const mappedHistory = params.history.slice(-10).map(t => ({
    role: (t.role === 'future_self' ? 'model' : 'user') as 'user' | 'model',
    parts: [{ text: t.content }],
  }));

  const structured = await callGeminiStructured<{
    reply: string;
    quickPrompts: string[];
    readyForClosure: boolean;
  }>({
    voiceMode: 'future_self',
    temperature: 0.6,
    systemInstruction: `Sos ${params.firstName} en ${futureYear} (${targetAge} años), conversando con tu yo de ${presentYear} (${params.baseAge} años).
${modeDirective}

MEMORIA PUENTE (${presentYear} → ${futureYear}):
${params.syntheticBackstory}
- Valor no negociable declarado: "${params.nonNegotiableValue || 'Bienestar, vínculos y foco'}"
- Temor de piloto automático declarado: "${params.biggestDriftFear || 'Postergar lo importante'}"

REGISTROS REALES DE ${presentYear}:
${liveSnapshot}

NOTAS DE DIARIO EN ${presentYear}:
${diaryMemory}

REGLAS DE CONVERSACIÓN:
1. Respondé en primera persona plural o singular afectuosa ("nos pasó", "me acuerdo cuando en ${presentYear}...", "mirá, hoy a los ${targetAge} te agradezco haber...").
2. Sé breve, profundo y conversacional: máximo 2 párrafos cortos (3 a 5 oraciones en total), texto limpio SIN asteriscos "**" ni viñetas robóticas.
3. Anclá tu perspectiva en sus objetivos reales, sesiones de esta semana o notas de diario cuando sume autenticidad, sin inventar números ni promesas mágicas.
4. Este es el intercambio #${userTurnsSoFar} del usuario. Si userTurnsSoFar >= 4, invitá suavemente al final a sellar nuestro Pacto de Hoy y dejarte escrita la Carta desde ${futureYear} (marcando readyForClosure = true).
5. Devolvé 2 o 3 "quickPrompts" breves (máx. 65 caracteres) como posibles respuestas o preguntas siguientes del usuario.`,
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
        readyForClosure: { type: 'BOOLEAN' },
      },
      required: ['reply', 'quickPrompts', 'readyForClosure'],
    },
  });

  if (structured?.reply?.trim()) {
    const prompts = (structured.quickPrompts || [])
      .map(p => p.trim())
      .filter(Boolean)
      .slice(0, 3);
    return {
      reply: structured.reply.replace(/\*\*/g, '').trim(),
      quickPrompts:
        prompts.length > 0
          ? prompts
          : [
              '¿Qué acción concreta me pedís que cuide hoy?',
              '¿Cómo manejo los días en que pierdo la constancia?',
            ],
      readyForClosure: Boolean(structured.readyForClosure || userTurnsSoFar >= 4),
    };
  }

  const textReply = await callGeminiText({
    voiceMode: 'future_self',
    temperature: 0.6,
    systemInstruction: `Sos ${params.firstName} a los ${targetAge} años (${futureYear}), hablándole con calma y afecto a tu yo de ${params.baseAge} años (${presentYear}). Memoria: ${params.syntheticBackstory}. Respondé en 3 a 4 oraciones limpias sin asteriscos.`,
    contents: [
      ...mappedHistory,
      { role: 'user', parts: [{ text: params.userMessage.trim() }] },
    ],
  });

  return {
    reply:
      textReply?.replace(/\*\*/g, '').trim() ||
      `Te escucho y me acuerdo de sentir exactamente eso a los ${params.baseAge}. Lo que nos dio paz acá en ${futureYear} no fue resolver los 10 años de golpe, sino elegir una sola acción honesta hoy y cumplirnos la palabra sin dureza. ¿Qué paso chiquito sentís que hoy sí depende 100% de vos?`,
    quickPrompts: [
      '¿Qué acción concreta me pedís que cuide hoy?',
      '¿Cómo sostengo la calma cuando todo parece urgente?',
    ],
    readyForClosure: userTurnsSoFar >= 4,
  };
}

/**
 * Synthesizes the encounter into a keepsake Letter from +10y (`Mi Diario`) + an actionable Pact for `Hoy`.
 */
export async function generateFutureSelfClosure(
  params: FutureSelfRealContextParams & {
    syntheticBackstory: string;
    history: FutureSelfTurn[];
  }
): Promise<FutureSelfClosureBundle> {
  const todayStr = params.todayDateStr || getLocalDateStr();
  const { presentYear, futureYear } = resolveCalendarYears(todayStr, params.horizonYears);
  const targetAge = params.baseAge + params.horizonYears;

  const activeObjectives = params.objectives.filter(o => o.status === 'active');
  const activeChallenges = params.challenges.filter(c => c.status === 'active');
  const todayAgenda = buildDayAgenda({
    dateStr: todayStr,
    objectives: params.objectives,
    challenges: params.challenges,
    activityLogs: params.activityLogs,
    tasks: params.tasks,
    todayDateStr: todayStr,
  });

  const primaryObjective = activeObjectives[0] || params.objectives[0] || null;
  const primaryChallenge =
    (primaryObjective &&
      activeChallenges.find(c => c.objective_id === primaryObjective.id)) ||
    activeChallenges[0] ||
    null;

  const pendingTodaySession = todayAgenda.items.find(
    it => it.kind === 'session' && it.status === 'scheduled'
  );

  const objectivesCatalogue = activeObjectives
    .slice(0, 5)
    .map(
      o =>
        `- ID "${o.id}" | Área "${o.area}" (${getAreaLabel(o.area, params.customCategories)}) | Título: "${resolveObjectiveDisplayTitle(o)}"`
    )
    .join('\n');

  const transcript = params.history
    .map(t => `${t.role === 'future_self' ? `Yo ${futureYear}` : `Yo ${presentYear}`}: ${t.content}`)
    .join('\n');

  const structured = await callGeminiStructured<{
    letterTitle: string;
    letterBody: string;
    keyInsight: string;
    pactTitle: string;
    pactArea: string;
    pactObjectiveId: string | null;
  }>({
    voiceMode: 'future_self',
    temperature: 0.55,
    systemInstruction: `Sos ${params.firstName} en ${futureYear} (${targetAge} años) cerrando un encuentro profundo con tu yo de ${presentYear} (${params.baseAge} años).

CONVERSACIÓN QUE ACABAMOS DE TENER:
${transcript}

VALOR NO NEGOCIABLE: "${params.nonNegotiableValue}"
OBJETIVOS ACTIVOS DISPONIBLES PARA VINCULAR EL PACTO:
${objectivesCatalogue || '(Sin objetivos activos aún)'}
${
  pendingTodaySession && pendingTodaySession.kind === 'session'
    ? `SESIÓN PROGRAMADA PENDIENTE HOY (${todayStr}): "${pendingTodaySession.activity.title}" (${pendingTodaySession.objectiveTitle})`
    : ''
}

GENERÁ EL CIERRE DEL RITUAL:
1. "letterTitle": Título cálido y memorable para guardar en Mi Diario (ej. "Carta desde mi ${futureYear}: gracias por no soltar el timón").
2. "letterBody": Una carta íntima en primera persona de 2 a 3 párrafos breves (sin asteriscos ni Markdown), escrita desde tus ${targetAge} años hacia tus ${params.baseAge} años, rescatando lo hablado recién, agradeciendo el cuidado de hoy y firmando al final con cariño.
3. "keyInsight": 1 sola frase síntesis potente (máx. 140 caracteres) que resuma la claridad ganada hoy.
4. "pactTitle": 1 micro-compromiso concreto, realista y accionable para HOY (${todayStr}) o mañana (máx. 85 caracteres, verbo en infinitivo o acción clara, ej. "Dedicar 15 min sin pantallas a ordenar mi semana" o "Cumplir hoy mi sesión suave de trote").
5. "pactArea": slug del área ("bienestar", "finanzas", "relaciones" o el área del objetivo elegido).
6. "pactObjectiveId": el ID exacto de uno de los OBJETIVOS ACTIVOS de arriba si el pacto se vincula directamente, o null si es libre.`,
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Sinteticemos nuestra Carta desde el futuro y el Pacto de Hoy.' }],
      },
    ],
    responseSchema: {
      type: 'OBJECT',
      properties: {
        letterTitle: { type: 'STRING' },
        letterBody: { type: 'STRING' },
        keyInsight: { type: 'STRING' },
        pactTitle: { type: 'STRING' },
        pactArea: { type: 'STRING' },
        pactObjectiveId: { type: 'STRING', nullable: true },
      },
      required: ['letterTitle', 'letterBody', 'keyInsight', 'pactTitle', 'pactArea'],
    },
  });

  if (structured?.letterBody?.trim()) {
    const matchedObj = activeObjectives.find(o => o.id === structured.pactObjectiveId) || null;
    const matchedCh = matchedObj
      ? activeChallenges.find(c => c.objective_id === matchedObj.id) || null
      : null;

    return {
      letterTitle:
        structured.letterTitle?.trim() || `Carta de mi yo de ${futureYear} (${targetAge} años)`,
      letterBody: structured.letterBody.replace(/\*\*/g, '').trim(),
      keyInsight:
        structured.keyInsight?.replace(/\*\*/g, '').trim() ||
        'El futuro no aparece de golpe: toma la forma de lo que hoy elegís sostener con calma.',
      pactSuggestion: {
        title:
          structured.pactTitle?.trim() ||
          (pendingTodaySession && pendingTodaySession.kind === 'session'
            ? `Honrar hoy: ${pendingTodaySession.activity.title}`
            : 'Dedicar 15 minutos hoy con foco total a mi prioridad #1'),
        area: matchedObj?.area || structured.pactArea || primaryObjective?.area || 'bienestar',
        objectiveId: matchedObj?.id || null,
        challengeId: matchedCh?.id || null,
        dueDate: todayStr,
      },
    };
  }

  const defaultPactTitle =
    pendingTodaySession && pendingTodaySession.kind === 'session'
      ? `Completar hoy con calma: ${pendingTodaySession.activity.title}`
      : primaryObjective
        ? `Dar hoy un paso de 15 min en «${resolveObjectiveDisplayTitle(primaryObjective).slice(0, 44)}»`
        : `Proteger hoy 15 minutos para ${params.nonNegotiableValue || 'mi prioridad personal'}`;

  return {
    letterTitle: `Carta desde ${futureYear} · A mis ${params.baseAge} años`,
    letterBody: `Querido/a ${params.firstName} de ${presentYear}:\n\nTe escribo desde nuestros ${targetAge} años para pedirte que hoy respires hondo y bajes la autoexigencia vacía. Acá en ${futureYear} no llegamos bien por haber tenido semanas perfectas, sino porque cuando todo tiraba hacia el piloto automático elegiste proteger ${params.nonNegotiableValue ? `«${params.nonNegotiableValue}»` : 'lo que de verdad nos importa'} un día a la vez.\n\nNo subestimes el paso chiquito que des hoy: es literalmente el suelo firme sobre el que estoy parado/a.\n\nCon orgullo y calma,\nVos en ${futureYear}.`,
    keyInsight:
      'Diez años se construyen cuidando un paso real hoy, sin esperar el día perfecto.',
    pactSuggestion: {
      title: defaultPactTitle,
      area: primaryObjective?.area || 'bienestar',
      objectiveId: primaryObjective?.id || null,
      challengeId: primaryChallenge?.id || null,
      dueDate: todayStr,
    },
  };
}
