import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test, mock } from "node:test";
import {
  createBoardAnalytics,
  loadUsageStatsPreference,
  resolveAnalyticsEndpoint,
  saveUsageStatsPreference,
  sendAnalyticsEvent,
  subscribeToUsageStatsPreference,
} from "../../src/game/analytics.ts";
import { localScoreStore } from "../../src/game/storage.ts";
import worker from "../src/index.ts";

const GAME_ORIGIN = "https://www.adamleeper.com";
const ENDPOINT = "https://plot-hero-analytics.example.workers.dev/events";
const START = { type: "start", mode: "normal" } as const;
const COMPLETE = { type: "complete", mode: "normal", shots: 9, targetsHit: 13, elapsedSeconds: 22 } as const;
const initialSchema = readFileSync(new URL("../migrations/0001_daily_game_counts.sql", import.meta.url), "utf8");
const stateMigration = readFileSync(new URL("../migrations/0002_us_state_counts.sql", import.meta.url), "utf8");

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(initialSchema);
  db.exec(stateMigration);
  const env = {
    GAME_ORIGIN,
    COLLECTION_ENABLED: "true",
    ANALYTICS_DB: {
      prepare: (sql: string) => ({
        bind: (...values: (string | number)[]) => ({
          async run() {
            db.prepare(sql).run(...values);
            return { success: true };
          },
        }),
      }),
    },
  };
  const rows = () => db.prepare("SELECT * FROM daily_game_counts ORDER BY day, country, us_state, mode").all()
    .map((row) => ({ ...row }));
  return { env, rows };
}

function request(body: string | ReadableStream, country?: string, regionCode?: string, origin = GAME_ORIGIN) {
  return Object.assign(new Request(ENDPOINT, {
    method: "POST",
    body,
    headers: { Origin: origin, "Content-Type": "application/json" },
    duplex: "half",
  }), { cf: { country, regionCode } });
}

test("first accepted shot starts a board once and a win sends final totals once", () => {
  const board = createBoardAnalytics();
  assert.deepEqual(board.acceptShot("normal", 0, true), [START]);
  // Undo does not reset the tracker. The board supplies the final shot count after undo.
  assert.deepEqual(board.acceptShot("normal", 10_000, true), []);
  assert.deepEqual(board.acceptShot("normal", 22_900, true, { shots: 9, targetsHit: 13 }), [COMPLETE]);
  assert.deepEqual(board.acceptShot("normal", 24_000, true, { shots: 10, targetsHit: 13 }), []);

  // Reset and mode changes use a fresh tracker, including for a one-shot win.
  assert.deepEqual(createBoardAnalytics().acceptShot("expert", 14, true, { shots: 1, targetsHit: 13 }), [
    { type: "start", mode: "expert" },
    { type: "complete", mode: "expert", shots: 1, targetsHit: 13, elapsedSeconds: 0 },
  ]);
});

test("respect opt-out at board start and suppress completion after opting out mid-board", () => {
  const board = createBoardAnalytics();
  assert.deepEqual(board.acceptShot("normal", 0, false), []);
  assert.deepEqual(board.acceptShot("normal", 500, true, { shots: 2, targetsHit: 13 }), []);

  const started = createBoardAnalytics();
  assert.deepEqual(started.acceptShot("normal", 0, true), [START]);
  started.disable();
  assert.deepEqual(started.acceptShot("normal", 500, true, { shots: 2, targetsHit: 13 }), []);
});

test("sync usage preference when another game tab changes local storage", (context) => {
  const storage = { setItem: context.mock.fn() };
  const window = Object.assign(new EventTarget(), { localStorage: storage });
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  context.after(() => Reflect.deleteProperty(globalThis, "window"));
  saveUsageStatsPreference(false);
  const [key] = storage.setItem.mock.calls[0].arguments;

  const preferenceChanges: boolean[] = [];
  const unsubscribe = subscribeToUsageStatsPreference((enabled) => preferenceChanges.push(enabled));
  const dispatchStorage = (key: string | null, newValue: string | null, storageArea = storage) => {
    window.dispatchEvent(Object.assign(new Event("storage"), { key, newValue, storageArea }));
  };

  dispatchStorage("other-key", "off");
  dispatchStorage(key, "off", { setItem: context.mock.fn() });
  dispatchStorage(key, "off");
  dispatchStorage(key, "on");
  dispatchStorage(null, null);
  unsubscribe?.();
  dispatchStorage(key, "off");

  assert.deepEqual(preferenceChanges, [false, true, true]);
});

