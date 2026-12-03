// @ts-check
// Materials panel in the style of a double chest: one slot per stack, 9 × 6 slots per chest, more
// chests side by side when needed. Floats above the building when the stand is named "<building>:list".
// The image (our own drawing + a built-in 5×7 pixel font, pure JS, no canvas) holds the chests and
// the stack counts; the item icons are vanilla block textures drawn as small quads by the core
// geometries (see pack/build.js), so the pack ships no Mojang images.
import { encodePng } from './png.js';
import { stackSize } from '../blocks/items.js';
/** @typedef {import('../blocks/items.js').MaterialRow} MaterialRow */

// 5×7 glyphs, one 5-bit number per row (MSB = left pixel).
const FONT = /** @type {Record<string, number[]>} */ ({
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
  4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
  8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0],
  '+': [0, 4, 4, 31, 4, 4, 0], '-': [0, 0, 0, 31, 0, 0, 0], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8],
  '/': [1, 1, 2, 4, 8, 16, 16], '×': [0, 0, 17, 10, 4, 10, 17], '=': [0, 0, 31, 0, 31, 0, 0], '"': [10, 10, 0, 0, 0, 0, 0],
  "'": [4, 4, 0, 0, 0, 0, 0], '?': [14, 17, 1, 2, 4, 0, 4], '!': [4, 4, 4, 4, 4, 0, 4], '#': [10, 10, 31, 10, 31, 10, 10],
  _: [0, 0, 0, 0, 0, 0, 31],
});

export const CHAR_W = 6;   // 5 px glyph + 1 px gap

/** @typedef {[number, number, number, number]} RGBA */
/** @typedef {[number, number, number]} RGB */

// Layout in texture pixels, modelled on a double chest: 9 × 6 slots of 18 px.
export const SLOT = 18;
const COLS = 9, ROWS = 6;
export const PER_CHEST = COLS * ROWS;
const SIDE = 7, TOP = 18, BOTTOM = 7;
export const CHEST_W = SIDE * 2 + COLS * SLOT;          // 176
export const CHEST_H = TOP + ROWS * SLOT + BOTTOM;      // 133
const GAP = 4;
const CHESTS_PER_ROW = 3;
/** Model units per texture pixel: one slot = half a block. */
export const SCALE = 8 / SLOT;
// Depth of the layers in front of (and, mirrored, behind) the panel, in model units.
const ICON_Z = 0.4, TEXT_Z = 0.8;

// Our own colours in the usual grey inventory style (no Mojang image is used or copied).
const PANEL = /** @type {RGBA} */ ([198, 198, 198, 255]);
const EDGE = /** @type {RGBA} */ ([0, 0, 0, 255]);
const LIGHT = /** @type {RGBA} */ ([255, 255, 255, 255]);
const SHADE = /** @type {RGBA} */ ([85, 85, 85, 255]);
const SLOT_BG = /** @type {RGBA} */ ([139, 139, 139, 255]);
const SLOT_DARK = /** @type {RGBA} */ ([55, 55, 55, 255]);
const TITLE = /** @type {RGBA} */ ([64, 64, 64, 255]);
const COUNT = /** @type {RGBA} */ ([255, 255, 255, 255]);
const COUNT_SHADOW = /** @type {RGBA} */ ([63, 63, 63, 255]);

/**
 * Rows → one entry per chest slot, like the materials packed into chests: full stacks first,
 * then the partial one, item after item in list order.
 * @param {MaterialRow[]} rows @returns {{ item: string, count: number }[]}
 */
export function chestStacks(rows) {
  /** @type {{ item: string, count: number }[]} */
  const out = [];
  for (const r of rows) {
    const size = stackSize(r.item);
    for (let left = r.count; left > 0; left -= size) out.push({ item: r.item, count: Math.min(size, left) });
  }
  return out;
}

/**
 * Where the chests go in the texture. `height` is the height of one region: the texture holds the
 * chests on top and the count overlay (same size) below.
 * @param {number} stackCount
 */
export function layoutChests(stackCount) {
  const chests = Math.max(1, Math.ceil(stackCount / PER_CHEST));
  const perRow = Math.min(chests, CHESTS_PER_ROW);
  const rows = Math.ceil(chests / perRow);
  const width = Math.ceil((perRow * CHEST_W + (perRow - 1) * GAP) / 16) * 16;
  const height = Math.ceil((rows * CHEST_H + (rows - 1) * GAP) / 16) * 16;
  return { chests, perRow, rows, width, height };
}

