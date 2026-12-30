import {
  ATTEMPT_MILESTONES, EQUATION_FAMILIES, EQUATION_FAMILY_BATCH_SIZE, MAX_ELAPSED_SECONDS, MAX_SHOTS,
  TARGET_MILESTONES, type AnalyticsEvent, type EquationFamilyCounts, type Milestone,
} from "../../src/game/analytics-contract.ts";
import { MODE_CONFIGS } from "../../src/game/config.ts";
import { DAILY_MODE_ID, isDailyDay, previousUtcDay, utcDay } from "../../src/game/daily-challenge.ts";
import { MIN_PERCENTILE_WINS, scoreBucket, scoreForHitCount } from "../../src/game/score.ts";
import { themes } from "../../src/themes.ts";

const MAX_BODY_BYTES = 256;
const PUBLIC_CACHE_SECONDS = 300;
const MIN_DAILY_SUMMARY_STARTS = 20;
const US_STATE_CODES = new Set(
  ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO " +
    "MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(" "),
);
const FAMILY_KEYS = new Set<string>(EQUATION_FAMILIES);
const THEME_IDS = new Set(themes.map(({ id }) => id));
const ATTEMPT_KEYS = new Set<string>(ATTEMPT_MILESTONES.map(([, key]) => key));
const MILESTONE_KEYS = new Set<string>([...ATTEMPT_KEYS, ...TARGET_MILESTONES.map(([, key]) => key)]);

interface WriteResult {
  success: boolean;
}

interface BoundStatement {
  run(): Promise<WriteResult>;
  all<Row>(): Promise<{ success: boolean; results: Row[] }>;
}

interface Env {
  GAME_ORIGIN: string;
  COLLECTION_ENABLED: string;
  ANALYTICS_DB: {
    prepare(sql: string): { bind(...values: (string | number)[]): BoundStatement };
    batch(statements: BoundStatement[]): Promise<WriteResult[]>;
  };
}

type EdgeRequest = Request & { cf?: { country?: unknown; regionCode?: unknown } };

function countryCode(country: unknown) {
  // Cloudflare uses XX for unknown and T1 for Tor.
  return typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : "XX";
}

function usStateCode(country: string, regionCode: unknown) {
  return country === "US" && typeof regionCode === "string" && US_STATE_CODES.has(regionCode)
    ? regionCode
    : "";
}

function boundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function parseEvent(value: unknown): AnalyticsEvent | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const {
    type, mode, shots, targetsHit, elapsedSeconds, scoreBucket: bucket,
    theme, status, attempts, remaining, reached, counts, trig, day,
  } = value as Record<string, unknown>;
  if (typeof mode !== "string" || !Object.hasOwn(MODE_CONFIGS, mode)) {
    return undefined;
  }

  const fieldCount = Object.keys(value).length;
  if (mode === DAILY_MODE_ID && fieldCount === 3 && isDailyDay(day) &&
      (type === "daily_start" || type === "daily_out_of_shots" || type === "daily_result_copy")) {
    return { type, mode, day };
  }
  if (type === "daily_win" && mode === DAILY_MODE_ID && fieldCount === 4 && isDailyDay(day)) {
    const targetCount = MODE_CONFIGS[mode].generation.targetCount;
    if (boundedInteger(bucket, scoreBucket(targetCount), scoreBucket(scoreForHitCount(targetCount)))) {
      return { type, mode, day, scoreBucket: bucket };
    }
  }
  if ((type === "start" || type === "visit" || type === "mode_change") && fieldCount === 2) {
    return { type, mode };
  }
  if ((type === "start" || type === "theme_switch") && fieldCount === 3 &&
      typeof theme === "string" && THEME_IDS.has(theme)) {
    return { type, mode, theme };
  }
  if (type === "reset") {
    if ((status === "untouched" || status === "won") && fieldCount === 3) {
      return { type, mode, status };
    }
    if (status === "in_progress" && fieldCount === 5 &&
        boundedInteger(attempts, 1, MAX_SHOTS) &&
        boundedInteger(remaining, 1, MODE_CONFIGS[mode].generation.targetCount)) {
      return { type, mode, status, attempts, remaining };
    }
  }
  if (type === "milestones" && fieldCount === 3 && validMilestones(reached)) {
    return { type, mode, reached };
  }

  if (type === "equation_families" && fieldCount === 4 && validFamilyCounts(counts, trig) &&
      typeof trig === "number" && (trig === 0 || MODE_CONFIGS[mode].math.allowTrig)) {
    return { type, mode, counts, trig };
  }

  if (type === "complete" &&
      boundedInteger(shots, 1, MAX_SHOTS) &&
      targetsHit === MODE_CONFIGS[mode].generation.targetCount &&
      boundedInteger(elapsedSeconds, 0, MAX_ELAPSED_SECONDS)) {
    if (fieldCount === 5) {
      return { type, mode, shots, targetsHit, elapsedSeconds };
    }
    if (fieldCount === 6 && boundedInteger(
      bucket, scoreBucket(targetsHit), scoreBucket(scoreForHitCount(targetsHit)),
    )) {
      return { type, mode, shots, targetsHit, elapsedSeconds, scoreBucket: bucket };
    }
  }
}

