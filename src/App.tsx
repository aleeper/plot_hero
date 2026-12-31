import { Button, IconButton } from "./components/Button";
import { GameMetrics } from "./components/GameMetrics";
import { Icon } from "./components/Icon";
import { ToggleField } from "./components/ToggleField";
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
  recordFirstDailyCopy, restoreDailyRun, saveDailyShots, withDailyRunLock,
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
import { hasSeenHowToPlay, loadPracticeMode, localScoreStore, markHowToPlaySeen, savePracticeMode } from "./game/storage";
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
  const [dailyRun, setDailyRun] = useState(() => dailyDay ? restoreDailyRun(dailyDay) : undefined);
  const [dailyPercentile, setDailyPercentile] = useState<number>();
  const practiceLink = useRef<string>();
  const [practiceGame, setPracticeGame] = useState(() => {
    const board = readBoardLink(window.location.search);
    return createGameState(board?.modeId ?? loadPracticeMode(), board?.seed);
  });
  const [practiceUndos, setPracticeUndos] = useState(0);
  const game = dailyRun?.game ?? practiceGame;
  const [equationInput, setEquationInput] = useState("");
  const [practiceRecallHistory, setPracticeRecallHistory] = useState<string[]>([]);
  const equationRecallHistory = dailyRun ? [...dailyRun.shots].reverse() : practiceRecallHistory;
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
  const [historyAnchor, setHistoryAnchor] = useState<HTMLButtonElement | null>(null);
  const [showHowToPlay, setShowHowToPlay] = useState(() => !hasSeenHowToPlay());
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot>({ fps: 0 });
  const equationInputRef = useRef<HTMLInputElement | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const boardAnalytics = useRef(createBoardAnalytics());
  const [usageStatsEnabled, setUsageStatsEnabled] = useState(loadUsageStatsPreference);

  const reportingEnabled = Boolean(ANALYTICS_ENDPOINT && usageStatsEnabled);

  function closeHowToPlay() {
    setShowHowToPlay(false);
    markHowToPlaySeen();
  }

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
  const equationExamples = mode.math.allowVariableTrig ? TRIG_EQUATION_EXAMPLES : EQUATION_EXAMPLES;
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
      setDailyRun(restoreDailyRun(day));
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
    const startedAt = performance.now();

    const tick = (timestamp: number) => {
      const elapsed = timestamp - startedAt;
      const ratio = Math.max(0, Math.min(1, elapsed / activeAnimation.durationMs));
      setProgressDistance(activeAnimation.stopDistance * ratio);

      if (ratio < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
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
      if (day && dailyRun) {
        const matchesCurrentRun = (shots: string[]) =>
          shots.length === dailyRun.shots.length && dailyRun.shots.every((shot, index) => shot === shots[index]);
        const storedShots = readDailyShots(day);
        if (!matchesCurrentRun(storedShots)) {
          const restored = restoreDailyRun(day, storedShots);
          if (!matchesCurrentRun(restored.shots)) {
            setDailyRun(restored);
            resetEquationHistoryNavigation();
            return;
          }
        }
      }
      const { nextState, plotted, outcome, classify } = applyShot(game, submittedEquation);
      if (day && dailyRun) {
        const shots = [...dailyRun.shots, submittedEquation];
        saveDailyShots(day, shots);
        setDailyRun({ game: nextState, shots });
      } else {
        setPracticeGame(nextState);
        setPracticeRecallHistory((current) => [submittedEquation, ...current]);
      }
      setError("");
      setEquationInput("");
      resetEquationHistoryNavigation();
      setShowHowToPlay(false);
      const { plotUnitsPerSecond, minPlotDurationMs, maxPlotDurationMs, postShotPauseMs } = mode.presentation;
      const durationMs = plotted.stopDistance > 0
        ? Math.max(minPlotDurationMs, Math.min(maxPlotDurationMs, (plotted.stopDistance * 1000) / plotUnitsPerSecond))
        : 1;
      setActiveAnimation({
        durationMs,
        settleMs: postShotPauseMs,
        segments: plotted.segments,
        stopDistance: plotted.stopDistance,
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
    setDailyRun(day ? restoreDailyRun(day) : undefined);
    setEquationInput("");
    setShowHowToPlay(false);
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
    setShowHowToPlay(false);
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

    if (dailyRun) {
      setDailyRun({ ...dailyRun, game: clearStoredGraphs(game) });
    } else {
      setPracticeGame(clearStoredGraphs(game));
    }
  }

  return (
    <div
      className={showLessons ? "app-shell app-shell--lessons" : "app-shell"}
      ref={shellRef}
      style={{
        "--sky": theme.sky, "--ink": theme.ink,
        "--accent": theme.accent,
      } as React.CSSProperties}
    >
      <main className="game-layout mx-auto grid h-full min-w-0 max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] gap-1.5 sm:gap-2.5">
        <header className="game-header grid min-w-0 gap-1.5 sm:gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-0.5 sm:gap-x-3">
            <h1 className="flex shrink-0 items-center gap-1.5 text-lg leading-none font-black tracking-tight text-[#f4f7ff] sm:gap-2.5 sm:text-3xl">
              <Icon name="mark" className="size-6 text-[#7de8c5] sm:size-8" />
              <span>Plot Hero</span>
            </h1>
            <nav className="flex flex-wrap items-center gap-0.5 max-[359px]:w-full max-[359px]:justify-between sm:gap-1 short-landscape:gap-0" aria-label="Game navigation">
              <Button
                className="max-sm:px-1.5 max-sm:text-xs short-landscape:px-1.5 short-landscape:text-xs"
                onClick={dailyDay ? () => openDaily(undefined) : handleEnterDaily}
                disabled={Boolean(activeAnimation)}
              >
                <Icon name={dailyDay ? "target" : "calendar"} className="hidden size-4 text-accent sm:block short-landscape:hidden" />
                {dailyDay ? "Practice" : "Daily Challenge"}
              </Button>
              <Button variant="ghost" className="max-sm:px-1.5 max-sm:text-xs short-landscape:px-1.5 short-landscape:text-xs" aria-expanded={showLessons} aria-controls="lesson-panel" onClick={() => toggleLessons(!showLessons)}>
                <Icon name="book" className="hidden size-4 sm:block short-landscape:hidden" /> Lessons
              </Button>
              <Button variant="ghost" className="max-sm:px-1.5 max-sm:text-xs short-landscape:size-(--control-size) short-landscape:px-0" aria-haspopup="dialog" onClick={() => setShowStats(true)}>
                <Icon name="chart" className="hidden size-4 sm:block short-landscape:block" /> <span className="short-landscape:sr-only">Stats</span>
              </Button>
              <IconButton label="Settings" aria-haspopup="dialog" onClick={() => setShowSettings(true)}>
                <Icon name="settings" className="size-[1.125rem]" />
              </IconButton>
            </nav>
          </div>

          <div className="flex items-center justify-between gap-1.5 rounded-xl border border-line bg-panel px-1.5 py-1 sm:gap-3 sm:px-3 sm:py-2 short-landscape:flex-col short-landscape:items-stretch short-landscape:gap-1 short-landscape:px-2 short-landscape:py-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {dailyDay ? (
                <>
                  <h2 className="text-sm leading-tight font-bold sm:text-base">Daily Challenge <span className="text-accent">· {mode.label}</span></h2>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs leading-tight text-muted">
                    <time dateTime={dailyDay}>{formatDailyDay(dailyDay)}</time>
                    <small className="text-xs">Clear the board in {DAILY_SHOT_LIMIT} shots or fewer.</small>
                    {dailyDay !== today ? (
                      <Button size="compact" onClick={handleEnterDaily} disabled={Boolean(activeAnimation)}>Today’s challenge</Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-[auto_6rem] items-center gap-1.5 sm:gap-2">
                    <h2 className="text-sm font-bold sm:text-base">Practice</h2>
                    <SelectField
                      label="Practice difficulty"
                      compact
                      value={game.modeId}
                      onChange={(event) => handleModeChange(event.target.value)}
                      disabled={Boolean(activeAnimation)}
                    >
                      {Object.values(MODE_CONFIGS).map(({ id, label }) => (
                        <option key={id} value={id}>{label}</option>
                      ))}
                    </SelectField>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-0.5 sm:gap-x-1 short-landscape:w-full short-landscape:gap-0">
                    <Button variant="ghost" size="compact" className="max-sm:px-1 short-landscape:px-0.5" onClick={handleRestart}>
                      <Icon name="plus" className="hidden size-4 sm:block short-landscape:hidden" /> New board
                    </Button>
                    <BoardLinks modeId={game.modeId} seed={game.seed} onOpen={handleOpenBoard} />
                  </div>
                </>
              )}
            </div>
            <GameMetrics score={displayScore} shots={dailyDay ? `${game.shotCount}/${DAILY_SHOT_LIMIT}` : game.shotCount} remaining={displayBlobs.filter((blob) => blob.kind === "target").length} />
          </div>
        </header>

        <div className="board-stage relative isolate grid min-h-0 min-w-0 place-items-center">
          <div className="board-panel relative overflow-hidden rounded-xl border border-line bg-panel shadow-xl sm:rounded-2xl">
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
              <div className="pointer-events-none absolute top-2 right-2 z-10 grid rounded-lg border border-line bg-ink px-2 py-1 font-mono text-accent">
                <small>Diagnostics</small>
                <strong>{diagnostics.fps.toFixed(0)} FPS</strong>
                {activeAnimation ? <small>{displaySegments.length} segments</small> : null}
              </div>
            ) : null}
          </div>
          {showPracticeWin || showDailyResult ? (
            <div className="pointer-events-none absolute inset-0 grid min-h-0 place-items-center">
              <div className="pointer-events-auto grid max-h-full w-max max-w-[min(100%,26rem)] gap-1.5 overflow-auto overscroll-contain rounded-2xl border border-accent/45 bg-panel px-4 py-3 text-center text-sm shadow-2xl [&_small]:text-muted">
                <strong className="text-2xl leading-tight font-black tracking-tight text-accent sm:text-3xl">{gameWon ? "You Win!" : "Out of Shots"}</strong>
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

        <section className="equation-editor rounded-xl border border-line bg-panel p-1.5 sm:p-2" aria-label="Equation editor">
          <form className="grid gap-1" onSubmit={handleSubmit}>
            {error ? <p className="max-h-12 overflow-auto px-1 text-sm text-danger" id="equation-error" role="alert">{error}</p> : null}
            <div className="equation-controls grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-1 sm:gap-2">
              <div className="flex gap-1 sm:gap-2">
                <IconButton label="How to Play" aria-haspopup="dialog" onClick={() => setShowHowToPlay(true)}>
                  <Icon name="help" className="size-[1.125rem]" />
                </IconButton>
                <IconButton
                  label="Turn History"
                  aria-haspopup="dialog"
                  aria-expanded={Boolean(historyAnchor)}
                  onClick={(event) => {
                    event.currentTarget.focus();
                    setHistoryAnchor(event.currentTarget);
                  }}
                >
                  <Icon name="history" className="size-[1.125rem]" />
                </IconButton>
              </div>
              <input
                className="field min-h-(--control-size) w-full min-w-0 px-2 font-mono text-base sm:px-3"
                id="equation-input"
                aria-label="Equation"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "equation-error" : undefined}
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
              <Button variant="primary" type="submit" disabled={Boolean(activeAnimation) || gameOver}>
                Plot <Icon name="plot" className="hidden size-4 sm:block short-landscape:hidden" />
              </Button>
              <div role="group" aria-label="Equation tools" className="equation-tools flex items-center border-l border-line pl-0.5 sm:gap-0.5 sm:pl-2">
                {!dailyDay ? (
                  <span className="relative grid">
                    <IconButton
                      label="Undo last shot"
                      aria-describedby="practice-undo-status"
                      onClick={handleUndo}
                      disabled={Boolean(activeAnimation) || game.history.length === 0}
                    >
                      <Icon name="undo" className="size-4 -translate-x-0.5 -translate-y-0.5" />
                    </IconButton>
                    <small className="pointer-events-none absolute right-0.5 bottom-0.5 font-mono text-[0.625rem] leading-none text-muted" aria-hidden="true">{practiceUndos}</small>
                    <span id="practice-undo-status" className="sr-only" role="status">
                      {practiceUndos} {practiceUndos === 1 ? "undo" : "undos"}
                    </span>
                  </span>
                ) : null}
                <IconButton
                  label="Remove old graphs"
                  onClick={handleRemoveOldGraphs}
                  disabled={Boolean(activeAnimation) || game.storedGraphs.length === 0}
                >
                  <Icon name="brush" className="size-[1.125rem]" />
                </IconButton>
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
      {historyAnchor ? (
        <Modal title="Turn History" onClose={() => setHistoryAnchor(null)} anchor={historyAnchor}>
          {game.turns.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No equations submitted yet.</p>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted">Use ↑ and ↓ arrow keys in the equation box to navigate through your history, or select an equation from the list below.</p>
              <ol className="mt-2 grid gap-1.5" reversed>
                {game.turns.slice().reverse().map((turn, index) => (
                  <li key={game.turns.length - index}>
                    <button
                      type="button"
                      className="grid w-full cursor-pointer gap-0.5 rounded-lg border border-line bg-surface px-3 py-2 text-left wrap-anywhere hover:border-accent/45 hover:bg-raised"
                      onClick={() => {
                        handleEquationInputChange(turn.equation);
                        setError("");
                        setHistoryAnchor(null);
                        focusEquationInputAtEnd(true);
                      }}
                    >
                      <small className="text-muted">
                        Turn {game.turns.length - index} · Hits {index === 0 && activeAnimation ? explodedIds.size : turn.targetHits}
                        {" · "}Points {index === 0 && activeAnimation ? liveShotScore : turn.shotScore}
                      </small>
                      <strong className="font-mono text-sm">{turn.equation}</strong>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Modal>
      ) : null}
      {showHowToPlay ? (
        <Modal title="How to Play" onClose={closeHowToPlay}>
          <div className="mt-3 grid gap-3 text-sm">
            <p>Enter an explicit equation solved for <var>x</var> or <var>y</var>, or an implicit equation using both. Press <strong>Plot</strong> to draw it.</p>
            <p>Aim to clear the board! The more globs you hit with one shot, the more points you earn. 🚀</p>
            <p>Implicit operators are supported, like <code>3x</code> for <code>3*x</code>. Use parentheses to group a denominator, as in <code>1/(2x)</code>.</p>
            <p>Normal allows trig with a fixed argument, like <code>cos(pi/6)</code>. Use Expert for trig with <var>x</var> or <var>y</var> in the argument, like <code>sin(x)</code>.</p>
            <p>Press <kbd className="font-semibold">↑ Up Arrow</kbd> in the equation box to bring back your last plotted equation.</p>
            <div className="grid gap-2">
              <p className="text-muted">Choose an example to put it in the equation box.</p>
              <div className="flex flex-wrap gap-2">
                {equationExamples.map((example) => (
                  <Button
                    key={example}
                    className="font-mono"
                    onClick={() => {
                      handleEquationInputChange(example);
                      closeHowToPlay();
                      focusEquationInputAtEnd(true);
                    }}
                    disabled={Boolean(activeAnimation)}
                  >
                    {example}
                  </Button>
                ))}
              </div>
            </div>
            <Button variant="primary" className="justify-self-end" onClick={closeHowToPlay}>Got it</Button>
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
          <div className="mt-3 grid gap-3">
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
            <ToggleField
              label="Show diagnostics panel"
              checked={showDiagnostics}
              onChange={(event) => setShowDiagnostics(event.target.checked)}
            />
            <ToggleField
              label="Share anonymous gameplay statistics"
              description={!ANALYTICS_ENDPOINT ? "Reporting is unavailable here." : undefined}
              checked={Boolean(ANALYTICS_ENDPOINT) && usageStatsEnabled}
              disabled={!ANALYTICS_ENDPOINT}
              onChange={(event) => {
                const enabled = event.target.checked;
                applyUsageStatsPreference(enabled);
                saveUsageStatsPreference(enabled);
              }}
            />
            <a href={`${import.meta.env.BASE_URL}privacy.html`} className="justify-self-start text-sm font-semibold text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
              Privacy notice
            </a>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