/** Top-left pixel of chest k. @param {{ perRow: number }} l @param {number} k */
function chestOrigin(l, k) {
  return { x: (k % l.perRow) * (CHEST_W + GAP), y: Math.floor(k / l.perRow) * (CHEST_H + GAP) };
}

/**
 * Top-left pixel of slot i's 16×16 icon area (inside its 18 px slot).
 * @param {{ perRow: number }} l @param {number} i
 */
export function slotIcon(l, i) {
  const c = chestOrigin(l, Math.floor(i / PER_CHEST));
  const j = i % PER_CHEST;
  return { u: c.x + SIDE + (j % COLS) * SLOT + 1, v: c.y + TOP + Math.floor(j / COLS) * SLOT + 1 };
}

/**
 * Draw the chests (top region) and the stack counts (bottom region, transparent elsewhere).
 * Icons are not in the image: they are vanilla block textures drawn by the core geometries.
 * @param {string} name
 * @param {{ item: string, count: number }[]} stacks
 * @param {(item: string) => RGB | null} [flatColour] colour square for items that get no icon
 */
export function renderChestPanel(name, stacks, flatColour = () => null) {
  const layout = layoutChests(stacks.length);
  const { width } = layout, H = layout.height, height = 2 * H;
  const px = new Uint8Array(width * height * 4);
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {RGBA} */ c) => { if (x >= 0 && y >= 0 && x < width && y < height) px.set(c, (y * width + x) * 4); };
  const rect = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {RGBA} */ c) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c);
  };
  const text = (/** @type {string} */ str, /** @type {number} */ x, /** @type {number} */ y, /** @type {RGBA} */ c) => {
    [...str].forEach((ch, i) => {
      const g = FONT[ch.toUpperCase()] ?? FONT['?'];
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] & (16 >> b)) set(x + i * CHAR_W + b, y + r, c);
    });
  };

  for (let k = 0; k < layout.chests; k++) {
    const { x, y } = chestOrigin(layout, k);
    // Frame: black outline with cut corners, light top-left bevel, dark bottom-right bevel.
    rect(x, y, CHEST_W, CHEST_H, PANEL);
    rect(x + 1, y, CHEST_W - 2, 1, EDGE); rect(x + 1, y + CHEST_H - 1, CHEST_W - 2, 1, EDGE);
    rect(x, y + 1, 1, CHEST_H - 2, EDGE); rect(x + CHEST_W - 1, y + 1, 1, CHEST_H - 2, EDGE);
    rect(x + 1, y + 1, CHEST_W - 3, 2, LIGHT); rect(x + 1, y + 1, 2, CHEST_H - 3, LIGHT);
    rect(x + 3, y + CHEST_H - 3, CHEST_W - 4, 2, SHADE); rect(x + CHEST_W - 3, y + 3, 2, CHEST_H - 4, SHADE);
    for (let j = 0; j < PER_CHEST; j++) {
      const sx = x + SIDE + (j % COLS) * SLOT, sy = y + TOP + Math.floor(j / COLS) * SLOT;
      rect(sx, sy, SLOT, SLOT, SLOT_BG);
      rect(sx, sy, SLOT - 1, 1, SLOT_DARK); rect(sx, sy, 1, SLOT - 1, SLOT_DARK);
      rect(sx + 1, sy + SLOT - 1, SLOT - 1, 1, LIGHT); rect(sx + SLOT - 1, sy + 1, 1, SLOT - 1, LIGHT);
    }
    const page = layout.chests > 1 ? ` ${k + 1}/${layout.chests}` : '';
    const room = Math.floor((CHEST_W - 2 * 8 + 1) / CHAR_W) - page.length;
    let title = name.toUpperCase();
    if (title.length > room) title = `${title.slice(0, room - 1)}.`;
    text(title + page, x + 8, y + 6, TITLE);
  }

  stacks.forEach((s, i) => {
    const { u, v } = slotIcon(layout, i);
    const c = flatColour(s.item);
    if (c) rect(u + 2, v + 2, 12, 12, [c[0], c[1], c[2], 255]);
    if (s.count > 1) {
      const str = String(s.count), w = str.length * CHAR_W - 1;
      const tx = u + 16 - w, ty = H + v + 16 - 7;
      text(str, tx + 1, ty + 1, COUNT_SHADOW);
      text(str, tx, ty, COUNT);
    }
  });

  const png = encodePng(width, height, (x, y) => {
    const o = (y * width + x) * 4;
    return [px[o], px[o + 1], px[o + 2], px[o + 3]];
  });
  return { png, width, height, layout };
}

