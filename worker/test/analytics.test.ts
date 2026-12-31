import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test, mock } from "node:test";
import { createServer } from "vite";
import {
  createBoardAnalytics,
  createPageVisit,
  loadUsageStatsPreference,
  resolveAnalyticsEndpoint,
  saveUsageStatsPreference,
  sendAnalyticsEvent,
  subscribeToUsageStatsPreference,
} from "../../src/game/analytics.ts";
import { EQUATION_FAMILY_BATCH_SIZE } from "../../src/game/analytics-contract.ts";
import { previousDay, utcDay } from "../../src/game/daily-challenge.ts";
import { estimateScorePercentile } from "../../src/game/score.ts";
import { localScoreStore } from "../../src/game/storage.ts";
import worker from "../src/index.ts";

const GAME_ORIGIN = "https://www.adamleeper.com";
const ENDPOINT = "https://plot-hero-analytics.example.workers.dev/events";
const START = { type: "start", mode: "normal" } as const;
const COMPLETE = { type: "complete", mode: "normal", shots: 9, targetsHit: 13, elapsedSeconds: 22 } as const;
const initialSchema = readFileSync(new URL("../migrations/0001_daily_game_counts.sql", import.meta.url), "utf8");
const stateMigration = readFileSync(new URL("../migrations/0002_us_state_counts.sql", import.meta.url), "utf8");

const dropoffMigration = readFileSync(new URL("../migrations/0003_dropoff_and_themes.sql", import.meta.url), "utf8");
const familyMigration = readFileSync(new URL("../migrations/0004_equation_families.sql", import.meta.url), "utf8");
const publicStatsMigration = readFileSync(new URL("../migrations/0005_public_stats.sql", import.meta.url), "utf8");
const dailyStatsMigration = readFileSync(new URL("../migrations/0006_daily_score_histograms.sql", import.meta.url), "utf8");
const dailyCountsMigration = readFileSync(new URL("../migrations/0007_daily_challenge_counts.sql", import.meta.url), "utf8");

function fixture(beforePublicStats?: (db: DatabaseSync) => void) {
  const db = new DatabaseSync(":memory:");
  db.exec(initialSchema);
  db.exec(stateMigration);
  db.exec(dropoffMigration);
  db.exec(familyMigration);
  beforePublicStats?.(db);
  db.exec(publicStatsMigration);
  db.exec(dailyStatsMigration);
  db.exec(dailyCountsMigration);
  const env = {
    GAME_ORIGIN,
    COLLECTION_ENABLED: "true",
    ANALYTICS_DB: {
      prepare: (sql: string) => ({
        bind: (...values: (string | number)[]) => ({
          async all() {
            return { success: true, results: db.prepare(sql).all(...values) };
          },
          async run() {
            return this.runSync();
          },
          runSync() {
            db.prepare(sql).run(...values);
            return { success: true };
          },
        }),
      }),
      async batch(statements: { runSync(): { success: boolean } }[]) {
        db.exec("BEGIN");
        try {
          const results = statements.map((statement) => statement.runSync());
          db.exec("COMMIT");
          return results;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      },
    },
  };
  const rows = (fields = "day, country, us_state, mode, starts, completions, completed_shots, completed_targets, completed_elapsed_seconds") =>
    db.prepare(`SELECT ${fields} FROM daily_game_counts ORDER BY day, country, us_state, mode`).all().map((row) => ({ ...row }));
  return { env, rows, db };
}

function request(body: string | ReadableStream, country?: string, regionCode?: string, origin = GAME_ORIGIN) {
  return Object.assign(new Request(ENDPOINT, {
    method: "POST",
    body,
    headers: { Origin: origin, "Content-Type": "application/json" },
    duplex: "half",
  }), { cf: { country, regionCode } });
}

const SHOT = { mode: "normal", theme: "hero", now: 0, enabled: true, remaining: 13 };
const THEMED_START = { ...START, theme: "hero" };
const VISIT = { type: "visit", mode: "normal" };
const milestone = (...reached: string[]) => ({ type: "milestones", mode: "normal", reached });

test("count a visit once per document, including a fresh visit on refresh", () => {
  const firstLoad = createPageVisit();
  assert.deepEqual(firstLoad("normal", true), VISIT);
  assert.equal(firstLoad("normal", true), undefined);
  assert.deepEqual(createPageVisit()("normal", true), VISIT);

  const optedOutLoad = createPageVisit();
  assert.equal(optedOutLoad("normal", false), undefined);
  assert.equal(optedOutLoad("normal", true), undefined);
});

test("an untouched reset stays untouched after an invalid submission", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  try {
    const { applyShot, createGameState, remainingTargetCount } = await vite.ssrLoadModule("/src/game/engine.ts");
    const game = createGameState("normal", 42);
    const board = createBoardAnalytics();
    const untouched = { type: "reset", mode: "normal", status: "untouched" };
    assert.deepEqual(board.recordReset(game.modeId, remainingTargetCount(game), true), untouched);
    assert.throws(() => {
      const { nextState } = applyShot(game, "?");
      board.acceptShot({ ...SHOT, remaining: remainingTargetCount(nextState) });
    });
    assert.deepEqual(board.recordReset(game.modeId, remainingTargetCount(game), true), untouched);
    assert.deepEqual(board.acceptShot(SHOT), [THEMED_START]);
  } finally {
    await vite.close();
  }
});

