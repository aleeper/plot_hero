export const MAX_SHOTS = 10_000;
export const MAX_ELAPSED_SECONDS = 7 * 24 * 60 * 60;

export type AnalyticsEvent =
  | { type: "start"; mode: string }
  | {
      type: "complete";
      mode: string;
      shots: number;
      targetsHit: number;
      elapsedSeconds: number;
    };