test("blocked browser storage leaves reporting off and lets gameplay read and write scores", (context) => {
  const window = {
    get localStorage() {
      throw new DOMException("Storage is disabled", "SecurityError");
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  context.after(() => Reflect.deleteProperty(globalThis, "window"));

  assert.equal(loadUsageStatsPreference(), false);
  assert.equal(subscribeToUsageStatsPreference(() => assert.fail("Unexpected preference change")), undefined);
  assert.equal(localScoreStore.loadBestScore(), null);
  assert.doesNotThrow(() => localScoreStore.saveBestScore({ score: 40, modeId: "normal" }));
});

test("production and local reporting are isolated", () => {
  const localOrigin = "http://127.0.0.1:4173";
  const localEndpoint = "http://127.0.0.1:8787/events";
  assert.equal(resolveAnalyticsEndpoint(ENDPOINT, GAME_ORIGIN, false), ENDPOINT);
  assert.equal(resolveAnalyticsEndpoint(localEndpoint, localOrigin, true), localEndpoint);
  assert.equal(resolveAnalyticsEndpoint(undefined, GAME_ORIGIN, false), undefined);
  assert.equal(resolveAnalyticsEndpoint(ENDPOINT, localOrigin, false), undefined);
  assert.equal(resolveAnalyticsEndpoint(ENDPOINT, localOrigin, true), undefined);
  assert.equal(resolveAnalyticsEndpoint(localEndpoint, GAME_ORIGIN, false), undefined);
});

test("network and quota failures resolve without retries, and missing config makes no request", async (context) => {
  let requests = 0;
  context.mock.method(globalThis, "fetch", (_url, options) => {
    requests++;
    assert.equal(options.credentials, "omit");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.deepEqual(JSON.parse(options.body), START);
    if (requests === 1) {
      throw new TypeError("Blocked or offline");
    }
    return Promise.resolve(new Response(null, { status: 503 }));
  });
  await sendAnalyticsEvent(undefined, START);
  assert.equal(requests, 0);
  await sendAnalyticsEvent(ENDPOINT, START);
  await sendAnalyticsEvent(ENDPOINT, START);
  assert.equal(requests, 2);
});

test("store only server-dated aggregates and sum overlapping writes", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-30T23:59:59Z") });
  try {
    const { env, rows } = fixture();
    const events = [
      [START, "US", "TX"], [START, "US", "TX"], [COMPLETE, "US", "TX"], [COMPLETE, "US", "TX"],
      [{ ...START, mode: "expert" }, "US", "TX"], [START, "US", "CA"],
      [START, "US"], [START, "US", "XX"], [START, "CA", "CA"], [START, "T1", "TX"], [START, undefined],
    ] as const;
    const responses = await Promise.all(events.map(([event, country, state]) =>
      worker.fetch(request(JSON.stringify(event), country, state), env)));
    assert.ok(responses.every((response) => response.status === 204));

    mock.timers.setTime(new Date("2026-12-31T00:00:00Z").valueOf());
    assert.equal((await worker.fetch(request(JSON.stringify(COMPLETE), "US", "TX"), env)).status, 204);
    assert.deepEqual(rows().map(Object.values), [
      ["2026-12-30", "CA", "", "normal", 1, 0, 0, 0, 0],
      ["2026-12-30", "US", "", "normal", 2, 0, 0, 0, 0],
      ["2026-12-30", "US", "CA", "normal", 1, 0, 0, 0, 0],
      ["2026-12-30", "US", "TX", "expert", 1, 0, 0, 0, 0],
      ["2026-12-30", "US", "TX", "normal", 2, 2, 18, 26, 44],
      ["2026-12-30", "XX", "", "normal", 2, 0, 0, 0, 0],
      ["2026-12-31", "US", "TX", "normal", 0, 1, 9, 13, 22],
    ]);
  } finally {
    mock.timers.reset();
  }
});

test("preserve existing totals without assigning a historical U.S. state", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(initialSchema);
  db.exec(`INSERT INTO daily_game_counts VALUES
    ('2026-12-29', 'US', 'normal', 3, 2, 10, 26, 50),
    ('2026-12-29', 'CA', 'expert', 2, 1, 6, 13, 39)`);
  db.exec(stateMigration);
  assert.deepEqual(db.prepare("SELECT * FROM daily_game_counts ORDER BY country").all().map(Object.values), [
    ["2026-12-29", "CA", "", "expert", 2, 1, 6, 13, 39],
    ["2026-12-29", "US", "", "normal", 3, 2, 10, 26, 50],
  ]);
  db.close();
});

test("reject invalid input, enforce origin and disable writes when collection is paused", async () => {
  const { env, rows } = fixture();
  const invalid = [
    { ...START, type: "pageview" }, { ...START, mode: "__proto__" }, { ...START, equation: "y=x" },
    { ...COMPLETE, shots: 0 }, { ...COMPLETE, shots: 10_001 }, { ...COMPLETE, shots: 1.5 },
    { ...COMPLETE, targetsHit: 12 }, { ...COMPLETE, elapsedSeconds: -1 },
    { ...COMPLETE, elapsedSeconds: 604_801 },
  ];
  for (const body of [...invalid.map((event) => JSON.stringify(event)), "{"]) {
    assert.equal((await worker.fetch(request(body, "US"), env)).status, 400);
  }
  const oversized = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(200));
      controller.enqueue(new Uint8Array(57));
      controller.close();
    },
  });
  assert.equal((await worker.fetch(request(oversized), env)).status, 413);
  assert.equal((await worker.fetch(request(JSON.stringify(START), "US", undefined, "http://127.0.0.1:4173"), env)).status, 403);
  const preflight = await worker.fetch(new Request(ENDPOINT, {
    method: "OPTIONS",
    headers: { Origin: GAME_ORIGIN, "Access-Control-Request-Method": "POST" },
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), GAME_ORIGIN);
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "POST");

  assert.equal((await worker.fetch(request(JSON.stringify(START)), {
    ...env, COLLECTION_ENABLED: "false",
  })).status, 503);
  assert.equal((await worker.fetch(request(JSON.stringify(START)), {
    ...env, ANALYTICS_DB: { prepare() { throw Error("Quota"); } },
  })).status, 503);
  assert.deepEqual(rows(), []);
});
