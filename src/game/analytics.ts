import {
  ATTEMPT_MILESTONES, EQUATION_FAMILY_BATCH_SIZE, MAX_ELAPSED_SECONDS, MAX_SHOTS, TARGET_MILESTONES,
  type AnalyticsEvent, type EquationClassification, type Milestone,
} from "./analytics-contract.ts";
import { scoreBucket } from "./score.ts";

const PREFERENCE_KEY = "plot-hero-usage-stats";
const PRODUCTION_ORIGIN = "https://www.adamleeper.com";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function resolveAnalyticsEndpoint(value: string | undefined, origin: string, dev: boolean) {
  if (!value) {
    return undefined;
  }

  try {
    const endpoint = new URL(value);
    if (endpoint.pathname !== "/events" || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash) {
      return undefined;
    }

    if (dev) {
      if (endpoint.protocol === "http:" && LOCAL_HOSTS.has(endpoint.hostname) &&
          LOCAL_HOSTS.has(new URL(origin).hostname)) {
        return endpoint.href;
      }
    } else if (origin === PRODUCTION_ORIGIN && endpoint.protocol === "https:" &&
        endpoint.hostname.endsWith(".workers.dev") && !endpoint.port) {
      return endpoint.href;
    }
  } catch {
    return undefined;
  }
}

export function loadUsageStatsPreference() {
  try {
    return window.localStorage.getItem(PREFERENCE_KEY) !== "off";
  } catch {
    return false;
  }
}

export function saveUsageStatsPreference(enabled: boolean) {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, enabled ? "on" : "off");
  } catch {
    // The in-memory preference still applies when storage is unavailable.
  }
}

export function subscribeToUsageStatsPreference(onChange: (enabled: boolean) => void) {
  let storage: Storage;
  try {
    storage = window.localStorage;
  } catch {
    return;
  }

  function handleStorage(event: StorageEvent) {
    if (event.key !== PREFERENCE_KEY && event.key !== null) {
      return;
    }
    if (event.storageArea === storage) {
      onChange(event.newValue !== "off");
    }
  }

  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

export async function sendAnalyticsEvent(endpoint: string | undefined, event: AnalyticsEvent) {
  if (!endpoint) {
    return;
  }

  try {
    await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      keepalive: true,
    });
  } catch {
    // Gameplay is independent of delivery. Failed sends are never retried.
  }
}

export function createPageVisit() {
  let counted = false;

  return (mode: string, enabled: boolean): AnalyticsEvent | undefined => {
    if (counted) {
      return;
    }
    counted = true;
    if (enabled) {
      return { type: "visit", mode };
    }
  };
}

interface AcceptedShot {
  mode: string;
  theme: string;
  now: number;
  enabled: boolean;
  remaining: number;
  finish?: { shots: number; targetsHit: number; score: number };
  classify?: () => EquationClassification;
}

export function createBoardAnalytics() {
  let startedAt: number | undefined;
  let attempts = 0;
  let lowestRemaining = Infinity;
  let completed = false;
  let reporting = false;
  let equationBatch: Extract<AnalyticsEvent, { type: "equation_families" }> | undefined;
  let batchSize = 0;

  function drainEquationFamilies() {
    const event = equationBatch;
    equationBatch = undefined;
    batchSize = 0;
    return event;
  }

  return {
    drainEquationFamilies,
    disable() {
      reporting = false;
      drainEquationFamilies();
    },
    recordReset(mode: string, remaining: number, enabled: boolean): AnalyticsEvent | undefined {
      if (!enabled || (attempts > 0 && !reporting)) {
        return;
      }
      if (attempts === 0) {
        return { type: "reset", mode, status: "untouched" };
      }
      if (remaining === 0) {
        return { type: "reset", mode, status: "won" };
      }
      return { type: "reset", mode, status: "in_progress", attempts: Math.min(attempts, MAX_SHOTS), remaining };
    },
    acceptShot({ mode, theme, now, enabled, remaining, finish, classify }: AcceptedShot) {
      const events: AnalyticsEvent[] = [];
      if (startedAt === undefined) {
        startedAt = now;
        reporting = enabled;
        if (reporting) {
          events.push({ type: "start", mode, theme });
        }
      }

      attempts++;
      if (reporting && enabled) {
        const reached: Milestone[] = [];
        for (const [threshold, milestone] of ATTEMPT_MILESTONES) {
          if (attempts === threshold) reached.push(milestone);
        }
        for (const [threshold, milestone] of TARGET_MILESTONES) {
          if (lowestRemaining > threshold && remaining <= threshold) reached.push(milestone);
        }
        if (reached.length) {
          events.push({ type: "milestones", mode, reached });
        }
      }
      lowestRemaining = Math.min(lowestRemaining, remaining);

      if (finish && !completed) {
        completed = true;
        if (reporting && enabled) {
          events.push({
            type: "complete",
            mode,
            shots: finish.shots,
            targetsHit: finish.targetsHit,
            scoreBucket: scoreBucket(finish.score),
            elapsedSeconds: Math.min(MAX_ELAPSED_SECONDS, Math.floor((now - startedAt) / 1000)),
          });
        }
      }
      if (reporting && enabled && classify) {
        const { family, trig } = classify();
        equationBatch ??= { type: "equation_families", mode, counts: {}, trig: 0 };
        equationBatch.counts[family] = (equationBatch.counts[family] ?? 0) + 1;
        equationBatch.trig += Number(trig);
        batchSize++;
        if (finish || batchSize === EQUATION_FAMILY_BATCH_SIZE) {
          const batch = drainEquationFamilies();
          if (batch) events.push(batch);
        }
      }

      return events;
    },
  };
}
