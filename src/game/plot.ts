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
  strokePoints: Point[];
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

function sampleSegment(from: Point, to: Point, subdivisions: number) {
  const points: Point[] = [];
  for (let step = 0; step <= subdivisions; step += 1) {
    const t = step / subdivisions;
    points.push({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    });
  }
  return points;
}

function makeSegment(from: Point, to: Point): PlotSegment {
  return {
    from,
    to,
    revealX: (from.x + to.x) / 2,
  };
}

function buildExplicitYSegments(
  equation: ParsedEquation,
  bounds: BoardBounds,
  config: SamplingConfig,
) {
  const segments: PlotSegment[] = [];
  const strokePoints: Point[] = [];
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
      strokePoints.push(...sampleSegment(previous, point, 2));
    }

    previous = point;
  }

  return { segments, strokePoints };
}

function buildVerticalSegments(
  equation: ParsedEquation,
  bounds: BoardBounds,
  config: SamplingConfig,
) {
  const segments: PlotSegment[] = [];
  const strokePoints: Point[] = [];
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
      strokePoints.push(...sampleSegment(previous, point, 2));
    }

    previous = point;
  }

  return { segments, strokePoints };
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
  const strokePoints: Point[] = [];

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
        strokePoints.push(...sampleSegment(intersections[0], intersections[1], 3));
      } else if (intersections.length === 4) {
        segments.push(makeSegment(intersections[0], intersections[1]));
        segments.push(makeSegment(intersections[2], intersections[3]));
        strokePoints.push(...sampleSegment(intersections[0], intersections[1], 3));
        strokePoints.push(...sampleSegment(intersections[2], intersections[3], 3));
      }
    }
  }

  return { segments, strokePoints };
}

function distancePointToSegment(point: Point, from: Point, to: Point) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;

  if (dx === 0 && dy === 0) {
    return Math.hypot(point.x - from.x, point.y - from.y);
  }

  const t = Math.max(
    0,
    Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy)),
  );
  const px = from.x + dx * t;
  const py = from.y + dy * t;
  return Math.hypot(point.x - px, point.y - py);
}

function findStop(blockers: Blob[], segments: PlotSegment[], fallbackStopX: number) {
  let stopX = fallbackStopX;
  let blockerId: string | undefined;

  for (const blocker of blockers) {
    for (const segment of segments) {
      const near = distancePointToSegment(blocker.position, segment.from, segment.to);
      if (near <= blocker.radius && segment.revealX < stopX) {
        stopX = segment.revealX;
        blockerId = blocker.id;
      }
    }
  }

  return { stopX, blockerId };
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

  const segments = base.segments.filter((segment) => segmentLength(segment.from, segment.to) < 4);
  const blockers = blobs.filter((blob) => blob.kind === "blocker");
  const { stopX, blockerId } = findStop(blockers, segments, bounds.xMax);

  return {
    equation,
    segments,
    strokePoints: base.strokePoints,
    stopX,
    stopBlockerId: blockerId,
  };
}
