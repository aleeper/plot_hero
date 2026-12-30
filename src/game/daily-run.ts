import { DAILY_MODE_ID, DAILY_SHOT_LIMIT, dailySeed, isDailyDay, previousUtcDay } from "./daily-challenge";
import { applyShot, createGameState, remainingTargetCount } from "./engine";
import type { GameState } from "./types";

const STORAGE_PREFIX = "plot-hero-daily-v1:";
const sessionRuns = new Map<string, string[]>();
const copiedResults = new Set<string>();

export function readDailyLink(search: string) {
  const [day, ...extras] = new URLSearchParams(search).getAll("daily");
  return extras.length === 0 && isDailyDay(day) ? day : undefined;
}

export function readActiveDaily(search: string, today: string) {
  const linkedDay = readDailyLink(search);
  if (linkedDay) return linkedDay;
  const params = new URLSearchParams(search);
  if (params.has("mode") || params.has("seed") || params.get("play") === "practice") return;
  return today;
}

export function createDailyLink(pageUrl: string, day: string) {
  const url = new URL(pageUrl);
  url.search = new URLSearchParams({ daily: day }).toString();
  url.hash = "";
  return url.href;
}

export function dailyRunKey(day: string) {
  return STORAGE_PREFIX + day;
}

export function withDailyRunLock(day: string, action: () => void) {
  if (!navigator.locks) {
    action();
    return;
  }
  let entered = false;
  void navigator.locks.request(dailyRunKey(day), () => {
    entered = true;
    action();
  }).catch(() => {
    if (!entered) action();
  });
}

export function recordFirstDailyCopy(day: string) {
  if (copiedResults.has(day)) return false;
  const key = `${dailyRunKey(day)}:copied`;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, "1");
  } catch {
    // Count at most once in this session when browser storage is unavailable.
  }
  copiedResults.add(day);
  return true;
}

export function readDailyShots(day: string): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(dailyRunKey(day)) ?? "null");
    if (Array.isArray(stored) && stored.length <= DAILY_SHOT_LIMIT &&
        stored.every((shot) => typeof shot === "string") &&
        stored.length >= (sessionRuns.get(day)?.length ?? 0)) {
      return stored;
    }
  } catch {
    // Continue with this session's run when browser storage is unavailable.
  }
  return sessionRuns.get(day) ?? [];
}

export function saveDailyShots(day: string, shots: string[]) {
  sessionRuns.set(day, shots);
  try {
    localStorage.setItem(dailyRunKey(day), JSON.stringify(shots));
  } catch {
    // The current session can still finish and share.
  }
}

export function restoreDailyGame(day: string, shots = readDailyShots(day)) {
  let game = createGameState(DAILY_MODE_ID, dailySeed(day));
  for (const equation of shots) {
    if (remainingTargetCount(game) === 0) break;
    try {
      game = applyShot(game, equation).nextState;
    } catch {
      break;
    }
  }
  return game;
}

export function readRecentDailyResults(today: string) {
  const results = [];
  for (let day = today, offset = 0; offset < 7 && isDailyDay(day, today); day = previousUtcDay(day), offset++) {
    const shots = readDailyShots(day);
    if (!shots.length) continue;
    const game = restoreDailyGame(day, shots);
    if (!game.shotCount) continue;
    const remaining = remainingTargetCount(game);
    const status = remaining === 0 ? "Cleared" : game.shotCount >= DAILY_SHOT_LIMIT ? "Out of shots" : "In progress";
    results.push({ day, status, shotCount: game.shotCount, score: game.score });
  }
  return results;
}

export function dailyShotTiles(game: GameState) {
  return game.turns.map(({ targetHits }) => ["⬜", "🟨", "🟩"][targetHits] ?? "🟪").join("");
}

export function dailyResultText(day: string, game: GameState, targetCount: number, link: string) {
  const remaining = remainingTargetCount(game);
  return [
    `Plot Hero Daily · ${day}`,
    `${targetCount - remaining}/${targetCount} globs · ${game.shotCount}/${DAILY_SHOT_LIMIT} shots · ${game.score} points`,
    dailyShotTiles(game),
    link,
  ].join("\n");
}
