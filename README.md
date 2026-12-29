# Plot Hero

A classic-inspired graphing game built as a static-site-friendly React app.

## Local run

If you have Node and npm installed:

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 4173
```

Then open:

```text
http://127.0.0.1:4173
```

To create a static production build:

```bash
npm run build
```

The built files will be written to `dist/`, ready for GitHub Pages or any static host.

## Usage statistics

The game runs with analytics off when no endpoint is configured.
See the [analytics design](worker/ANALYTICS.md) for what the counts mean and
[Worker setup](worker/README.md) for deployment and private reporting.

## Configuration

Difficulty, rules, and presentation timing live in [src/game/config.ts](/Users/adam/code/green_globs/src/game/config.ts).

Each mode defines:

- board bounds
- allowed math features
- target and blocker counts
- blob sizes and spacing
- plotting density / sampling quality
- shot animation timing and explosion flash timing

That means you can tune difficulty by editing data instead of changing the engine.

## Backend seam

Best-score persistence currently uses a local storage adapter in [src/game/storage.ts](/Users/adam/code/green_globs/src/game/storage.ts).

To add a backend later, replace `localScoreStore` with another implementation of the `ScoreStore` interface and keep the UI/game logic unchanged.
