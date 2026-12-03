# Yellow's Minecraft Ghost Builder

Static web app that converts Minecraft Bedrock `.mcstructure` files into a **resource pack only** (`.mcpack`). No behavior packs, no add-on scripts, no backend. The full plan is in `IMPLEMENTATION_PLAN.md`; follow its milestones in order.

## Rules
- **No build step.** Plain JavaScript ES modules loaded directly by `index.html`. No bundler, no TypeScript compile, no npm dependencies. Libraries (three.js 0.187.0, JSZip 3.10.2) are **vendored** in `vendor/<name>@<version>/` (with their licences) and mapped through the import map in `index.html`. The site loads nothing from a CDN (user decision: jsDelivr is unreliable on their network). To upgrade, download the new exact version into a new `vendor/` folder and update the import map. Only vendor the files actually imported.
- Types via JSDoc. Put `// @ts-check` at the top of every file in `src/`; shared typedefs live in `src/types.js`.
- The site is hosted on GitHub Pages. It must work from the hosted URL with no server-side code.
- Shared data is stored as `.js` modules (`export default {...}`), not `.json`, so it imports in both the browser and Node tests.
- Resource pack only: entity client files, geometry, render controllers, materials, textures. Never generate behavior pack content.
- Do not copy Mojang texture images into the repo or the generated pack. Reference vanilla texture paths instead. Exception approved by the user: the dev-time `scripts/build-block-map.mjs` may download vanilla PNGs to a temp folder outside the repo to compute one average colour per texture (for ghost shells); only the numbers are committed. JSON data from `Mojang/bedrock-samples` (blocks.json, terrain_texture.json, armor_stand.entity.json) may be used as data and is pinned in `src/data/`.
- Molang name selection uses `query.is_name_any(...)`. Layer bones are named `layer_<n>` (1-based, bottom = 1).
- In-game behaviour can't be tested here: when a change affects what the pack does in game, add a step to the in-game checklist in the plan and tell the user what to check.
- Decisions from the in-game spikes live in `spike/RESULTS.md`; read it before touching geometry, materials or anchors.

## Commands (Node is optional, only for these)
- `npm test` — runs `node --test "test/**/*.test.mjs"` (built-in test runner, no packages; a bare `test/` folder argument fails on Node 24)
- `npm run block-map` — regenerates `src/data/block-map.js` from bedrock-samples
- Local preview (optional): any static server, e.g. `python -m http.server`. Opening `index.html` directly via `file://` will not work because browsers block ES modules there.

## Code style
- Pure functions for parsing / mesh / pack generation, with no imports of `three`, `jszip` or the DOM, so they run in Node tests. DOM code only in `main.js` and `preview/`; JSZip only in `pack/zip.js`; browser storage (IndexedDB/localStorage) only in `storage.js`.
- Browser checks: headless Chrome's `--virtual-time-budget` freezes IndexedDB, so drive Chrome over the DevTools protocol (`--remote-debugging-port`, Node's built-in `WebSocket`) for anything that saves or loads.
- Test fixtures go in `test/fixtures/`. Every bug fix gets a test.
