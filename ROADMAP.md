# Plot Hero roadmap

## Open

- [ ] Decide whether to support online high scores. Use [ScoreStore](src/game/storage.ts) for shared scores and decide how to handle local records.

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
