# Plot Hero analytics

Plot Hero sends a start on the first accepted equation shot on a board, including a miss.
A completion is recorded when the game accepts a winning shot. A one-shot win sends both events.
Opening the game, changing settings, submitting an invalid equation and replacing an untouched board
send nothing. **New board** and a mode change discard the old board's analytics state.
Undo does not start a new board and replaying a winning shot after undo does not send another
completion. The first win's totals use the final game state after any earlier undos, including
misses and excluding undone shots. Elapsed whole seconds run from the first accepted shot to the
winning shot, including pauses, capped at seven days. The Worker accepts up to 10,000 shots and
requires the completed target count for the mode.

Reports use the UTC day and country at each event's arrival. Missing country and Cloudflare's
special Tor code are grouped under `XX`. Starts and completions for a board can land in
different buckets, including across UTC midnight. Count games, not unique players. The counts are
approximate because requests can fail or be blocked, and a public endpoint accepts fabricated events.
CORS limits cooperating browsers to the configured origin. There are no retries or replay queues.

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

Before the first test, run the private query below with `--local` and verify a fresh database is
empty. Open a board, reset it untouched and submit an invalid equation. The query should still be
empty. Play one board to a win. Expect one start and one completion for that mode and the
emulator's country (or `XX` if missing), with the displayed shot count and 13 targets.
Undo the final shot and win again to verify the totals
stay the same. Turn reporting off in Settings and finish another board to verify that local high
scores still work. Test counters stay in the local D1 emulator under `worker/.wrangler/`.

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

Run this authenticated query from `worker/`, or open D1 in the Cloudflare dashboard and run the
contents of [counts.sql](counts.sql) in its console.

```sh
npm run wrangler -- d1 execute ANALYTICS_DB --env production --remote --command "$(cat counts.sql)"
```

Players can turn off **Share usage statistics** in Settings. The preference is saved in the
browser. Turning it off during a board also suppresses that board's completion. Turning it on applies
to the next board's first accepted shot. To disable reporting site-wide, delete the GitHub Actions
variable and rebuild Pages. To stop writes immediately, set production `COLLECTION_ENABLED` to
`"false"` and redeploy the Worker. Gameplay and local high scores continue either way.

## Logging and retention

The Worker has invocation logs, traces, Issues and Logpush disabled and emits no application logs.
Check those settings on the deployed Worker and leave account log exports for this Worker off.
Cloudflare still processes network information to serve requests and derive country. D1 holds
aggregate rows only, with no expiry. Its built-in time-travel recovery can retain past aggregate
states for seven days on Free. The app has no public read endpoint. See
[Workers observability settings](https://developers.cloudflare.com/workers/wrangler/configuration/#observability)
and [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).

Workers Free allows 100,000 Worker requests per day, including preflight. D1 Free allows 100,000
rows written per day. If a free limit is reached, requests or writes can fail while the game keeps
working. See [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).
