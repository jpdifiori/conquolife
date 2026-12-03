import type {
  AreaSlug,
  Challenge,
  ChallengeWeekPlanItem,
  ObjectiveMilestone,
} from '../../types/conquo';

export const TOTAL_INTERVIEW_QUESTIONS = 5;

export interface InterviewTurnItem {
  stepNumber: number;
  question: string;
  answer: string;
  acknowledgment?: string;
}

export interface ConquiInterviewStart {
  greeting: string;
  question: string;
  quickSuggestions: string[];
  coachTip: string;
  agentBadge: string;
}

export interface ConquiInterviewNext {
  acknowledgment: string;
  advanceStep: boolean;
  isComplete: boolean;
  question: string;
  quickSuggestions: string[];
  coachTip: string;
}

export interface ObjectiveRefinementSuggestion {
  refinedStatement: string;
  reason: string;
}

export interface GeneratedDraftActivity {
  title: string;
  description: string;
  days_of_week: number[];
  target_per_week: number;
  scheduled_time?: string | null;
  action_kind?: string;
  metric_key?: string | null;
  metric_label?: string | null;
  quantity_unit?: string | null;
  planned_quantity?: number | null;
  log_mode?: string;
}

export interface GeneratedChallengeDraft {
  /** Challenge 4-week block title (e.g. "Base aeróbica · Carrera") */
  title: string;
  /** Parent Objective title when creating a new Objective (e.g. "Completar El Cruce 2027") */
  objectiveTitle?: string;
  statement: string;
  motivation: string;
  coachSummary: string;
  /** Challenge front (e.g. "Carrera", "Fuerza", "Alimentación", "Ahorro") */
  frontLabel?: string | null;
  /** Verifiable 4-week block outcome */
  verifiableOutcome?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  durationWeeks?: number;
  weeklyPlan?: ChallengeWeekPlanItem[];
  /** Destination / Objective fields */
  targetDate?: string | null;
  targetDateTbd?: boolean;
  targetPeriodLabel?: string | null;
  successCriteria?: string | null;
  isMeasurable?: boolean;
  metricName?: string | null;
  metricUnit?: string | null;
  baselineValue?: number | null;
  targetValue?: number | null;
  milestones?: ObjectiveMilestone[];
  /** Recurring weekly sessions */
  activities: GeneratedDraftActivity[];
  /** Optional one-off setup tasks differentiated from recurring sessions */
  oneOffTasks?: {
    title: string;
    due_date?: string | null;
  }[];
  /** Supporting weekly guides/tips (do NOT count as completed sessions) */
  resources: {
    title: string;
    content: string;
  }[];
}

/**
 * Deterministic pre-analysis computed by each specialist agent before calling Gemini
 * (mirrors `AgentFinding` / `analyze(ctx)` pattern in `conquo app/lib/agents/`).
 */
export interface PortfolioDiagnosis {
  activeInSameArea: number;
  totalActiveChallenges: number;
  leastLoadedDays: number[];
  mostLoadedDays: number[];
  existingTitles: string[];
  schedulingDirective: string;
}

/**
 * Domain-owning Specialist Agent contract for each of Conquo's 3 life areas:
 * - `relaciones` (Vínculos Conscientes)
 * - `bienestar`  (Energía, Salud y Hábitos Sostenibles)
 * - `finanzas`   (Finanzas Conscientes y Prioridad Financiera)
 */
export interface AreaObjectiveAgent {
  readonly area: AreaSlug;
  /** Human-readable specialist badge shown in Conqui's header & coaching cards */
  readonly specialistTitle: string;
  /** Short 1-line description of this agent's methodology */
  readonly methodologySummary: string;
  /** Deep system prompt defining domain science, anti-patterns to correct, and coaching rules */
  readonly systemPrompt: string;
  /** Subtopic-specific coaching nuances & starter objective ideas (keyed by subtopic title or id) */
  readonly subtopicGuides: Record<
    string,
    {
      focus: string;
      commonPitfall: string;
      starterExamples: string[];
    }
  >;
  /** Domain-specific diagnostic arc for each of the 5 interview steps */
  readonly interviewStepGuides: Record<1 | 2 | 3 | 4 | 5, string>;
  /** 4-week progressive roadmap blueprint specific to this life area */
  readonly fourWeekBlueprint: [string, string, string, string];
  /** Deterministic fallback questions if offline */
  readonly fallbackQuestions: Record<
    2 | 3 | 4 | 5,
    { q: string; chips: string[]; tip: string }
  >;
  /** Resolves subtopic guide by subtopic title */
  getSubtopicGuide: (topic: string) => {
    focus: string;
    commonPitfall: string;
    starterExamples: string[];
  };
  /** Analyzes user's existing challenges to prevent duplicates & overload */
  diagnosePortfolio: (challenges?: Challenge[]) => PortfolioDiagnosis;
}