test("classify accepted equations with the plotter's syntax and an overlapping trig tag", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  try {
    const { applyShot, createGameState } = await vite.ssrLoadModule("/src/game/engine.ts");
    const game = createGameState("expert", 42);
    const examples = [
      ["y = π / 2", "constant", false],
      ["3", "constant", false],
      ["x = 3", "line", false],
      ["y = -2*x + 1", "line", false],
      ["2*x + y = 3", "line", false],
      ["y = x^2 - 4", "quadratic", false],
      ["x = y*y", "quadratic", false],
      ["y = (x/2)^2", "quadratic", false],
      ["y = x^(1+2)", "higher_polynomial", false],
      ["x^2 + y^2 = 25", "implicit", false],
      ["y = sqrt(abs(x))", "other", false],
      ["y = 1/(x + 1)", "other", false],
      ["y = x^(-2)", "other", false],
      ["y = sin(x)", "other", true],
      ["y = x^2 + COS(0)", "quadratic", true],
      ["cos(x) + y = 0", "implicit", true],
    ];
    for (const [equation, family, trig] of examples) {
      assert.deepEqual(applyShot(game, equation).classify(), { family, trig }, equation);
    }
    assert.throws(() => applyShot(game, "y = not_an_equation"));
    const normal = createGameState("normal", 42);
    assert.deepEqual(applyShot(normal, "y = x*cos(pi/6)").classify(), { family: "line", trig: true });
    assert.throws(() => applyShot(normal, "y = sin(x)"));
  } finally {
    await vite.close();
  }
});

test("reject self-references in explicit shots", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  try {
    const { applyShot, createGameState } = await vite.ssrLoadModule("/src/game/engine.ts");
    const game = createGameState("normal", 42);

    assert.throws(() => applyShot(game, "y = y + 3"), /Solve for y first/);
    assert.throws(() => applyShot(game, "Y = x + abs(Y)"), /Solve for y first/);
    assert.throws(() => applyShot(game, "x = 2(x) + y"), /Solve for x first/);
    assert.throws(() => applyShot(game, "x + y"), /Solve for y first/);
    assert.equal(applyShot(game, "2x + 3").plotted.equation.kind, "y");
    assert.equal(applyShot(game, "x = y + 3").plotted.equation.kind, "x");
    assert.equal(applyShot(game, "y + x = 2y").plotted.equation.kind, "implicit");
  } finally {
    await vite.close();
  }
});

test("resume a Daily Challenge from the replayable prefix of an older run", async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
  try {
    const { restoreDailyRun } = await vite.ssrLoadModule("/src/game/daily-run.ts");
    const day = "2026-12-30";
    const restored = restoreDailyRun(day, ["y = 1", "y = y + x", "y = 2"]);
    assert.deepEqual(restored.shots, ["y = 1"]);
    assert.equal(restored.game.shotCount, 1);

    const resumed = restoreDailyRun(day, [...restored.shots, "y = 3"]);
    assert.deepEqual(resumed.shots, ["y = 1", "y = 3"]);
    assert.equal(resumed.game.shotCount, 2);
  } finally {
    await vite.close();
  }
});

