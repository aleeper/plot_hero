import { useEffect, useMemo, useState } from "react";
import { MODE_CONFIGS } from "../game/config";
import { formatDailyDay, previousDay } from "../game/daily-challenge";
import { readRecentDailyResults } from "../game/daily-run";
import { loadDailySummary, loadWorldwideGames, type DailySummary } from "../game/public-stats";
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
      <div className="stats-views" role="group" aria-label="Stats views">
        <button type="button" aria-pressed={view === "yesterday"} onClick={() => setView("yesterday")}>Yesterday</button>
        <button type="button" aria-pressed={view === "device"} onClick={() => setView("device")}>On this device</button>
      </div>
      {view === "yesterday" ? (
        <YesterdayStats key={today} endpoint={endpoint} day={previousDay(today)} />
      ) : (
        <DeviceStats today={today} bestScores={bestScores} percentileFor={percentileFor} />
      )}
      {worldwideGames !== undefined ? (
        <p className="records-note">{worldwideGames.toLocaleString()} Practice games played worldwide</p>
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
    <section className="stats-section" aria-label="Yesterday’s Daily Challenge">
      <h3>Daily Challenge <time dateTime={day}>{formatDailyDay(day)}</time></h3>
      {result?.summary ? (
        <>
          <dl className="personal-records">
            <div>
              <dt>Reported starts</dt>
              <dd>{result.summary.starts.toLocaleString()}</dd>
            </div>
            <div>
              <dt>Reported clears</dt>
              <dd>{result.summary.wins.toLocaleString()}</dd>
            </div>
          </dl>
          <p className="records-note">Approximate totals from players who share gameplay statistics.</p>
        </>
      ) : (
        <p className="records-note" role="status">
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
      <section className="stats-section">
        <h3>Recent Daily results</h3>
        {recentResults.length > 0 ? (
          <dl className="personal-records">
            {recentResults.map(({ day, status, shotCount, score }) => (
              <div key={day}>
                <dt><time dateTime={day}>{formatDailyDay(day)}</time></dt>
                <dd>
                  <strong>{status}</strong>
                  <small>{shotCount} {shotCount === 1 ? "shot" : "shots"} · {score} points</small>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="records-note">No recent Daily results saved here.</p>
        )}
      </section>
      <section className="stats-section">
        <h3>Practice bests</h3>
        <dl className="personal-records">
          {Object.values(MODE_CONFIGS).map(({ id, label }) => {
            const score = bestScores[id];
            const percentile = score === undefined ? undefined : percentileFor(score, id);
            return (
              <div key={id}>
                <dt>{label}</dt>
                <dd>
                  <strong>{score ?? "No wins yet"}</strong>
                  {percentile !== undefined ? <small>Estimated global percentile · {percentile}%</small> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
    </>
  );
}
