# Minecraft Ghost Builder — Implementation Plan

A static web page that turns Minecraft Bedrock `.mcstructure` files into a **resource pack** (`.mcpack`, no add-on / behavior pack). In game, renaming an armor stand (e.g. `house`) makes it display a ghost of that building, layer by layer if wanted, with a materials list.

Everything runs in the browser. No backend.

---

## 1. How it works (summary)

| Concern | Approach |
|---|---|
| Show a building | Override the vanilla armor stand **client entity** (`minecraft:armor_stand`) and add extra render controllers that draw ghost geometry. |
| Choose a building | Conditional render controllers: `{"controller.render.ghost.house.oak_planks": "query.is_name_any('house', 'house:1', ...)"}` |
| Layer by layer | One **bone per Y layer**; render controller `part_visibility` shows a layer only when the name matches, e.g. `house:3` shows layer 3 only, `house` shows all. |
| Block textures | Cores: one geometry + one render controller **per block texture**, pointing at the vanilla texture path (`textures/blocks/planks_oak`). Shells: **one** geometry + controller per building, textured from a generated colour atlas (our own PNG, one cell per shell colour, picked by UV). The pack ships no Mojang textures; cores follow whatever texture pack is active. |
| Ghost look | Decided in S2b: per block, a **small core** (6/16) with the real vanilla texture inside a **translucent shell** (14/16) with a darker frame edge, unlit (`ignore_lighting`). Both sit inside the block space, so a placed real block hides the ghost completely. Vanilla textures are opaque, so the translucency comes from our own generated shell texture. |
| Materials list | Computed in the browser; shown in the UI, written into the pack as `materials/<name>.txt`, and shown in game as double chests (one slot per stack, vanilla block textures as icons) floating just above the stand's head when the stand is named `house:list` (pose 3 shows a names list, one row per item: icon + `GREEN CANDLE X1708`; any other non-zero pose stacks the chests vertically). A stand named `house` steps through the build with its pose: pose 1 = whole ghost + chests, poses 2–12 = ghost up to the next of 11 equal parts with the chests for the layers that part adds. |
| Output | JSZip → `GhostBuilder.mcpack` download. |
| Updating | Only one pack can override the armor stand, so **all buildings live in one pack**. The pack carries its own project file; the page can re-open an existing `.mcpack`, add/rename/remove buildings, and re-export with the same UUID and a higher version so the game replaces it. |

---

## 2. Tech stack (no build step)

- **Plain JavaScript ES modules** (`<script type="module">`), no bundler, no TypeScript compile. Types via **JSDoc** comments (`// @ts-check` at the top of files) so VS Code still catches mistakes.
- **Libraries vendored** in `vendor/` (exact versions, with licences) and mapped through an import map in `index.html`. Nothing loads from a CDN (user decision: jsDelivr is unreliable on their network):
  ```html
  <script type="importmap">
  {
    "imports": {
      "three": "./vendor/three@0.187.0/build/three.module.js",
      "three/addons/": "./vendor/three@0.187.0/examples/jsm/",
      "jszip": "./vendor/jszip@3.10.2/jszip.esm.js"
    }
  }
  </script>
  ```
- **three.js** for the 3D preview, **JSZip** for packaging
- Own small **little-endian NBT reader** (≈150 lines, uses `DataView`, no dependencies)
- No UI framework (vanilla JS + a little CSS)
- **Hosting:** GitHub Pages (push to `main` → live). Modules don't load from `file://`, so the app is used from the hosted URL.
- **Node.js is optional**, only for running tests (`node --test`, built into Node, no npm packages) and the dev-time `build-block-map.mjs` script. The app itself never needs Node.

---

## 3. Repository layout