test("send only family totals for unfinished boards and discard buffered counts on opt-out", () => {
  const board = createBoardAnalytics();
  const classify = () => ({ family: "quadratic", trig: true } as const);
  const shot = { ...SHOT, mode: "expert", classify };
  board.acceptShot(shot);
  board.acceptShot({ ...shot, classify: () => ({ family: "line", trig: false }) });
  assert.deepEqual(board.drainEquationFamilies(), {
    type: "equation_families", mode: "expert", counts: { quadratic: 1, line: 1 }, trig: 1,
  });
  assert.equal(board.drainEquationFamilies(), undefined);

  board.acceptShot(shot);
  board.disable();
  board.acceptShot({ ...shot, classify: () => assert.fail("Opted-out board was classified") });
  assert.equal(board.drainEquationFamilies(), undefined);
  const optedOut = createBoardAnalytics();
  optedOut.acceptShot({ ...shot, enabled: false, classify: () => assert.fail("Opted-out shot was classified") });
  assert.equal(optedOut.drainEquationFamilies(), undefined);
});

test("drain family counts at the size limit and at a win without duplicating drained attempts", () => {
  const board = createBoardAnalytics();
  const shot = { ...SHOT, classify: () => ({ family: "constant", trig: false } as const) };
  const events = Array.from({ length: EQUATION_FAMILY_BATCH_SIZE }, () => board.acceptShot(shot)).flat();
  assert.deepEqual(events.filter(({ type }) => type === "equation_families"), [
    { type: "equation_families", mode: "normal", counts: { constant: EQUATION_FAMILY_BATCH_SIZE }, trig: 0 },
  ]);
  assert.equal(board.drainEquationFamilies(), undefined);

  const result = board.acceptShot({ ...shot, remaining: 0, finish: { shots: 10, targetsHit: 13, score: 23 } });
  assert.deepEqual(result.at(-1), {
    type: "equation_families", mode: "normal", counts: { constant: 1 }, trig: 0,
  });
  assert.equal(board.drainEquationFamilies(), undefined);
});

test("count each attempt milestone including misses and shots later undone", () => {
  const board = createBoardAnalytics();
  const events = Array.from({ length: 11 }, (_, index) => board.acceptShot({ ...SHOT, now: index }));
  assert.deepEqual(events.map((event, index) => [index + 1, event]).filter(([, events]) => events.length), [
    [1, [THEMED_START]],
    [3, [milestone("attempts_3")]],
    [6, [milestone("attempts_6")]],
    [10, [milestone("attempts_10")]],
  ]);
  // Undo changes the game snapshot, not the lifetime of the analytics tracker.
  assert.deepEqual(board.recordReset("normal", 13, true), {
    type: "reset", mode: "normal", status: "in_progress", attempts: 11, remaining: 13,
  });
  const singleShotBoard = createBoardAnalytics();
  singleShotBoard.acceptShot({ ...SHOT, remaining: 12 });
  assert.deepEqual(singleShotBoard.recordReset("normal", 13, true), {
    type: "reset", mode: "normal", status: "in_progress", attempts: 1, remaining: 13,
  });
});

test("count every crossed target threshold once and record the first win", () => {
  const board = createBoardAnalytics();
  assert.deepEqual(board.acceptShot({ ...SHOT, remaining: 4 }), [
    THEMED_START, milestone("remaining_8", "remaining_4"),
  ]);
  // Replay after undo reaches the same two thresholds.
  assert.deepEqual(board.acceptShot({ ...SHOT, now: 10_000, remaining: 4 }), []);
  const finish = { ...SHOT, now: 22_900, remaining: 0, finish: { shots: 9, targetsHit: 13, score: 24 } };
  assert.deepEqual(board.acceptShot(finish), [milestone("attempts_3", "remaining_1"), { ...COMPLETE, scoreBucket: 4 }]);
  assert.deepEqual(board.recordReset("normal", 0, true), { type: "reset", mode: "normal", status: "won" });
  assert.deepEqual(board.recordReset("normal", 4, true), {
    type: "reset", mode: "normal", status: "in_progress", attempts: 3, remaining: 4,
  });
  assert.deepEqual(board.acceptShot(finish), []);
  assert.deepEqual(createBoardAnalytics().acceptShot({ ...finish, finish: { shots: 1, targetsHit: 13, score: 8191 } }), [
    THEMED_START, milestone("remaining_8", "remaining_4", "remaining_1"),
    { ...COMPLETE, shots: 1, elapsedSeconds: 0, scoreBucket: 1638 },
  ]);
});

