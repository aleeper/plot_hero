# Plot Hero analytics

See the [analytics design](ANALYTICS.md) for event definitions, stored fields, and reporting limits.

## Local setup and verification

Use Node 22.18 or later. From the repository root, run `npm ci` and `npm run test:analytics`.
In a second terminal, set up a fresh local D1 database and start Wrangler.

```sh
cd worker
npm ci
npm run wrangler -- d1 migrations apply ANALYTICS_DB --local
npm run dev
```

Start the game from the repository root with the loopback-only development endpoint.

```sh
VITE_LOCAL_ANALYTICS_URL=http://127.0.0.1:8787/events npm run dev -- --host 127.0.0.1 --port 4173
```

Use a fresh local database for controlled counts. Generate the private report with `--local`
before play and confirm it is empty. Then check the following.

1. Load the game, refresh once, and click **New board** on an untouched board. Expect two visits
   and one untouched reset in Normal mode, with zero starts. Submit an invalid equation and reset
   again. Only the untouched reset count should increase.
2. On the next board, accept three shots, undo one, and click **New board**. Expect one start, one
   reach of the three-attempt milestone, and one in-progress reset with three attempts. The reset
   uses the targets left after undo.
3. Win a board. Expect one completion and a count at each target milestone for that board. If a
   shot crosses multiple thresholds, each gets one count. Undo and replay the winning shot.
   The completion and target milestone counts should stay the same. A reset after undoing the
   win is in progress until the board is won again.
4. Select a different mode and a different theme. Expect separate mode-change and destination
   theme-switch counts. The next started board contributes to the theme in use when the first
   shot is accepted.
5. Open a second tab, turn off reporting there, and play and refresh the first tab. Confirm
   the checkbox syncs and the counts stay fixed after opting out. Local high scores still work.
6. Re-enable reporting and start a fresh board in Expert mode. Accept `y = x^2 + cos(0)` and
   `x^2 + y^2 = 25`, then click **New board** on the unfinished board. Expect one quadratic, one
   implicit equation, and one overlapping trig count in Expert. Undoing an accepted shot before
   the reset should give the same family totals.

To verify the upgrade, seed known totals on a database at migration `0002`. Apply `0003` locally
and confirm the country, U.S. state, start, and completion totals match the earlier report.
Repeat with a database at migration `0003` to verify that `0004` preserves the existing counters
and initializes family counts at zero. Test counters stay in the local D1 emulator under
`worker/.wrangler/`. Use a separate checkout if you already have local data you want to keep.

## Cloudflare setup

In `worker/`, sign in to Wrangler and inspect the account before creating anything.

```sh
npm run wrangler -- login --scopes account:read user:read workers_scripts:write d1:write --use-keyring
npm run wrangler -- whoami
npm run wrangler -- d1 list
npm run wrangler -- deployments list --env production
```

