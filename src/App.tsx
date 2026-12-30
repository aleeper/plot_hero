import { Modal } from "./components/Modal";
import { SelectField } from "./components/SelectField";
import { Stats } from "./components/Stats";
import { themes, loadTheme, saveTheme } from "./themes";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BoardCanvas } from "./components/BoardCanvas";
import { BoardLinks } from "./components/BoardLinks";
import { LessonPanel, readLesson, type LessonId } from "./components/LessonPanel";
import { CopyDailyResult } from "./components/CopyDailyResult";
import {
  createBoardAnalytics,
  createPageVisit,
  loadUsageStatsPreference,
  resolveAnalyticsEndpoint,
  saveUsageStatsPreference,
  sendAnalyticsEvent,
  subscribeToUsageStatsPreference,
} from "./game/analytics";
import { clearBoardLink, createBoardLink, createPracticeLink, readBoardLink, type BoardDetails } from "./game/board-link";
import { nextSeed } from "./game/board";
import { MODE_CONFIGS } from "./game/config";
import { DAILY_SHOT_LIMIT, formatDailyDay, localDay } from "./game/daily-challenge";
import {
  createDailyLink, dailyResultText, dailyRunKey, dailyShotTiles, readActiveDaily, readDailyShots,
  recordFirstDailyCopy, restoreDailyGame, saveDailyShots, withDailyRunLock,
} from "./game/daily-run";
import {
  applyShot,
  changeMode,
  clearStoredGraphs,
  createGameState,
  remainingTargetCount,
  restartGame,
  undoLastShot,
} from "./game/engine";
import { loadDailyHistogram, loadScoreHistograms, type ScoreHistograms } from "./game/public-stats";
import { estimateScorePercentile, scoreBucket, scoreForHitCount } from "./game/score";
import { loadPracticeMode, localScoreStore, savePracticeMode } from "./game/storage";
import type { Blob, DestroyedMarker, GameState, PlotSegment, ShotHitEvent, StoredGraph } from "./game/types";

interface ActiveAnimation {
  durationMs: number;
  settleMs: number;
  segments: PlotSegment[];
  stopDistance: number;
  sourceScore: number;
  sourceBestScore: number | undefined;
  sourceBlobs: Blob[];
  sourceStoredGraphs: StoredGraph[];
  sourceMarkers: DestroyedMarker[];
  hitEvents: ShotHitEvent[];
  message: string;
}

const EQUATION_EXAMPLES = [
  "y = x^2 - 4",
  "x = 3",
  "x^2 + y^2 = 25",
];
const TRIG_EQUATION_EXAMPLES = [...EQUATION_EXAMPLES, "y = 3 * sin(x)"];

interface DiagnosticsSnapshot {
  fps: number;
}

const ANALYTICS_ENDPOINT = resolveAnalyticsEndpoint(
  import.meta.env.DEV ? import.meta.env.VITE_LOCAL_ANALYTICS_URL : import.meta.env.VITE_ANALYTICS_URL,
  window.location.origin,
  import.meta.env.DEV,
);

const recordPageVisit = createPageVisit();
const EQUATION_FAMILY_FLUSH_MS = 30_000;

function replaceGameUrl(pageUrl: string | URL, lesson: LessonId | undefined) {
  const url = new URL(pageUrl);
  if (lesson) url.searchParams.set("lesson", lesson);
  else url.searchParams.delete("lesson");
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
}

