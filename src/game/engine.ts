import { DEFAULT_MODE_ID, MODE_CONFIGS } from "./config";
import { generateBoard, nextSeed } from "./board";
import { parseEquation } from "./math";
import { plotShot } from "./plot";
import type { Blob, GameSnapshot, GameState, PlotSegment, ShotOutcome } from "./types";

function cloneSnapshot(snapshot: GameSnapshot): GameSnapshot {
  return {
    modeId: snapshot.modeId,
    seed: snapshot.seed,
    bounds: { ...snapshot.bounds },
    blobs: snapshot.blobs.map((blob) => ({
      ...blob,
      position: { ...blob.position },
    })),
    score: snapshot.score,
    turns: snapshot.turns.map((turn) => ({ ...turn })),
    shotCount: snapshot.shotCount,
  };
}

function snapshotFromState(state: GameState): GameSnapshot {
  return cloneSnapshot(state);
}

function scoreForHitCount(hitCount: number) {
  return hitCount <= 0 ? 0 : 2 ** hitCount - 1;
}

function targetIdsHitBeforeStop(blobs: Blob[], segments: PlotSegment[], stopX: number) {
  const hitIds = new Set<string>();

  for (const blob of blobs) {
    if (blob.kind !== "target") {
      continue;
    }

    for (const segment of segments) {
      if (segment.revealX > stopX) {
        continue;
      }

      const dx = segment.to.x - segment.from.x;
      const dy = segment.to.y - segment.from.y;
      const lengthSquared = dx * dx + dy * dy;
      const t =
        lengthSquared === 0
          ? 0
          : Math.max(
              0,
              Math.min(
                1,
                ((blob.position.x - segment.from.x) * dx + (blob.position.y - segment.from.y) * dy) /
                  lengthSquared,
              ),
            );
      const px = segment.from.x + dx * t;
      const py = segment.from.y + dy * t;
      const distance = Math.hypot(blob.position.x - px, blob.position.y - py);

      if (distance <= blob.radius) {
        hitIds.add(blob.id);
        break;
      }
    }
  }

  return [...hitIds];
}

export function createGameState(modeId = DEFAULT_MODE_ID, seed = nextSeed()): GameState {
  const mode = MODE_CONFIGS[modeId];

  return {
    modeId,
    seed,
    bounds: { ...mode.board },
    blobs: generateBoard(modeId, seed),
    score: 0,
    turns: [],
    shotCount: 0,
    history: [],
  };
}

export function restartGame(modeId: string, seed = nextSeed()) {
  return createGameState(modeId, seed);
}

export function changeMode(modeId: string, preserveSeed = false, currentSeed?: number) {
  return createGameState(modeId, preserveSeed && currentSeed ? currentSeed : nextSeed());
}

export function applyShot(state: GameState, equationInput: string) {
  const mode = MODE_CONFIGS[state.modeId];
  const parsed = parseEquation(equationInput, state.modeId);
  const plotted = plotShot(parsed, state.bounds, state.blobs, mode.sampling);
  const hitTargetIds = targetIdsHitBeforeStop(state.blobs, plotted.segments, plotted.stopX);
  const shotScore = scoreForHitCount(hitTargetIds.length);
  const nextSnapshot = snapshotFromState(state);
  const nextBlobs = state.blobs.filter((blob) => !hitTargetIds.includes(blob.id));
  const totalScore = state.score + shotScore;
  const nextState: GameState = {
    ...state,
    blobs: nextBlobs,
    score: totalScore,
    shotCount: state.shotCount + 1,
    turns: [
      ...state.turns,
      {
        equation: parsed.normalizedInput,
        targetHits: hitTargetIds.length,
        shotScore,
        totalScoreAfterShot: totalScore,
      },
    ],
    history: [...state.history, nextSnapshot],
  };

  const outcome: ShotOutcome = {
    equation: parsed.normalizedInput,
    modeId: state.modeId,
    hitTargetIds,
    blockerId: plotted.stopBlockerId,
    targetHits: hitTargetIds.length,
    shotScore,
    totalScore,
  };

  return { nextState, plotted, outcome };
}

export function undoLastShot(state: GameState) {
  const previous = state.history.at(-1);
  if (!previous) {
    return state;
  }

  return {
    ...cloneSnapshot(previous),
    history: state.history.slice(0, -1),
  };
}

export function remainingTargetCount(state: GameState) {
  return state.blobs.filter((blob) => blob.kind === "target").length;
}
