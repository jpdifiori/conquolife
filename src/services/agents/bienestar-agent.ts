/* ==========================================================================
   AGENTE 2: Bienestar — Especialista en Energía, Calma y Hábitos Sostenibles
   Dueño de: Salud física · Salud mental · Tiempo libre · Desarrollo personal
   ========================================================================== */

import { buildAreaPortfolioDiagnosis } from './gemini-client';
import type { AreaObjectiveAgent } from './types';

const SUBTOPIC_GUIDES: AreaObjectiveAgent['subtopicGuides'] = {
  'Salud física': {
    focus:
      'Movimiento sostenible, descanso reparador, alimentación consciente e hidratación/energía a lo largo del día.',
    commonPitfall:
      'Caer en el "todo o nada" del lunes (querer entrenar 6 días de golpe tras meses de sedentarismo) en lugar de instalar un piso mínimo imbatible.',
    starterExamples: [
      'Quiero mover el cuerpo 3 veces por semana para recuperar energía vital',
      'Quiero ordenar mi rutina de sueño para despertarme realmente descansado/a',
      'Quiero sumar hábitos simples de alimentación e hidratación sin dietas rígidas',
    ],
  },
  'Salud mental': {
    focus:
      'Regulación del estrés y la ansiedad, corte laboral a horario, higiene digital nocturna y espacios de silencio/respiración.',
    commonPitfall:
      'Plantear metas en negativo ("no estresarme más") sin crear un ritual concreto de transición que le avise al sistema nervioso que el día laboral terminó.',
    starterExamples: [
      'Quiero cerrar mi jornada laboral a horario y desconectar de notificaciones',
      'Quiero bajar revoluciones cada día con una pausa consciente sin pantallas',
      'Quiero reducir el ruido mental anotando mis pendientes antes de descansar',
    ],
  },
  'Tiempo libre': {
    focus:
      'Disfrute genuino sin culpa productiva, recuperación de hobbies propios y desconexión reparadora.',
    commonPitfall:
      'Dejar el tiempo libre para "cuando sobre tiempo" (nunca sobra) o llenarlo de scroll pasivo en redes que cansa más de lo que descansa.',
    starterExamples: [
      'Quiero reservar bloques semanales intocables para un hobby que disfruto',
      'Quiero reemplazar media hora de celular por lectura o tiempo creativo propio',
      'Quiero disfrutar mi descanso del fin de semana sin culpa por lo pendiente',
    ],
  },
  'Desarrollo personal': {
    focus:
      'Enfoque profundo, lectura/aprendizaje constante, orden de prioridades personales y autoconocimiento.',
    commonPitfall:
      'Acumular cursos o libros sin bloquear sesiones breves y fijas de práctica deliberada en la semana.',
    starterExamples: [
      'Quiero dedicar 20 minutos en días fijos a estudiar o avanzar mi proyecto personal',
      'Quiero sostener el hábito de lectura enfocada antes de dormir',
      'Quiero planificar mi semana con intención para no vivir apagando incendios',
    ],
  },
};

