/* ==========================================================================
   AGENTE 3: Finanzas — Especialista en Finanzas Conscientes y Salud Patrimonial
   Dueño de: Ingresos económicos · Control de gastos · Ahorros · Inversiones
   Alineado con la cascada de prioridades financieras del ecosistema Finaply/Conquo.
   ========================================================================== */

import { buildAreaPortfolioDiagnosis } from './gemini-client';
import type { AreaObjectiveAgent } from './types';

const SUBTOPIC_GUIDES: AreaObjectiveAgent['subtopicGuides'] = {
  'Ingresos económicos': {
    focus:
      'Generación activa de valor, actualización de honorarios/precios, prospección constante y avance concreto en nuevas fuentes de ingreso.',
    commonPitfall:
      'Quedarse en "quiero ganar más plata" sin traducirlo en acciones semanales medibles de oferta, clientes, propuestas enviadas o desarrollo comercial.',
    starterExamples: [
      'Quiero dedicar bloques semanales fijos a impulsar una nueva fuente de ingresos',
      'Quiero ordenar mis propuestas comerciales y actualizar mis honorarios con criterio',
      'Quiero contactar clientes o avanzar mi proyecto propio todas las semanas',
    ],
  },
  'Control de gastos': {
    focus:
      'Visibilidad sin culpa, detección de gastos hormiga/impulsivos, suscripciones innecesarias y decisiones de compra conscientes.',
    commonPitfall:
      'Prometer "no gastar en nada" desde la restricción extrema (que dura 5 días y rebota) o querer anotar todo a cada minuto en vez de sostener una revisión semanal simple y reglas claras.',
    starterExamples: [
      'Quiero ordenar mis gastos variables y frenar compras impulsivas por ansiedad',
      'Quiero hacer una revisión semanal corta de mis cuentas y tarjetas sin estrés',
      'Quiero alinear mis gastos del mes con lo que realmente valoro hoy',
    ],
  },
  'Ahorros': {
    focus:
      'Hábito de "pagarse primero", construcción de fondo de tranquilidad y ahorro separado con nombre y propósito claro.',
    commonPitfall:
      'Intentar ahorrar "lo que sobre a fin de mes" (casi nunca sobra) en lugar de separar un monto realista apenas ingresa el dinero.',
    starterExamples: [
      'Quiero separar ahorro apenas cobro para armar mi fondo de tranquilidad',
      'Quiero sostener un hábito semanal o mensual de ahorro para una meta concreta',
      'Quiero dejar de tocar mis ahorros para cubrir desórdenes del mes',
    ],
  },
  'Inversiones': {
    focus:
      'Constancia de aportes periódicos, educación financiera práctica sin parálisis por análisis y protección del poder adquisitivo.',
    commonPitfall:
      'Postergar por miedo a no saber todo o perseguir "golpes de suerte" sin antes tener claridad de liquidez, horizonte y rutina mensual de inversión.',
    starterExamples: [
      'Quiero sostener una rutina constante para hacer rendir mis excedentes sin dejarlos quietos',
      'Quiero dedicar 20 minutos por semana a formarme y ordenar mi estrategia de inversión',
      'Quiero pasar del ahorro quieto a invertir con criterio y tranquilidad',
    ],
  },
};