```
ghost-builder/
├─ CLAUDE.md
├─ IMPLEMENTATION_PLAN.md
├─ index.html                  # import map + app shell
├─ vendor/                     # three@0.187.0, jszip@3.10.2 (+ licences)
├─ style.css
├─ package.json                # only {"type": "module"} and test/script commands; no dependencies
├─ jsconfig.json               # checkJs for VS Code type hints
├─ scripts/
│  └─ build-block-map.mjs      # dev-time: vanilla blocks.json + terrain_texture.json → src/data/block-map.js
├─ src/
│  ├─ main.js                  # UI wiring
│  ├─ types.js                 # JSDoc @typedef definitions
│  ├─ nbt/
│  │  └─ reader.js             # little-endian NBT parser
│  ├─ structure/
│  │  └─ parse.js              # NBT → Structure model
│  ├─ blocks/
│  │  ├─ textures.js           # block name + states → per-face texture paths
│  │  ├─ shapes.js             # block → list of boxes (cube, slab, stairs, pane, fence…)
│  │  └─ items.js              # block → item name + count, for materials list
│  ├─ mesh/
│  │  └─ build.js              # Structure → GhostModel (per texture: layers → cubes, hidden-face culling)
│  ├─ pack/
│  │  ├─ manifest.js
│  │  ├─ armorStandEntity.js   # vanilla armor stand + ghost additions
│  │  ├─ geometry.js
│  │  ├─ renderControllers.js
│  │  ├─ materialsPanel.js     # canvas → PNG list panel
│  │  └─ zip.js
│  ├─ preview/
│  │  └─ scene.js              # three.js preview with layer slider
│  └─ data/
│     ├─ block-map.js          # generated, committed (export default {...})
│     └─ vanillaArmorStand.js  # vanilla armor_stand.entity.json from bedrock-samples as a JS export, pinned version
├─ test/
│  ├─ fixtures/                # real .mcstructure files from the user + synthetic ones
│  └─ *.test.mjs               # node:test + node:assert
└─ spike/                      # hand-written test packs for Milestone 0
```

---

## 4. Key formats (reference)

### 4.1 `.mcstructure` (uncompressed little-endian NBT)

```
root (compound)
├─ format_version: int (1)
├─ size: list<int>[3]                 # [x, y, z]
├─ structure_world_origin: list<int>[3]
└─ structure
   ├─ block_indices: list<list<int>>[2]   # [0] = main layer, [1] = waterlog layer
   ├─ entities: list<compound>
   └─ palette.default
      ├─ block_palette: list<compound{name: string, states: compound, version: int}>
      └─ block_position_data: compound
```

- Flat index: `i = x * sizeY * sizeZ + y * sizeZ + z` (Z changes fastest). **Verify with a fixture.**
- `-1` = structure void (skip). Skip `minecraft:air` and `minecraft:structure_void`.
- Ignore layer `[1]` except to note waterlogged blocks.

### 4.2 Resource pack output

```
GhostBuilder/
├─ manifest.json
├─ pack_icon.png
├─ entity/armor_stand.entity.json
├─ models/entity/ghost/<building>/<texture_key>.geo.json
├─ render_controllers/ghost_<building>.render_controllers.json
├─ textures/ghost/<building>_list.png          # materials panel (our own image)
├─ materials/<building>.txt                     # plain text list
└─ ghost_builder/project.json                   # project file: pack UUIDs, version, settings, every building's blocks (lets the page re-open and update the pack)
```

`manifest.json`: `format_version: 2`, one `resources` module, header + module UUIDs **stored in the project** (IndexedDB and `ghost_builder/project.json` inside the pack) so re-generating replaces the old pack, also from another device. Version auto-bumps on every export (`[1, 0, n]`).

`ghost_builder/project.json` (versioned schema, `schema: 1`): `{ schema, pack: {name, headerUuid, moduleUuid, version}, settings: {inset, anchor, ...}, buildings: [{ name, size, palette, blocks (base64 Int32Array), anchor }] }`. It stores the parsed structure, not the original `.mcstructure`, so the pack can be rebuilt without the source files. Keep it under a few MB; warn if larger.

### 4.3 Client entity additions (sketch)

