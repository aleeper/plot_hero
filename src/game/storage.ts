const BEST_SCORE_KEY = "plot-hero-best-score";
const LEGACY_BEST_SCORE_KEY = "green-globs-best-score";

export interface BestScoreRecord {
  score: number;
  modeId: string;
}

export interface ScoreStore {
  loadBestScore: () => BestScoreRecord | null;
  saveBestScore: (record: BestScoreRecord) => void;
}

export const localScoreStore: ScoreStore = {
  loadBestScore() {
    if (typeof window === "undefined") {
      return null;
    }

    try {
      const raw =
        window.localStorage.getItem(BEST_SCORE_KEY) ??
        window.localStorage.getItem(LEGACY_BEST_SCORE_KEY);
      return raw ? JSON.parse(raw) as BestScoreRecord : null;
    } catch {
      return null;
    }
  },
  saveBestScore(record) {
    if (typeof window === "undefined") {
      return;
    }

    try {
      window.localStorage.setItem(BEST_SCORE_KEY, JSON.stringify(record));
    } catch {
      // The current session can still display the score.
    }
  },
};
