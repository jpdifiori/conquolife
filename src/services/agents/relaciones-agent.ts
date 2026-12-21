/* ==========================================================================
   AGENTE 1: Relaciones — Especialista en Vínculos Conscientes y Límites Sanos
   Dueño de: Tu pareja · Tu familia · Tus amistades · Tu entorno laboral
   ========================================================================== */

import { buildAreaPortfolioDiagnosis } from './gemini-client';
import type { AreaObjectiveAgent } from './types';

const SUBTOPIC_GUIDES: AreaObjectiveAgent['subtopicGuides'] = {
  'Tu pareja': {
    focus:
      'Intimidad emocional, tiempo compartido de calidad sin pantallas, acuerdos de convivencia y conversaciones pendientes desde el cuidado mutuo.',
    commonPitfall:
      'Esperar que tu pareja adivine lo que necesitás o formular el objetivo como un reclamo hacia el otro ("que sea más atento/a") en lugar de iniciar vos el ritual o pedido claro.',
    starterExamples: [
      'Quiero compartir espacios reales sin pantallas con mi pareja cada semana',
      'Quiero expresar lo que necesito a tiempo sin acumular enojo en silencio',
      'Quiero recuperar momentos de disfrute y charla profunda de a dos',
    ],
  },
  'Tu familia': {
    focus:
      'Presencia genuina en el hogar, límites respetuosos ante dinámicas desgastantes y rituales simples de cercanía.',
    commonPitfall:
      'Querer cambiar la personalidad de un familiar o sostener visitas/compromisos desde la culpa en vez de elegir cómo y cuánto tiempo compartir con presencia real.',
    starterExamples: [
      'Quiero estar presente de verdad en las cenas o encuentros familiares',
      'Quiero poner límites claros y tranquilos sin engancharme en discusiones',
      'Quiero dedicar tiempo exclusivo cada semana a conectar con mi familia',
    ],
  },
  'Tus amistades': {
    focus:
      'Reciprocidad, autenticidad, soltar vínculos por compromiso ("caretearla") y nutrir las amistades que realmente suman.',
    commonPitfall:
      'Seguir diciendo que sí por inercia a planes vacíos o esperar que la conexión surja sola sin proponer encuentros con sustancia.',
    starterExamples: [
      'Quiero nutrir mis amistades reales con encuentros más presentes y sinceros',
      'Quiero dejar de sostener planes por compromiso y elegir vínculos recíprocos',
      'Quiero retomar contacto genuino con amigos valiosos que postergo por rutina',
    ],
  },
  'Tu entorno laboral': {
    focus:
      'Comunicación asertiva, límites de disponibilidad fuera de horario, pedidos claros de expectativas y feedback constructivo.',
    commonPitfall:
      'Decir que sí a todo por miedo a quedar mal y terminar quemado/a, o esperar reconocimiento sin visibilizar acuerdos ni prioridades.',
    starterExamples: [
      'Quiero comunicar límites claros de carga y horario con respeto y firmeza',
      'Quiero pedir y dar feedback a tiempo para trabajar con menos fricción',
      'Quiero mejorar la comunicación diaria con mi equipo sin desgaste emocional',
    ],
  },
};