```jsonc
{
  "format_version": "1.10.0",
  "minecraft:client_entity": {
    "description": {
      "identifier": "minecraft:armor_stand",
      // ...everything from vanilla kept as is...
      "textures": {
        "default": "textures/entity/armor_stand",
        "ghost_planks_oak": "textures/blocks/planks_oak"
      },
      "geometry": {
        "default": "geometry.armor_stand",
        "ghost_house_planks_oak": "geometry.ghost.house.planks_oak"
      },
      "materials": { "default": "armor_stand", "ghost": "entity_alphatest" },
      "render_controllers": [
        "controller.render.armor_stand",
        { "controller.render.ghost.house.planks_oak": "query.is_name_any('house','house:1','house:2')" }
      ]
    }
  }
}
```

Render controller:

```jsonc
"controller.render.ghost.house.planks_oak": {
  "geometry": "Geometry.ghost_house_planks_oak",
  "materials": [{ "*": "Material.ghost" }],
  "textures": ["Texture.ghost_planks_oak"],
  "part_visibility": [
    { "*": true },
    { "layer_1": "query.is_name_any('house','house:1')" },
    { "layer_2": "query.is_name_any('house','house:2')" }
  ]
}
```

**Spike decisions (see `spike/RESULTS.md`):** name query `query.is_name_any`; layer bones `layer_<n>` + `part_visibility` (cumulative names work); model origin = bottom centre of the stand's block, model rotates with the stand and stays grid aligned; **model +X = the stand's left, +Z = the stand's back** (the stand faces −Z); core material `entity_alphatest`, shell `entity_alphablend` + `ignore_lighting`; provisional limits 20,000 **cubes** (core + shell = 2 cubes per block, so ≈10,000 blocks) / 150 controllers (PC; phone untested); final look from S2c: every block gets a core, shells keep all 6 faces (no shell culling); armor stand `variable.armor_stand.pose_index` works as an optional selector.

Geometry (`format_version: 1.12.0`): 16 units = 1 block, per-face UV `{"uv":[0,0],"uv_size":[16,16]}` for cores; shell faces point their UV at their colour's atlas cell. Set `visible_bounds_width/height/offset` to cover the whole building, or the ghost disappears when the stand is off-screen.

---

## 5. Milestones

Each milestone ends with something testable. Do them in order.

### M0 — In-game spikes (hand-written packs in `spike/`, no app code yet)

These decide the risky details before building the generator. Record results in `spike/RESULTS.md`.

- **S1 Override + name check:** armor stand override that adds one oak-plank cube, shown only when named `test`. Confirms conditional render controllers and `query.is_name_any`, and that the vanilla armor stand still looks normal.
- **S2 Ghost material:** try `entity_alphatest`, `entity_alphablend` and vanilla translucent/additive materials (`slime_outer`, `guardian_ghost`, `entity_beam_additive`, `breeze_wind`, `phantom_invisible`). Custom `.material` files are ignored by RenderDragon, so they are not an option. Pick the best look; fallback is the 14/16 shrunk opaque cubes.
- **S3 part_visibility layers:** 3 bones, names `test:1..3`.
- **S4 Axes & anchor:** asymmetric test shape (an "L" with a coloured corner) to find out whether X needs mirroring and where the origin sits relative to the stand, for each facing direction.
- **S5 Scale limits:** generate 1k / 5k / 20k cubes and 10 / 50 / 150 render controllers; note FPS on the user's actual device (phone vs PC).
- **S6 (optional) Pose index:** check whether the armor stand pose can be read in Molang (look at the vanilla `armor_stand.entity.json` from `Mojang/bedrock-samples`). If yes, it can be an alternative layer selector; names are the main method either way.

**Exit:** a short decisions list (material, cube size, axis transform, sane block/controller limits).

