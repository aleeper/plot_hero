export const MAX_SHOTS = 10_000;
export const MAX_ELAPSED_SECONDS = 7 * 24 * 60 * 60;
export const EQUATION_FAMILY_BATCH_SIZE = 20;
export const EQUATION_FAMILIES = [
  "constant", "line", "quadratic", "higher_polynomial", "implicit", "other",
] as const;
export type EquationFamily = typeof EQUATION_FAMILIES[number];
export type EquationClassification = { family: EquationFamily; trig: boolean };
export type EquationFamilyCounts = Partial<Record<EquationFamily, number>>;

export const ATTEMPT_MILESTONES = [
  [3, "attempts_3"], [6, "attempts_6"], [10, "attempts_10"],
] as const;
export const TARGET_MILESTONES = [
  [8, "remaining_8"], [4, "remaining_4"], [1, "remaining_1"],
] as const;
export type Milestone = (typeof ATTEMPT_MILESTONES | typeof TARGET_MILESTONES)[number][1];

export type AnalyticsEvent =
  | { type: "visit" | "mode_change"; mode: string }
  | { type: "daily_start" | "daily_out_of_shots" | "daily_result_copy"; mode: string; day: string }
  | { type: "daily_win"; mode: string; day: string; scoreBucket: number }
  | { type: "start"; mode: string; theme?: string }
  | { type: "theme_switch"; mode: string; theme: string }
  | { type: "reset"; mode: string; status: "untouched" | "won" }
  | { type: "reset"; mode: string; status: "in_progress"; attempts: number; remaining: number }
  | { type: "milestones"; mode: string; reached: Milestone[] }
  | { type: "equation_families"; mode: string; counts: EquationFamilyCounts; trig: number }
  | {
      type: "complete";
      mode: string;
      shots: number;
      targetsHit: number;
      elapsedSeconds: number;
      scoreBucket?: number;
    };
