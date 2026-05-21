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

    const raw =
      window.localStorage.getItem(BEST_SCORE_KEY) ??
      window.localStorage.getItem(LEGACY_BEST_SCORE_KEY);
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw) as BestScoreRecord;
    } catch {
      return null;
    }
  },
  saveBestScore(record) {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(BEST_SCORE_KEY, JSON.stringify(record));
  },
};
