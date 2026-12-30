import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MODE_CONFIGS } from "../game/config";
import { formatDailyDay, previousDay } from "../game/daily-challenge";
import { readRecentDailyResults } from "../game/daily-run";
import { loadDailySummary, loadWorldwideGames, type DailySummary } from "../game/public-stats";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface StatsProps {
  endpoint: string | undefined;
  today: string;
  bestScores: Record<string, number | undefined>;
  percentileFor: (score: number, modeId: string) => number | undefined;
  onClose: () => void;
}

export function Stats({ endpoint, today, bestScores, percentileFor, onClose }: StatsProps) {
  const [view, setView] = useState<"yesterday" | "device">("yesterday");
  const [worldwideGames, setWorldwideGames] = useState<number>();

  useEffect(() => {
    const controller = new AbortController();
    void loadWorldwideGames(endpoint, controller.signal).then((count) => {
      if (!controller.signal.aborted) setWorldwideGames(count);
    });
    return () => controller.abort();
  }, [endpoint]);

  return (
    <Modal title="Stats" onClose={onClose}>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Stats views">
        <Button aria-pressed={view === "yesterday"} onClick={() => setView("yesterday")}>Yesterday</Button>
        <Button aria-pressed={view === "device"} onClick={() => setView("device")}>On this device</Button>
      </div>
      {view === "yesterday" ? (
        <YesterdayStats key={today} endpoint={endpoint} day={previousDay(today)} />
      ) : (
        <DeviceStats today={today} bestScores={bestScores} percentileFor={percentileFor} />
      )}
      {worldwideGames !== undefined ? (
        <p className="mt-3 text-sm text-muted">{worldwideGames.toLocaleString()} Practice games played worldwide</p>
      ) : null}
    </Modal>
  );
}

function YesterdayStats({ endpoint, day }: { endpoint: string | undefined; day: string }) {
  const [result, setResult] = useState<{ summary?: DailySummary }>();

  useEffect(() => {
    const controller = new AbortController();
    void loadDailySummary(endpoint, day, controller.signal).then((summary) => {
      if (!controller.signal.aborted) setResult({ summary });
    });
    return () => controller.abort();
  }, [endpoint, day]);

  return (
    <section className="mt-4" aria-label="Yesterday’s Daily Challenge">
      <h3 className="mb-2 text-sm font-bold">Daily Challenge <time className="ml-1 font-normal text-muted" dateTime={day}>{formatDailyDay(day)}</time></h3>
      {result?.summary ? (
        <>
          <dl className="grid gap-1.5">
            <RecordRow label="Reported starts">{result.summary.starts.toLocaleString()}</RecordRow>
            <RecordRow label="Reported clears">{result.summary.wins.toLocaleString()}</RecordRow>
          </dl>
          <p className="mt-3 text-sm text-muted">Approximate totals from players who share gameplay statistics.</p>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted" role="status">
          {endpoint && !result ? "Loading yesterday’s stats…" : "Yesterday’s stats are unavailable."}
        </p>
      )}
    </section>
  );
}

function DeviceStats({ today, bestScores, percentileFor }: Pick<StatsProps, "today" | "bestScores" | "percentileFor">) {
  const recentResults = useMemo(() => readRecentDailyResults(today), [today]);

  return (
    <>
      <section className="mt-4">
        <h3 className="mb-2 text-sm font-bold">Recent Daily results</h3>
        {recentResults.length > 0 ? (
          <dl className="grid gap-1.5">
            {recentResults.map(({ day, status, shotCount, score }) => (
              <RecordRow key={day} label={<time dateTime={day}>{formatDailyDay(day)}</time>}>
                {status}
                <small className="font-normal text-muted">{shotCount} {shotCount === 1 ? "shot" : "shots"} · {score} points</small>
              </RecordRow>
            ))}
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted">No recent Daily results saved here.</p>
        )}
      </section>
      <section className="mt-4">
        <h3 className="mb-2 text-sm font-bold">Practice bests</h3>
        <dl className="grid gap-1.5">
          {Object.values(MODE_CONFIGS).map(({ id, label }) => {
            const score = bestScores[id];
            const percentile = score === undefined ? undefined : percentileFor(score, id);
            return (
              <RecordRow key={id} label={label}>
                {score ?? "No wins yet"}
                {percentile !== undefined ? <small className="font-normal text-muted">Estimated global percentile · {percentile}%</small> : null}
              </RecordRow>
            );
          })}
        </dl>
      </section>
    </>
  );
}

function RecordRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="grid text-right font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