test("opt-out suppresses reset details, milestones, and completions through the end of the board", () => {
  const finish = { ...SHOT, now: 500, remaining: 0, finish: { shots: 2, targetsHit: 13, score: 190 } };
  const board = createBoardAnalytics();
  assert.equal(board.recordReset("normal", 13, false), undefined);
  assert.deepEqual(board.acceptShot({ ...SHOT, enabled: false }), []);
  assert.deepEqual(board.acceptShot(finish), []);
  assert.equal(board.recordReset("normal", 0, true), undefined);

  const started = createBoardAnalytics();
  assert.deepEqual(started.acceptShot(SHOT), [THEMED_START]);
  started.disable();
  assert.deepEqual(started.acceptShot(finish), []);
  assert.equal(started.recordReset("normal", 0, true), undefined);
  assert.deepEqual(createBoardAnalytics().acceptShot(SHOT), [THEMED_START]);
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

test("blocked browser storage leaves reporting off and lets gameplay read and write scores", async (context) => {
  const window = {
    get localStorage() {
      throw new DOMException("Storage is disabled", "SecurityError");
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  context.after(() => Reflect.deleteProperty(globalThis, "window"));

  assert.equal(loadUsageStatsPreference(), false);
  assert.equal(subscribeToUsageStatsPreference(() => assert.fail("Unexpected preference change")), undefined);
  assert.deepEqual(localScoreStore.loadBestScores(), {});
  await localScoreStore.saveBestScore({ score: 40, modeId: "normal" });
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
  db.exec(dropoffMigration);
  assert.deepEqual(db.prepare(`SELECT country, us_state, starts, completions, visits, resets_won, attempts_3
    FROM daily_game_counts ORDER BY country`).all().map(Object.values), [
    ["CA", "", 2, 1, 0, 0, 0],
    ["US", "", 3, 2, 0, 0, 0],
  ]);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM daily_theme_counts").get().total, 0);
  db.close();
});

test("tally reset states and milestones by mode, and group theme activity separately", async () => {
  const { env, rows, db } = fixture();
  const events = [
    VISIT, VISIT, THEMED_START, { ...THEMED_START, theme: "festive" }, COMPLETE,
    { type: "reset", mode: "normal", status: "untouched" },
    { type: "reset", mode: "normal", status: "in_progress", attempts: 3, remaining: 4 },
    { type: "reset", mode: "normal", status: "in_progress", attempts: 9, remaining: 13 },
    { type: "reset", mode: "normal", status: "won" },
    milestone("attempts_3", "remaining_8", "remaining_4"),
    { type: "mode_change", mode: "expert" },
    { ...milestone("attempts_3", "remaining_8"), mode: "expert" },
    { type: "theme_switch", mode: "normal", theme: "festive" },
    { type: "theme_switch", mode: "expert", theme: "villain" },
  ];
  for (const event of events) {
    assert.equal((await worker.fetch(request(JSON.stringify(event), "US", "TX"), env)).status, 204);
  }
  assert.deepEqual(rows(`mode, starts, completions, visits, mode_changes, resets_untouched, resets_in_progress,
    resets_won, reset_attempts, reset_remaining, attempts_3, remaining_8, remaining_4`).map(Object.values), [
    ["expert", 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0],
    ["normal", 2, 1, 2, 0, 1, 2, 1, 12, 17, 1, 1, 1],
  ]);
  assert.deepEqual(db.prepare(`SELECT country, us_state, mode, theme, starts, switches
    FROM daily_theme_counts ORDER BY mode, theme`).all().map(Object.values), [
    ["US", "TX", "expert", "villain", 0, 1],
    ["US", "TX", "normal", "festive", 1, 1],
    ["US", "TX", "normal", "hero", 1, 0],
  ]);
  db.close();
});

test("preserve existing counters when adding equation families and atomically sum family batches", async () => {
  const migrationDb = new DatabaseSync(":memory:");
  migrationDb.exec(initialSchema);
  migrationDb.exec(stateMigration);
  migrationDb.exec(dropoffMigration);
  migrationDb.exec(`INSERT INTO daily_game_counts (day, country, us_state, mode, starts, resets_in_progress)
    VALUES ('2026-12-29', 'US', 'CA', 'normal', 9, 4)`);
  migrationDb.exec(familyMigration);
  assert.deepEqual(Object.values(migrationDb.prepare(`SELECT us_state, starts, resets_in_progress, family_line, trig_attempts
    FROM daily_game_counts`).get()), ["CA", 9, 4, 0, 0]);
  migrationDb.close();

  const { env, rows, db } = fixture();
  const event = { type: "equation_families", mode: "expert", counts: { line: 2, implicit: 1 }, trig: 1 };
  const responses = await Promise.all([
    event, event, { ...event, mode: "normal", counts: { quadratic: 3 }, trig: 2 },
  ].map((batch) => worker.fetch(request(JSON.stringify(batch), "US", "CA"), env)));
  assert.ok(responses.every((response) => response.status === 204));
  assert.deepEqual(rows("us_state, mode, family_line, family_quadratic, family_implicit, trig_attempts").map(Object.values), [
    ["CA", "expert", 4, 0, 2, 2],
    ["CA", "normal", 0, 3, 0, 2],
  ]);
  db.close();
});

test("reject invalid family counts, trig totals, and fields outside the summary", async () => {
  const { env, rows, db } = fixture();
  const batch = { type: "equation_families", mode: "expert", counts: { other: 1 }, trig: 1 };
  const invalid = [
    { ...batch, counts: {} }, { ...batch, counts: [] }, { ...batch, counts: { equation: 1 } },
    { ...batch, counts: { line: 0 } }, { ...batch, counts: { line: 1.5 } },
    { ...batch, counts: { line: 15, quadratic: 6 } }, { ...batch, trig: 2 },
    { ...batch, trig: "1" }, { ...batch, mode: "normal", trig: 2 }, { ...batch, shots: [1] },
  ];
  for (const event of invalid) {
    assert.equal((await worker.fetch(request(JSON.stringify(event), "US"), env)).status, 400);
  }
  assert.deepEqual(rows(), []);
  db.close();
});

test("reject invalid input, enforce origin and disable writes when collection is paused", async () => {
  const { env, rows } = fixture();
  const invalid = [
    { ...START, type: "pageview" }, { ...START, mode: "__proto__" }, { ...START, equation: "y=x" },
    { ...COMPLETE, shots: 0 }, { ...COMPLETE, shots: 10_001 }, { ...COMPLETE, shots: 1.5 },
    { ...COMPLETE, targetsHit: 12 }, { ...COMPLETE, elapsedSeconds: -1 },
    { ...COMPLETE, elapsedSeconds: 604_801 },
    { ...VISIT, identifier: "test" },
    { ...START, theme: "unknown" },
    { type: "theme_switch", mode: "normal", theme: "hero", previous: "villain" },
    { type: "reset", mode: "normal", status: "unknown" },
    { type: "reset", mode: "normal", status: "untouched", attempts: 0 },
    ...[[0, 13], [10_001, 13], [1, 0], [1, 14]].map(([attempts, remaining]) =>
      ({ type: "reset", mode: "normal", status: "in_progress", attempts, remaining })),
    milestone(), milestone("remaining_8", "remaining_8"), milestone("attempts_3", "attempts_6"),
    milestone("equation"),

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
    ...env, ANALYTICS_DB: { ...env.ANALYTICS_DB, prepare() { throw Error("Quota"); } },
  })).status, 503);
  assert.deepEqual(rows(), []);
});

test("load both legacy record keys and preserve the highest score in each mode", async (context) => {
  const entries = new Map([
    ["plot-hero-best-score", JSON.stringify({ modeId: "normal", score: 85 })],
    ["green-globs-best-score", JSON.stringify({ modeId: "expert", score: 30 })],
  ]);
  const storage = { getItem: (key: string) => entries.get(key), setItem: entries.set.bind(entries) };
  const window = Object.assign(new EventTarget(), { localStorage: storage });
  Object.defineProperty(globalThis, "window", { configurable: true, value: window });
  context.after(() => Reflect.deleteProperty(globalThis, "window"));

  assert.deepEqual(localScoreStore.loadBestScores(), { normal: 85, expert: 30 });
  await localScoreStore.saveBestScore({ modeId: "expert", score: 45 });
  await localScoreStore.saveBestScore({ modeId: "expert", score: 39 });
  assert.deepEqual(localScoreStore.loadBestScores(), { normal: 85, expert: 45 });

  entries.set("plot-hero-best-score", "corrupt");
  assert.deepEqual(localScoreStore.loadBestScores(), { expert: 45 });
  const changes: unknown[] = [];
  const unsubscribe = localScoreStore.subscribe((scores) => changes.push(scores));
  await localScoreStore.saveBestScore({ modeId: "normal", score: 58 });
  window.dispatchEvent(Object.assign(new Event("storage"), { storageArea: storage, key: "plot-hero-best-score:normal" }));
  unsubscribe?.();
  assert.deepEqual(changes, [{ expert: 45, normal: 58 }]);
});

test("public counter returns only worldwide starts with cacheable success responses", async (context) => {
  const { env, db } = fixture((db) => {
    db.exec(`INSERT INTO daily_game_counts (day, country, us_state, mode, starts, completions)
      VALUES ('2026-12-01', 'US', 'CA', 'normal', 12, 4),
             ('2026-12-02', 'GB', '', 'expert', 31, 3)`);
  });
  context.after(() => db.close());
  const url = new URL("/stats", ENDPOINT);
  const first = await worker.fetch(new Request(url), { ...env, COLLECTION_ENABLED: "false" });
  assert.equal(first.headers.get("Cache-Control"), "public, max-age=300");
  assert.equal(first.headers.get("Access-Control-Allow-Origin"), "*");
  assert.deepEqual(await first.json(), { gamesPlayed: 43 });

  await worker.fetch(request(JSON.stringify(START), "US", "CA"), env);
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), { gamesPlayed: 44 });
  const failure = await worker.fetch(new Request(url), {
    ...env, ANALYTICS_DB: { ...env.ANALYTICS_DB, prepare() { throw Error("Quota"); } },
  });
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get("Cache-Control"), "no-store");
  assert.equal((await worker.fetch(new Request(url, { method: "POST" }), env)).status, 405);
  assert.equal((await worker.fetch(new Request(new URL("?mode=normal", url)), env)).status, 404);
});

