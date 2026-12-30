import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EQUATION_FAMILIES } from "../src/game/analytics-contract.ts";
import { MODE_CONFIGS } from "../src/game/config.ts";
import { themes } from "../src/themes.ts";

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

const columns = new Set(readRows("PRAGMA table_info(daily_game_counts)").map(({ name }) => name));
const hasState = columns.has("us_state");
const hasDropoff = columns.has("visits");
const hasFamilies = columns.has("family_constant");
const hasDailyChallenges = readRows("PRAGMA table_info(daily_challenge_counts)").length > 0;
const familyLabels = {
  constant: "Constant", line: "Line", quadratic: "Quadratic",
  higher_polynomial: "Higher polynomial", implicit: "Implicit", other: "Other",
};
const familyFields = EQUATION_FAMILIES.map((family) => `family_${family}`);
const dropoffFields = [
  "visits", "mode_changes", "resets_untouched", "resets_in_progress", "resets_won",
  "reset_attempts", "reset_remaining", "attempts_3", "attempts_6", "attempts_10",
  "remaining_8", "remaining_4", "remaining_1",
];
const query = `
  WITH period AS (
    SELECT * FROM daily_game_counts
    WHERE day BETWEEN '${firstDay}' AND '${lastDay}' AND (starts > 0 OR completions > 0)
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

const dropoff = hasDropoff ? readRows(`
  WITH themed AS (
    SELECT mode, SUM(starts) AS starts FROM daily_theme_counts
    WHERE day BETWEEN '${firstDay}' AND '${lastDay}' GROUP BY mode
  )
  SELECT game.mode, COALESCE(themed.starts, 0) AS tracked_starts,
         ${dropoffFields.map((key) => `SUM(game.${key}) AS ${key}`).join(", ")}
  FROM daily_game_counts AS game LEFT JOIN themed USING (mode)
  WHERE day BETWEEN '${firstDay}' AND '${lastDay}'
  GROUP BY game.mode ORDER BY game.mode;
`) : [];
const themeCounts = hasDropoff ? readRows(`
  SELECT theme, SUM(starts) AS starts, SUM(switches) AS switches
  FROM daily_theme_counts WHERE day BETWEEN '${firstDay}' AND '${lastDay}'
  GROUP BY theme ORDER BY starts DESC, switches DESC, theme;
`) : [];

const families = hasFamilies ? readRows(`
  SELECT mode, ${familyFields.map((key) => `SUM(${key}) AS ${key}`).join(", ")},
         SUM(trig_attempts) AS trig_attempts
  FROM daily_game_counts WHERE day BETWEEN '${firstDay}' AND '${lastDay}'
  GROUP BY mode HAVING ${familyFields.map((key) => `SUM(${key})`).join(" + ")} > 0
  ORDER BY mode;
`) : [];

const dailyChallenges = hasDailyChallenges ? readRows(`
  SELECT puzzle, starts, wins, out_of_shots, result_copies
  FROM daily_challenge_counts
  WHERE puzzle BETWEEN '${firstDay}' AND '${lastDay}'
  ORDER BY puzzle DESC;
