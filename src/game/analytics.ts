import { MAX_ELAPSED_SECONDS, type AnalyticsEvent } from "./analytics-contract.ts";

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
    // Gameplay is independent of delivery. Events are never queued or retried.
  }
}

export function createBoardAnalytics() {
  let startedAt: number | undefined;
  let completed = false;
  let reporting = false;

  return {
    disable() {
      reporting = false;
    },
    acceptShot(mode: string, now: number, enabled: boolean, finish?: { shots: number; targetsHit: number }) {
      const events: AnalyticsEvent[] = [];
      if (startedAt === undefined) {
        startedAt = now;
        reporting = enabled;
        if (reporting) {
          events.push({ type: "start", mode });
        }
      }

      if (finish && !completed) {
        completed = true;
        if (reporting && enabled) {
          events.push({
            type: "complete",
            mode,
            ...finish,
            elapsedSeconds: Math.min(MAX_ELAPSED_SECONDS, Math.floor((now - startedAt) / 1000)),
          });
        }
      }
      return events;
    },
  };
}
