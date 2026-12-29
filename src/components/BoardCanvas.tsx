import type { Theme } from "../themes";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Blob,
  BoardBounds,
  DestroyedMarker,
  PlotSegment,
  Point,
  StoredGraph,
} from "../game/types";

interface BoardCanvasProps {
  theme: Theme;
  bounds: BoardBounds;
  blobs: Blob[];
  markers: DestroyedMarker[];
  storedGraphs: StoredGraph[];
  activeSegments: PlotSegment[];
  activeProgressDistance: number | null;
  activeExplosionIds?: string[];
  width?: number;
  height?: number;
}

interface RenderSegment {
  from: Point;
  to: Point;
  canvasFrom: Point;
  canvasTo: Point;
  length: number;
}

function worldToCanvas(x: number, y: number, bounds: BoardBounds, width: number, height: number) {
  const px = ((x - bounds.xMin) / (bounds.xMax - bounds.xMin)) * width;
  const py = height - ((y - bounds.yMin) / (bounds.yMax - bounds.yMin)) * height;
  return { x: px, y: py };
}

function radiusToPixels(radius: number, bounds: BoardBounds, width: number) {
  return (radius / (bounds.xMax - bounds.xMin)) * width;
}

function drawGrid(ctx: CanvasRenderingContext2D, bounds: BoardBounds, width: number, height: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(220, 235, 255, 0.14)";
  ctx.lineWidth = 1;

  for (let x = Math.ceil(bounds.xMin); x <= bounds.xMax; x += 1) {
    const from = worldToCanvas(x, bounds.yMin, bounds, width, height);
    const to = worldToCanvas(x, bounds.yMax, bounds, width, height);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  for (let y = Math.ceil(bounds.yMin); y <= bounds.yMax; y += 1) {
    const from = worldToCanvas(bounds.xMin, y, bounds, width, height);
    const to = worldToCanvas(bounds.xMax, y, bounds, width, height);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAxes(labelSize: number, ctx: CanvasRenderingContext2D, bounds: BoardBounds, width: number, height: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(225, 239, 255, 0.3)";
  ctx.lineWidth = 1.4;

  const yAxisTop = worldToCanvas(0, bounds.yMax, bounds, width, height);
  const yAxisBottom = worldToCanvas(0, bounds.yMin, bounds, width, height);
  ctx.beginPath();
  ctx.moveTo(yAxisTop.x, yAxisTop.y);
  ctx.lineTo(yAxisBottom.x, yAxisBottom.y);
  ctx.stroke();

  const xAxisLeft = worldToCanvas(bounds.xMin, 0, bounds, width, height);
  const xAxisRight = worldToCanvas(bounds.xMax, 0, bounds, width, height);
  ctx.beginPath();
  ctx.moveTo(xAxisLeft.x, xAxisLeft.y);
  ctx.lineTo(xAxisRight.x, xAxisRight.y);
  ctx.stroke();

  const origin = worldToCanvas(0, 0, bounds, width, height);
  const xMajorTicks = [-10, -5, 5, 10];
  const yMajorTicks = [-8, -5, 5, 8];

  ctx.strokeStyle = "rgba(225, 239, 255, 0.55)";
  ctx.fillStyle = "rgba(244, 249, 236, 0.82)";
  ctx.font = `600 ${labelSize}px "Avenir Next", "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  for (const x of xMajorTicks) {
    const point = worldToCanvas(x, 0, bounds, width, height);
    const tickSize = Math.abs(x) === 10 ? 12 : 9;
    ctx.beginPath();
    ctx.moveTo(point.x, origin.y - tickSize);
    ctx.lineTo(point.x, origin.y + tickSize);
    ctx.stroke();

    if (Math.abs(x) === 10) {
      const inset = ctx.measureText(String(x)).width / 2 + 5;
      ctx.fillText(String(x), Math.max(inset, Math.min(width - inset, point.x)), origin.y + 12);
    }
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  for (const y of yMajorTicks) {
    const point = worldToCanvas(0, y, bounds, width, height);
    const tickSize = Math.abs(y) === 8 ? 12 : 9;
    ctx.beginPath();
    ctx.moveTo(origin.x - tickSize, point.y);
    ctx.lineTo(origin.x + tickSize, point.y);
    ctx.stroke();

    if (Math.abs(y) === 8) {
      ctx.fillText(String(y), origin.x + 12, point.y);
    }
  }

  ctx.restore();
}

// Draw in units of the collision radius. Decorations never enter the game model.
function drawSymbol(ctx: CanvasRenderingContext2D, motif: Theme["motif"] | "blocker") {
  ctx.fillStyle = "white";
  if (motif === "blocker") {
    ctx.fillRect(-0.6, -0.15, 1.2, 0.3);
  } else if (motif === "star") {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5;
      const r = i % 2 ? 0.33 : 0.75;
      ctx.lineTo(Math.sin(angle) * r, -Math.cos(angle) * r);
    }
    ctx.fill();
  } else if (motif === "ornament") {
    ctx.fillStyle = "#ffe299";
    ctx.fillRect(-0.32, -1.23, 0.64, 0.28);
    ctx.fillRect(-0.98, -0.11, 1.96, 0.22);
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(-0.36, -0.45, 0.14, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "#1b102e";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.1, 0);
      ctx.lineTo(side * 0.68, -0.42);
      ctx.lineTo(side * 0.52, 0.1);
      ctx.fill();
    }
    if (motif === "pumpkin") {
      ctx.beginPath();
      ctx.arc(0, 0.23, 0.46, 0, Math.PI);
      ctx.fill();
    }
  }
}

function drawBlob(
  ctx: CanvasRenderingContext2D,
  blob: Blob,
  theme: Theme,
  bounds: BoardBounds,
  width: number,
  height: number,
) {
  const center = worldToCanvas(blob.position.x, blob.position.y, bounds, width, height);
  const radius = radiusToPixels(blob.radius, bounds, width);

  const gradient = ctx.createRadialGradient(
    center.x - radius * 0.25,
    center.y - radius * 0.3,
    radius * 0.2,
    center.x,
    center.y,
    radius,
  );

  const target = blob.kind === "target";
  gradient.addColorStop(0, target ? theme.highlight : "#96ccff");
  gradient.addColorStop(1, target ? theme.target : theme.blocker);

  ctx.save();
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#ffffffcb";
  ctx.stroke();
  ctx.translate(center.x, center.y);
  ctx.scale(radius, radius);
  drawSymbol(ctx, target ? theme.motif : "blocker");
  ctx.restore();
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  marker: DestroyedMarker,
  bounds: BoardBounds,
  width: number,
  height: number,
) {
  const center = worldToCanvas(marker.position.x, marker.position.y, bounds, width, height);
  const radius = radiusToPixels(marker.radius, bounds, width);

  ctx.save();
  ctx.fillStyle = "rgba(255, 218, 109, 0.12)";
  ctx.strokeStyle = "rgba(255, 207, 92, 0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius * 0.84, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 241, 193, 0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(center.x - radius * 0.85, center.y - radius * 0.2);
  ctx.lineTo(center.x + radius * 0.8, center.y + radius * 0.15);
  ctx.moveTo(center.x - radius * 0.3, center.y + radius * 0.85);
  ctx.lineTo(center.x + radius * 0.26, center.y - radius * 0.8);
  ctx.stroke();
  ctx.restore();
}

function drawExplosion(
  ctx: CanvasRenderingContext2D,
  marker: DestroyedMarker,
  bounds: BoardBounds,
  width: number,
  height: number,
) {
  const center = worldToCanvas(marker.position.x, marker.position.y, bounds, width, height);
  const radius = radiusToPixels(marker.radius, bounds, width);

  ctx.save();
  ctx.shadowColor = "rgba(255, 214, 87, 0.6)";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = "rgba(255, 228, 132, 0.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius * 1.35, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 248, 211, 0.9)";
  ctx.lineWidth = 2;
  for (let index = 0; index < 8; index += 1) {
    const angle = (Math.PI * 2 * index) / 8;
    const inner = radius * 0.5;
    const outer = radius * 1.7;
    ctx.beginPath();
    ctx.moveTo(center.x + Math.cos(angle) * inner, center.y + Math.sin(angle) * inner);
    ctx.lineTo(center.x + Math.cos(angle) * outer, center.y + Math.sin(angle) * outer);
    ctx.stroke();
  }

  ctx.restore();
}

function projectSegments(
  segments: PlotSegment[],
  bounds: BoardBounds,
  width: number,
  height: number,
): RenderSegment[] {
  return segments.map((segment) => ({
    from: segment.from,
    to: segment.to,
    length: segment.length,
    canvasFrom: worldToCanvas(segment.from.x, segment.from.y, bounds, width, height),
    canvasTo: worldToCanvas(segment.to.x, segment.to.y, bounds, width, height),
  }));
}

function drawSegments(
  ctx: CanvasRenderingContext2D,
  segments: RenderSegment[],
  progressDistance: number | null,
  style: {
    strokeStyle: string;
    lineWidth: number;
    shadowBlur?: number;
    shadowColor?: string;
    globalAlpha?: number;
    tinsel?: boolean;
  },
) {
  if (progressDistance === null || progressDistance <= 0) {
    return;
  }

  ctx.save();
  ctx.strokeStyle = style.strokeStyle;
  ctx.lineWidth = style.lineWidth;
  ctx.shadowBlur = style.shadowBlur ?? 0;
  ctx.shadowColor = style.shadowColor ?? "transparent";
  ctx.globalAlpha = style.globalAlpha ?? 1;

  let remaining = progressDistance;
  let previous: Point | undefined;
  ctx.beginPath();

  for (const segment of segments) {
    if (remaining <= 0) {
      break;
    }

    const from = segment.canvasFrom;
    let to = segment.canvasTo;

    if (remaining < segment.length) {
      const t = remaining / segment.length;
      to = {
        x: segment.canvasFrom.x + (segment.canvasTo.x - segment.canvasFrom.x) * t,
        y: segment.canvasFrom.y + (segment.canvasTo.y - segment.canvasFrom.y) * t,
      };
    }

    if (previous?.x !== from.x || previous.y !== from.y) {
      ctx.moveTo(from.x, from.y);
    }
    ctx.lineTo(to.x, to.y);
    previous = to;

    remaining -= segment.length;
  }

  if (previous) {
    ctx.lineJoin = "round";
    ctx.stroke();
    if (style.tinsel) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "white";
      ctx.lineWidth = 5;
      ctx.setLineDash([1, 4]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function BoardCanvas({
  theme,
  bounds,
  blobs,
  markers,
  storedGraphs,
  activeSegments,
  activeProgressDistance,
  activeExplosionIds = [],
  width = 840,
  height = 680,
}: BoardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [devicePixelRatio, setDevicePixelRatio] = useState(() => window.devicePixelRatio || 1);
  const [displayWidth, setDisplayWidth] = useState(width);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => setDisplayWidth(entry.contentRect.width));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  const activeExplosions = useMemo(
    () => new Set(activeExplosionIds),
    [activeExplosionIds],
  );

  useEffect(() => {
    const onResize = () => setDevicePixelRatio(window.devicePixelRatio || 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const backingSize = useMemo(
    () => ({
      width: Math.floor(width * devicePixelRatio),
      height: Math.floor(height * devicePixelRatio),
    }),
    [devicePixelRatio, height, width],
  );
  const projectedActiveSegments = useMemo(
    () => projectSegments(activeSegments, bounds, width, height),
    [activeSegments, bounds, height, width],
  );
  const projectedStoredGraphs = useMemo(
    () =>
      storedGraphs.map((graph) => ({
        ...graph,
        renderedSegments: projectSegments(graph.segments, bounds, width, height),
      })),
    [bounds, height, storedGraphs, width],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const background = ctx.createLinearGradient(0, 0, 0, height);
    background.addColorStop(0, theme.sky);
    background.addColorStop(1, theme.ink);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    drawGrid(ctx, bounds, width, height);
    const labelSize = Math.max(13, Math.min(36, 11 * width / displayWidth));
    drawAxes(labelSize, ctx, bounds, width, height);

    for (const graph of projectedStoredGraphs) {
      drawSegments(ctx, graph.renderedSegments, graph.visibleDistance, {
        strokeStyle: theme.accent,
        tinsel: theme.tinsel,
        lineWidth: 1.6,
        shadowBlur: 0,
        globalAlpha: 0.72,
      });
    }

    drawSegments(ctx, projectedActiveSegments, activeProgressDistance, {
      strokeStyle: theme.accent,
      tinsel: theme.tinsel,
      lineWidth: 2.2,
      shadowBlur: 12,
      shadowColor: theme.accent,
    });

    for (const marker of markers) {
      drawMarker(ctx, marker, bounds, width, height);
    }

    for (const blob of blobs) {
      drawBlob(ctx, blob, theme, bounds, width, height);
    }

    for (const marker of markers) {
      if (activeExplosions.has(marker.id)) {
        drawExplosion(ctx, marker, bounds, width, height);
      }
    }
  }, [
    theme,
    displayWidth,
    activeExplosions,
    backingSize.height,
    backingSize.width,
    blobs,
    bounds,
    devicePixelRatio,
    height,
    markers,
    activeProgressDistance,
    projectedActiveSegments,
    projectedStoredGraphs,
    width,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={backingSize.width}
      height={backingSize.height}
      style={{
        width: "100%",
        height: "auto",
        display: "block",
        cursor: "crosshair",
        borderRadius: 24,
        border: "1px solid var(--panel-border)",
        boxShadow: "0 30px 60px rgba(0, 0, 0, 0.38)",
      }}
    />
  );
}