/**
 * Size and place of the panel in model units: centred over the stand, bottom at y0, facing the front (−Z).
 * @param {number} width @param {number} regionHeight texture px @param {number} y0 model units
 */
export function panelPlace(width, regionHeight, y0) {
  const w = width * SCALE, h = regionHeight * SCALE;
  return { w, h, y0, bounds: { min: /** @type {[number, number, number]} */ ([-w / 2, y0, -1]), max: /** @type {[number, number, number]} */ ([w / 2, y0 + h, 1]) } };
}

/**
 * Panel geometry: the chest image, plus the count overlay a little in front of it. The back shows
 * the same mirrored so it reads from behind too.
 * @param {string} identifier @param {number} width @param {number} regionHeight texture px
 * @param {ReturnType<typeof panelPlace>} place
 * @param {object} bounds visible_bounds_* for the geometry
 */
export function chestPanelGeometry(identifier, width, regionHeight, place, bounds) {
  const W = width, H = regionHeight, { w, h, y0 } = place;
  const o = /** @type {(z: number) => number[]} */ z => [-w / 2, y0, z];
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [{
      description: { identifier, texture_width: W, texture_height: 2 * H, ...bounds },
      bones: [{
        name: 'list', pivot: [0, 0, 0],
        cubes: [
          { origin: o(0), size: [w, h, 0], uv: { north: { uv: [0, 0], uv_size: [W, H] }, south: { uv: [W, 0], uv_size: [-W, H] } } },
          { origin: o(-TEXT_Z), size: [w, h, 0], uv: { north: { uv: [0, H], uv_size: [W, H] } } },
          { origin: o(TEXT_Z), size: [w, h, 0], uv: { south: { uv: [W, H], uv_size: [-W, H] } } },
        ],
      }],
    }],
  };
}

/**
 * Parts of the 16×16 icon to draw, as [x, y, w, h] in texture pixels (the same part of the block
 * texture is used). Rough shapes, so that items sharing a texture with a full block (planks and
 * fences, wool and carpet, glass and panes) can be told apart; everything else is the whole texture.
 * @param {string} item @returns {[number, number, number, number][]}
 */
export function iconRects(item) {
  if (/stairs$/.test(item)) return [[0, 8, 16, 8], [0, 0, 8, 8]];
  if (/slab\d*$/.test(item)) return [[0, 8, 16, 8]];
  if (/carpet$/.test(item)) return [[0, 12, 16, 4]];
  if (/pressure_plate$/.test(item)) return [[2, 12, 12, 3]];
  if (/button$/.test(item)) return [[5, 6, 6, 4]];
  if (/fence_gate$/.test(item)) return [[0, 2, 2, 12], [14, 2, 2, 12], [2, 3, 12, 3], [2, 9, 12, 3]];
  if (/fence$/.test(item)) return [[2, 0, 4, 16], [10, 0, 4, 16], [6, 3, 4, 3], [6, 9, 4, 3]];
  if (/glass_pane$|^iron_bars$/.test(item)) return [[6, 0, 4, 16]];
  if (/_wall$/.test(item)) return [[4, 0, 8, 16], [0, 5, 16, 8]];
  return [[0, 0, 16, 16]];
}

/**
 * Icon cubes for one slot (front copy and mirrored back copy), textured with a 16×16 block texture.
 * @param {string} item @param {{ u: number, v: number }} at slot icon position (texture px)
 * @param {ReturnType<typeof panelPlace>} place
 */
export function iconCubes(item, at, place) {
  const { w, h, y0 } = place;
  return iconRects(item).flatMap(([x, y, iw, ih]) => {
    const u = at.u + x, v = at.v + y;
    const top = y0 + h - (v + ih) * SCALE;
    return [
      { origin: [-w / 2 + u * SCALE, top, -ICON_Z], size: [iw * SCALE, ih * SCALE, 0], uv: { north: { uv: [x, y], uv_size: [iw, ih] } } },
      { origin: [w / 2 - (u + iw) * SCALE, top, ICON_Z], size: [iw * SCALE, ih * SCALE, 0], uv: { south: { uv: [x + iw, y], uv_size: [-iw, ih] } } },
    ];
  });
}
