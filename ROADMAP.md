# Plot Hero roadmap

## Direction

Keep classroom play free, ad-free, and usable without student accounts. Measure adoption before investing in paid features. Keep the existing GitHub Pages URL and deployment. Defer a dedicated domain until there is meaningful usage.

## Phase 1 — Measure adoption

Plot Hero reports starts and wins through Workers Free and D1 Free. The goal is to understand adoption and where play stalls while keeping analytics optional and aggregate-only. See the [analytics design](worker/ANALYTICS.md) and [private reporting guide](worker/README.md).

### First analytics milestone

- [x] Add the TypeScript Worker, Wrangler configuration, D1 migration and [setup instructions](worker/README.md). Keep credentials local and deploy the Worker separately from Pages.
- [x] Test a start on the first accepted shot per board and a completion on the first win. Loading, rerendering and resetting an untouched board count as zero games. Report games.
- [x] Send a start and a completion summary with shot count, targets hit and elapsed play time. Keep equations and individual shots in the game. Use a separate endpoint and database for local play.
- [x] Derive UTC day and country in the Worker with an unknown-country fallback. Atomically increment D1 counters by day, country and mode. Store aggregate rows only.
- [x] Validate event types, modes, payload size and numeric ranges. Restrict browser requests to the configured origin. Document why counts are approximate.
- [x] Make reporting optional and verify that missing configuration, blocked requests, offline play and quota errors leave gameplay and [local high scores](src/game/storage.ts) working.
- [x] Review logging and retention settings, add the privacy notice to the site build, and verify aggregate counts with a controlled local test. Document the query and how to disable reporting.
- [x] Confirm Cloudflare resources, deploy the Worker and D1 migration, verify the production endpoint and configure the Pages release with the privacy notice and reporting enabled.
- [x] Build a local HTML report with daily trends, geography and mode breakdowns, and averages for wins. Test the U.S. state migration locally and preserve historical country totals.
- [x] Keep the analytics opt-out in sync across open game tabs and verify report totals before and after the state migration with controlled local D1 data.
- [x] Publish the updated Pages privacy notice, apply the U.S. state migration, and deploy the Worker. Verify that a controlled start from the live game appears in the production report's state breakdown.

### Next — measure drop-off

- [x] Implement and verify locally. Count one page visit per load, including refreshes. Count each **New board** click and record whether the previous board was untouched, in progress, or won. For in-progress resets, summarize accepted attempts and targets remaining.
- [x] Implement and verify locally. Count each board once at 3, 6, and 10 accepted attempts, and once at each remaining-target threshold of 8 or fewer, 4 or fewer, and 1 or fewer. Count attempts later undone. Show milestone reach by mode in the private local report alongside updated-client starts.
- [x] Count theme usage locally by starting theme and theme switches. Report mode changes separately from **New board** clicks.
- [x] Roll out drop-off and theme reporting. Applied D1 migration `0003`, deployed the Worker, and published Pages with the updated privacy notice. Verified visits, all reset outcomes, all six milestones, mode changes, and theme switches and starts with controlled production play. Confirmed that existing U.S. state totals were preserved.
- [x] Classify accepted shots locally by equation family. Report constants, lines, quadratics, higher-degree polynomials, implicit curves, and other in the private report by mode. Count trig as an overlapping tag and include attempts on unfinished boards. Keep equations in the browser.
- [x] Roll out equation-family reporting. Applied migration `0004` after `0003`, then deployed the Worker and published Pages. Verified all six equation families in the private production report, including attempts on unfinished boards and two overlapping trig tags across four Expert attempts.

### Later in Phase 1

- [ ] Build a private, access-controlled dashboard if the local report becomes cumbersome. Consider hourly aggregates for time-of-day trends.
- [x] Add a cached public worldwide games-played counter showing only the overall total.

## Phase 2 — Increase classroom value