### M1 — Project setup
- `index.html` with the import map (vendored, pinned versions), `style.css`, `src/main.js` showing "hello" and a working `import * as THREE from 'three'` and `import JSZip from 'jszip'`.
- `package.json` with `"type": "module"` and scripts `test` (`node --test test/`) and `block-map`. No dependencies.
- `jsconfig.json` with `checkJs: true`; `// @ts-check` in every `src/` file.
- GitHub Pages enabled on `main`; confirm the hosted page loads on the user's phone and PC.
- Shared data (block map, vanilla armor stand) is stored as `.js` modules (`export default {...}`), not `.json`, so it imports the same way in the browser and in Node tests without JSON import attributes.
- Copy and pin vanilla `armor_stand.entity.json` (and any render controller/animation names it references) from `Mojang/bedrock-samples` into `src/data/vanillaArmorStand.js`.
- Local preview, if wanted, is any static server (`python -m http.server`, VS Code Live Server). Not required: pushing to GitHub Pages is enough.

### M2 — NBT reader + structure parser
- `nbt/reader.js`: all tag types (End, Byte, Short, Int, Long via BigInt, Float, Double, ByteArray, String UTF-8, List, Compound, IntArray, LongArray), little-endian, with clear errors for truncated or invalid files.
- `structure/parse.js` → `Structure { size, palette[], blocks: Int32Array, waterlogged }`.
- Tests: synthetic NBT built in the test, plus at least one real fixture from the user (size, block count and a few known positions).

### M3 — Block → texture map
- `scripts/build-block-map.mjs` (Node, dev-time only) reads `blocks.json` and `textures/terrain_texture.json` from bedrock-samples and writes `src/data/block-map.js` (`blockName → {up, down, north, south, east, west}` texture paths). The output is committed, so the app never runs this.
- `blocks/textures.js` handles states: logs/pillars (`pillar_axis`), facing blocks (furnace front etc. — optional), coloured blocks (wool, concrete, terracotta), and "variations" (use the first).
- Unknown block → magenta "missing" texture key + listed as a warning in the UI.
- **Shell colours** (user-approved): `build-block-map.mjs` downloads the vanilla PNGs it needs into a temp folder outside the repo (never committed, never put in a pack), computes one alpha-weighted average colour per texture path, and writes only the numbers into `block-map.js`. Runs once at dev time, so it costs the website nothing.

### M4 — Shapes + mesh builder
- `blocks/shapes.js`: full cube (default), slab top/bottom/double, stairs (2 boxes, by `weirdo_direction` and `upside_down_bit`), carpet, pane/fence/wall (centre post), torch/flower/plant (small box). Everything is shrunk by the ghost inset from M0.
- `mesh/build.js`:
  - groups boxes by **texture key** → by **Y layer**
  - **hidden-face culling** between full cubes (often removes 50–80 % of faces)
  - applies anchor + axis transform from S4
  - anchor options: bottom-centre (default), bottom-front-centre, a corner
  - outputs a neutral `GhostModel` used by both the pack writer and the preview
- Two outputs per block: core box (real texture, inset 5) and shell box (atlas colour, inset 1, all 6 faces kept: user wants the inner walls visible). Every block gets a core. Shell colour per texture key from a colour table in `src/data/` (numbers only).
- Tests: culling counts on known shapes; snapshot of a tiny model.

### M5 — Pack writer
- Writes `ghost_builder/project.json` into every pack (schema above).
- **Open existing pack:** `pack/readProject.js` (pure) reads `project.json` from an uploaded `.mcpack` (unzipped in `zip.js`), validates the schema, and restores the project. Packs without it → clear "not made by Ghost Builder, can't update" message.
- Re-export keeps both UUIDs and bumps the version. Tests: round trip project → pack → project is lossless; version bump; unknown/old schema rejected cleanly.
- Writes manifest, merged armor stand entity, geometry files, render controllers and the text materials list; zips into `.mcpack`.
- Several buildings in one pack, each with its own name. Name validation: lowercase `a-z0-9_`, unique.
- Snapshot tests on generated JSON for a fixture. A validation step that checks every referenced geometry/texture/controller key exists.