test("keep the worldwide total in sync with updates and deletes of existing counts", async (context) => {
  const { env, db } = fixture();
  context.after(() => db.close());
  const url = new URL("/stats", ENDPOINT);
  for (const event of [START, START, COMPLETE, { ...START, mode: "expert" }]) {
    assert.equal((await worker.fetch(request(JSON.stringify(event), "US", "CA"), env)).status, 204);
  }
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), { gamesPlayed: 3 });

  db.exec("UPDATE daily_game_counts SET starts = 10 WHERE mode = 'normal'");
  db.exec("DELETE FROM daily_game_counts WHERE mode = 'expert'");
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), { gamesPlayed: 10 });
});

test("aggregate score buckets by mode across locations and keep legacy completions compatible", async (context) => {
  const { env, db, rows } = fixture();
  context.after(() => db.close());
  const url = new URL("/score-histograms", ENDPOINT);
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), { histograms: [] });

  const newWin = { ...COMPLETE, scoreBucket: 4 };
  const events = [
    ...Array.from({ length: 12 }, () => newWin),
    ...Array.from({ length: 8 }, () => ({ ...newWin, scoreBucket: 3 })),
    { ...newWin, mode: "expert" }, COMPLETE,
  ];
  const responses = await Promise.all(events.map((event, index) =>
    worker.fetch(request(JSON.stringify(event), index % 2 ? "US" : "GB", "CA"), env)));
  assert.ok(responses.every(({ status }) => status === 204));
  assert.equal(rows().reduce((sum, row) => sum + Number(row.completions), 0), 22);
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), {
    histograms: [
      { mode: "normal", bucket: 3, count: 8 },
      { mode: "normal", bucket: 4, count: 12 },
    ],
  });
  assert.deepEqual(db.prepare("SELECT count FROM score_histograms WHERE mode = 'expert'").get()?.count, 1);

  for (const scoreBucket of [null, -1, 1, 4.1, "4", 1639]) {
    assert.equal((await worker.fetch(request(JSON.stringify({ ...newWin, scoreBucket })), env)).status, 400);
  }
  assert.equal((await worker.fetch(request(JSON.stringify({ ...newWin, score: 24 })), env)).status, 400);

  db.exec(`CREATE TRIGGER reject_score_update BEFORE UPDATE ON score_histograms
    BEGIN SELECT RAISE(ABORT, 'test failure'); END`);
  assert.equal((await worker.fetch(request(JSON.stringify(newWin)), env)).status, 503);
  assert.equal(rows().reduce((sum, row) => sum + Number(row.completions), 0), 22);
});