function validMilestones(reached: unknown): reached is Milestone[] {
  return Array.isArray(reached) && reached.length >= 1 && reached.length <= 4 &&
    reached.every((key) => typeof key === "string" && MILESTONE_KEYS.has(key)) &&
    new Set(reached).size === reached.length &&
    reached.filter((key) => ATTEMPT_KEYS.has(key)).length <= 1;
}

function validFamilyCounts(counts: unknown, trig: unknown): counts is EquationFamilyCounts {
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) {
    return false;
  }
  let total = 0;
  for (const [family, count] of Object.entries(counts)) {
    if (!FAMILY_KEYS.has(family) || !boundedInteger(count, 1, EQUATION_FAMILY_BATCH_SIZE)) {
      return false;
    }
    total += count;
  }
  return total > 0 && total <= EQUATION_FAMILY_BATCH_SIZE && boundedInteger(trig, 0, total);
}

function gameIncrements(event: Exclude<AnalyticsEvent, { type: "theme_switch" } | { day: string }>): Record<string, number> {
  switch (event.type) {
    case "visit": return { visits: 1 };
    case "mode_change": return { mode_changes: 1 };
    case "start": return { starts: 1 };
    case "complete": return {
      completions: 1,
      completed_shots: event.shots,
      completed_targets: event.targetsHit,
      completed_elapsed_seconds: event.elapsedSeconds,
    };
    case "reset":
      if (event.status === "in_progress") {
        return { resets_in_progress: 1, reset_attempts: event.attempts, reset_remaining: event.remaining };
      }
      return event.status === "untouched" ? { resets_untouched: 1 } : { resets_won: 1 };
    case "milestones":
      return Object.fromEntries(event.reached.map((milestone) => [milestone, 1]));
    case "equation_families":
      return {
        ...Object.fromEntries(Object.entries(event.counts).map(([family, count]) => [`family_${family}`, count])),
        trig_attempts: event.trig,
      };
  }
}

function increment(
  db: Env["ANALYTICS_DB"],
  table: "daily_game_counts" | "daily_theme_counts" | "daily_challenge_counts",
  dimensions: Record<string, string>,
  counts: Record<string, number>,
) {
  // Column names come from the schema keys and validated milestone and family allowlists.
  const keys = Object.keys(dimensions);
  const counters = Object.keys(counts);
  const fields = [...keys, ...counters];
  return db.prepare(`
    INSERT INTO ${table} (${fields.join(", ")})
    VALUES (${fields.map(() => "?").join(", ")})
    ON CONFLICT (${keys.join(", ")}) DO UPDATE SET
      ${counters.map((key) => `${key} = ${key} + excluded.${key}`).join(", ")}
  `).bind(...Object.values(dimensions), ...Object.values(counts));
}

async function writeEvent(db: Env["ANALYTICS_DB"], dimensions: Record<string, string>, event: AnalyticsEvent) {
  if ("day" in event) {
    const column = {
      daily_start: "starts",
      daily_win: "wins",
      daily_out_of_shots: "out_of_shots",
      daily_result_copy: "result_copies",
    }[event.type];
    const activity = increment(db, "daily_challenge_counts", { puzzle: event.day }, { [column]: 1 });
    if (event.type !== "daily_win") return (await activity.run()).success;
    const histogram = db.prepare(`
      INSERT INTO daily_score_histograms (puzzle, bucket, count) VALUES (?, ?, 1)
      ON CONFLICT (puzzle, bucket) DO UPDATE SET count = count + 1
    `).bind(event.day, event.scoreBucket);
    return (await db.batch([activity, histogram])).every((result) => result.success);
  }
  if (event.type === "theme_switch") {
    return (await increment(db, "daily_theme_counts", { ...dimensions, theme: event.theme }, { switches: 1 }).run()).success;
  }

  const game = increment(db, "daily_game_counts", dimensions, gameIncrements(event));
  if (event.type === "start" && event.theme) {
    const theme = increment(db, "daily_theme_counts", { ...dimensions, theme: event.theme }, { starts: 1 });
    return (await db.batch([game, theme])).every((result) => result.success);
  }
  if (event.type === "complete" && event.scoreBucket !== undefined) {
    const histogram = db.prepare(`
      INSERT INTO score_histograms (mode, bucket, count) VALUES (?, ?, 1)
      ON CONFLICT (mode, bucket) DO UPDATE SET count = count + 1
    `).bind(event.mode, event.scoreBucket);
    return (await db.batch([game, histogram])).every((result) => result.success);
  }
  return (await game.run()).success;
}

