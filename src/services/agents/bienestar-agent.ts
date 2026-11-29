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
2. Ecuación de Fogg (Ancla + Micro-Acción + Fricción Cero): Toda actividad de bienestar DEBE anclarse a algo que ya ocurre en el día ("Al cerrar la notebook a las 19 hs...", "Después de prepararme el café de la mañana...", "30 min antes de acostarme...") y reducir fricción ambiental (dejar ropa lista, silenciar alertas, cargar el celu fuera de la mesa de luz).
3. Regla de Nunca Fallar Dos Veces (James Clear): Enseñá constancia amable en vez de culpa; el éxito en Conquo es sostener el ritmo, no la perfección rígida.
4. Regulación Fisiológica y Mental: Diferenciá descanso real (movimiento suave, aire libre, lectura, charla, respiración) de falso descanso (scroll infinito o multitarea).`,

  subtopicGuides: SUBTOPIC_GUIDES,

  interviewStepGuides: {
    1: 'PREGUNTA 1 DE 5 — SEÑAL ACTUAL Y MOMENTO DEL DÍA: Identificá en qué momento del día siente hoy más desgaste, ruido mental o falta de este hábito, y cómo impacta en su energía.',
    2: 'PREGUNTA 2 DE 5 — ESTADO VITAL DESEADO: ¿Cómo le gustaría sentirse física y mentalmente en 4 semanas al sostener este cambio (ej. liviano, descansado, con foco, en calma)?',
    3: 'PREGUNTA 3 DE 5 — FRICCIÓN O SABOTEADOR REAL: ¿Qué es lo que suele sabotearlo hoy cuando intenta cuidarse (cansancio al final del día, pantallas, falta de horario fijo, exigirse de más)?',
    4: 'PREGUNTA 4 DE 5 — VERSIÓN MÍNIMA SOSTENIBLE + ANCLA: ¿Cuál sería una versión simple y realista (10 a 30 min) que siente que sí puede cumplir incluso en un día movido, y a qué momento del día atarla?',
    5: 'PREGUNTA 5 DE 5 — DÍAS Y VENTANA HORARIA REAL: ¿Qué días concretos de la semana y franja horaria le quedan más cómodos para proteger este espacio personal?',
  },

  fourWeekBlueprint: [
    'Semana 1 · Instalar el disparador sin fricción (priorizar presentarse a la hora elegida aunque sea 10 minutos)',
    'Semana 2 · Proteger el hábito en días cansados (aplicar la versión mínima viable y preparar el entorno antes)',
    'Semana 3 · Profundizar calidad y disfrute (notar el cambio real en descanso, energía o calma mental)',
    'Semana 4 · Consolidar tu nueva identidad de bienestar (integrar el ritual como parte natural de tu semana)',
  ],

  fallbackQuestions: {
    2: {
      q: '¿Qué cambio concreto te gustaría notar en tu energía o en tu cabeza de acá a 4 semanas?',
      chips: ['Dormir mejor y bajar la ansiedad', 'Sentirme con más vitalidad diaria', 'Disfrutar tiempo mío sin culpa'],
      tip: 'Visualizar la sensación física y emocional que buscás le da sentido inmediato al esfuerzo.',
    },
    3: {
      q: '¿Qué es lo que más te suele frenar o desordenar hoy cuando intentás sostener este hábito?',
      chips: ['Llego sin energía al final del día', 'Me distraigo con el celular o pendientes', 'Arranco muy exigente y después largo'],
      tip: 'Diseñar el plan alrededor de tu obstáculo real evita repetir intentos frustrados.',
    },
    4: {
      q: 'Incluso en un día cargado, ¿cuánto tiempo breve pero real sentís que podés dedicarte sin presionarte?',
      chips: ['15 minutos bien enfocados', '20 a 30 minutos tres veces por semana', 'Un ritual corto antes de dormir'],
      tip: 'Empezar con una dosis mínima imbatible construye confianza y racha real.',
    },
    5: {
      q: '¿En qué días de la semana y momento del día te queda más natural blindar este hábito?',
      chips: ['Lunes, miércoles y viernes a la mañana', 'De lunes a viernes al cortar el trabajo', 'Martes, jueves y sábados'],
      tip: 'Un hábito con día y disparador fijo deja de negociarse todos los días con el cansancio.',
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
