# Plot Hero roadmap

Plot Hero is a browser game where players enter equations to hit targets on a coordinate grid. Hitting several targets with one equation earns a higher score. The game runs as a static React, TypeScript, and Vite app.

## Next up

- [ ] Explore a superhero-inspired visual theme. The current green palette predates the rename from Green Globs to Plot Hero. Try a deep navy background, bold red and gold accents, and comic-book lettering for the title. Start in [styles.css](src/styles.css).
- [ ] Check the new theme on narrow and wide screens. Keep the grid, labels, and equations easy to read. Make sure targets, blockers, and plotted curves remain easy to distinguish, including during animations.

## Longer term

- [ ] Consider online high scores. Best scores currently stay in the player's browser. If shared scores become a priority, implement the existing `ScoreStore` interface in [storage.ts](src/game/storage.ts) and decide how to handle existing local scores. No backend has been chosen.

## Settled decisions

- **Animation performance** is satisfactory after the rendering optimizations. If stuttering returns, use the FPS overlay in settings to measure it during plotting. Reducing glow and subdividing graph segments were ideas to evaluate only if needed.
- **Keep the Plot Hero name.** A possible overlap with an open-source Python library called PlotHero is acceptable for this project. No further naming research is planned.

## Deploy to GitHub Pages

After committing changes on `main`, push them to GitHub.

```sh
git push origin main
```

The [Pages workflow](.github/workflows/deploy.yml) runs on pushes to `main`, installs dependencies with `npm ci`, runs `npm run build`, and publishes `dist/`. Leave `dist/` out of Git.

To redeploy without a new commit, open [the workflow in GitHub Actions](https://github.com/aleeper/plot_hero/actions/workflows/deploy.yml), select **Run workflow**, and choose `main`. Check the deployment result there and open [Plot Hero](https://aleeper.github.io/plot_hero/).

See the [README](README.md) for local setup and [config.ts](src/game/config.ts) for difficulty rules and animation timing.
