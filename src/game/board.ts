import { MODE_CONFIGS } from "./config";
import { createRng, randomInRange } from "./random";
import type { Blob, ModeConfig, Point } from "./types";

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function radiusForBlob(kind: Blob["kind"], mode: ModeConfig, rng: () => number) {
  const [min, max] =
    kind === "target" ? mode.generation.targetRadius : mode.generation.blockerRadius;
  return randomInRange(min, max, rng);
}

function makeBlobId(kind: Blob["kind"], index: number) {
  return `${kind}-${index + 1}`;
}

export function generateBoard(modeId: string, seed: number) {
  const mode = MODE_CONFIGS[modeId];
  const rng = createRng(seed);
  const blobs: Blob[] = [];
  const total = mode.generation.targetCount + mode.generation.blockerCount;
  const padding = mode.generation.edgePadding;
  const maxAttempts = total * 500;
  let attempts = 0;

  while (blobs.length < total && attempts < maxAttempts) {
    attempts += 1;
    const kind: Blob["kind"] =
      blobs.filter((blob) => blob.kind === "target").length < mode.generation.targetCount
        ? "target"
        : "blocker";
    const radius = radiusForBlob(kind, mode, rng);
    const candidate: Blob = {
      id: makeBlobId(kind, blobs.filter((blob) => blob.kind === kind).length),
      kind,
      radius,
      position: {
        x: randomInRange(mode.board.xMin + padding, mode.board.xMax - padding, rng),
        y: randomInRange(mode.board.yMin + padding, mode.board.yMax - padding, rng),
      },
    };

    const clear = blobs.every(
      (blob) =>
        distance(blob.position, candidate.position) >=
        blob.radius + candidate.radius + mode.generation.minDistance,
    );

    if (clear) {
      blobs.push(candidate);
    }
  }

  if (blobs.length < total) {
    throw new Error(`Could not place all blobs for mode "${modeId}".`);
  }

  return blobs;
}

export function nextSeed(exclude?: number) {
  const seed = Math.floor(Math.random() * 0x7fffffff);
  return seed === exclude ? seed + 1 : seed;
}