test("estimate percentile from lower buckets and half the matching bucket after twenty wins", () => {
  const histogram = [{ bucket: 3, count: 8 }, { bucket: 4, count: 12 }];
  assert.equal(estimateScorePercentile(24, histogram.slice(1)), undefined);
  assert.equal(estimateScorePercentile(14, histogram), 0);
  assert.equal(estimateScorePercentile(15, histogram), 20);
  assert.equal(estimateScorePercentile(24, histogram), 70);
  assert.equal(estimateScorePercentile(25, histogram), 100);
});

test("publish daily winning score buckets only after enough wins for that puzzle", async () => {
  const { env, db } = fixture();
  const origin = new URL(ENDPOINT).origin;
  const read = (day: string) => worker.fetch(new Request(`${origin}/daily-score-histogram/${day}`), env);
  const dailyWin = { type: "daily_win", mode: "normal", day: "2026-01-01", scoreBucket: 5 };
  const post = (event: object) => worker.fetch(request(JSON.stringify(event), "US", "CA"), env);

  for (const invalid of [
    { ...dailyWin, day: "2026-02-30" },
    { ...dailyWin, day: "9999-12-31" },
    { ...dailyWin, mode: "expert" },
    { ...dailyWin, scoreBucket: 0 },
    { ...dailyWin, equation: "y=3" },
  ]) {
    assert.equal((await post(invalid)).status, 400);
  }

  assert.equal((await read("2026-02-30")).status, 404);
  for (let index = 0; index < 19; index++) {
    assert.equal((await post(dailyWin)).status, 204);
  }
  assert.equal((await post({ ...dailyWin, day: "2026-01-02" })).status, 204);
  assert.deepEqual(await (await read(dailyWin.day)).json(), { histogram: [] });

  assert.equal((await post({ ...dailyWin, scoreBucket: 6 })).status, 204);
  assert.deepEqual(await (await read(dailyWin.day)).json(), {
    histogram: [{ bucket: 5, count: 19 }, { bucket: 6, count: 1 }],
  });
  assert.deepEqual(await (await read("2026-01-02")).json(), { histogram: [] });
  assert.deepEqual(db.prepare("SELECT * FROM score_histograms").all(), []);
  assert.deepEqual(db.prepare("SELECT * FROM daily_game_counts").all(), []);
});

