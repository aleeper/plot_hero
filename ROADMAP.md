# Plot Hero roadmap

## Direction

Keep classroom play free, ad-free, and usable without student accounts. Measure adoption before investing in paid features. Keep the existing GitHub Pages URL and deployment. Defer a dedicated domain until there is meaningful usage. If the origin changes, plan how players can transfer local records.

## Phase 1 — Measure adoption

**Start here.** The owner has created a Cloudflare account. Check what is provisioned before creating resources. Target $0/month using Workers Free on `workers.dev` and D1 Free for aggregate counters. The first milestone is to see games started and completed by day, country, and mode in a private D1 query. The dashboard can come later.

### First analytics milestone

- [x] Add the TypeScript Worker, Wrangler configuration, D1 migration and [setup instructions](worker/README.md). Keep credentials local and deploy the Worker separately from Pages.
- [x] Test a start on the first accepted shot per board and a completion on the first win. Loading, rerendering and resetting an untouched board count as zero games. Report games.
- [x] Send a start and a completion summary with shot count, targets hit and elapsed play time. Keep equations and individual shots in the game. Use a separate endpoint and database for local play.
- [x] Derive UTC day and country in the Worker with an unknown-country fallback. Atomically increment D1 counters by day, country and mode. Store aggregate rows only.
- [x] Validate event types, modes, payload size and numeric ranges. Restrict browser requests to the configured origin. Document why counts are approximate.
- [x] Make reporting optional and verify that missing configuration, blocked requests, offline play and quota errors leave gameplay and [local high scores](src/game/storage.ts) working.
- [x] Review logging and retention settings, add the privacy notice to the site build, and verify aggregate counts with a controlled local test. Document the query and how to disable reporting.
- [x] Confirm Cloudflare resources, deploy the Worker and D1 migration, verify the production endpoint and configure the Pages release with the privacy notice and reporting enabled.

### After the first counts

- [ ] Build a private, access-controlled dashboard showing trends, country and mode breakdowns, starts, completions, and completed-game averages. Consider aggregate hourly counts to understand classroom usage.
- [ ] Add a cached public worldwide games-played counter showing only the overall total.
- [ ] Add a For Teachers page with an optional external donation link for adults.

## Phase 2 — Increase classroom value

- [ ] Expand personal records by mode through [ScoreStore](src/game/storage.ts). Keep records local and consider export/import for device or domain changes.
- [ ] Add approximate global score percentiles using aggregate score histograms by mode. Avoid named online leaderboards and individual score histories.
- [ ] Support reproducible boards using [seeded randomness](src/game/random.ts), daily challenges, and shareable URLs encoding the mode and seed. Verify identical boards across devices.
- [ ] Publish a free introductory classroom worksheet.

## Phase 3 — Test monetization

- [ ] Test a one-time teacher activity pack around $12 with worksheets, lesson plans, and answer keys sold through an external storefront.
- [ ] Gauge teacher demand for a paid board designer, equation restrictions, assignment links, QR codes, and printable challenges before building paid tools.
- [ ] Once usage is established, explore direct sponsorship using aggregate reach figures. Keep acknowledgements outside gameplay and exclude tracking scripts.
- [ ] Review hosting terms and student privacy obligations before commercial rollout. Avoid programmatic ads, student subscriptions, and district data integrations.

## Complete

- [x] Offer Star Patrol, Goblin Gang, Festive, and Halloween in Settings and remember the selection locally. All themes use the same hitboxes.
- [x] Check all four themes at phone and desktop widths.
- [x] Show a crosshair over the plot.
- [x] Update the score and turn history as each target is hit.
- [x] Limit equation help to the **?** button and focus the input when **Equation** is clicked.
- [x] Optimize plotting animations and add an FPS overlay in Settings.
- [x] Keep the Plot Hero name.

## Project links

- [Local setup](README.md) · [Game rules and timing](src/game/config.ts) · [Themes](src/themes.ts) · [Canvas artwork](src/components/BoardCanvas.tsx)
- Push to `main` or [run the Pages workflow](https://github.com/aleeper/plot_hero/actions/workflows/deploy.yml) to publish [Plot Hero](https://aleeper.github.io/plot_hero/).
