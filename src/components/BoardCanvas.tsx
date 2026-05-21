import { useEffect, useMemo, useRef, useState } from "react";
import type { Blob, BoardBounds, PlotSegment } from "../game/types";

interface BoardCanvasProps {
  bounds: BoardBounds;
  blobs: Blob[];
  animatedBlobs?: Blob[];
  segments: PlotSegment[];
  progressX: number | null;
  width?: number;
  height?: number;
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
  ctx.strokeStyle = "rgba(210, 232, 193, 0.08)";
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

function drawAxes(ctx: CanvasRenderingContext2D, bounds: BoardBounds, width: number, height: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(244, 255, 177, 0.3)";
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

  ctx.restore();
}

function drawBlob(
  ctx: CanvasRenderingContext2D,
  blob: Blob,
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

  if (blob.kind === "target") {
    gradient.addColorStop(0, "rgba(233, 255, 166, 1)");
    gradient.addColorStop(1, "rgba(80, 188, 81, 0.92)");
  } else {
    gradient.addColorStop(0, "rgba(183, 233, 255, 1)");
    gradient.addColorStop(1, "rgba(53, 121, 207, 0.94)");
  }

  ctx.save();
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = blob.kind === "target" ? "rgba(241,255,186,0.65)" : "rgba(214,239,255,0.75)";
  ctx.stroke();
  ctx.restore();
}

function drawSegments(
  ctx: CanvasRenderingContext2D,
  segments: PlotSegment[],
  progressX: number | null,
  bounds: BoardBounds,
  width: number,
  height: number,
) {
  ctx.save();
  ctx.strokeStyle = "#ffd86b";
  ctx.lineWidth = 2.2;
  ctx.shadowBlur = 12;
  ctx.shadowColor = "rgba(255, 216, 107, 0.55)";

  for (const segment of segments) {
    if (progressX !== null && segment.revealX > progressX) {
      continue;
    }

    const from = worldToCanvas(segment.from.x, segment.from.y, bounds, width, height);
    const to = worldToCanvas(segment.to.x, segment.to.y, bounds, width, height);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  ctx.restore();
}

export function BoardCanvas({
  bounds,
  blobs,
  animatedBlobs,
  segments,
  progressX,
  width = 920,
  height = 620,
}: BoardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [devicePixelRatio, setDevicePixelRatio] = useState(() => window.devicePixelRatio || 1);
  const displayBlobs = animatedBlobs ?? blobs;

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
    background.addColorStop(0, "#172c1e");
    background.addColorStop(1, "#09110b");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    drawGrid(ctx, bounds, width, height);
    drawAxes(ctx, bounds, width, height);
    drawSegments(ctx, segments, progressX, bounds, width, height);

    for (const blob of displayBlobs) {
      drawBlob(ctx, blob, bounds, width, height);
    }
  }, [animatedBlobs, backingSize.height, backingSize.width, blobs, bounds, devicePixelRatio, displayBlobs, height, progressX, segments, width]);

  return (
    <canvas
      ref={canvasRef}
      width={backingSize.width}
      height={backingSize.height}
      style={{
        width: "100%",
        height: "auto",
        display: "block",
        borderRadius: 24,
        border: "1px solid rgba(190, 236, 156, 0.2)",
        boxShadow: "0 30px 60px rgba(0, 0, 0, 0.38)",
      }}
    />
  );
}