test("aggregate daily starts, finishes and result copies independently of free play", async () => {
  const { env, db } = fixture();
  const day = "2026-01-03";
  const dailyEvent = { day, mode: "normal" };
  const post = (event: object) => worker.fetch(request(JSON.stringify(event), "US", "CA"), env);

  for (const type of ["daily_start", "daily_out_of_shots", "daily_result_copy"]) {
    assert.equal((await post({ ...dailyEvent, type, scoreBucket: 5 })).status, 400);
    assert.equal((await post({ ...dailyEvent, type, day: "2026-02-30" })).status, 400);
    assert.equal((await post({ ...dailyEvent, type, mode: "expert" })).status, 400);
    assert.equal((await post({ ...dailyEvent, type })).status, 204);
  }
  const results = await Promise.all([
    post({ ...dailyEvent, type: "daily_start" }),
    post({ ...dailyEvent, type: "daily_start" }),
    post({ ...dailyEvent, type: "daily_win", scoreBucket: 5 }),
    post({ ...dailyEvent, type: "daily_start", day: "2026-01-04" }),
  ]);
  assert.deepEqual(results.map((result) => result.status), [204, 204, 204, 204]);

  const counts = db.prepare("SELECT * FROM daily_challenge_counts ORDER BY puzzle").all()
    .map((row) => ({ ...row }));
  assert.deepEqual(counts, [
    { puzzle: day, starts: 3, wins: 1, out_of_shots: 1, result_copies: 1 },
    { puzzle: "2026-01-04", starts: 1, wins: 0, out_of_shots: 0, result_copies: 0 },
  ]);
  assert.deepEqual(
    db.prepare("SELECT * FROM daily_score_histograms").all().map((row) => ({ ...row })),
    [{ puzzle: day, bucket: 5, count: 1 }],
  );
  assert.deepEqual(db.prepare("SELECT * FROM daily_game_counts").all(), []);
  assert.equal((await worker.fetch(
    new Request(new URL("/daily-challenge-counts", ENDPOINT)), env,
  )).status, 404);
});

