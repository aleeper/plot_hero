import type {
  Blob,
  BoardBounds,
  ParsedEquation,
  PlotSegment,
  Point,
  SamplingConfig,
} from "./types";

export interface PlottedShot {
  equation: ParsedEquation;
  segments: PlotSegment[];
  totalLength: number;
  stopDistance: number;
  stopX: number;
  stopBlockerId?: string;
}

function inBounds(point: Point, bounds: BoardBounds) {
  return (
    point.x >= bounds.xMin - 1 &&
    point.x <= bounds.xMax + 1 &&
    point.y >= bounds.yMin - 1 &&
    point.y <= bounds.yMax + 1
  );
}

function segmentLength(from: Point, to: Point) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

function makeSegment(from: Point, to: Point): PlotSegment {
  return {
    from,
    to,
    revealX: (from.x + to.x) / 2,
    length: segmentLength(from, to),
  };
}

function buildExplicitYSegments(
  equation: ParsedEquation,
  bounds: BoardBounds,
  config: SamplingConfig,
) {
  const segments: PlotSegment[] = [];
  let previous: Point | null = null;

  for (let index = 0; index <= config.explicitSteps; index += 1) {
    const t = index / config.explicitSteps;
    const x = bounds.xMin + (bounds.xMax - bounds.xMin) * t;
    const y = equation.solveForY?.(x) ?? Number.NaN;

    if (!Number.isFinite(y)) {
      previous = null;
      continue;
    }

    const point = { x, y };
    if (previous && inBounds(previous, bounds) && inBounds(point, bounds)) {
      segments.push(makeSegment(previous, point));
    }

    previous = point;
  }

  return { segments };
}

function buildVerticalSegments(
  equation: ParsedEquation,
  bounds: BoardBounds,
  config: SamplingConfig,
) {
  const segments: PlotSegment[] = [];
  let previous: Point | null = null;

  for (let index = 0; index <= config.verticalSteps; index += 1) {
    const t = index / config.verticalSteps;
    const y = bounds.yMin + (bounds.yMax - bounds.yMin) * t;
    const x = equation.solveForX?.(y) ?? Number.NaN;

    if (!Number.isFinite(x)) {
      previous = null;
      continue;
    }

    const point = { x, y };
    if (previous && inBounds(previous, bounds) && inBounds(point, bounds)) {
      segments.push(makeSegment(previous, point));
    }

    previous = point;
  }

  return { segments };
}

function interpolateEdge(valueA: number, valueB: number) {
  const delta = valueB - valueA;
  if (Math.abs(delta) < 1e-8) {
    return 0.5;
  }
  return (0 - valueA) / delta;
}

function marchingSquareSegments(
  equation: ParsedEquation,
  bounds: BoardBounds,
  config: SamplingConfig,
) {
  const columns = config.implicitColumns;
  const rows = config.implicitRows;
  const values: number[][] = [];

  for (let row = 0; row <= rows; row += 1) {
    const y = bounds.yMin + (bounds.yMax - bounds.yMin) * (row / rows);
    const rowValues: number[] = [];

    for (let column = 0; column <= columns; column += 1) {
      const x = bounds.xMin + (bounds.xMax - bounds.xMin) * (column / columns);
      rowValues.push(equation.evaluate(x, y));
    }

    values.push(rowValues);
  }

  const segments: PlotSegment[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x0 = bounds.xMin + (bounds.xMax - bounds.xMin) * (column / columns);
      const x1 = bounds.xMin + (bounds.xMax - bounds.xMin) * ((column + 1) / columns);
      const y0 = bounds.yMin + (bounds.yMax - bounds.yMin) * (row / rows);
      const y1 = bounds.yMin + (bounds.yMax - bounds.yMin) * ((row + 1) / rows);
      const v0 = values[row][column];
      const v1 = values[row][column + 1];
      const v2 = values[row + 1][column + 1];
      const v3 = values[row + 1][column];

      if ([v0, v1, v2, v3].some((value) => Number.isNaN(value))) {
        continue;
      }

      const intersections: Point[] = [];
      if (v0 === 0 || v1 === 0 || v0 * v1 < 0) {
        const t = interpolateEdge(v0, v1);
        intersections.push({ x: x0 + (x1 - x0) * t, y: y0 });
      }
      if (v1 === 0 || v2 === 0 || v1 * v2 < 0) {
        const t = interpolateEdge(v1, v2);
        intersections.push({ x: x1, y: y0 + (y1 - y0) * t });
      }
      if (v2 === 0 || v3 === 0 || v2 * v3 < 0) {
        const t = interpolateEdge(v2, v3);
        intersections.push({ x: x1 + (x0 - x1) * t, y: y1 });
      }
      if (v3 === 0 || v0 === 0 || v3 * v0 < 0) {
        const t = interpolateEdge(v3, v0);
        intersections.push({ x: x0, y: y1 + (y0 - y1) * t });
      }

      if (intersections.length === 2) {
        segments.push(makeSegment(intersections[0], intersections[1]));
      } else if (intersections.length === 4) {
        segments.push(makeSegment(intersections[0], intersections[1]));
        segments.push(makeSegment(intersections[2], intersections[3]));
      }
    }
  }

  return { segments };
}

function findStop(blockers: Blob[], segments: PlotSegment[], fallbackStopX: number, totalLength: number) {
  let stopX = fallbackStopX;
  let stopDistance = totalLength;
  let blockerId: string | undefined;
  let traversed = 0;

  for (const segment of segments) {
    const dx = segment.to.x - segment.from.x;
    const dy = segment.to.y - segment.from.y;
    const lengthSquared = dx * dx + dy * dy;

    for (const blocker of blockers) {
      const t =
        lengthSquared === 0
          ? 0
          : Math.max(
              0,
              Math.min(
                1,
                ((blocker.position.x - segment.from.x) * dx +
                  (blocker.position.y - segment.from.y) * dy) /
                  lengthSquared,
              ),
            );
      const px = segment.from.x + dx * t;
      const py = segment.from.y + dy * t;
      const near = Math.hypot(blocker.position.x - px, blocker.position.y - py);

      if (near <= blocker.radius) {
        const hitDistance = traversed + segment.length * t;
        if (hitDistance < stopDistance) {
          stopDistance = hitDistance;
          stopX = px;
          blockerId = blocker.id;
        }
      }
    }

    traversed += segment.length;
  }

  return { stopX, stopDistance, blockerId };
}

export function plotShot(
  equation: ParsedEquation,
  bounds: BoardBounds,
  blobs: Blob[],
  sampling: SamplingConfig,
): PlottedShot {
  const base =
    equation.kind === "y"
      ? buildExplicitYSegments(equation, bounds, sampling)
      : equation.kind === "x"
        ? buildVerticalSegments(equation, bounds, sampling)
        : marchingSquareSegments(equation, bounds, sampling);

  const segments = base.segments
    .filter((segment) => segment.length < 4)
    .sort((left, right) => left.revealX - right.revealX || left.from.y - right.from.y);
  const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0);
  const blockers = blobs.filter((blob) => blob.kind === "blocker");
  const { stopX, stopDistance, blockerId } = findStop(blockers, segments, bounds.xMax, totalLength);

  return {
    equation,
    segments,
    totalLength,
    stopDistance,
    stopX,
    stopBlockerId: blockerId,
  };
}
