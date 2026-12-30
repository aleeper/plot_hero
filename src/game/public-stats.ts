import type { ScoreBucketCount } from "./score";

export type ScoreHistograms = Partial<Record<string, ScoreBucketCount[]>>;
export type DailySummary = { starts: number; wins: number };

async function readPublicStats(endpoint: string | undefined, path: string, signal: AbortSignal) {
  if (!endpoint) return;
  try {
    const response = await fetch(new URL(path, endpoint), {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal,
    });
    if (response.ok) return await response.json();
  } catch {
    // Public statistics are optional during play.
  }
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export async function loadWorldwideGames(endpoint: string | undefined, signal: AbortSignal) {
  const data = await readPublicStats(endpoint, "/stats", signal);
  if (isCount(data?.gamesPlayed)) return data.gamesPlayed;
}

export async function loadDailySummary(endpoint: string | undefined, day: string, signal: AbortSignal) {
  const data = await readPublicStats(endpoint, `/daily-summary/${day}`, signal);
  if (isCount(data?.starts) && isCount(data.wins)) return { starts: data.starts, wins: data.wins };
}

export async function loadScoreHistograms(endpoint: string | undefined, signal: AbortSignal) {
  const data = await readPublicStats(endpoint, "/score-histograms", signal);
  if (!Array.isArray(data?.histograms)) return;

  const histograms: ScoreHistograms = Object.create(null);
  for (const entry of data.histograms) {
    if (typeof entry?.mode !== "string" || !isCount(entry.bucket) || !isCount(entry.count)) return;
    (histograms[entry.mode] ??= []).push({ bucket: entry.bucket, count: entry.count });
  }
  return histograms;
}

export async function loadDailyHistogram(endpoint: string | undefined, day: string, signal: AbortSignal) {
  const data = await readPublicStats(endpoint, `/daily-score-histogram/${day}`, signal);
  if (!Array.isArray(data?.histogram)) return;
  const histogram: ScoreBucketCount[] = [];
  for (const entry of data.histogram) {
    if (!isCount(entry?.bucket) || !isCount(entry.count)) return;
    histogram.push({ bucket: entry.bucket, count: entry.count });
  }
  return histogram;
}