- [x] Expand personal records by mode through [ScoreStore](src/game/storage.ts) and preserve existing local best scores.
- [x] Add approximate global score percentiles using aggregate score histograms by mode.
- [x] Add shareable URLs that recreate the starting board from its mode and [seed](src/game/random.ts).
- [x] Show the board link and a fixed-width board code in **Share board**. Let players enter the code in **Open board**.
- [x] Schedule daily challenges and add spoiler-free result sharing and per-puzzle score percentiles.
- [x] Open today's Daily Challenge at the site URL and put Practice one click away. Use `?play=practice` for a random board. Keep existing `?mode=…&seed=…` classroom links and `?daily=YYYY-MM-DD` challenge links working on GitHub Pages.
- [x] Increase Expert to eight blockers and put a dropdown in the Practice header. Remember the selected difficulty in the browser.
- [x] Use the player's local date for today's Daily Challenge and yesterday's stats. Use Expert from the December 31, 2026 puzzle onward.
- [x] Keep the graph and equation editor together on desktop and in portrait, and place the controls beside the graph on short landscape screens. Size the graph to the available space so **Plot** stays reachable when the header wraps or the phone keyboard opens. Keep **Settings**, **New board**, **Share board**, and the equation tools easy to find.
- [x] Refresh the game UI with Tailwind and shared buttons, fields, and dialog headers. Show remaining globs beside score and shots, style the difficulty and theme dropdowns, and use an equation field that accommodates both functions and implicit equations.
- [x] Give Practice a compact counterclockwise Undo button beside the editor. Count successful undos per board and show the count during play and on the win screen. Recognize a win with no undos and keep the score rules unchanged.
- [x] Add a Stats dialog with yesterday's approximate reported Daily Challenge starts and clears, recent Daily results saved in this browser, and Practice records by difficulty. Move the worldwide count into Stats. Review the privacy notice and public labels alongside the Worker changes.
- [x] Shorten the [privacy notice](public/privacy.html) around what stays on the device, what players can share, and how to turn off gameplay statistics. Describe location in terms of country and U.S. state.
- [ ] Consider a Practice point cost later if the undo counter gives players too little incentive.
- [ ] Revisit a browsable archive when there are curated boards worth featuring. Keep dated challenge links available for sharing.
- [x] Add standalone Lines and Parabolas walkthroughs with screenshots and links to their Practice boards. These lessons serve as the classroom resource in place of a For Teachers page.
- [x] Let players read either walkthrough alongside the game, with an independent scroll area and a drawer on smaller screens.
- [x] Show a short How to Play guide on the first visit and let players reopen it from the equation editor.
- [x] Accept handwritten multiplication such as `3x` and `3(x + 1)` in the equation editor and show examples in How to Play.
- [ ] Publish a free introductory classroom worksheet.

### Lesson sequence

1. [x] Lines. Find the slope and place a line through two targets.
2. [x] Solving for x. Plot a vertical line and a sloped line using equations solved for x.
3. [x] Parabolas (vertex and width). Place the vertex and set the width of a parabola that opens up or down.
4. [x] Sideways parabolas. Reuse vertex form to open left or right.
5. [x] Circles (center and radius). Introduce implicit equations and move and resize a circle.
6. [x] Ellipses (stretching). Set the horizontal and vertical radii independently.
7. [x] Ellipses (rotation). Turn the ellipse and follow its long axis.
8. [x] Parabolas (rotation). Apply the same rotation to aim the opening diagonally.

Hyperbolas are an optional follow-up for full conic coverage.

### Deferred — Authored boards

- Keep existing mode-and-seed links and codes for generated boards. Give each authored layout a stable ID. For example, `?board=lines-v1` could load `boards/lines-v1.json` from GitHub Pages when opened.
- Store target coordinates and blocker geometry explicitly in the JSON. Keep layout separate from play rules so a hand-placed board can reuse Normal or Expert rules, and later support walls or other blocker shapes. Lessons and curated Daily Challenges are possible first uses.
- Publish layout changes under a new ID such as `lines-v2` and keep earlier revisions available so classroom links still match their instructions and screenshots. Revisit storage if teachers need to publish their own boards and share short links without a site deployment.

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
- [x] Keep keyboard focus inside Settings and equation help while open. Show examples supported by the current mode.
- [x] Record a winning score even if the player restarts during the animation. Keep the session's best score available when browser storage is blocked.
- [x] Optimize plotting animations and add an FPS overlay in Settings.
- [x] Keep the Plot Hero name.
- [x] Use an off-white Plot Hero wordmark and an unfilled mint graph icon across game themes.

## Project links

- [Local setup](README.md) · [Game rules and timing](src/game/config.ts) · [Themes](src/themes.ts) · [Canvas artwork](src/components/BoardCanvas.tsx)
- Push to `main` or [run the Pages workflow](https://github.com/aleeper/plot_hero/actions/workflows/deploy.yml) to publish [Plot Hero](https://aleeper.github.io/plot_hero/).