In the [Cloudflare dashboard](https://dash.cloudflare.com/), confirm Workers Free and check **Workers & Pages**
for a `workers.dev` subdomain. Register one if it is missing. Use the same account throughout.
If Wrangler lists multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` in your terminal to select one.
If a `plot-hero-analytics` Worker already exists, confirm it belongs to this project before
deploying over it. Reuse the project's existing `plot-hero-analytics` D1 database. If absent, create it.

```sh
npm run wrangler -- d1 create plot-hero-analytics --binding ANALYTICS_DB --env production --update-config=false
```

Set the production `database_id` in [wrangler.jsonc](wrangler.jsonc) to the D1 UUID returned by Cloudflare.
The UUID and Worker URL are resource identifiers. Keep OAuth credentials and any API token outside
this repository and out of the Pages build.

```sh
npm run wrangler -- d1 migrations apply ANALYTICS_DB --env production --remote
npm run wrangler -- deploy --env production
npm run wrangler -- d1 execute ANALYTICS_DB --env production --remote --command "$(cat counts.sql)"
```

Check that the production query shows an empty table on a fresh deployment. Confirm the deployed
route accepts preflight from the Pages origin before connecting the site. This check writes no rows.

When rolling out U.S. state reporting to an existing deployment, publish the updated privacy notice
first. Apply the D1 migration immediately before deploying the updated Worker. The migration
preserves earlier U.S. totals under **Unknown state**. Reporting pauses between those two steps.

```sh
curl -i -X OPTIONS 'https://plot-hero-analytics.adamleeper-cloudflare.workers.dev/events' \
  -H 'Origin: https://www.adamleeper.com' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type'
```

Expect HTTP 204 and `Access-Control-Allow-Origin: https://www.adamleeper.com`. Repeat with
`Origin: http://127.0.0.1:4173` and expect HTTP 403.

## Enable reporting and query counts

After local verification and the read-only production checks, set the public
`VITE_ANALYTICS_URL` repository Actions variable in GitHub to the deployed Worker URL including
`/events`. The next GitHub Pages build picks it up and publishes the Privacy notice along with
the game. Production builds report only on the game's published HTTPS origin,
`https://www.adamleeper.com`. Local development uses
a separate loopback setting and local D1 database. The Worker deploy is separate from Pages.

For the public statistics rollout, apply migration `0005_public_stats.sql` before deploying
the updated Worker. Then publish the updated game and privacy notice together. Check `GET /stats`
for the worldwide start total and `GET /score-histograms` for the public bucket counts.
The histogram starts empty and a mode appears after 20 reported wins with score buckets.
The counter includes historical starts. Make two GET requests to each production endpoint and
check for `Cache-Control: public, max-age=300` and a `CF-Cache-Status: HIT` on the repeat request.
Use the same paths on the local emulator to verify the response bodies and cache headers.

For daily challenges, apply `0006_daily_score_histograms.sql` and
`0007_daily_challenge_counts.sql` before deploying the Worker. The browser can run and share
daily puzzles without the Worker. The updated Worker serves optional score comparisons at
`GET /daily-score-histogram/YYYY-MM-DD` and yesterday's approximate starts and clears at
`GET /daily-summary/YYYY-MM-DD`, using the existing daily counts migration. Use the private HTML report to see starts, wins,
shot-limit finishes, estimated unfinished runs, and result copies by puzzle.

Deploy the Worker before the Pages update so the analytics endpoint accepts puzzles as they open
in each time zone. The local-date schedule and Expert puzzles use the existing schema.

## View a local report

From the repository root, use your existing Wrangler login to generate the latest report.

```sh
npm --prefix worker run report
npm --prefix worker run report -- --days 90
```

Open `worker/.wrangler/usage.html`. It shows the last 30 UTC days by default, with a daily
chart, country, U.S. state, and mode breakdowns, and averages for completed games. Once migration
`0003` is present, it also shows page visits, **New board** outcomes, average attempts and targets
left at in-progress resets, milestone reach by mode, and theme usage. With migration `0004`,
it also shows equation families and overlapping trig counts by mode. Rerun the command to refresh it.
The script reads D1 and writes an HTML file on your machine. Add `--local` to report on emulator
data and write `usage-local.html`.

Run this authenticated query from `worker/`, or open D1 in the Cloudflare dashboard and run the
contents of [counts.sql](counts.sql) in its console after applying migration `0004`. Theme counts
are available in the report and in the `daily_theme_counts` aggregate table.

```sh
npm run wrangler -- d1 execute ANALYTICS_DB --env production --remote --command "$(cat counts.sql)"
```

Players can turn off **Share anonymous gameplay statistics** in Settings. The browser saves the preference
and applies it across open game tabs. Turning it off during play suppresses further events
about the current board even if reporting is re-enabled before the board ends. After re-enabling,
other new opted-in actions can report immediately, including the next board's first accepted shot.
Earlier visits and other suppressed events are never replayed. To disable reporting site-wide, delete the GitHub Actions
variable and rebuild Pages. To stop writes immediately, set production `COLLECTION_ENABLED` to
`"false"` and redeploy the Worker. Gameplay and local high scores continue either way.

## Logging and retention

The Worker has invocation logs, traces, Issues and Logpush disabled and emits no application logs.
Check those settings on the deployed Worker and leave account log exports for this Worker off.
Cloudflare still processes network information to serve requests and derive country. D1 holds
aggregate rows only, with no expiry. Its built-in time-travel recovery can retain past aggregate
states for seven days on Free. The public read endpoints expose the worldwide Practice start total,
worldwide score bucket counts by mode and Daily puzzle, and yesterday's Daily starts and clears.
See
[Workers observability settings](https://developers.cloudflare.com/workers/wrangler/configuration/#observability)
and [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

Workers Free allows 100,000 Worker requests per day, including preflight. D1 Free allows 100,000
rows written per day. If a free limit is reached, requests or writes can fail while the game keeps
working. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).
