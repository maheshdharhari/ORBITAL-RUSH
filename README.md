# Orbit Keeper

Orbit Keeper is an original, skill-based arcade survival game. The player runs around a three-ring orbit, switching lanes to collect cyan sparks and avoid red hazards. Difficulty, speed, and hazard pressure increase with each run.

## Development

```powershell
npm install
npm run dev
```

Build the production game:

```powershell
npm run build
npm run preview
```

The deployable output is in `dist/`.

## GitHub Pages

The `Build and publish game` workflow runs tests, builds the game, and deploys `dist/` to GitHub Pages on pushes to `main` or when manually dispatched. In the repository's **Settings → Pages**, set the build and deployment source to **GitHub Actions**. After the first successful workflow run, the published URL is shown in the workflow's `deploy` job.

## Controls

- Desktop: Left/Right arrows, A/D, or W/S.
- Touch: Tap the left or right half of the arena.
- Pause: P/Escape or the pause button.

## Features

- Three-lane timing gameplay with smooth orbit transitions.
- Eased radial lane changes, color-coded orbit tracks, energy arcs, ship trails, and endpoint bursts.
- Streak combos up to x10, safe near-miss bonuses, four timed power-ups, and three animated hazard patterns.
- Time-based stages, run achievements, and unlockable/cyclable ship skins.
- Score, combo multipliers, best score, game count, and spark totals.
- LocalStorage persistence with CrazyGames Data Module fallback.
- Responsive desktop, tablet, and mobile canvas.
- Synthesized Web Audio music and effects with independent volume controls.
- CrazyGames SDK loading, lifecycle, settings, cloud-save, and ad abstraction hooks.
- No external art or audio assets; all visuals are procedurally drawn.

## Architecture

- `index.html`: responsive page shell and CrazyGames SDK v3 script.
- `src/main.js`: game loop, mechanics, persistence, audio, and platform abstraction.
- `src/styles.css`: menus, HUD, settings, and responsive UI.
- `vite.config.js`: relative production asset paths.

## CrazyGames Submission

The project is prepared for Basic or Full HTML5 implementation. The official SDK script initializes asynchronously when available and degrades safely on localhost. Gameplay start/stop and loading events are emitted. The Data Module is used when available. Ad requests are supported through the platform layer only for later Basic/Full implementation; no ad is automatically shown.
