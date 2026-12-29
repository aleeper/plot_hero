import { DEFAULT_MODE_ID, GAME_CONFIG, MODE_CONFIGS } from "./config";
import { generateBoard, nextSeed } from "./board";
import { parseEquation } from "./math";
import { plotShot } from "./plot";
import type {
  Blob,
  GameSnapshot,
  GameState,
  PlotSegment,
  Point,
  ShotHitEvent,
  ShotOutcome,
} from "./types";

function cloneSnapshot(snapshot: GameSnapshot): GameSnapshot {
  return {
    modeId: snapshot.modeId,
    seed: snapshot.seed,
    bounds: { ...snapshot.bounds },
    blobs: snapshot.blobs.map((blob) => ({
      ...blob,
      position: { ...blob.position },
    })),
    storedGraphs: snapshot.storedGraphs.map((graph) => ({
      ...graph,
      segments: graph.segments.map((segment) => ({
        ...segment,
        from: { ...segment.from },
        to: { ...segment.to },
      })),
    })),
    destroyedMarkers: snapshot.destroyedMarkers.map((marker) => ({
      ...marker,
      position: { ...marker.position },
    })),
    score: snapshot.score,
    turns: snapshot.turns.map((turn) => ({ ...turn })),
    shotCount: snapshot.shotCount,
  };
}

function snapshotFromState(state: GameState): GameSnapshot {
  return cloneSnapshot(state);
}

export function scoreForHitCount(hitCount: number) {
  return hitCount <= 0 ? 0 : 2 ** hitCount - 1;
}

function nearestPointOnSegment(point: Point, segment: PlotSegment) {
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
            ((point.x - segment.from.x) * dx + (point.y - segment.from.y) * dy) / lengthSquared,
          ),
        );
  const nearest = {
    x: segment.from.x + dx * t,
    y: segment.from.y + dy * t,
  };

  return {
    distance: Math.hypot(point.x - nearest.x, point.y - nearest.y),
    t,
    point: nearest,
  };
}

function targetHitEventsBeforeStop(blobs: Blob[], segments: PlotSegment[], stopDistance: number) {
  const hitEvents: ShotHitEvent[] = [];

  for (const blob of blobs) {
    if (blob.kind !== "target") {
      continue;
    }

    let traversed = 0;
    let earliestHit: ShotHitEvent | null = null;

    for (const segment of segments) {
      if (traversed > stopDistance) {
        break;
      }

      const hit = nearestPointOnSegment(blob.position, segment);
      if (hit.distance <= blob.radius) {
        const atDistance = traversed + segment.length * hit.t;
        if (atDistance <= stopDistance) {
          earliestHit = {
            blobId: blob.id,
            position: { ...blob.position },
            radius: blob.radius,
            atDistance,
          };
          break;
        }
      }

      traversed += segment.length;
    }

    if (earliestHit) {
      hitEvents.push(earliestHit);
    }
  }

  return hitEvents.sort((left, right) => left.atDistance - right.atDistance);
}

export function createGameState(modeId = DEFAULT_MODE_ID, seed = nextSeed()): GameState {
  const mode = MODE_CONFIGS[modeId];

  return {
    modeId,
    seed,
    bounds: { ...mode.board },
    blobs: generateBoard(modeId, seed),
    storedGraphs: [],
    destroyedMarkers: [],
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
  const hitEvents = targetHitEventsBeforeStop(state.blobs, plotted.segments, plotted.stopDistance);
  const hitTargetIds = hitEvents.map((event) => event.blobId);
  const shotScore = scoreForHitCount(hitEvents.length);
  const nextSnapshot = snapshotFromState(state);
  const nextBlobs = state.blobs.filter((blob) => !hitTargetIds.includes(blob.id));
  const totalScore = state.score + shotScore;
  const nextHistory = [...state.history, nextSnapshot].slice(-GAME_CONFIG.undoStackLimit);
  const nextState: GameState = {
    ...state,
    blobs: nextBlobs,
    storedGraphs: [
      ...state.storedGraphs,
      {
        id: `graph-${state.shotCount + 1}`,
        equation: parsed.normalizedInput,
        segments: plotted.segments.map((segment) => ({
          ...segment,
          from: { ...segment.from },
          to: { ...segment.to },
        })),
        visibleDistance: plotted.stopDistance,
      },
    ],
    destroyedMarkers: [
      ...state.destroyedMarkers,
      ...hitEvents.map((event) => ({
        id: `${event.blobId}-turn-${state.shotCount + 1}`,
        position: { ...event.position },
        radius: event.radius,
        turnIndex: state.shotCount + 1,
      })),
    ],
    score: totalScore,
    shotCount: state.shotCount + 1,
    turns: [
      ...state.turns,
      {
        equation: parsed.normalizedInput,
        targetHits: hitEvents.length,
        shotScore,
        totalScoreAfterShot: totalScore,
      },
    ],
    history: nextHistory,
  };

  const outcome: ShotOutcome = {
    equation: parsed.normalizedInput,
    modeId: state.modeId,
    hitTargetIds,
    hitEvents,
    blockerId: plotted.stopBlockerId,
    targetHits: hitEvents.length,
    shotScore,
    totalScore,
  };

  return { nextState, plotted, outcome, classify: parsed.classify };
}

export function undoLastShot(state: GameState) {
  const previous = state.history[state.history.length - 1];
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

export function clearStoredGraphs(state: GameState): GameState {
  return {
    ...state,
    storedGraphs: [],
  };
}
