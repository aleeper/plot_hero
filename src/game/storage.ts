import { DEFAULT_MODE_ID, MODE_CONFIGS } from "./config.ts";

const PRACTICE_MODE_KEY = "plot-hero-practice-mode";
const HOW_TO_PLAY_SEEN_KEY = "plot-hero-how-to-play-seen";
const BEST_SCORE_KEY = "plot-hero-best-score";
const LEGACY_BEST_SCORE_KEY = "green-globs-best-score";
const MODE_SCORE_PREFIX = `${BEST_SCORE_KEY}:`;

export function hasSeenHowToPlay() {
  try {
    return window.localStorage.getItem(HOW_TO_PLAY_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markHowToPlaySeen() {
  try {
    window.localStorage.setItem(HOW_TO_PLAY_SEEN_KEY, "1");
  } catch {
    // The guide can still be dismissed for this visit.
  }
}

export function loadPracticeMode() {
  try {
    const modeId = window.localStorage.getItem(PRACTICE_MODE_KEY);
    if (modeId && Object.prototype.hasOwnProperty.call(MODE_CONFIGS, modeId)) return modeId;
  } catch {
    // Practice is available when browser storage is blocked.
  }
  return DEFAULT_MODE_ID;
}

export function savePracticeMode(modeId: string) {
  try {
    window.localStorage.setItem(PRACTICE_MODE_KEY, modeId);
  } catch {
    // The selected mode still applies for this session.
  }
}

export interface BestScoreRecord {
  score: number;
  modeId: string;
}

export type BestScores = Partial<Record<string, number>>;

export interface ScoreStore {
  loadBestScores: () => BestScores;
  saveBestScore: (record: BestScoreRecord) => Promise<void>;
  subscribe: (onChange: (scores: BestScores) => void) => (() => void) | undefined;
}

function readRecord(key: string): BestScoreRecord | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    const record: BestScoreRecord | null = raw ? JSON.parse(raw) : null;
    if (record && typeof record.modeId === "string" &&
        Object.prototype.hasOwnProperty.call(MODE_CONFIGS, record.modeId) &&
        Number.isSafeInteger(record.score) && record.score > 0) {
      return record;
    }
  } catch {
    // Other records and the current session can still be used.
  }
}

function loadBestScores(): BestScores {
  const scores: BestScores = {};
  if (typeof window === "undefined") return scores;

  for (const key of [LEGACY_BEST_SCORE_KEY, BEST_SCORE_KEY]) {
    const record = readRecord(key);
    if (record) scores[record.modeId] = Math.max(scores[record.modeId] ?? 0, record.score);
  }
  for (const modeId of Object.keys(MODE_CONFIGS)) {
    const record = readRecord(MODE_SCORE_PREFIX + modeId);
    if (record?.modeId === modeId) scores[modeId] = Math.max(scores[modeId] ?? 0, record.score);
  }
  return scores;
}

export const localScoreStore: ScoreStore = {
  loadBestScores,
  async saveBestScore(record) {
    if (typeof window === "undefined") return;
    const key = MODE_SCORE_PREFIX + record.modeId;
    const save = () => {
      try {
        if (record.score > (loadBestScores()[record.modeId] ?? 0)) {
          window.localStorage.setItem(key, JSON.stringify(record));
        }
      } catch {
        // The current session can still display the score.
      }
    };

    // Serialize the read and write across tabs where Web Locks are available.
    try {
      if (window.navigator?.locks) {
        await window.navigator.locks.request(key, save);
        return;
      }
    } catch {
      // Use the local storage fallback when the lock is unavailable.
    }
    save();
  },
  subscribe(onChange) {
    let storage: Storage;
    try {
      storage = window.localStorage;
    } catch {
      return;
    }
    function handleStorage(event: StorageEvent) {
      if (event.storageArea === storage &&
          (event.key === null || event.key === BEST_SCORE_KEY ||
            event.key === LEGACY_BEST_SCORE_KEY || event.key.startsWith(MODE_SCORE_PREFIX))) {
        onChange(loadBestScores());
      }
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  },
};
