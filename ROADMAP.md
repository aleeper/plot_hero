# Plot Hero roadmap

Plot Hero is a browser game where players enter equations to hit targets on a coordinate grid. Hitting several targets with one equation earns a higher score. The game runs as a static React, TypeScript, and Vite app.

## Visual themes

Choose a theme under **Settings → Theme**. Star Patrol is the default. Goblin Gang, Festive and Halloween share the same game rules. The browser remembers the selection locally.

Add palettes in [themes.ts](src/themes.ts). New target artwork belongs in `drawSymbol` in [BoardCanvas.tsx](src/components/BoardCanvas.tsx), where one unit equals the target radius. Keep the circular rim visible. Ornaments, tinsel and other decorations are cosmetic. Hits use the original circle and curve centerline.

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
