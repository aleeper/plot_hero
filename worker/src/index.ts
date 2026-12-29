import { MAX_ELAPSED_SECONDS, MAX_SHOTS, type AnalyticsEvent } from "../../src/game/analytics-contract.ts";
import { MODE_CONFIGS } from "../../src/game/config.ts";

const MAX_BODY_BYTES = 256;
const UPSERT_COUNTS = `
  INSERT INTO daily_game_counts
    (day, country, mode, starts, completions, completed_shots, completed_targets, completed_elapsed_seconds)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (day, country, mode) DO UPDATE SET
    starts = starts + excluded.starts,
    completions = completions + excluded.completions,
    completed_shots = completed_shots + excluded.completed_shots,
    completed_targets = completed_targets + excluded.completed_targets,
    completed_elapsed_seconds = completed_elapsed_seconds + excluded.completed_elapsed_seconds
`;

interface Env {
  GAME_ORIGIN: string;
  COLLECTION_ENABLED: string;
  ANALYTICS_DB: {
    prepare(sql: string): {
      bind(...values: (string | number)[]): {
        run(): Promise<{ success: boolean }>;
      };
    };
  };
}

type EdgeRequest = Request & { cf?: { country?: unknown } };

function countryCode(country: unknown) {
  // Cloudflare uses XX for unknown and T1 for Tor.
  return typeof country === "string" && /^[A-Z]{2}$/.test(country) ? country : "XX";
}

function boundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function parseEvent(value: unknown): AnalyticsEvent | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const { type, mode, shots, targetsHit, elapsedSeconds } = value as Record<string, unknown>;
  if (typeof mode !== "string" || !Object.hasOwn(MODE_CONFIGS, mode)) {
    return undefined;
  }

  const fieldCount = Object.keys(value).length;
  if (type === "start" && fieldCount === 2) {
    return { type, mode };
  }

  if (type === "complete" && fieldCount === 5 &&
      boundedInteger(shots, 1, MAX_SHOTS) &&
      targetsHit === MODE_CONFIGS[mode].generation.targetCount &&
      boundedInteger(elapsedSeconds, 0, MAX_ELAPSED_SECONDS)) {
    return { type, mode, shots, targetsHit, elapsedSeconds };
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
    const complete = event.type === "complete";
    try {
      const write = await env.ANALYTICS_DB.prepare(UPSERT_COUNTS).bind(
        day, countryCode(request.cf?.country), event.mode,
        complete ? 0 : 1, complete ? 1 : 0,
        complete ? event.shots : 0,
        complete ? event.targetsHit : 0,
        complete ? event.elapsedSeconds : 0,
      ).run();
      return respond(write.success ? 204 : 503);
    } catch {
      return respond(503);
    }
  },
};
