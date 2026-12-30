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

To preview the build from another device on the same Wi-Fi network, run
`npm run preview -- --host` and open the **Network** URL Vite prints. To test the
GitHub Pages subpath locally, use a build and preview with matching paths:

```bash
GITHUB_REPOSITORY=aleeper/plot_hero npm run build
npm run preview -- --host --base /plot_hero/
```

## Share a board

The homepage opens the Daily Challenge for your device's date. A shared Daily link opens the
same dated puzzle for everyone. Starting with the December 31, 2026 puzzle, Daily uses Expert.
Choose **Practice** to play a random board. Use the difficulty dropdown next to
**Practice** to switch between Normal and Expert. The browser remembers your choice.
In Practice, **Share board** shows a board code and a link to the starting layout.
Copy the link or give players the code to enter under **Open board**. Codes use `N` for
Normal or `E` for Expert, followed by ten digits in two groups, as in `N-00000-01856`.
Opening or reloading the link starts that board from the beginning. **New board** creates
a fresh random board in the current difficulty. A link with invalid practice board details
opens a random board in your saved Practice difficulty.

Choose **Lessons** in the header to open the Lines and Parabolas walkthroughs beside
the board, or in a drawer on smaller screens. Each standalone lesson has a shareable
address and a link that opens its Practice board with the walkthrough ready.

When testing on your local network, open the game through Vite's **Network** URL
before copying a link so other devices can open it.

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