test("accept Expert Daily events once the first Expert date begins in UTC+14", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-30T09:59:59Z") });
  const { env, db } = fixture();
  const day = "2026-12-31";
  const post = (event: object) => worker.fetch(request(JSON.stringify(event)), env);
  const events = [
    { type: "daily_start" },
    { type: "daily_win", scoreBucket: 5 },
    { type: "daily_out_of_shots" },
    { type: "daily_result_copy" },
  ];

  const histogram = () => worker.fetch(new Request(new URL(`/daily-score-histogram/${day}`, ENDPOINT)), env);
  assert.equal((await post({ type: "daily_start", mode: "expert", day })).status, 400);
  assert.equal((await histogram()).status, 404);
  context.mock.timers.setTime(Date.parse("2026-12-30T10:00:00Z"));
  assert.equal((await histogram()).status, 200);

  for (const event of events) {
    assert.equal((await post({ ...event, mode: "normal", day })).status, 400);
    assert.equal((await post({ ...event, mode: "expert", day: "2026-12-30" })).status, 400);
    assert.equal((await post({ ...event, mode: "expert", day })).status, 204);
  }
  assert.deepEqual({ ...db.prepare("SELECT * FROM daily_challenge_counts").get() }, {
    puzzle: day, starts: 1, wins: 1, out_of_shots: 1, result_copies: 1,
  });
  assert.deepEqual({ ...db.prepare("SELECT * FROM daily_score_histograms").get() }, {
    puzzle: day, bucket: 5, count: 1,
  });
});

test("publish Daily totals for local yesterday dates after enough reported starts", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: new Date("2026-09-01T01:00:00Z") });
  const { env, db } = fixture();
  const today = utcDay();
  const yesterday = previousDay(today);
  const earlier = previousDay(yesterday);
  const insert = db.prepare("INSERT INTO daily_challenge_counts VALUES (?, ?, ?, ?, ?)");
  insert.run(today, 50, 1, 0, 0);
  insert.run(yesterday, 19, 5, 4, 3);
  insert.run(earlier, 50, 2, 0, 0);
  const read = (day: string, options?: RequestInit) => worker.fetch(
    new Request(new URL(`/daily-summary/${day}`, ENDPOINT), options), env,
  );

  assert.deepEqual(await (await read(yesterday)).json(), {});
  db.prepare("UPDATE daily_challenge_counts SET starts = 20 WHERE puzzle = ?").run(yesterday);
  const response = await read(yesterday);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { starts: 20, wins: 5 });
  assert.equal((await read(yesterday, { method: "POST" })).status, 405);
  assert.equal((await read(today)).status, 404);
  assert.deepEqual(await (await read(earlier)).json(), { starts: 50, wins: 2 });
  assert.equal((await read(previousDay(earlier))).status, 404);
  assert.equal((await read(`${yesterday}?anything=1`)).status, 404);

  context.mock.timers.setTime(Date.parse("2026-09-01T10:00:00Z"));
  assert.deepEqual(await (await read(today)).json(), { starts: 50, wins: 1 });
  context.mock.timers.setTime(Date.parse("2026-09-01T12:00:00Z"));
  assert.equal((await read(earlier)).status, 404);
});
