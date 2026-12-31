# Plot Hero roadmap

## Direction

Keep classroom play free and usable without an account. Use aggregate gameplay statistics to understand adoption and where play stalls. Keep the game on GitHub Pages and defer a dedicated domain. Shared links depend on the published URL, and browser records are tied to its origin.

## Current state

- **Daily Challenge** is the homepage and follows the player's local date. Each puzzle gives players seven shots to clear 13 globs, with no Undo. The limit rewards equations that hit multiple globs and makes misses matter. The Expert schedule starts with the December 31, 2026 puzzle. Dated links open the same puzzle, progress saves in the browser, and wins and losses have spoiler-free result sharing.
- **Practice** is one click away, with a saved Normal or Expert preference, local bests by difficulty, and an Undo counter that leaves scoring unchanged. **Share board** and **Open board** use a link or short code to recreate the starting layout. Turn History can load an equation into the editor. Up and Down recall submissions independently, including shots removed with Undo.
- **Game layout** keeps the graph and equation editor together, with controls beside the graph on short landscape screens. Keep **Plot** reachable when the header wraps or the phone keyboard opens.
- **Lessons** are the classroom resource. The [lesson index](public/lessons/index.html) covers lines, solving for x, parabolas, sideways parabolas, circles, and stretched and rotated conics. Each lesson is independently shareable and opens beside its Practice board or in a drawer on small screens. Keep screenshots focused on the graph and match them to the linked board. Normal allows trig with constant arguments for lessons such as rotation. Expert allows trig that depends on x or y.
- **Gameplay statistics** are optional and aggregate-only. Stats shows approximate public totals and score comparisons alongside records saved in the browser. The private report covers adoption, progress, and Daily Challenge outcomes. Equations stay in the browser. Keep the [privacy notice](public/privacy.html) and in-game copy focused on what the game uses and what players can control. See the [analytics design](worker/ANALYTICS.md) for definitions and limitations.

## Open work

- **Classroom worksheet.** Publish a free introductory worksheet that pairs with the standalone lessons and shareable Practice boards.
- **Daily difficulty.** Use the private report to see how often players clear the seven-shot puzzle or run out of shots once there is enough real play to judge. Treat runs with no recorded finish as an estimate.
- **Shared board stability.** Mode-and-seed links and codes depend on the current generator and layout settings. If those rules need to change, treat unversioned links and codes as version 1 and pin representative lesson and challenge layouts in tests. Give new layouts an explicit version.
- **Practice Undo.** Consider a point cost if the visible counter gives players too little incentive to avoid Undo.
- **Additional lessons and replay.** Hyperbolas are optional for full conic coverage. Revisit a browsable puzzle archive when there are curated boards worth featuring. Keep dated links available.
- **Private reporting.** Use the local HTML report. Consider an access-controlled dashboard and hourly trends if the report becomes cumbersome or time-of-day data would inform a decision.

### Deferred — Authored boards

Give each hand-placed layout a stable versioned ID, such as `?board=lines-v1`, pointing to JSON served by GitHub Pages. Store target coordinates and blocker geometry explicitly, with the layout separate from play rules. Keep published versions addressable so classroom links continue to match their instructions and screenshots. Lessons and curated Daily Challenges are candidate uses.

Explore a Desmos-style workflow where optional accounts let authors create boards, save them, and publish a unique link without a site deploy. Anyone with a shared link can open and play the board without signing in.

### Monetization

- Explore ads as the primary funding option. Evaluate placements with classroom use in mind and review hosting terms and student privacy obligations as part of that decision.
- Consider direct sponsorship based on aggregate reach and an optional donation link.

## Deployment and reporting

- Push `main` or run the [Pages workflow](https://github.com/aleeper/plot_hero/actions/workflows/deploy.yml) to publish [Plot Hero](https://www.adamleeper.com/plot_hero/). The [local setup guide](README.md) covers development and Pages preview.
- The analytics Worker and D1 are on Cloudflare's free tiers. Deploy Worker changes separately with `npm run wrangler -- deploy --env production` from `worker/`. Follow the [Worker setup guide](worker/README.md) for migrations and verification. Production analytics uses the published `https://www.adamleeper.com` origin.
- Run `npm --prefix worker run report` from the repo root to generate the private production report at `worker/.wrangler/usage.html`. Run `npm --prefix worker run report -- --local` for emulator data. See the [reporting guide](worker/README.md#view-a-local-report).
