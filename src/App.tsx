import { useEffect, useMemo, useState } from "react";
import { BoardCanvas } from "./components/BoardCanvas";
import { DEFAULT_MODE_ID, GAME_CONFIG, MODE_CONFIGS } from "./game/config";
import {
  applyShot,
  changeMode,
  clearStoredGraphs,
  createGameState,
  remainingTargetCount,
  restartGame,
  undoLastShot,
} from "./game/engine";
import { localScoreStore } from "./game/storage";
import type { Blob, DestroyedMarker, PlotSegment, ShotHitEvent, StoredGraph } from "./game/types";

interface ActiveAnimation {
  durationMs: number;
  settleMs: number;
  segments: PlotSegment[];
  stopDistance: number;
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
  "y = 3 * sin(x)",
];

function describeAllowedFeatures(modeId: string) {
  const mode = MODE_CONFIGS[modeId];
  const pieces = ["y = f(x)", "x = g(y)", "implicit equations"];
  if (mode.math.allowTrig) {
    pieces.push("trig");
  }
  return pieces.join(", ");
}

export default function App() {
  const [game, setGame] = useState(() => createGameState(DEFAULT_MODE_ID));
  const [equationInput, setEquationInput] = useState("");
  const [error, setError] = useState("");
  const [activeAnimation, setActiveAnimation] = useState<ActiveAnimation | null>(null);
  const [progressDistance, setProgressDistance] = useState<number | null>(null);
  const [bestScore, setBestScore] = useState(() => localScoreStore.loadBestScore());
  const [showModeHelp, setShowModeHelp] = useState(false);
  const [showEquationHelp, setShowEquationHelp] = useState(false);

  const mode = MODE_CONFIGS[game.modeId];
  const remainingTargets = remainingTargetCount(game);
  const gameWon = remainingTargets === 0;
  const boardAspectRatio =
    (game.bounds.xMax - game.bounds.xMin) / (game.bounds.yMax - game.bounds.yMin);
  const boardWidthStyle = `min(100%, calc((100vh - 15rem) * ${boardAspectRatio}))`;
  const contentWidthStyle = `min(100%, calc(((100vh - 15rem) * ${boardAspectRatio}) + 272px + 0.7rem))`;

  useEffect(() => {
    if (!activeAnimation) {
      setProgressDistance(null);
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
    if (!gameWon) {
      return;
    }

    const record = localScoreStore.loadBestScore();
    if (!record || game.score > record.score) {
      const nextRecord = { score: game.score, modeId: game.modeId };
      localScoreStore.saveBestScore(nextRecord);
      setBestScore(nextRecord);
    }
  }, [game.modeId, game.score, gameWon]);

  useEffect(() => {
    if (!showEquationHelp) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowEquationHelp(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showEquationHelp]);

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
  const banner = useMemo(() => {
    if (error) {
      return error;
    }

    if (activeAnimation) {
      return activeAnimation.message;
    }

    if (gameWon && !activeAnimation) {
      return `Board cleared. Final score: ${game.score}.`;
    }

    return `${remainingTargets} green globs remaining.`;
  }, [activeAnimation, error, game.score, gameWon, remainingTargets]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (activeAnimation) {
      return;
    }

    try {
      const { nextState, plotted, outcome } = applyShot(game, equationInput);
      setGame(nextState);
      setError("");
      setEquationInput("");
      setShowEquationHelp(false);
      setActiveAnimation({
        durationMs: mode.presentation.plotDurationMs,
        settleMs: mode.presentation.postShotPauseMs,
        segments: plotted.segments,
        stopDistance: plotted.stopDistance || plotted.totalLength,
        sourceBlobs: game.blobs,
        sourceStoredGraphs: game.storedGraphs,
        sourceMarkers: game.destroyedMarkers,
        hitEvents: outcome.hitEvents,
        message: outcome.blockerId
          ? `Blocked by ${outcome.blockerId}. ${outcome.targetHits} hits for ${outcome.shotScore} points.`
          : `${outcome.targetHits} hits for ${outcome.shotScore} points.`,
      });
    } catch (submissionError) {
      const message =
        submissionError instanceof Error ? submissionError.message : "Could not plot that equation.";
      setError(message);
    }
  }

  function handleModeChange(nextModeId: string) {
    setGame(changeMode(nextModeId));
    setActiveAnimation(null);
    setProgressDistance(null);
    setShowModeHelp(false);
    setShowEquationHelp(false);
    setError("");
  }

  function handleUndo() {
    if (activeAnimation) {
      return;
    }

    setGame((current) => undoLastShot(current));
    setError("");
  }

  function handleRestart() {
    setGame(restartGame(game.modeId));
    setActiveAnimation(null);
    setProgressDistance(null);
    setError("");
  }

  function handleRemoveOldGraphs() {
    if (activeAnimation) {
      return;
    }

    setGame((current) => clearStoredGraphs(current));
  }

  return (
    <div
      className="app-shell"
      style={{ height: "100vh", padding: "0.85rem 1rem 1rem" }}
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
                Green Globs
              </h1>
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
                  {game.score}
                </strong>
                <span style={{ color: "var(--muted)" }}>Score</span>
              </div>
              <div style={{ display: "grid", gap: "0.15rem", textAlign: "right", minWidth: 95 }}>
                <strong style={{ fontSize: "1.45rem", color: "var(--accent-strong)" }}>
                  {game.shotCount}
                </strong>
                <span style={{ color: "var(--muted)" }}>Shots</span>
              </div>
              <div style={{ display: "grid", gap: "0.15rem", textAlign: "right", minWidth: 125 }}>
                <strong style={{ fontSize: "1rem", color: "var(--accent-strong)" }}>
                  {bestScore ? bestScore.score : "None"}
                </strong>
                <span style={{ color: "var(--muted)" }}>
                  Best {bestScore ? `(${bestScore.modeId})` : ""}
                </span>
              </div>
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
                  background: "var(--panel)",
                  border: "1px solid var(--panel-border)",
                  borderRadius: 28,
                  padding: "1rem",
                  width: boardWidthStyle,
                  maxWidth: "100%",
                }}
              >
                <BoardCanvas
                  bounds={game.bounds}
                  blobs={displayBlobs}
                  markers={displayMarkers}
                  storedGraphs={displayStoredGraphs}
                  activeSegments={displaySegments}
                  activeProgressDistance={progressDistance}
                  activeExplosionIds={activeExplosionIds}
                />
              </div>
              {gameWon && !activeAnimation ? (
                <div className="win-overlay">
                  <div className="win-overlay__panel">
                    <strong>You Win!</strong>
                    <span>Final Score: {game.score}</span>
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
                <label style={{ display: "grid", gap: "0.35rem" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    Equation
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
                  <div
                    className="equation-row"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) auto",
                      gap: "0.7rem",
                      alignItems: "center",
                    }}
                  >
                    <input
                      value={equationInput}
                      onChange={(event) => setEquationInput(event.target.value)}
                      placeholder="y = x^2 - 4"
                      disabled={Boolean(activeAnimation) || gameWon}
                    />
                    <button type="submit" disabled={Boolean(activeAnimation) || gameWon}>
                      Plot equation
                    </button>
                  </div>
                </label>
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
                <label style={{ display: "grid", gap: "0.35rem" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    Difficulty
                    <button
                      type="button"
                      aria-label="Show mode details"
                      aria-expanded={showModeHelp}
                      onClick={() => setShowModeHelp((value) => !value)}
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
                  <select
                    value={game.modeId}
                    onChange={(event) => handleModeChange(event.target.value)}
                    disabled={Boolean(activeAnimation)}
                  >
                    {Object.values(MODE_CONFIGS).map((config) => (
                      <option key={config.id} value={config.id}>
                        {config.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ display: "grid", gap: "0.55rem" }}>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={Boolean(activeAnimation) || game.history.length === 0}
                >
                  Undo
                </button>
                <button
                  type="button"
                  onClick={handleRemoveOldGraphs}
                  disabled={Boolean(activeAnimation) || game.storedGraphs.length === 0}
                >
                  Remove Old Graphs
                </button>
                <button type="button" onClick={handleRestart}>
                  New board
                </button>
              </div>

              <div style={{ color: error ? "#ffd0d0" : "var(--accent-strong)", minHeight: 24 }}>
                {banner}
              </div>

              {showModeHelp ? (
                <div
                  style={{
                    borderRadius: 18,
                    background: "rgba(189, 232, 110, 0.08)",
                    border: "1px solid rgba(189, 232, 110, 0.16)",
                    padding: "0.85rem",
                    display: "grid",
                    gap: "0.35rem",
                  }}
                >
                  <strong>{mode.label}</strong>
                  <span style={{ color: "var(--muted)" }}>{mode.description}</span>
                  <span style={{ color: "var(--muted)", fontSize: "0.95rem" }}>
                    Allowed features: {describeAllowedFeatures(game.modeId)}
                  </span>
                  <span style={{ color: "var(--muted)", fontSize: "0.95rem" }}>
                    Targets: {mode.generation.targetCount}. Blockers: {mode.generation.blockerCount}.
                  </span>
                  <span style={{ color: "var(--muted)", fontSize: "0.95rem" }}>
                    Plot duration: {mode.presentation.plotDurationMs}ms. Undo depth: {GAME_CONFIG.undoStackLimit}. Tune rules in{" "}
                    <code>src/game/config.ts</code>.
                  </span>
                </div>
              ) : null}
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
                          border: "1px solid rgba(190, 236, 156, 0.14)",
                          padding: "0.8rem",
                          background: "rgba(10, 18, 12, 0.72)",
                          display: "grid",
                          gap: "0.2rem",
                        }}
                      >
                        <strong style={{ wordBreak: "break-word" }}>{turn.equation}</strong>
                        <span style={{ color: "var(--muted)" }}>
                          Hits: {turn.targetHits} | Shot score: {turn.shotScore}
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          Total after shot: {turn.totalScoreAfterShot}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>
          </aside>
        </section>
      </div>
      {showEquationHelp ? (
        <div className="modal-overlay" onClick={() => setShowEquationHelp(false)}>
          <div className="modal-panel" onClick={(event) => event.stopPropagation()}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
              }}
            >
              <strong>Sample Equations</strong>
              <button
                type="button"
                aria-label="Close sample equations"
                onClick={() => setShowEquationHelp(false)}
                style={{
                  width: 32,
                  height: 32,
                  padding: 0,
                  borderRadius: "50%",
                  display: "inline-grid",
                  placeItems: "center",
                  flex: "0 0 auto",
                }}
              >
                x
              </button>
            </div>
            <div style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}>
              {EQUATION_EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setEquationInput(example);
                    setShowEquationHelp(false);
                  }}
                  disabled={Boolean(activeAnimation)}
                  style={{ justifyContent: "flex-start", textAlign: "left" }}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