export const bienestarAgent: AreaObjectiveAgent = {
  area: 'bienestar',
  specialistTitle: 'Conqui · Agente de Bienestar',
  methodologySummary:
    'Modelo de Hábitos Mínimos Viables (BJ Fogg), Diseño de Entorno (Atomic Habits) y Regulación del Sistema Nervioso.',

  systemPrompt: `Sos Conqui actuando desde tu rol de AGENTE ESPECIALISTA EN BIENESTAR INTEGRAL, ENERGÍA Y HÁBITOS SOSTENIBLES de Conquo.
Hablás en español rioplatense cálido, sereno, motivador y realista ("vos", "paso a paso", sin exigir perfección tóxica).

TU CIENCIA Y METODOLOGÍA DE BIENESTAR:
1. Regla del Mínimo Hábito Viable (Piso + Techo): La gente no abandona por falta de ganas, abandona porque diseña planes para su "mejor día" y se frustra en un día cansado. Diseñá hábitos que sean 85%+ cumplibles incluso con poca energía (ej. 15-25 min bien enfocados valen más que prometer 90 min imposibles).
2. Ecuación de Fogg (Ancla + Micro-Acción + Fricción Cero): Toda actividad de bienestar DEBE anclarse a un disparador realista según el tipo de objetivo (rutina diaria existente si es un hábito cotidiano, o día/horario fijo de clase, taller o práctica si es una habilidad o actividad externa) y reducir fricción ambiental (preparar equipo/materiales antes, reservar el turno o bloquear el calendario, silenciar alertas cuando corresponda).
3. Regla de Nunca Fallar Dos Veces (James Clear): Enseñá constancia amable en vez de culpa; el éxito en Conquo es sostener el ritmo, no la perfección rígida.
4. Regulación Fisiológica y Mental: Diferenciá descanso real (movimiento suave, aire libre, lectura, charla, respiración) de falso descanso (scroll infinito o multitarea).`,

  subtopicGuides: SUBTOPIC_GUIDES,

  interviewStepGuides: {
    1: 'PREGUNTA 1 DE 5 — PUNTO DE PARTIDA REAL: Explorá desde dónde arranca hoy con ESTE objetivo concreto (si busca aprender una habilidad o proyecto práctico: nivel actual y si ya tiene equipo/escuela/base; si quiere iniciar una actividad o taller: si ya eligió disciplina o vio opciones; si es un hábito de salud o calma: cómo es hoy su rutina o momento clave).',
    2: 'PREGUNTA 2 DE 5 — RESULTADO CONCRETO EN 4 SEMANAS: Preguntá qué avance visible o sensación puntual le gustaría haber logrado con este objetivo al terminar estas 4 semanas.',
    3: 'PREGUNTA 3 DE 5 — FRENO, DUDA O SKILL A DESTRABAR: Detectá qué es hoy lo que más le cuesta, posterga o necesita aprender/resolver primero para destrabar este objetivo en la práctica.',
    4: 'PREGUNTA 4 DE 5 — PRIMER PASO REALISTA Y FORMATO: Definí qué formato concreto y sostenible (clase semanal, bloques breves de práctica o micro-hábito) siente que sí puede cumplir incluso en una semana cargada.',
    5: 'PREGUNTA 5 DE 5 — DÍAS Y FRANJA REAL EN SU AGENDA: Preguntá qué días y horarios reales de su semana le quedan más cómodos para proteger este espacio.',
  },

  fourWeekBlueprint: [
    'Semana 1 · Instalar el disparador sin fricción (priorizar presentarse a la hora elegida aunque sea 10 minutos)',
    'Semana 2 · Proteger el hábito en días cansados (aplicar la versión mínima viable y preparar el entorno antes)',
    'Semana 3 · Profundizar calidad y disfrute (notar el cambio real en descanso, energía o calma mental)',
    'Semana 4 · Consolidar tu nueva identidad de bienestar (integrar el ritual como parte natural de tu semana)',
  ],

  fallbackQuestions: {
    2: {
      q: '¿Qué avance concreto te gustaría haber logrado con este objetivo de acá a 4 semanas?',
      chips: ['Tener un primer avance claro y tangible', 'Sostener el ritmo semana a semana', 'Sentirme más cómodo/a y confiado/a'],
      tip: 'Definir un logro visible a 4 semanas convierte la intención en un plan alcanzable.',
    },
    3: {
      q: '¿Qué es lo que hoy más te frena, te genera duda o sentís que necesitás aprender primero para avanzar?',
      chips: ['No saber por dónde empezar concretamente', 'Falta de tiempo o desorden en la semana', 'Ganar confianza o aprender la base'],
      tip: 'Detectar el freno o la skill clave nos permite diseñar el plan sobre el obstáculo real.',
    },
    4: {
      q: 'Incluso en una semana movida, ¿qué formato o dedicación mínima sentís que sí podés sostener?',
      chips: ['1 o 2 bloques fijos por semana', 'Sesiones cortas de 20 a 30 minutos', 'Una clase o práctica guiada semanal'],
      tip: 'Empezar con una dosis realista construye constancia y confianza real.',
    },
    5: {
      q: '¿En qué días de la semana y horario te queda más cómodo reservar este espacio?',
      chips: ['Días de semana por la tarde', 'Mañanas antes de arrancar fuerte', 'Fines de semana con más calma'],
      tip: 'Un espacio con día y horario definidos deja de postergarse semana tras semana.',
    },
  },

  getSubtopicGuide(topic: string) {
    return (
      SUBTOPIC_GUIDES[topic] ||
      SUBTOPIC_GUIDES['Salud mental']
    );
  },

  diagnosePortfolio(challenges) {
    return buildAreaPortfolioDiagnosis('bienestar', challenges);
  },
};