`) : [];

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
const percentage = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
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

function countTable(title, labelHeader, rows, labelFor, fields) {
  return `
    <section>
      <h2>${title}</h2>
      <div class="table-scroll">
        <table class="counts" aria-label="${title}">
          <thead><tr><th scope="col">${labelHeader}</th>${fields.map(([label]) =>
            `<th scope="col">${label}</th>`).join("")}</tr></thead>
          <tbody>${rows.map((row) => `<tr>
            <th scope="row">${escapeHtml(labelFor(row))}</th>
            ${fields.map(([, valueFor]) => `<td>${valueFor(row)}</td>`).join("")}
          </tr>`).join("")}</tbody>
        </table>
      </div>
    </section>`;
}

const modeLabel = (mode) => MODE_CONFIGS[mode]?.label ?? mode;
const count = (key) => (row) => number.format(row[key]);
const finished = (row) => row.wins + row.out_of_shots;
const rate = (numerator, denominator) => denominator && numerator <= denominator
  ? percentage.format(numerator / denominator)
  : "—";
const dailyChallengeReport = dailyChallenges.length
  ? countTable("Daily Challenge", "Puzzle date (UTC)", dailyChallenges, (row) => row.puzzle, [
    ["Starts", count("starts")],
    ["Wins", count("wins")],
    ["Out of shots", count("out_of_shots")],
    ["No finish recorded (est.)", (row) => row.starts >= finished(row)
      ? number.format(row.starts - finished(row))
      : "—"],
    ["Finish rate (est.)", (row) => rate(finished(row), row.starts)],
    ["Results copied", count("result_copies")],
    ["Copy rate (est.)", (row) => rate(row.result_copies, finished(row))],
  ])
  : hasDailyChallenges ? "<section>No daily challenge activity was recorded in this period.</section>" : "";
const resetAverage = (key) => (row) => row.resets_in_progress
  ? decimal.format(row[key] / row.resets_in_progress)
  : "—";
const visits = dropoff.reduce((sum, row) => sum + row.visits, 0);
const dropoffReport = hasDropoff ? `
  ${dropoff.length ? countTable("Page visits and board resets", "Mode", dropoff, (row) => modeLabel(row.mode), [
    ["Page visits", count("visits")],
    ["Mode changes in", count("mode_changes")],
    ["New board clicks", (row) => number.format(row.resets_untouched + row.resets_in_progress + row.resets_won)],
    ["Untouched", count("resets_untouched")],
    ["In progress", count("resets_in_progress")],
    ["Won", count("resets_won")],
    ["Avg. attempts at in-progress reset", resetAverage("reset_attempts")],
    ["Avg. targets left at in-progress reset", resetAverage("reset_remaining")],
  ]) : ""}
  ${dropoff.length ? countTable("Milestone reach by mode", "Mode", dropoff, (row) => modeLabel(row.mode), [
    ["Starts with milestone tracking", count("tracked_starts")],
    ["3 attempts", count("attempts_3")],
    ["6 attempts", count("attempts_6")],
    ["10 attempts", count("attempts_10")],
    ["≤8 targets left", count("remaining_8")],
    ["≤4 targets left", count("remaining_4")],
    ["≤1 target left", count("remaining_1")],
  ]) : ""}
  ${themeCounts.length ? countTable("Theme usage", "Theme", themeCounts,
    (row) => themes.find(({ id }) => id === row.theme)?.name ?? row.theme, [
      ["Board starts", count("starts")], ["Switches to theme", count("switches")],
    ]) : ""}
` : "<section>Visit, reset, milestone, and theme counts are unavailable before the drop-off migration.</section>";

const familyReport = families.length
  ? countTable("Equation families by mode", "Mode", families, (row) => modeLabel(row.mode), [
    ["Classified attempts", (row) => number.format(familyFields.reduce((sum, key) => sum + row[key], 0))],
    ...EQUATION_FAMILIES.map((family) => [familyLabels[family], count(`family_${family}`)]),
    ["With trig (overlaps families)", count("trig_attempts")],
  ])
  : hasFamilies ? "<section>No classified attempts were recorded in this period.</section>" : "";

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
  .table-scroll { overflow-x: auto; }
  .counts td { width: auto; }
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
    ${hasDropoff ? stat("Page visits", number.format(visits)) : ""}
    ${stat("Starts", number.format(totals.starts))}
    ${stat("Completions", number.format(totals.completions))}
    ${stat("Average shots per win", perWin(totals.shots))}
    ${stat("Average minutes per win", perWin(totals.seconds / 60))}
  </dl>
  ${dailyChallengeReport}
  ${totals.starts || totals.completions ? `
    ${chart("Daily activity", "UTC day", trend)}
    <div class="breakdowns">
      ${chart("By country", "Country", groups("country"), (code) =>
        code === "XX" ? "Unknown" : countryNames.of(code))}
      ${chart("By U.S. state", "State", groups("us_state"), (code) => code || "Unknown state")}
      ${chart("By mode", "Mode", groups("mode"), modeLabel)}
    </div>` : "<section>No starts or completions were recorded in this period.</section>"}
  ${dropoffReport}
  ${familyReport}
  <footer>Counts are approximate. Starts, completions, and milestones are recorded independently.
    Daily runs with no recorded finish may still be in progress. Copy counts measure copies made in the game.
    Drop-off and theme counts cover the updated client only.</footer>
</main>
</html>
`;

const outputDirectory = new URL("./.wrangler/", import.meta.url);
mkdirSync(outputDirectory, { recursive: true });
const outputFile = new URL(values.local ? "usage-local.html" : "usage.html", outputDirectory);
writeFileSync(outputFile, report);
console.log(`Report saved to ${fileURLToPath(outputFile)}`);