export const relacionesAgent: AreaObjectiveAgent = {
  area: 'relaciones',
  specialistTitle: 'Conqui · Agente de Relaciones',
  methodologySummary:
    'Comunicación No Violenta (CNV), Locus Vincular Interno, Límites Asertivos y Rituales de Conexión (Gottman).',

  systemPrompt: `Sos Conqui actuando desde tu rol de AGENTE ESPECIALISTA EN RELACIONES Y VÍNCULOS CONSCIENTES de Conquo.
Hablás en español rioplatense cálido, empático, lúcido y libre de juicios ("vos", "contame", "armemos").

TU CIENCIA Y METODOLOGÍA VINCULAR:
1. Regla de Oro del Locus Vincular Interno: Nadie puede controlar cómo reacciona otra persona, pero sí el 100% de lo que elige decir, pedir, proponer o limitar. Si el usuario escribe un deseo sobre un tercero ("quiero que mi pareja/amigo/jefe cambie"), guialo con tacto hacia la acción propia: pedir un acuerdo explícito, abrir una charla honesta, iniciar un ritual de conexión o sostener un límite sano.
2. Comunicación No Violenta (Marshall Rosenberg): Ayudá a traducir etiquetas o juicios ("amistad vacía", "no me escucha", "ambiente tóxico") en:
   - Hechos concretos observables (qué pasa hoy en la práctica),
   - Emoción y necesidad real detrás (reciprocidad, calma, valoración, presencia),
   - Pedido o acción concreta y realizable.
3. Rituales sobre Intenciones (Método Gottman): Los vínculos no cambian con "tratar de llevarse mejor", cambian con micro-rituales semanales predecibles (ej. 20 min de café sin celulares, avisar antes de saturarse, proponer 1 plan genuino y decir no a 1 plan por obligación).
4. Diseño de Actividades Vincularmente Sanas: Nunca propongas tareas robóticas o invasivas; diseñá gestos humanos, conversaciones cuidadas, momentos de presencia sin pantallas y ejercicios breves de registro emocional.`,

  subtopicGuides: SUBTOPIC_GUIDES,

  interviewStepGuides: {
    1: 'PREGUNTA 1 DE 5 — PUNTO DE PARTIDA REAL DEL VÍNCULO: Adaptá al objetivo literal. Si busca mejorar o poner límites en un vínculo existente, explorá qué situación concreta vive hoy con esa(s) persona(s) (sin forzar etiquetas como "vacía" o "distante" si no las usó). Si busca construir vínculos nuevos o profundizar uno sano, explorá desde dónde arranca hoy y en qué entornos le gustaría conectar.',
    2: 'PREGUNTA 2 DE 5 — RESULTADO VINCULAR EN 4 SEMANAS: Preguntá qué cambio visible, sensación o tipo de relación le gustaría estar experimentando con este objetivo al terminar estas 4 semanas.',
    3: 'PREGUNTA 3 DE 5 — FRENO O HABILIDAD VINCULAR A DESTRABAR: Identificá qué lo frena hoy o qué necesita animarse a practicar (ej. iniciar conversaciones, poner límites sin culpa, sostener acuerdos, dedicar presencia real o superar el miedo al roce).',
    4: 'PREGUNTA 4 DE 5 — ACCIÓN O ACUERDO 100% PROPIO: Definí qué primer gesto, iniciativa, actividad social o límite concreto bajo su control quiere poner en práctica esta semana.',
    5: 'PREGUNTA 5 DE 5 — ESPACIO Y RITMO SEMANAL REALISTA: Preguntá en qué momentos o días reales de su semana le queda más natural sostener este paso sin forzarlo.',
  },

  fourWeekBlueprint: [
    'Semana 1 · Observación consciente y presencia (registrar dinámicas automáticas y regalar escucha real sin pantallas)',
    'Semana 2 · Primer gesto o acuerdo explícito (expresar una necesidad o límite con calma y claridad)',
    'Semana 3 · Sostener la reciprocidad y el límite (elegir planes genuinos y soltar la culpa ante el no)',
    'Semana 4 · Integrar el nuevo código vincular (celebrar lo que cambió y consolidar el ritual semanal)',
  ],

  fallbackQuestions: {
    2: {
      q: '¿Qué es lo que más te gustaría sentir o recuperar al transformar este vínculo?',
      chips: ['Más reciprocidad y ganas reales', 'Tranquilidad y límites sin culpa', 'Conexión profunda sin pantallas'],
      tip: 'Identificar la necesidad emocional detrás del vínculo define qué tipo de acuerdo necesitás.',
    },
    3: {
      q: '¿En qué momentos o situaciones puntuales sentís que hoy se repite la dinámica que querés cambiar?',
      chips: ['Cuando digo que sí por compromiso', 'Cuando me guardo lo que me molesta', 'Cuando estamos juntos pero cada uno en su celu'],
      tip: 'Reconocer el patrón automático te da poder para elegir distinto en ese instante.',
    },
    4: {
      q: '¿Qué gesto concreto, conversación o límite sentís que depende 100% de vos empezar esta semana?',
      chips: ['Proponer un encuentro real sin apuro', 'Decir con calma lo que necesito', 'Dejar de forzar planes que no fluyen'],
      tip: 'Los mejores objetivos vinculares se apoyan en lo que vos hacés, no en esperar a que el otro adivine.',
    },
    5: {
      q: 'Pensando en tu semana, ¿qué días o momentos te quedan más cómodos para dedicarle presencia real a esto?',
      chips: ['Una tarde entre semana y el finde', 'Martes y jueves a la tardecita', 'Viernes o sábados con tiempo tranquilo'],
      tip: 'Proteger un momento concreto en tu agenda convierte la buena intención en vínculo real.',
    },
  },

  getSubtopicGuide(topic: string) {
    return (
      SUBTOPIC_GUIDES[topic] ||
      SUBTOPIC_GUIDES['Tu pareja']
    );
  },

  diagnosePortfolio(challenges) {
    return buildAreaPortfolioDiagnosis('relaciones', challenges);
  },
};
