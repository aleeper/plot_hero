import { Modal } from "./components/Modal";
import { SelectField } from "./components/SelectField";
import { themes, loadTheme, saveTheme } from "./themes";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BoardCanvas } from "./components/BoardCanvas";
import { CopyBoardLink } from "./components/CopyBoardLink";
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
import { clearBoardLink, readBoardLink } from "./game/board-link";
import { nextSeed } from "./game/board";
import { MODE_CONFIGS } from "./game/config";
import { DAILY_SHOT_LIMIT, utcDay } from "./game/daily-challenge";
import {
  createDailyLink, dailyResultText, dailyRunKey, dailyShotTiles, readDailyLink, readDailyShots,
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
import { loadDailyHistogram, loadScoreHistograms, loadWorldwideGames, type ScoreHistograms } from "./game/public-stats";
import { estimateScorePercentile, scoreBucket, scoreForHitCount } from "./game/score";
import { localScoreStore } from "./game/storage";
import type { Blob, DestroyedMarker, PlotSegment, ShotHitEvent, StoredGraph } from "./game/types";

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

export default function App() {
  const [dailyDay, setDailyDay] = useState(() => readDailyLink(window.location.search));
  const [today, setToday] = useState(() => utcDay());
  const [dailyGame, setDailyGame] = useState(() => dailyDay ? restoreDailyGame(dailyDay) : undefined);
  const [dailyPercentile, setDailyPercentile] = useState<number>();
  const practiceLink = useRef<string>();
  const [practiceGame, setPracticeGame] = useState(() => {
    const board = readBoardLink(window.location.search);
    return createGameState(board?.modeId, board?.seed);
  });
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
  const [showRecords, setShowRecords] = useState(false);
  const [worldwideGames, setWorldwideGames] = useState<number>();
  const [histograms, setHistograms] = useState<ScoreHistograms>();
  const [theme, setTheme] = useState(loadTheme);
  const [showSettings, setShowSettings] = useState(false);
  const [showEquationHelp, setShowEquationHelp] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot>({ fps: 0 });
  const equationInputRef = useRef<HTMLInputElement | null>(null);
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
  useEffect(() => {
    const controller = new AbortController();
    void loadWorldwideGames(ANALYTICS_ENDPOINT, controller.signal).then((count) => {
      if (!controller.signal.aborted) setWorldwideGames(count);
    });
    return () => controller.abort();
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
    if (!showRecords && !showPracticeWin) return;
    const controller = new AbortController();
    void loadScoreHistograms(ANALYTICS_ENDPOINT, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setHistograms(data);
    });
    return () => controller.abort();
  }, [showRecords, showPracticeWin]);

  useEffect(() => {
    function refreshToday() {
      setToday(utcDay());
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
  const boardAspectRatio =
    (game.bounds.xMax - game.bounds.xMin) / (game.bounds.yMax - game.bounds.yMin);
  const boardWidthStyle = `min(100%, calc((100vh - 15rem) * ${boardAspectRatio}))`;
  const contentWidthStyle = `min(100%, calc(((100vh - 15rem) * ${boardAspectRatio}) + 272px + 0.7rem))`;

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
  const displayBestScore = activeAnimation ? activeAnimation.sourceBestScore : bestScores[game.modeId];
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

  function focusEquationInputAtEnd() {
    window.setTimeout(() => {
      const input = equationInputRef.current;
      if (!input || document.querySelector("dialog[open]")) {
        return;
      }

      input.focus();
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
        if (readDailyLink(window.location.search) === day) plotEquation(equation, day);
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
    if (day) {
      window.history.replaceState(window.history.state, "", createDailyLink(pageUrl, day));
    } else if (practiceLink.current) {
      window.history.replaceState(window.history.state, "", practiceLink.current);
    } else {
      const url = new URL(pageUrl);
      url.searchParams.delete("daily");
      window.history.replaceState(window.history.state, "", url);
    }
    setDailyDay(day);
    setDailyGame(day ? restoreDailyGame(day) : undefined);
    setEquationInput("");
    setEquationRecallHistory(day ? [...readDailyShots(day)].reverse() : practiceRecallHistory.current);
    setShowEquationHelp(false);
    resetEquationHistoryNavigation();
    setError("");
    focusEquationInputAtEnd();
  }

  function handleEnterDaily() {
    if (!dailyDay) {
      practiceLink.current = window.location.href;
      practiceRecallHistory.current = equationRecallHistory;
    }
    const currentDay = utcDay();
    setToday(currentDay);
    openDaily(currentDay);
  }

  function handleModeChange(nextModeId: string) {
    if (nextModeId === game.modeId) {
      return;
    }
    flushEquationFamilies();
    clearBoardLink();
    setGame(changeMode(nextModeId));
    boardAnalytics.current = createBoardAnalytics();
    if (reportingEnabled) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, { type: "mode_change", mode: nextModeId });
    }
    setActiveAnimation(null);
    setProgressDistance(null);
    setShowEquationHelp(false);
    resetEquationHistoryNavigation();
    setError("");
  }

  function handleUndo() {
    if (activeAnimation || dailyDay) {
      return;
    }

    setPracticeGame((current) => undoLastShot(current));
    resetEquationHistoryNavigation();
    setError("");
  }

  function handleRestart() {
    const reset = boardAnalytics.current.recordReset(game.modeId, remainingTargets, reportingEnabled);
    flushEquationFamilies();
    clearBoardLink();
    setGame(restartGame(game.modeId, nextSeed(game.seed)));
    boardAnalytics.current = createBoardAnalytics();
    if (reset) {
      void sendAnalyticsEvent(ANALYTICS_ENDPOINT, reset);
    }
    setActiveAnimation(null);
    setProgressDistance(null);
    resetEquationHistoryNavigation();
    setError("");
  }

  function handleRemoveOldGraphs() {
    if (activeAnimation) {
      return;
    }

    setGame(clearStoredGraphs(game));
  }

  return (
    <div
      className="app-shell"
      style={{
        height: "100vh", padding: "0.85rem 1rem 1rem",
        "--sky": theme.sky, "--ink": theme.ink,
        "--accent": theme.accent, "--action": theme.action,
      } as React.CSSProperties}
    >
      <div
        className="app-root"
        style={{
          width: "100%",
          margin: "0 auto",
          display: "grid",
          gap: "0.9rem",
          height: "100%",
          minHeight: 0,
        }}
      >
        <header
          className="top-bar"
          style={{
            display: "grid",
            alignItems: "start",
            width: contentWidthStyle,
            maxWidth: "100%",
            margin: "0 auto",
          }}
        >
          <div
            className="top-bar__row"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <div>
              <h1
                style={{
                  margin: 0,
                  fontSize: "clamp(2rem, 5vw, 3.5rem)",
                  letterSpacing: "0.03em",
                  color: "var(--accent-strong)",
                }}
              >
                Plot <span>Hero</span>
              </h1>
              {worldwideGames !== undefined ? (
                <small className="worldwide-games" title="Approximate total from reported board starts">
                  {worldwideGames.toLocaleString()} games played worldwide
                </small>
              ) : null}
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "flex-end",
                gap: "0.9rem",
              }}
            >
              <div style={{ display: "grid", gap: "0.15rem", textAlign: "right", minWidth: 105 }}>
                <strong style={{ fontSize: "1.45rem", color: "var(--accent-strong)" }}>
                  {displayScore}
                </strong>
                <span style={{ color: "var(--muted)" }}>Score</span>
              </div>
              <div style={{ display: "grid", gap: "0.15rem", textAlign: "right", minWidth: 95 }}>
                <strong style={{ fontSize: "1.45rem", color: "var(--accent-strong)" }}>
                  {dailyDay ? `${game.shotCount}/${DAILY_SHOT_LIMIT}` : game.shotCount}
                </strong>
                <span style={{ color: "var(--muted)" }}>Shots</span>
              </div>
              {!dailyDay ? <button className="records-button" type="button" aria-haspopup="dialog" onClick={() => setShowRecords(true)}>
                <strong style={{ fontSize: "1rem", color: "var(--accent-strong)" }}>
                  {displayBestScore ?? "—"}
                </strong>
                <span style={{ color: "var(--muted)" }}>{mode.label} best · Records</span>
              </button> : null}
            </div>
          </div>
        </header>

        <section
          className="app-layout app-main"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) 272px",
            gap: "0.7rem",
            alignItems: "start",
            minHeight: 0,
            width: contentWidthStyle,
            maxWidth: "100%",
            margin: "0 auto",
          }}
        >
          <div className="left-column" style={{ display: "grid", gap: "0.8rem", minHeight: 0 }}>
            <div
              className="board-frame board-stage"
              style={{ position: "relative", minHeight: 0 }}
            >
              <div
                className="board-panel"
                style={{
                  position: "relative",
                  background: "var(--panel)",
                  border: "1px solid var(--panel-border)",
                  borderRadius: 28,
                  padding: "1rem",
                  width: boardWidthStyle,
                  maxWidth: "100%",
                }}
                >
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
                  <div
                    style={{
                      position: "absolute",
                      top: "1.15rem",
                      right: "1.15rem",
                      zIndex: 2,
                      minWidth: 118,
                      pointerEvents: "none",
                      borderRadius: 14,
                      border: "1px solid var(--panel-border)",
                      background: "var(--ink)",
                      boxShadow: "0 10px 22px rgba(0, 0, 0, 0.22)",
                      padding: "0.6rem 0.75rem",
                      display: "grid",
                      gap: "0.2rem",
                    }}
                  >
                    <span style={{ color: "var(--muted)", fontSize: "0.78rem", letterSpacing: "0.06em" }}>
                      DIAGNOSTICS
                    </span>
                    <strong style={{ color: "var(--accent-strong)", fontSize: "1.1rem" }}>
                      {diagnostics.fps.toFixed(0)} FPS
                    </strong>
                    {activeAnimation ? (
                      <span style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
                        {displaySegments.length} segments
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {showPracticeWin || showDailyResult ? (
                <div className="win-overlay">
                  <div className={showDailyResult ? "win-overlay__panel daily-result" : "win-overlay__panel"}>
                    <strong>{gameWon ? "You Win!" : "Out of Shots"}</strong>
                    {dailyDay ? (
                      <span>{mode.generation.targetCount - remainingTargets}/{mode.generation.targetCount} globs cleared · {game.score} points</span>
                    ) : <span>Final Score: {game.score}</span>}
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

            <section
              className="equation-panel"
              style={{
                background: "var(--panel)",
                border: "1px solid var(--panel-border)",
                borderRadius: 24,
                padding: "0.8rem 1rem",
                width: boardWidthStyle,
                maxWidth: "100%",
              }}
            >
              <form onSubmit={handleSubmit}>
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
                      <label htmlFor="equation-input">Equation</label>
                      <button
                        type="button"
                        aria-label="Show sample equations"
                        aria-expanded={showEquationHelp}
                        onClick={() => setShowEquationHelp((value) => !value)}
                        style={{
                          width: 28,
                          height: 28,
                          padding: 0,
                          borderRadius: "50%",
                          display: "inline-grid",
                          placeItems: "center",
                        }}
                      >
                        ?
                      </button>
                    </span>
                    {error ? (
                      <span
                        style={{
                          color: "#ffd0d0",
                          fontSize: "0.95rem",
                          textAlign: "right",
                          flex: "1 1 auto",
                        }}
                      >
                        {error}
                      </span>
                    ) : null}
                  </span>
                  <div
                    className="equation-row"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) auto",
                      gap: "0.7rem",
                      alignItems: "center",
                    }}
                  >
                    <input id="equation-input"
                      ref={equationInputRef}
                      value={equationInput}
                      onChange={(event) => handleEquationInputChange(event.target.value)}
                      onKeyDown={handleEquationHistoryKeyDown}
                      placeholder={latestEquation}
                      disabled={Boolean(activeAnimation) || gameOver}
                    />
                    <button type="submit" disabled={Boolean(activeAnimation) || gameOver}>
                      Plot equation
                    </button>
                  </div>
                </div>
              </form>
            </section>
          </div>

          <aside
            className="sidebar right-column"
            style={{
              display: "grid",
              gap: "0.8rem",
              minHeight: 0,
            }}
          >
            <section
              style={{
                background: "var(--panel)",
                border: "1px solid var(--panel-border)",
                borderRadius: 24,
                padding: "1rem",
                display: "grid",
                gap: "0.85rem",
              }}
            >
              <div
                style={{
                  display: "grid",
                  gap: "0.8rem",
                }}
              >
                <div style={{ display: "grid", gap: "0.35rem" }}>
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.6rem",
                    }}
                  >
                    <span style={{ color: "var(--accent-strong)", fontWeight: 600 }}>
                      {dailyDay ? "Daily Challenge" : `Mode: ${mode.label}`}
                    </span>
                    <button
                      type="button"
                      aria-label="Open settings"
                      aria-expanded={showSettings}
                      onClick={() => setShowSettings((value) => !value)}
                      style={{
                        minWidth: 28,
                        minHeight: 28,
                        padding: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "transparent",
                        border: "none",
                        color: "var(--accent-strong)",
                        fontSize: "1.55rem",
                        lineHeight: 1,
                      }}
                    >
                      ⚙
                    </button>
                  </span>
                </div>
              </div>

              <div style={{ display: "grid", gap: "0.55rem" }}>
                {dailyDay ? (
                  <>
                    <small style={{ color: "var(--muted)" }}>
                      {dailyDay} · {DAILY_SHOT_LIMIT} shots to clear the board. Each plotted shot counts.
                    </small>
                    <button type="button" onClick={() => openDaily(undefined)} disabled={Boolean(activeAnimation)}>Free play</button>
                  </>
                ) : null}
                {dailyDay !== today ? (
                  <button type="button" onClick={handleEnterDaily} disabled={Boolean(activeAnimation)}>
                    {dailyDay ? "Today's challenge" : "Daily Challenge"}
                  </button>
                ) : null}
                {!dailyDay ? <button
                  type="button"
                  onClick={handleUndo}
                  disabled={Boolean(activeAnimation) || game.history.length === 0}
                >
                  Undo
                </button> : null}
                <button
                  type="button"
                  onClick={handleRemoveOldGraphs}
                  disabled={Boolean(activeAnimation) || game.storedGraphs.length === 0}
                >
                  Remove Old Graphs
                </button>
                {!dailyDay ? (
                  <>
                    <button type="button" onClick={handleRestart}>New board</button>
                    <CopyBoardLink key={`${game.modeId}:${game.seed}`} modeId={game.modeId} seed={game.seed} />
                  </>
                ) : null}
              </div>
            </section>

            <section
              className="history-panel"
              style={{
                background: "var(--panel)",
                border: "1px solid var(--panel-border)",
                borderRadius: 24,
                padding: "1rem",
                display: "grid",
                gap: "0.65rem",
                minHeight: 0,
              }}
            >
              <strong>Turn History</strong>
              <div
                className="history-list"
                style={{ display: "grid", gap: "0.55rem", overflowY: "auto", minHeight: 0 }}
              >
                {game.turns.length === 0 ? (
                  <span style={{ color: "var(--muted)" }}>No equations submitted yet.</span>
                ) : (
                  game.turns
                    .slice()
                    .reverse()
                    .map((turn, index) => (
                      <div
                        key={`${turn.equation}-${index}`}
                        style={{
                          borderRadius: 18,
                          border: "1px solid var(--panel-border)",
                          padding: "0.8rem",
                          background: "var(--ink)",
                          display: "grid",
                          gap: "0.2rem",
                        }}
                      >
                        <span style={{ color: "var(--muted)" }}>
                          Turn {game.turns.length - index} | Hits:{" "}
                          {index === 0 && activeAnimation ? explodedIds.size : turn.targetHits} | Points:{" "}
                          {index === 0 && activeAnimation ? liveShotScore : turn.shotScore}
                        </span>
                        <strong style={{ wordBreak: "break-word" }}>{turn.equation}</strong>
                      </div>
                    ))
                )}
              </div>
            </section>
          </aside>
        </section>
      </div>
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
                  focusEquationInputAtEnd();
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
      {showRecords ? (
        <Modal title="Personal Records" onClose={() => setShowRecords(false)}>
          <dl className="personal-records">
            {Object.values(MODE_CONFIGS).map(({ id, label }) => {
              const score = id === game.modeId ? displayBestScore : bestScores[id];
              const percentile = score === undefined ? undefined : percentileFor(score, id);
              return (
                <div key={id}>
                  <dt>{label}</dt>
                  <dd>
                    <strong>{score ?? "No wins yet"}</strong>
                    {percentile !== undefined ? (
                      <small>Estimated global percentile · {percentile}%</small>
                    ) : null}
                  </dd>
                </div>
              );
            })}
          </dl>
          {ANALYTICS_ENDPOINT ? (
            <small className="records-note">
              Global estimates compare reported winning scores in the same mode. They appear once enough wins have been reported.
            </small>
          ) : null}
        </Modal>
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
            <SelectField
              label="Mode"
              value={game.modeId}
              onChange={(event) => handleModeChange(event.target.value)}
              disabled={Boolean(activeAnimation) || Boolean(dailyDay)}
            >
              {Object.values(MODE_CONFIGS).map((config) => (
                <option key={config.id} value={config.id}>
                  {config.label}
                </option>
              ))}
            </SelectField>
            <small style={{ color: "var(--muted)" }}>{mode.description}</small>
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