async function publicStats(method: string, db: Env["ANALYTICS_DB"], pathname: string, puzzle?: string) {
  const headers = new Headers({ "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" });
  if (method !== "GET") {
    headers.set("Allow", "GET");
    return new Response(null, { status: 405, headers });
  }

  try {
    let data;
    if (puzzle && pathname.startsWith("/daily-summary/")) {
      const { success, results } = await db.prepare(`
        SELECT starts, wins FROM daily_challenge_counts WHERE puzzle = ? AND starts >= ?
      `).bind(puzzle, MIN_DAILY_SUMMARY_STARTS).all<{ starts: number; wins: number }>();
      if (!success) return new Response(null, { status: 503, headers });
      return Response.json(results[0] ?? {}, { headers });
    } else if (puzzle) {
      const { success, results } = await db.prepare(`
        SELECT bucket, count
        FROM daily_score_histograms
        WHERE puzzle = ? AND (SELECT SUM(count) FROM daily_score_histograms WHERE puzzle = ?) >= ?
        ORDER BY bucket
      `).bind(puzzle, puzzle, MIN_PERCENTILE_WINS).all<{ bucket: number; count: number }>();
      if (!success) return new Response(null, { status: 503, headers });
      data = { histogram: results };
    } else if (pathname === "/stats") {
      const { success, results } = await db.prepare(
        "SELECT starts AS gamesPlayed FROM worldwide_game_total WHERE id = 1",
      ).bind().all<{ gamesPlayed: number }>();
      if (!success || !results.length) return new Response(null, { status: 503, headers });
      data = results[0];
    } else {
      const { success, results } = await db.prepare(`
        SELECT mode, bucket, count
        FROM score_histograms
        WHERE mode IN (SELECT mode FROM score_histograms GROUP BY mode HAVING SUM(count) >= ?)
        ORDER BY mode, bucket
      `).bind(MIN_PERCENTILE_WINS).all<{ mode: string; bucket: number; count: number }>();
      if (!success) return new Response(null, { status: 503, headers });
      data = { histograms: results };
    }

    headers.set("Cache-Control", `public, max-age=${PUBLIC_CACHE_SECONDS}`);
    return Response.json(data, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

async function readEvent(request: Request) {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) {
    return { status: 413 } as const;
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return { status: 400 } as const;
  }

  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      if (size + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => undefined);
        return { status: 413 } as const;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    const event = parseEvent(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size))));
    return event ? { event } as const : { status: 400 } as const;
  } catch {
    return { status: 400 } as const;
  } finally {
    reader.releaseLock();
  }
}

export default {
  async fetch(request: EdgeRequest, env: Env): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    const headers = new Headers({ "Cache-Control": "no-store", Vary: "Origin" });
    const respond = (status: number) => new Response(null, { status, headers });

    const histogramDay = pathname.match(/^\/daily-score-histogram\/(\d{4}-\d{2}-\d{2})$/)?.[1];
    const summaryDay = pathname.match(/^\/daily-summary\/(\d{4}-\d{2}-\d{2})$/)?.[1];
    const isYesterdaySummary = summaryDay !== undefined && summaryDay === previousUtcDay(utcDay()) && isDailyDay(summaryDay);
    if (!search && (pathname === "/stats" || pathname === "/score-histograms" || isDailyDay(histogramDay) || isYesterdaySummary)) {
      return publicStats(request.method, env.ANALYTICS_DB, pathname, isYesterdaySummary ? summaryDay : histogramDay);
    }

    if (pathname !== "/events" || search) {
      return respond(404);
    }

    if (request.headers.get("Origin") !== env.GAME_ORIGIN) {
      return respond(403);
    }
    headers.set("Access-Control-Allow-Origin", env.GAME_ORIGIN);

    if (env.COLLECTION_ENABLED !== "true") {
      return respond(503);
    }

    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST");
      headers.set("Access-Control-Allow-Headers", "Content-Type");
      headers.set("Access-Control-Max-Age", "3600");
      return respond(204);
    }
    if (request.method !== "POST") {
      headers.set("Allow", "POST, OPTIONS");
      return respond(405);
    }
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return respond(415);
    }

    const day = new Date().toISOString().slice(0, 10);
    const result = await readEvent(request);
    if (!result.event) {
      return respond(result.status);
    }

    const { event } = result;
    const country = countryCode(request.cf?.country);
    try {
      const success = await writeEvent(env.ANALYTICS_DB, {
        day, country, us_state: usStateCode(country, request.cf?.regionCode), mode: event.mode,
      }, event);
      return respond(success ? 204 : 503);
    } catch {
      return respond(503);
    }
  },
};
