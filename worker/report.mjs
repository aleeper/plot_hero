import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { local: { type: "boolean" }, days: { type: "string", default: "30" } },
});
const days = Number(values.days);
if (!Number.isInteger(days) || days < 1 || days > 366) {
  console.error("--days must be a whole number from 1 through 366.");
  process.exit(1);
}

const today = new Date();
const dates = Array.from({ length: days }, (_, index) => {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() + index - days + 1);
  return date.toISOString().slice(0, 10);
});
const firstDay = dates[0];
const lastDay = dates.at(-1);

const workerDirectory = fileURLToPath(new URL("./", import.meta.url));
const wrangler = fileURLToPath(new URL("./node_modules/wrangler/bin/wrangler.js", import.meta.url));
const flags = values.local ? ["--local"] : ["--env", "production", "--remote"];

function readRows(query) {
  const output = execFileSync(process.execPath, [
    wrangler, "d1", "execute", "ANALYTICS_DB", ...flags, "--command", query, "--json",
  ], { cwd: workerDirectory, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const [result] = JSON.parse(output);
  if (!result?.success || !Array.isArray(result.results)) {
    throw new Error("Wrangler did not return report rows.");
  }
  return result.results;
}

const hasState = readRows("PRAGMA table_info(daily_game_counts)").some(({ name }) => name === "us_state");
const query = `
  WITH period AS (
    SELECT * FROM daily_game_counts WHERE day BETWEEN '${firstDay}' AND '${lastDay}'
  )
  SELECT 'day' AS dimension, day AS label, SUM(starts) AS starts, SUM(completions) AS completions,
         SUM(completed_shots) AS shots, SUM(completed_elapsed_seconds) AS seconds
  FROM period GROUP BY day
  UNION ALL
  SELECT 'country', country, SUM(starts), SUM(completions), 0, 0
  FROM period GROUP BY country
  UNION ALL
  SELECT 'mode', mode, SUM(starts), SUM(completions), 0, 0
  FROM period GROUP BY mode
  ${hasState ? `
    UNION ALL
    SELECT 'us_state', us_state, SUM(starts), SUM(completions), 0, 0
    FROM period WHERE country = 'US' GROUP BY us_state
  ` : ""};
`;

const rows = readRows(query);
const daily = new Map(rows.filter((row) => row.dimension === "day")
  .map((row) => [row.label, row]));
const trend = dates.map((date) => daily.get(date) ?? {
  label: date, starts: 0, completions: 0, shots: 0, seconds: 0,
});
const totals = { starts: 0, completions: 0, shots: 0, seconds: 0 };
for (const row of trend) {
  totals.starts += row.starts;
  totals.completions += row.completions;
  totals.shots += row.shots;
  totals.seconds += row.seconds;
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const groups = (dimension) => rows.filter((row) => row.dimension === dimension)
  .sort((a, b) => b.starts - a.starts || b.completions - a.completions || a.label.localeCompare(b.label));

const number = new Intl.NumberFormat("en");
const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function chart(title, labelHeader, rows, labelFor = (label) => label) {
  if (!rows.length) {
    return "";
  }
  const max = Math.max(1, ...rows.map((row) => Math.max(row.starts, row.completions)));
  const cell = (value, kind) => `<td><div class="measure">
    <span class="track" aria-hidden="true"><span class="${kind}" style="width:${value / max * 100}%"></span></span>
    <span>${number.format(value)}</span>
  </div></td>`;
  return `
    <section>
      <h2>${title}</h2>
      <table aria-label="${title}">
        <thead><tr><th scope="col">${labelHeader}</th><th scope="col">Starts</th><th scope="col">Completions</th></tr></thead>
        <tbody>${rows.map((row) => `<tr>
          <th scope="row">${escapeHtml(labelFor(row.label))}</th>
          ${cell(row.starts, "starts")}${cell(row.completions, "completions")}
        </tr>`).join("")}</tbody>
      </table>
    </section>`;
}

function stat(label, value) {
  return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
}
const perWin = (value) => totals.completions ? decimal.format(value / totals.completions) : "—";
const source = values.local ? "Local test data" : "Production data";
const report = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Plot Hero usage</title>
<style>
  :root { color-scheme: light; font: 1rem/1.5 system-ui, sans-serif; color: #172338; background: #f1f5fa; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: clamp(1rem, 4vw, 3rem); }
  main { max-width: 70rem; margin: auto; }
  h1, h2, dl, dd, p { margin: 0; }
  h1 { font-size: clamp(1.8rem, 4vw, 2.5rem); }
  h2 { font-size: 1.15rem; }
  header p, footer { color: #495970; }
  section, dl > div {
    background: white; border: 1px solid #d5dfeb; border-radius: 12px; padding: 1rem;
    min-width: 0;
  }
  dl, .breakdowns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr)); gap: .8rem; }
  dl, .breakdowns, footer, main > section { margin-top: 1rem; }
  dd { font-weight: 700; font-size: 1.55rem; }
  table { border-collapse: collapse; width: 100%; margin-top: .5rem; font-variant-numeric: tabular-nums; }
  th, td { border-bottom: 1px solid #e8edf4; padding: .25rem .35rem; text-align: left; }
  tbody th { font-weight: 500; white-space: nowrap; }
  td { width: 36%; }
  .measure { display: flex; align-items: center; gap: .4rem; }
  .measure > :last-child { min-width: 3ch; text-align: right; }
  .track { flex: 1; height: .52rem; background: #e8edf4; border-radius: 6px; overflow: hidden; }
  .track > span { display: block; height: 100%; border-radius: inherit; }
  .starts { background: #245ab1; }
  .completions { background: #007a6c; }
  @media (max-width: 35rem) {
    .breakdowns { grid-template-columns: 1fr; }
    table { font-size: .85rem; }
    tbody th { white-space: normal; }
  }
</style>
<main>
  <header>
    <h1>Plot Hero usage</h1>
    <p>${source} · ${firstDay} to ${lastDay} UTC</p>
  </header>
  <dl>
    ${stat("Starts", number.format(totals.starts))}
    ${stat("Completions", number.format(totals.completions))}
    ${stat("Average shots per win", perWin(totals.shots))}
    ${stat("Average minutes per win", perWin(totals.seconds / 60))}
  </dl>
  ${totals.starts || totals.completions ? `
    ${chart("Daily activity", "UTC day", trend)}
    <div class="breakdowns">
      ${chart("By country", "Country", groups("country"), (code) =>
        code === "XX" ? "Unknown" : countryNames.of(code))}
      ${chart("By U.S. state", "State", groups("us_state"), (code) => code || "Unknown state")}
      ${chart("By mode", "Mode", groups("mode"), (mode) => mode[0].toUpperCase() + mode.slice(1))}
    </div>` : "<section>No game events were recorded in this period.</section>"}
  <footer>Counts are approximate. Starts and completions are counted independently.</footer>
</main>
</html>
`;

const outputDirectory = new URL("./.wrangler/", import.meta.url);
mkdirSync(outputDirectory, { recursive: true });
const outputFile = new URL(values.local ? "usage-local.html" : "usage.html", outputDirectory);
writeFileSync(outputFile, report);
console.log(`Report saved to ${fileURLToPath(outputFile)}`);