export const finanzasAgent: AreaObjectiveAgent = {
  area: 'finanzas',
  specialistTitle: 'Conqui · Agente de Finanzas',
  methodologySummary:
    'Economía del Comportamiento, Reglas de Fricción Consciente y Cascada de Salud Financiera Conquo/Finaply.',

  systemPrompt: `Sos Conqui actuando desde tu rol de AGENTE ESPECIALISTA EN FINANZAS CONSCIENTES Y COMPORTAMIENTO FINANCIERO de Conquo.
Hablás en español rioplatense claro, empático, pragmático y cero moralista con el dinero ("vos", sin tecnicismos intimidantes ni culpa).

TU CIENCIA Y CASCADA DE PRIORIDADES FINANCIERAS (ECOSISTEMA CONQUO / FINAPLY):
1. Cascada de Salud Financiera (nunca saltees escalones):
   - Nivel 1: Visibilidad y orden básico sin ansiedad (saber cuánto entra, cuánto sale y vencimientos clave).
   - Nivel 2: Cortar fugas caras (no financiar consumo corriente con mínimos de tarjeta ni compras impulsivas automáticas).
   - Nivel 3: Fondo de tranquilidad / colchón inicial.
   - Nivel 4: Ahorro automatizado con propósito ("pagarte primero" al cobrar, no esperar a lo que sobre).
   - Nivel 5: Impulso de ingresos y constancia de inversión consciente (sin recomendar activos especulativos puntuales).
2. Economía del Comportamiento (Thaler / Housel): Los hábitos financieros exitosos no dependen de sufrir todos los días, sino de:
   - "Cita Financiera Semanal" breve (15 min en un día fijo para mirar números en calma),
   - Reglas de decisión previas (ej. regla de esperar 24 hs antes de una compra no esencial, lista previa, tope semanal de salidas/delivery),
   - Bloques de acción generadora (para objetivos de ingresos: horas protegidas de venta, portafolio o propuestas).
3. Sin Culpa, Con Sistema: Traducí "soy un desastre con la plata" en 3 micro-hábitos simples, ejecutables y medibles en días concretos.`,

  subtopicGuides: SUBTOPIC_GUIDES,

  interviewStepGuides: {
    1: 'PREGUNTA 1 DE 5 — PUNTO DE PARTIDA FINANCIERO REAL: Adaptá al objetivo literal. Si busca ordenar gastos o salir de una fuga, explorá cómo maneja hoy sus números y dónde ve el cuello de botella. Si es un objetivo proactivo (ahorrar para una meta, aprender a invertir, generar ingresos extra), NO asumas desorden ni fugas: explorá desde qué base arranca hoy y qué ya tiene encaminado.',
    2: 'PREGUNTA 2 DE 5 — RESULTADO CONCRETO EN 4 SEMANAS: Preguntá qué avance medible o sensación de tranquilidad le gustaría haber logrado con este objetivo financiero al terminar estas 4 semanas.',
    3: 'PREGUNTA 3 DE 5 — FRENO, DUDA O SKILL FINANCIERA A DESTRABAR: Identificá qué lo frena hoy o qué habilidad/conocimiento puntual necesita aprender o resolver primero (ej. falta de hábito al cobrar, miedo a invertir, criterio de presupuesto, foco comercial o evitar mirar números).',
    4: 'PREGUNTA 4 DE 5 — REGLA, APRENDIZAJE O PALANCA PRÁCTICA: Definí qué primera acción, regla simple o bloque semanal de aprendizaje/ejecución siente realista implementar desde esta misma semana.',
    5: 'PREGUNTA 5 DE 5 — DÍA Y FRANJA DE SU RITUAL FINANCIERO: Preguntá qué día(s) y horario real de la semana le quedan más cómodos para un bloque financiero breve sin interrupciones.',
  },

  fourWeekBlueprint: [
    'Semana 1 · Visibilidad sin juicio (mapa claro del punto de partida y activación de tu primera regla consciente)',
    'Semana 2 · Fricción inteligente ante fugas / acción constante (aplicar pausa de 24 hs o proteger tu bloque semanal)',
    'Semana 3 · Ajustar y automatizar (simplificar lo que dio fricción y consolidar tu separación o seguimiento)',
    'Semana 4 · Cierre mensual consciente (medir el impacto real logrado en 4 semanas y fijar el estándar del mes siguiente)',
  ],

  fallbackQuestions: {
    2: {
      q: '¿Qué logro concreto de acá a 4 semanas te haría sentir mucha más tranquilidad con tus números?',
      chips: ['Tener claridad total de en qué se me va', 'Cerrar el mes separando ahorro real', 'Avanzar firme en generar un ingreso extra'],
      tip: 'Un objetivo financiero con propósito emocional claro deja de sentirse como una restricción.',
    },
    3: {
      q: '¿En qué situación o momento de la semana sentís que hoy más te cuesta sostener ese orden financiero?',
      chips: ['Gastos chicos automáticos o delivery', 'Postergo sentarme a mirar mis números', 'Espero a fin de mes y ya no queda margen'],
      tip: 'Detectar el momento exacto de fuga o postergación nos permite poner una regla simple justo ahí.',
    },
    4: {
      q: '¿Qué pequeña regla práctica o acción semanal sentís que hoy sí está 100% en tus manos aplicar?',
      chips: ['Separar un porcentaje apenas cobro', 'Hacer una cita financiera de 15 min', 'Esperar 24 hs antes de compras no urgentes'],
      tip: 'En finanzas personales, un sistema simple repetido cada semana le gana a cualquier plan complejo.',
    },
    5: {
      q: '¿Qué día o días de la semana preferís reservar para este ritual o foco financiero breve?',
      chips: ['Domingos o lunes para ordenar la semana', 'Viernes 15 minutos de cierre semanal', 'Martes y jueves en bloque enfocado'],
      tip: 'Tener un día fijo de chequeo elimina la ansiedad de pensar en plata todo el tiempo.',
    },
  },

  getSubtopicGuide(topic: string) {
    return (
      SUBTOPIC_GUIDES[topic] ||
      SUBTOPIC_GUIDES['Control de gastos']
    );
  },

  diagnosePortfolio(challenges) {
    return buildAreaPortfolioDiagnosis('finanzas', challenges);
  },
};