### M6 — Materials list
- `blocks/items.js`: block → item mapping and counts (double slab = 2 slabs, door/bed/tall plant = 1 item per 2 blocks, ignore air/void/water source, `lit_` furnaces → furnace, etc.).
- Output sorted by count, with stack math (`212 → 3 stacks + 20`) and shulker box totals.
- `pack/materialsPanel.js`: draw the list onto a canvas → PNG; a flat panel geometry above the ghost, visible when the stand is named `<building>:list`.
- **Chest panel (follow-up, user request):** the list panel is drawn as double chests (9 × 6 slots of 18 px, our own grey drawing, no Mojang GUI image), one slot per stack (≤64/16/1) in list order, more chests side by side (3 per row) when over 54 stacks. Stack counts sit in a second region of the same PNG drawn just in front of the icons. Icons are vanilla block textures drawn as small quads in a `list_icons` bone of the building's existing core geometries (the first face texture of the item's block that has a core), so they add no render controllers; slabs show the lower half, stairs an L, fences, gates, walls, panes, carpets, plates and buttons a rough outline (so they differ from the full block with the same texture). Icons are lit (they belong to the lit core controllers); if they look too dim, the fix is icon-only controllers with `ignore_lighting` (+1 controller per icon texture). Items with no core texture get a flat colour square. The panel sits just above the stand's head (2¼ blocks up), the same for every build size (user decision: not above the building, which is out of reach on huge builds); the stand's visible bounds include it.
- **Pose steps (follow-up, user request):** `variable.armor_stand.pose_index` (S6) selects what shows. `<b>:list`: pose 0 chests side by side, other poses stacked vertically. `<b>`: pose 0 whole ghost; pose 1 whole ghost + whole-build chests; poses 2–12 are 11 cumulative steps, step s shows layers 1..ceil(s·L/11) (100% at pose 12) plus chests for the layers that step adds, title `NAME 27%`. With fewer than 11 layers the steps are spread (repeats merged into one pose range). `<b>:n` is unchanged. To keep the pack small, each building has **one** panel texture (a blank chest frame, numbers 2–64, the titles, flat colour cells) and **one** panel geometry/controller with a bone per panel (`list_full`, `list_full_v`, `list_step_<j>`); the icons are bones `icons_<same>` in the core geometries.
- **3D icons (follow-up, user request):** blocks show as small 3D shapes in the inventory view (full cubes; stairs, slabs, carpets, plates, trapdoors, buttons, fences, gates, walls, chests in rough shape), using the block's own textures on all six faces (first version had only up/north/west; the user saw the other three untextured in game). Each box is a cube with `rotation` about the icon centre: front copy `[45, 35.264, 30]`, back copy `[-135, -35.264, 150]` (spin 45°, tilt 35.26°, in Bedrock's x-then-y-then-z order). The first guess `[-45, -35.264, 30]` / `[135, 35.264, 150]` showed the bottom in game (user, 2026-12-03), so X and Y were negated. Candles: their block texture is a model layout, so a flat picture was blank; the icon is a 3D candle cut from the body/top/wick parts of the texture. Other blocks whose texture is a model layout (lanterns, bells, campfires…) may look jumbled: check. Items that are flat pictures in the inventory (doors, beds, torches, plants, panes…) stay flat with their block texture (user decision: no item textures). First in-game test (2026-12-03, screenshot from below, close up): real-depth cubes fell apart (the faces not generated showed from below) and the numbers floated off their slots. **Fix:** an always-on client animation `animation.ghost.flat_icons` (file `animations/ghost_icons.animation.json`, added to the entity's `animations` and `scripts.animate`) scales every `icons_*` bone to 8% depth about the panel plane, so each icon is a flat drawing of a cube like the inventory; the numbers sit just in front of the flattened icons. Assumes the game applies entity animations to bones of render-controller geometries too (not checked).
- Also show per-layer counts in the UI.

### M7 — Web UI + preview
- Drop zone for multiple `.mcstructure` files; each card: name field, size, block count, warnings.
- three.js preview of the `GhostModel` using simple colour per block (optionally user-supplied textures later), orbit controls, layer slider, anchor marker.
- Settings: ghost inset, anchor, pack name, max layers per building. (Done: shell size 15/14/12 per 16, saved in the project; anchor per building; pack name. "Max layers per building" left out for now: every Y level is a layer and the S5 limits were never hit by layer count; revisit if a build needs splitting.)
- "Download .mcpack" button + a short "how to use in game" box (place stand facing N/E/S/W, rename with an anvil, `name:3` for layer 3, `name:list` for materials).
- Works on mobile (Bedrock players are often on phones): download triggers import on Android/iOS/Windows.

### M8 — Limits & polish
- Warn when cube count or controller count passes the limits found in S5; suggest layer mode or splitting the structure.
- Save projects in IndexedDB so the user can re-export after adding a building (same device). Cross-device updating uses "Open existing pack" from M5.
- UI for the project: building list with add / rename / remove / replace structure, and a clear "this replaces your GhostBuilder pack (v1.0.n → v1.0.n+1)" note on export.
- Error handling for wrong files (Java `.nbt`/`.schem` → clear message; Java import is a possible future feature).
- If the app module can't start, show a clear message instead of a blank page (done in M1).

### M9 — Nice-to-haves ✅
- Java import: `.schem` (Sponge v2/v3), `.litematic` (all regions merged), vanilla structure `.nbt`. Gzip big-endian NBT, unzipped with `DecompressionStream`. Java block states are translated by a hand-written table (`src/blocks/java.js`) into exactly the Bedrock names/states the pipeline reads (axis, stairs, slabs, doors, beds, snow, candles, facing, lit). No third-party mapping data. Old MCEdit `.schematic` gets a clear "not supported" message.
- Facing-aware textures: fronts of furnaces, smokers, pumpkins, beehives, looms, lecterns, observers, dispensers, droppers, barrels, command blocks follow the block's facing state.
- Textured preview: the user can pick any Bedrock resource pack; cores in the preview use its textures (PNG and TGA, first frame of animated strips, foliage tinted green). Kept in memory only, never saved, never put into the generated pack.
- Layer below: `name:n` also shows layer n−1's shells (no cores); the preview shows the layer below faintly.

---

## 6. Testing strategy

- **Unit tests** (`node --test`, built into Node 18+, zero dependencies): NBT reader, structure parser, texture mapping, shapes, culling, item counts. Only pure modules are tested; they must not import `three`, `jszip` or touch the DOM.
- **Snapshot tests**: generated pack JSON for 2–3 fixtures compared against committed `.expected.json` files, so changes to output are deliberate.
- **Pack self-check**: after generation, verify every key referenced in the entity exists in geometry/controller/texture files and every JSON file parses.
- **In-game checklist** (manual, per release): import pack, place stand in each of 4 directions, rename `house`, `house:1`, `house:list`, place a real block inside a ghost block and confirm it hides it, check FPS on phone. **Update flow:** open the exported pack in the page, add a building, re-export, import over the old one; confirm the world uses the new version and the new name works without removing/re-adding the pack (note any platform where removal is needed). Confirm `ghost_builder/project.json` causes no content-log warning. **Orientation:** with the stand facing south, the ghost must match the structure exactly (not mirrored); check a lopsided build. **Placement options:** "Stand in the middle", "Build behind the stand", "Stand on a corner" put the build where the UI says. **Stairs** rise towards the right side (`weirdo_direction` 0 east, 1 west, 2 south, 3 north is assumed). **Phone:** the file pickers let you choose `.mcstructure` and `.mcpack` files on Android/iOS (no greyed-out files), and the downloaded `.mcpack` imports. **Culling:** stand inside or next to a big build and turn so the stand is behind you: the ghost in front of you must stay visible (fixed and confirmed 2026-12-03: the pack ships the vanilla stand model as `geometry.armor_stand.ghost` with visible bounds covering the biggest building; the unnamed stand must still look vanilla). **Pose steps:** `name:list` posed stacks the chests vertically, except pose 3 = names list (icon + `NAME X<count>` per item, 16 rows per column, readable, icons line up with their row); `name` pose 1 shows ghost + chests; poses 2–12 build the ghost up (pose 12 = whole build) with the chests for each step and a `%` title; one more pose returns to pose 0 = whole ghost, no chests; `name:3` still shows layer 3 in any pose; a build with fewer than 11 layers spreads them over the poses. **Materials panel (chest):** `name:list` shows double chests just above the stand's head, titles readable (not mirrored) from the front and from behind; each block icon sits in its slot with the stack count over its bottom-right corner (icons line up with the counts, no flicker between panel, icons and counts, from both sides);  Candles show (not a blank slot); lanterns and other model-textured blocks look OK?; 3D block icons lie **flat** on the panel (a drawing of a cube, no depth, no loose faces when seen from below or the side; if they still stick out, the animation is not applied to render-controller geometries) and show their **top** and two sides like the inventory (if they show the bottom, negate the first two angles of `ICON_ROT_FRONT`/`ICON_ROT_BACK` in `materialsPanel.js`), both from the front and from behind, and fit inside their slot; stairs/slabs/fences look like their shape; doors, beds, torches are flat pictures; the numbers stay on their slots from any angle; flattened icons are not oddly dark or bright; icons are lit like the cores (the panel and counts ignore lighting): at night or indoors, do they look too dim next to the panel?; the building's ghost is not shown under `name:list`; the panel stays visible when the stand is off-screen; is the size comfortable to read (3 chests ≈ 15 blocks wide)? Non-block items (doors, beds, seeds, redstone) show their block texture: acceptable? **Big builds:** many overlapping translucent shells still look clean (no flicker or sorting glitches). **Held items (S10):** egg in the stand's hand (main or off hand) shows the first building, a chicken feather its materials chests, both follow the poses like the names; names still work. **Pack info:** the pack is called "Yellow's Minecraft Ghost Builder" by default, shows the star icon, and the description says "Made by bintangprasetyo95". **Leaves colour (S9c):** leaves, grass tops and sides, ferns, tall grass, vines and lily pads are green in the ghost and in the chest icons (vanilla pre-coloured `_carried` textures) and leaves keep their see-through holes; double tall grass / large fern stay grey. **Textures:** leaves textures are `.tga` in vanilla: confirm cores still show. Unknown blocks show magenta. **Facing blocks (M9):** fronts face the way the block was placed: furnace and lit furnace, smoker, carved pumpkin (legacy `direction` int), beehive, loom, lectern; observer front vs back (back = the red-dot side); dispenser and barrel facing up show their front on top. The observer/dispenser direction meanings are assumed (`facing_direction` 0 down, 1 up, 2 north, 3 south, 4 west, 5 east). **Java import (M9):** a `.schem`/`.litematic` build stands the same way as the same build exported from Bedrock (not mirrored or turned); Java stairs rise the right way; a furnace's front faces where it did in Java. Ask for a real Java file to confirm. **Layer below (M9):** `name:3` shows layer 3 in full plus layer 2's shells without cores; `name` alone is unchanged.

---

## 7. Risks & fallbacks

| Risk | Fallback |
|---|---|
| Vanilla armor stand file changes in a game update | Pin a version; script to diff/update from bedrock-samples; keep our additions in a separate merge step. |
| Another pack also overrides the armor stand | Document it; the newest pack on top wins. |
| Translucent material looks bad or doesn't work | Shrunk opaque cubes (decided in S2). |
| Too many render controllers lag on phones | Merge rare block types into a "misc" texture (plain colour), cap the number of distinct textures, prefer layer mode. |
| Geometry axis/anchor confusion | Solved once in S4; covered by an in-game checklist step. |
| Some blocks have no simple texture mapping | Missing-texture key + warning, listed in UI. |
| Library availability / version changes | Libraries vendored at exact versions in `vendor/`; upgrades are deliberate (new folder + import map change). |

---

## 8. First tasks for Claude Code

1. Create `spike/S1` pack by hand (Milestone 0, S1) and give the user install steps.
2. After the user reports results for S1–S5, record them in `spike/RESULTS.md` and update section 4 of this plan.
3. Start M1–M2 with tests against the user's real `.mcstructure` fixture.
