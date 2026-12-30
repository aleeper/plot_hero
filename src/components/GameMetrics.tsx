import type { ReactNode } from "react";

export function GameMetrics({ score, shots, remaining }: {
  score: number;
  shots: ReactNode;
  remaining: number;
}) {
  return (
    <dl className="flex shrink-0 divide-x divide-line rounded-lg border border-line bg-ink/55">
      <Metric label="Score" value={score} emphasize />
      <Metric label="Shots" value={shots} />
      <Metric label={<><span className="sr-only">Globs </span>Left</>} value={remaining} />
    </dl>
  );
}

function Metric({ label, value, emphasize }: { label: ReactNode; value: ReactNode; emphasize?: boolean }) {
  return (
    <div className="grid min-w-10 justify-items-center gap-0.5 px-1.5 py-1 sm:min-w-16 sm:px-3 short-landscape:flex short-landscape:min-w-10 short-landscape:flex-1 short-landscape:items-center short-landscape:justify-center short-landscape:gap-1 short-landscape:px-1.5">
      <dt className="text-[0.65rem] leading-none font-semibold text-muted">{label}</dt>
      <dd className={`font-mono text-sm leading-tight font-bold tabular-nums sm:text-base ${emphasize ? "text-accent" : "text-white"}`}>{value}</dd>
    </div>
  );
}
