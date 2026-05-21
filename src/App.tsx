import { useEffect, useMemo, useState } from "react";
import { BoardCanvas } from "./components/BoardCanvas";
import { DEFAULT_MODE_ID, MODE_CONFIGS } from "./game/config";
import {
  applyShot,
  changeMode,
  createGameState,
  remainingTargetCount,
  restartGame,
  undoLastShot,
} from "./game/engine";
import { localScoreStore } from "./game/storage";
import type { Blob, PlotSegment } from "./game/types";

interface ActiveAnimation {
  startedAt: number;
  durationMs: number;
  segments: PlotSegment[];
  stopX: number;
  animatedBlobs: Blob[];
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
  const [progressX, setProgressX] = useState<number | null>(null);
  const [bestScore, setBestScore] = useState(() => localScoreStore.loadBestScore());

  const mode = MODE_CONFIGS[game.modeId];
  const remainingTargets = remainingTargetCount(game);
  const gameWon = remainingTargets === 0;

  useEffect(() => {
    if (!activeAnimation) {
      setProgressX(null);
      return;
    }

    let frame = 0;

    const tick = (timestamp: number) => {
      const elapsed = timestamp - activeAnimation.startedAt;
      const ratio = Math.max(0, Math.min(1, elapsed / activeAnimation.durationMs));
      const xSpan = activeAnimation.stopX - mode.board.xMin;
      setProgressX(mode.board.xMin + xSpan * ratio);

      if (ratio < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        setProgressX(activeAnimation.stopX);
        window.setTimeout(() => {
          setActiveAnimation(null);
          setProgressX(null);
        }, 180);
      }
    };

    frame = window.requestAnimationFrame((timestamp) => {
      setProgressX(mode.board.xMin);
      tick(timestamp);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeAnimation, mode.board.xMax, mode.board.xMin]);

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

  const displayBlobs = activeAnimation?.animatedBlobs ?? game.blobs;
  const displaySegments = activeAnimation?.segments ?? [];
  const banner = useMemo(() => {
    if (error) {
      return error;
    }

    if (activeAnimation) {
      return activeAnimation.message;
    }

    if (gameWon) {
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
      setActiveAnimation({
        startedAt: performance.now(),
        durationMs: 1500,
        segments: plotted.segments,
        stopX: plotted.stopX,
        animatedBlobs: game.blobs,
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
    setProgressX(null);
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
    setProgressX(null);
    setError("");
  }

  return (
    <div
      className="app-shell"
      style={{ minHeight: "100vh", padding: "2rem 1.2rem 2.5rem" }}
    >
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          display: "grid",
          gap: "1.4rem",
        }}
      >
        <header
          style={{
            display: "grid",
            gap: "0.6rem",
            alignItems: "start",
          }}
        >
          <div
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
              <p style={{ margin: "0.35rem 0 0", maxWidth: 760, color: "var(--muted)" }}>
                Classic-style graphing gameplay with configurable modes, blockers, undo, and
                support for explicit, vertical, and implicit equations.
              </p>
            </div>
            <div
              style={{
                display: "grid",
                gap: "0.2rem",
                textAlign: "right",
                minWidth: 180,
              }}
            >
              <strong style={{ fontSize: "1.6rem", color: "var(--accent-strong)" }}>
                {game.score}
              </strong>
              <span style={{ color: "var(--muted)" }}>Current score</span>
              <span style={{ color: "var(--muted)" }}>
                Best: {bestScore ? `${bestScore.score} (${bestScore.modeId})` : "none yet"}
              </span>
            </div>
          </div>
        </header>

        <section
          className="app-layout"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.8fr) minmax(300px, 0.9fr)",
            gap: "1.25rem",
            alignItems: "start",
          }}
        >
          <div
            style={{
              background: "var(--panel)",
              border: "1px solid var(--panel-border)",
              borderRadius: 28,
              padding: "1rem",
            }}
          >
            <BoardCanvas
              bounds={game.bounds}
              blobs={game.blobs}
              animatedBlobs={displayBlobs}
              segments={displaySegments}
              progressX={progressX}
            />
          </div>

          <aside
            style={{
              display: "grid",
              gap: "1rem",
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
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.8rem",
                }}
              >
                <label style={{ display: "grid", gap: "0.35rem" }}>
                  <span>Difficulty</span>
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
                <label style={{ display: "grid", gap: "0.35rem" }}>
                  <span>Shots taken</span>
                  <input value={String(game.shotCount)} readOnly />
                </label>
              </div>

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
              </div>

              <form onSubmit={handleSubmit} style={{ display: "grid", gap: "0.7rem" }}>
                <label style={{ display: "grid", gap: "0.35rem" }}>
                  <span>Equation</span>
                  <input
                    value={equationInput}
                    onChange={(event) => setEquationInput(event.target.value)}
                    placeholder="y = x^2 - 4"
                    disabled={Boolean(activeAnimation) || gameWon}
                  />
                </label>
                <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                  <button type="submit" disabled={Boolean(activeAnimation) || gameWon}>
                    Plot equation
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={Boolean(activeAnimation) || game.history.length === 0}
                  >
                    Undo
                  </button>
                  <button type="button" onClick={handleRestart}>
                    New board
                  </button>
                </div>
              </form>

              <div style={{ color: error ? "#ffd0d0" : "var(--accent-strong)", minHeight: 24 }}>
                {banner}
              </div>

              <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                {EQUATION_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setEquationInput(example)}
                    disabled={Boolean(activeAnimation)}
                    style={{ padding: "0.5rem 0.8rem", fontSize: "0.92rem" }}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </section>

            <section
              style={{
                background: "var(--panel)",
                border: "1px solid var(--panel-border)",
                borderRadius: 24,
                padding: "1rem",
                display: "grid",
                gap: "0.65rem",
              }}
            >
              <strong>Turn History</strong>
              <div style={{ display: "grid", gap: "0.55rem" }}>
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
    </div>
  );
}