export default function App() {
  const [today, setToday] = useState(() => localDay());
  const [dailyDay, setDailyDay] = useState(() => readActiveDaily(window.location.search, today));
  const activeDailyDay = useRef(dailyDay);
  const [dailyGame, setDailyGame] = useState(() => dailyDay ? restoreDailyGame(dailyDay) : undefined);
  const [dailyPercentile, setDailyPercentile] = useState<number>();
  const practiceLink = useRef<string>();
  const [practiceGame, setPracticeGame] = useState(() => {
    const board = readBoardLink(window.location.search);
    return createGameState(board?.modeId ?? loadPracticeMode(), board?.seed);
  });
  const [practiceUndos, setPracticeUndos] = useState(0);
  const game = dailyGame ?? practiceGame;
  const setGame = dailyGame ? setDailyGame : setPracticeGame;
  const [equationInput, setEquationInput] = useState("");
  const [equationRecallHistory, setEquationRecallHistory] = useState<string[]>(() =>
    dailyDay ? [...readDailyShots(dailyDay)].reverse() : [],
  );
  const practiceRecallHistory = useRef<string[]>([]);
  const [equationHistoryIndex, setEquationHistoryIndex] = useState<number | null>(null);
  const [equationDraft, setEquationDraft] = useState("");
  const [error, setError] = useState("");
  const [activeAnimation, setActiveAnimation] = useState<ActiveAnimation | null>(null);
  const [progressDistance, setProgressDistance] = useState<number | null>(null);
  const [bestScores, setBestScores] = useState(localScoreStore.loadBestScores);
  const [showStats, setShowStats] = useState(false);
  const [histograms, setHistograms] = useState<ScoreHistograms>();
  const [theme, setTheme] = useState(loadTheme);
  const [lesson, setLesson] = useState(() => readLesson(window.location.search));
  const [showLessons, setShowLessons] = useState(Boolean(lesson));
  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showEquationHelp, setShowEquationHelp] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot>({ fps: 0 });
  const equationInputRef = useRef<HTMLInputElement | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const boardAnalytics = useRef(createBoardAnalytics());
  const [usageStatsEnabled, setUsageStatsEnabled] = useState(loadUsageStatsPreference);

  const reportingEnabled = Boolean(ANALYTICS_ENDPOINT && usageStatsEnabled);

  function applyUsageStatsPreference(enabled: boolean) {
    setUsageStatsEnabled(enabled);
    if (!enabled) {
      boardAnalytics.current.disable();
    }
  }

  const flushEquationFamilies = useCallback(() => {
    const batch = boardAnalytics.current.drainEquationFamilies();
    if (batch) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, batch);
    }
  }, []);

  useEffect(() => subscribeToUsageStatsPreference(applyUsageStatsPreference), []);
  useEffect(() => localScoreStore.subscribe((storedScores) => {
    setBestScores((current) => {
      const merged = { ...current };
      for (const [id, score] of Object.entries(storedScores)) {
        if (score !== undefined) merged[id] = Math.max(current[id] ?? 0, score);
      }
      return merged;
    });
  }), []);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const shell = shellRef.current;
    if (!viewport || !shell) return;

    function fitViewport() {
      if (!shell || !viewport) return;
      if (viewport.scale === 1) {
        shell.style.setProperty("--game-viewport-height", `${viewport.height}px`);
        shell.style.setProperty("--game-viewport-top", `${viewport.offsetTop}px`);
      } else {
        shell.style.removeProperty("--game-viewport-height");
        shell.style.removeProperty("--game-viewport-top");
      }
    }

    fitViewport();
    viewport.addEventListener("resize", fitViewport);
    viewport.addEventListener("scroll", fitViewport);
    return () => {
      viewport.removeEventListener("resize", fitViewport);
      viewport.removeEventListener("scroll", fitViewport);
    };
  }, []);
  useEffect(() => {
    if (!reportingEnabled) return;
    const timer = window.setInterval(flushEquationFamilies, EQUATION_FAMILY_FLUSH_MS);
    window.addEventListener("pagehide", flushEquationFamilies);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", flushEquationFamilies);
    };
  }, [reportingEnabled, flushEquationFamilies]);
  useEffect(() => {
    const visit = recordPageVisit(game.modeId, reportingEnabled);
    if (visit) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, visit);
    }
  }, [game.modeId, reportingEnabled]);

  const mode = MODE_CONFIGS[game.modeId];
  const equationExamples = mode.math.allowTrig ? TRIG_EQUATION_EXAMPLES : EQUATION_EXAMPLES;
  const latestEquation = game.turns[game.turns.length - 1]?.equation ?? EQUATION_EXAMPLES[0];
  const remainingTargets = remainingTargetCount(game);
  const gameWon = remainingTargets === 0;
  const dailyOutOfShots = Boolean(dailyDay && game.shotCount >= DAILY_SHOT_LIMIT);
  const gameOver = gameWon || dailyOutOfShots;
  const showWin = gameWon && !activeAnimation;
  const showDailyResult = Boolean(dailyDay && gameOver && !activeAnimation);
  const showPracticeWin = showWin && !dailyDay;
  useEffect(() => {
    if (!showStats && !showPracticeWin) return;
    const controller = new AbortController();
    void loadScoreHistograms(ANALYTICS_ENDPOINT, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setHistograms(data);
    });
    return () => controller.abort();
  }, [showStats, showPracticeWin]);

  useEffect(() => {
    function refreshToday() {
      setToday(localDay());
    }
    const timer = window.setInterval(refreshToday, 15_000);
    window.addEventListener("focus", refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshToday);
    };
  }, []);

  useEffect(() => {
    const day = dailyDay;
    if (!day) return;
    const syncRun = (event: StorageEvent) => {
      if (event.key !== dailyRunKey(day) || !event.newValue) return;
      setDailyGame(restoreDailyGame(day));
      setEquationRecallHistory([...readDailyShots(day)].reverse());
      resetEquationHistoryNavigation();
      setActiveAnimation(null);
    };
    window.addEventListener("storage", syncRun);
    return () => window.removeEventListener("storage", syncRun);
  }, [dailyDay]);

  useEffect(() => {
    setDailyPercentile(undefined);
    if (!dailyDay || !showWin) return;
    const controller = new AbortController();
    void loadDailyHistogram(ANALYTICS_ENDPOINT, dailyDay, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setDailyPercentile(estimateScorePercentile(game.score, data));
    });
    return () => controller.abort();
  }, [dailyDay, showWin, game.score]);

  function percentileFor(score: number, modeId: string) {
    const histogram = histograms?.[modeId];
    return histogram ? estimateScorePercentile(score, histogram) : undefined;
  }

  const winPercentile = showPracticeWin ? percentileFor(game.score, game.modeId) : undefined;

  useEffect(() => {
    if (!activeAnimation) {
      setProgressDistance(null);
      if (!gameOver) {
        focusEquationInputAtEnd();
      }
      return;
    }

    let frame = 0;
    let timeoutId = 0;
    let startedAt = 0;

    const tick = (timestamp: number) => {
      if (startedAt === 0) {
        startedAt = timestamp;
      }

      const elapsed = timestamp - startedAt;
      const ratio = Math.max(0, Math.min(1, elapsed / activeAnimation.durationMs));
      setProgressDistance(activeAnimation.stopDistance * ratio);

      if (ratio < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        setProgressDistance(activeAnimation.stopDistance);
        timeoutId = window.setTimeout(() => {
          setActiveAnimation(null);
          setProgressDistance(null);
        }, activeAnimation.settleMs);
      }
    };

    frame = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeoutId);
    };
  }, [activeAnimation]);

  useEffect(() => {
    if (!showDiagnostics) {
      setDiagnostics({ fps: 0 });
      return;
    }

    let frame = 0;
    let lastSample = 0;
    let lastReport = 0;
    let framesSinceReport = 0;

    const tick = (timestamp: number) => {
      if (lastSample !== 0) {
        framesSinceReport += 1;
      }

      if (lastReport === 0) {
        lastReport = timestamp;
      }

      if (timestamp - lastReport >= 250 && framesSinceReport > 0) {
        const elapsed = timestamp - lastReport;
        setDiagnostics({
          fps: (framesSinceReport * 1000) / elapsed,
        });
        lastReport = timestamp;
        framesSinceReport = 0;
      }

      lastSample = timestamp;
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [showDiagnostics]);

  const flashedDistance =
    activeAnimation && progressDistance !== null
      ? (activeAnimation.stopDistance * mode.presentation.explosionFlashMs) /
        activeAnimation.durationMs
      : 0;
  const explodedIds = useMemo(
    () =>
      new Set(
        activeAnimation && progressDistance !== null
          ? activeAnimation.hitEvents
              .filter((event) => event.atDistance <= progressDistance)
              .map((event) => event.blobId)
          : [],
      ),
    [activeAnimation, progressDistance],
  );
  const activeExplosionIds = useMemo(
    () =>
      activeAnimation && progressDistance !== null
        ? activeAnimation.hitEvents
            .filter(
              (event) =>
                event.atDistance <= progressDistance &&
                event.atDistance >= progressDistance - flashedDistance,
            )
            .map((event) => `${event.blobId}-turn-${game.shotCount}`)
        : [],
    [activeAnimation, flashedDistance, game.shotCount, progressDistance],
  );
  const liveShotScore = scoreForHitCount(explodedIds.size);
  const displayScore = activeAnimation ? activeAnimation.sourceScore + liveShotScore : game.score;
  const displayBlobs = activeAnimation
    ? activeAnimation.sourceBlobs.filter((blob) => !explodedIds.has(blob.id))
    : game.blobs;
  const displayStoredGraphs = activeAnimation ? activeAnimation.sourceStoredGraphs : game.storedGraphs;
  const displayMarkers = activeAnimation
    ? [
        ...activeAnimation.sourceMarkers,
        ...activeAnimation.hitEvents
          .filter((event) => event.atDistance <= (progressDistance ?? 0))
          .map((event) => ({
            id: `${event.blobId}-turn-${game.shotCount}`,
            position: event.position,
            radius: event.radius,
            turnIndex: game.shotCount,
          })),
      ]
    : game.destroyedMarkers;
  const displaySegments = activeAnimation?.segments ?? [];

  function focusEquationInputAtEnd(allowTouchKeyboard = false) {
    if (!allowTouchKeyboard && window.matchMedia("(pointer: coarse)").matches) return;
    window.setTimeout(() => {
      const input = equationInputRef.current;
      if (!input || document.querySelector("dialog:modal")) {
        return;
      }

      input.focus({ preventScroll: true });
      const length = input.value.length;
      input.setSelectionRange(length, length);
    }, 0);
  }

  function resetEquationHistoryNavigation() {
    setEquationHistoryIndex(null);
    setEquationDraft("");
  }

  function handleEquationInputChange(nextValue: string) {
    setEquationInput(nextValue);
    resetEquationHistoryNavigation();
  }

  function handleEquationHistoryKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (equationRecallHistory.length === 0) {
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (equationHistoryIndex === null) {
        setEquationDraft(equationInput);
        setEquationHistoryIndex(0);
        setEquationInput(equationRecallHistory[0]);
        return;
      }

      const nextIndex = Math.min(equationHistoryIndex + 1, equationRecallHistory.length - 1);
      setEquationHistoryIndex(nextIndex);
      setEquationInput(equationRecallHistory[nextIndex]);
      return;
    }

    if (event.key === "ArrowDown" && equationHistoryIndex !== null) {
      event.preventDefault();
      if (equationHistoryIndex === 0) {
        setEquationHistoryIndex(null);
        setEquationInput(equationDraft);
        return;
      }

      const nextIndex = equationHistoryIndex - 1;
      setEquationHistoryIndex(nextIndex);
      setEquationInput(equationRecallHistory[nextIndex]);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeAnimation || gameOver) return;
    const equation = equationInput.trim();
    const day = dailyDay;
    if (day) {
      withDailyRunLock(day, () => {
        if (activeDailyDay.current === day) plotEquation(equation, day);
      });
    } else {
      plotEquation(equation, day);
    }
  }

  function plotEquation(submittedEquation: string, day: string | undefined) {
    try {
      const storedShots = day ? readDailyShots(day) : [];
      if (day && storedShots.length !== game.shotCount) {
        const restored = restoreDailyGame(day, storedShots);
        if (restored.shotCount !== game.shotCount) {
          setDailyGame(restored);
          return;
        }
      }
      const { nextState, plotted, outcome, classify } = applyShot(game, submittedEquation);
      if (day) {
        saveDailyShots(day, [...storedShots.slice(0, game.shotCount), submittedEquation]);
      }
      setGame(nextState);
      setEquationRecallHistory((current) => [submittedEquation, ...current]);
      setError("");
      setEquationInput("");
      resetEquationHistoryNavigation();
      setShowEquationHelp(false);
      setActiveAnimation({
        durationMs: mode.presentation.plotDurationMs,
        settleMs: mode.presentation.postShotPauseMs,
        segments: plotted.segments,
        stopDistance: plotted.stopDistance || plotted.totalLength,
        sourceScore: game.score,
        sourceBestScore: bestScores[game.modeId],
        sourceBlobs: game.blobs,
        sourceStoredGraphs: game.storedGraphs,
        sourceMarkers: game.destroyedMarkers,
        hitEvents: outcome.hitEvents,
        message: outcome.blockerId
          ? `Blocked by ${outcome.blockerId}. ${outcome.targetHits} hits for ${outcome.shotScore} points.`
          : `${outcome.targetHits} hits for ${outcome.shotScore} points.`,
      });
      const finish = outcome.targetHits === remainingTargets
        ? { shots: nextState.shotCount, targetsHit: mode.generation.targetCount, score: nextState.score }
        : undefined;
      if (day) {
        if (reportingEnabled && loadUsageStatsPreference()) {
          const puzzle = { mode: game.modeId, day };
          if (nextState.shotCount === 1) {
            void sendAnalyticsEvent(ANALYTICS_ENDPOINT, { ...puzzle, type: "daily_start" });
          }
          if (finish) {
            void sendAnalyticsEvent(ANALYTICS_ENDPOINT, {
              ...puzzle, type: "daily_win", scoreBucket: scoreBucket(finish.score),
            });
          } else if (nextState.shotCount === DAILY_SHOT_LIMIT) {
            void sendAnalyticsEvent(ANALYTICS_ENDPOINT, { ...puzzle, type: "daily_out_of_shots" });
          }
        }
        return;
      }
      if (finish) {
        const { modeId, score } = nextState;
        const best = Math.max(score, localScoreStore.loadBestScores()[modeId] ?? 0);
        setBestScores((current) => ({ ...current, [modeId]: Math.max(current[modeId] ?? 0, best) }));
        void localScoreStore.saveBestScore({ modeId, score });
      }
      for (const analyticsEvent of boardAnalytics.current.acceptShot({
        mode: game.modeId,
        theme: theme.id,
        now: performance.now(),
        enabled: reportingEnabled,
        remaining: remainingTargets - outcome.targetHits,
        finish,
        classify,
      })) {
        void sendAnalyticsEvent(ANALYTICS_ENDPOINT, analyticsEvent);
      }
    } catch (submissionError) {
      const message =
        submissionError instanceof Error ? submissionError.message : "Could not plot that equation.";
      setError(message);
    }
  }

  function handleDailyResultCopy(day: string) {
    if (!reportingEnabled) return;
    withDailyRunLock(day, () => {
      if (loadUsageStatsPreference() && recordFirstDailyCopy(day)) {
        void sendAnalyticsEvent(ANALYTICS_ENDPOINT, { type: "daily_result_copy", mode: game.modeId, day });
      }
    });
  }

  function openDaily(day: string | undefined) {
    if (activeAnimation) return;
    flushEquationFamilies();
    const pageUrl = window.location.href;
    const visibleLesson = showLessons ? lesson : undefined;
    if (day) {
      const homepage = new URL(pageUrl);
      homepage.search = "";
      homepage.hash = "";
      replaceGameUrl(homepage, visibleLesson);
    } else if (practiceLink.current) {
      replaceGameUrl(practiceLink.current, visibleLesson);
    } else {
      replaceGameUrl(createPracticeLink(pageUrl), visibleLesson);
    }
    activeDailyDay.current = day;
    setDailyDay(day);
    setDailyGame(day ? restoreDailyGame(day) : undefined);
    setEquationInput("");
    setEquationRecallHistory(day ? [...readDailyShots(day)].reverse() : practiceRecallHistory.current);
    setShowEquationHelp(false);
    resetEquationHistoryNavigation();
    setError("");
    focusEquationInputAtEnd();
  }

  function toggleLessons(open: boolean) {
    setShowLessons(open);
    replaceGameUrl(window.location.href, open ? lesson : undefined);
  }

  function handleEnterDaily() {
    if (!dailyDay) {
      practiceLink.current = window.location.href;
      practiceRecallHistory.current = equationRecallHistory;
    }
    const currentDay = localDay();
    setToday(currentDay);
    openDaily(currentDay);
  }

  function handleModeChange(nextModeId: string) {
    if (nextModeId === game.modeId) {
      return;
    }
    clearBoardLink();
    replacePracticeBoard(changeMode(nextModeId));
    savePracticeMode(nextModeId);
    if (reportingEnabled) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, { type: "mode_change", mode: nextModeId });
    }
  }

  function replacePracticeBoard(nextGame: GameState) {
    flushEquationFamilies();
    setPracticeGame(nextGame);
    setPracticeUndos(0);
    boardAnalytics.current = createBoardAnalytics();
    setActiveAnimation(null);
    setProgressDistance(null);
    setShowEquationHelp(false);
    resetEquationHistoryNavigation();
    setError("");
  }

  function handleOpenBoard({ modeId, seed }: BoardDetails) {
    const nextGame = createGameState(modeId, seed);
    const link = createBoardLink(window.location.href, modeId, seed);
    replaceGameUrl(link, showLessons ? lesson : undefined);
    replacePracticeBoard(nextGame);
    setEquationInput("");
    focusEquationInputAtEnd();
  }

  function handleUndo() {
    if (activeAnimation || dailyDay || !practiceGame.history.length) {
      return;
    }

    setPracticeGame((current) => undoLastShot(current));
    setPracticeUndos((count) => count + 1);
    resetEquationHistoryNavigation();
    setError("");
  }

  function handleRestart() {
    const reset = boardAnalytics.current.recordReset(game.modeId, remainingTargets, reportingEnabled);
    clearBoardLink();
    replacePracticeBoard(restartGame(game.modeId, nextSeed(game.seed)));
    if (reset) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, reset);
    }
  }

  function handleRemoveOldGraphs() {
    if (activeAnimation) {
      return;
    }

    setGame(clearStoredGraphs(game));
  }

  return (
    <div
      className={showLessons ? "app-shell app-shell--lessons" : "app-shell"}
      ref={shellRef}
      style={{
        "--sky": theme.sky, "--ink": theme.ink,
        "--accent": theme.accent, "--action": theme.action,
      } as React.CSSProperties}
    >
      <main className="app-root">
        <header className="top-bar">
          <div className="top-bar__row">
            <h1>Plot <span>Hero</span></h1>
            <nav className="top-bar__actions" aria-label="Game navigation">
              {dailyDay ? (
                <button type="button" onClick={() => openDaily(undefined)} disabled={Boolean(activeAnimation)}>
                  Practice
                </button>
              ) : (
                <button type="button" onClick={handleEnterDaily} disabled={Boolean(activeAnimation)}>
                  Daily Challenge
                </button>
              )}
              <button type="button" aria-expanded={showLessons} aria-controls="lesson-panel" onClick={() => toggleLessons(!showLessons)}>
                Lessons
              </button>
              <button type="button" aria-haspopup="dialog" onClick={() => setShowStats(true)}>Stats</button>
              <button
                className="icon-button"
                type="button"
                aria-label="Settings"
                aria-haspopup="dialog"
                title="Settings"
                onClick={() => setShowSettings(true)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 2h4l.6 2.6 2 .9 2.4-1.1 2 3.5-1.9 1.8.2 2.3 1.9 1.8-2 3.5-2.4-.9-2.1 1-.7 2.6h-4l-.7-2.6-2.1-1-2.4.9-2-3.5 1.9-1.8.2-2.3L3 7.9l2-3.5 2.4 1.1 2-.9L10 2Z" transform="translate(0 1)" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </nav>
          </div>
          <div className="game-status">
            <div className="game-context">
              {dailyDay ? (
                <h2>Daily Challenge · {mode.label}</h2>
              ) : (
                <div className="practice-mode">
                  <h2>Practice</h2>
                  <select
                    aria-label="Practice difficulty"
                    value={game.modeId}
                    onChange={(event) => handleModeChange(event.target.value)}
                    disabled={Boolean(activeAnimation)}
                  >
                    {Object.values(MODE_CONFIGS).map(({ id, label }) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                </div>
              )}
              {dailyDay ? (
                <div className="game-context__actions">
                  <time dateTime={dailyDay}>{formatDailyDay(dailyDay)}</time>
                  <small>Clear the board in {DAILY_SHOT_LIMIT} shots.</small>
                  {dailyDay !== today ? (
                    <button type="button" onClick={handleEnterDaily} disabled={Boolean(activeAnimation)}>Today’s challenge</button>
                  ) : null}
                </div>
              ) : (
                <div className="game-context__actions">
                  <button type="button" onClick={handleRestart}>New board</button>
                  <BoardLinks modeId={game.modeId} seed={game.seed} onOpen={handleOpenBoard} />
                </div>
              )}
            </div>
            <dl className="game-metrics">
              <div>
                <dt>Score</dt>
                <dd>{displayScore}</dd>
              </div>
              <div>
                <dt>Shots</dt>
                <dd>{dailyDay ? `${game.shotCount}/${DAILY_SHOT_LIMIT}` : game.shotCount}</dd>
              </div>
            </dl>
          </div>
        </header>

        <div className="board-stage">
          <div className="board-panel">
            <BoardCanvas
              theme={theme}
              bounds={game.bounds}
              blobs={displayBlobs}
              markers={displayMarkers}
              storedGraphs={displayStoredGraphs}
              activeSegments={displaySegments}
              activeProgressDistance={progressDistance}
              activeExplosionIds={activeExplosionIds}
            />
            {showDiagnostics ? (
              <div className="diagnostics">
                <small>Diagnostics</small>
                <strong>{diagnostics.fps.toFixed(0)} FPS</strong>
                {activeAnimation ? <small>{displaySegments.length} segments</small> : null}
              </div>
            ) : null}
          </div>
          {showPracticeWin || showDailyResult ? (
            <div className="win-overlay">
              <div className="win-overlay__panel">
                <strong>{gameWon ? "You Win!" : "Out of Shots"}</strong>
                {dailyDay ? (
                  <span>{mode.generation.targetCount - remainingTargets}/{mode.generation.targetCount} globs cleared · {game.score} points</span>
                ) : (
                  <>
                    <span>{game.score} points</span>
                    <small>{practiceUndos === 0 ? "Solved with no undos" : `${practiceUndos} ${practiceUndos === 1 ? "undo" : "undos"}`}</small>
                  </>
                )}
                {winPercentile !== undefined ? (
                  <small>Estimated global percentile · {winPercentile}% in {mode.label}</small>
                ) : null}
                {dailyDay && dailyPercentile !== undefined ? (
                  <small>Estimated score percentile for this puzzle · {dailyPercentile}%</small>
                ) : null}
                {dailyDay ? (
                  <>
                    <span role="img" aria-label={`Hits by shot: ${game.turns.map((turn) => turn.targetHits).join(", ")}`}>
                      {dailyShotTiles(game)}
                    </span>
                    <small>⬜ Miss · 🟨 1 hit · 🟩 2 hits · 🟪 3+ hits</small>
                    <CopyDailyResult
                      key={dailyDay}
                      result={dailyResultText(dailyDay, game, mode.generation.targetCount, createDailyLink(window.location.href, dailyDay))}
                      onCopy={() => handleDailyResultCopy(dailyDay)}
                    />
                  </>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        <section className="equation-panel" aria-label="Equation editor">
          <form onSubmit={handleSubmit}>
            {error ? <p className="equation-error" role="alert">{error}</p> : null}
            <div className="equation-row">
              <input
                id="equation-input"
                aria-label="Equation"
                ref={equationInputRef}
                value={equationInput}
                onChange={(event) => handleEquationInputChange(event.target.value)}
                onKeyDown={handleEquationHistoryKeyDown}
                placeholder={latestEquation}
                disabled={Boolean(activeAnimation) || gameOver}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="submit" disabled={Boolean(activeAnimation) || gameOver}>Plot</button>
              <div className="equation-actions">
                <button
                  className="icon-button equation-help"
                  type="button"
                  aria-label="Show sample equations"
                  title="Sample equations"
                  aria-haspopup="dialog"
                  onClick={() => setShowEquationHelp(true)}
                >
                  ?
                </button>
                {!dailyDay ? (
                  <span className="undo-control">
                    <button
                      className="icon-button"
                      type="button"
                      aria-label="Undo last shot"
                      aria-describedby="practice-undo-status"
                      title="Undo last shot"
                      onClick={handleUndo}
                      disabled={Boolean(activeAnimation) || game.history.length === 0}
                    >
                      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M8 4 4 8l4 4M4 8h9a6 6 0 0 1 0 12h-2" />
                      </svg>
                    </button>
                    <small className="undo-count" aria-hidden="true">{practiceUndos}</small>
                    <span id="practice-undo-status" className="visually-hidden" role="status">
                      {practiceUndos} {practiceUndos === 1 ? "undo" : "undos"}
                    </span>
                  </span>
                ) : null}
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Turn History"
                  title="Turn History"
                  aria-haspopup="dialog"
                  onClick={() => setShowHistory(true)}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" />
                  </svg>
                </button>
                <button
                  className="icon-button"
                  type="button"
                  aria-label="Remove old graphs"
                  title="Remove old graphs"
                  onClick={handleRemoveOldGraphs}
                  disabled={Boolean(activeAnimation) || game.storedGraphs.length === 0}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m20 3-7 7m-1-1 3 3-2 2-3-3zm-2 2c-3 1-3 4-6 6l3 3 2-2 2 1c2-2 2-4 2-5" />
                  </svg>
                </button>
              </div>
            </div>
          </form>
        </section>
      </main>
      <LessonPanel
        open={showLessons}
        lesson={lesson}
        practiceBoard={dailyDay ? undefined : practiceGame}
        onSelect={(nextLesson) => {
          setLesson(nextLesson);
          replaceGameUrl(window.location.href, nextLesson);
        }}
        onClose={() => toggleLessons(false)}
      />
      {showHistory ? (
        <Modal title="Turn History" onClose={() => setShowHistory(false)} sheet>
          {game.turns.length === 0 ? (
            <p className="records-note">No equations submitted yet.</p>
          ) : (
            <ol className="history-list" reversed>
              {game.turns.slice().reverse().map((turn, index) => (
                <li key={game.turns.length - index}>
                  <small>
                    Turn {game.turns.length - index} · Hits {index === 0 && activeAnimation ? explodedIds.size : turn.targetHits}
                    {" · "}Points {index === 0 && activeAnimation ? liveShotScore : turn.shotScore}
                  </small>
                  <strong>{turn.equation}</strong>
                </li>
              ))}
            </ol>
          )}
        </Modal>
      ) : null}
      {showEquationHelp ? (
        <Modal title="Sample Equations" onClose={() => setShowEquationHelp(false)}>
          <div style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}>
            {equationExamples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  handleEquationInputChange(example);
                  setShowEquationHelp(false);
                  focusEquationInputAtEnd(true);
                }}
                disabled={Boolean(activeAnimation)}
                style={{ justifyContent: "flex-start", textAlign: "left" }}
              >
                {example}
              </button>
            ))}
          </div>
        </Modal>
      ) : null}
      {showStats ? (
        <Stats
          endpoint={ANALYTICS_ENDPOINT}
          today={today}
          bestScores={activeAnimation && !dailyDay
            ? { ...bestScores, [game.modeId]: activeAnimation.sourceBestScore }
            : bestScores}
          percentileFor={percentileFor}
          onClose={() => setShowStats(false)}
        />
      ) : null}
      {showSettings ? (
        <Modal title="Settings" onClose={() => setShowSettings(false)}>
          <div style={{ display: "grid", gap: "0.85rem", marginTop: "0.85rem" }}>
            <SelectField
              label="Theme"
              value={theme.id}
              onChange={(event) => {
                const next = themes.find(item => item.id === event.target.value);
                if (next && next.id !== theme.id) {
                  setTheme(next);
                  saveTheme(next);
                  if (reportingEnabled) {
                    void sendAnalyticsEvent(ANALYTICS_ENDPOINT, {
                      type: "theme_switch", mode: game.modeId, theme: next.id,
                    });
                  }
                }
              }}>
              {themes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </SelectField>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
                borderRadius: 18,
                border: "1px solid var(--panel-border)",
                background: "var(--ink)",
                padding: "0.9rem",
              }}
            >
              <span>Show Diagnostics Panel</span>
              <input
                type="checkbox"
                checked={showDiagnostics}
                onChange={(event) => setShowDiagnostics(event.target.checked)}
              />
            </label>
            <label style={{ display: "flex", gap: "0.65rem", alignItems: "center" }}>
              <input
                type="checkbox"
                checked={Boolean(ANALYTICS_ENDPOINT) && usageStatsEnabled}
                disabled={!ANALYTICS_ENDPOINT}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  applyUsageStatsPreference(enabled);
                  saveUsageStatsPreference(enabled);
                }}
              />
              <span>
                Share anonymous gameplay statistics
                {!ANALYTICS_ENDPOINT ? (
                  <small style={{ display: "block", color: "var(--muted)" }}>
                    Reporting is unavailable here.
                  </small>
                ) : null}
              </span>
            </label>
            <a href={`${import.meta.env.BASE_URL}privacy.html`} style={{ color: "var(--accent-strong)" }}>
              Privacy notice
            </a>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
