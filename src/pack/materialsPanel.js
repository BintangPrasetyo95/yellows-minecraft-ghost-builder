// @ts-check
// Materials panels in the style of a double chest: one slot per stack, 9 × 6 slots per chest, more
// chests side by side (or stacked) when needed. Floats above the armor stand's head.
// One small texture per building (our own drawing + a built-in 5×7 pixel font, pure JS, no canvas)
// holds a blank chest frame, the stack numbers 2–64, the titles and flat colour cells; every panel is
// assembled from quads cut out of it. Item icons are vanilla block textures drawn as quads by the core
// geometries (see pack/build.js), so the pack ships no Mojang images.
import { encodePng } from './png.js';
import { stackSize } from '../blocks/items.js';
/** @typedef {import('../blocks/items.js').MaterialRow} MaterialRow */

// 5×7 glyphs, one 5-bit number per row (MSB = left pixel).
export const FONT = /** @type {Record<string, number[]>} */ ({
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
  _: [0, 0, 0, 0, 0, 0, 31], '%': [25, 25, 2, 4, 8, 19, 19],
});

export const CHAR_W = 6;   // 5 px glyph + 1 px gap

/** @typedef {[number, number, number, number]} RGBA */
/** @typedef {[number, number, number]} RGB */
/** @typedef {[number, number, number, number]} Rect  x, y, w, h in pixels */

// Chest layout in pixels, modelled on a double chest: 9 × 6 slots of 18 px.
export const SLOT = 18;
const COLS = 9, ROWS = 6;
export const PER_CHEST = COLS * ROWS;
const SIDE = 7, TOP = 18, BOTTOM = 7;
export const CHEST_W = SIDE * 2 + COLS * SLOT;          // 176
export const CHEST_H = TOP + ROWS * SLOT + BOTTOM;      // 133
const GAP = 4;
const CHESTS_PER_ROW = 3;
/** Model units per pixel: one slot = half a block. */
export const SCALE = 8 / SLOT;
// Depth of the layers in front of (and, mirrored, behind) the panel plane, in model units.
// Front and back frames are apart so they never fight even if the material draws back faces.
const FRAME_Z = 0.1, ICON_Z = 0.4, TEXT_Z = 0.8;

// Texture atlas: frame, then number cells, then title rows, then colour cells.
const NUM_W = 12, NUM_H = 8, NUM_PER_ROW = Math.floor(CHEST_W / NUM_W);
const NUM_Y = CHEST_H + 3;
const TITLE_Y = NUM_Y + Math.ceil(63 / NUM_PER_ROW) * NUM_H;
const TITLE_W = CHEST_W - 16, TITLE_H = 8;
const TITLE_CHARS = Math.floor((TITLE_W + 1) / CHAR_W);
const COLOUR_SIZE = 4, COLOURS_PER_ROW = CHEST_W / COLOUR_SIZE;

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

/** Number of chests for this many stacks (at least one, so an empty step still shows a chest). @param {number} stackCount */
export const chestCount = stackCount => Math.max(1, Math.ceil(stackCount / PER_CHEST));

/**
 * Where each chest goes on a panel, in pixels from the panel's top-left.
 * 'side': up to 3 per row, more rows below; 'stacked': one column, chest 1 on top.
 * @param {number} chests @param {'side' | 'stacked'} mode
 */
export function arrangeChests(chests, mode) {
  const perRow = mode === 'stacked' ? 1 : Math.min(chests, CHESTS_PER_ROW);
  const rows = Math.ceil(chests / perRow);
  return {
    width: perRow * CHEST_W + (perRow - 1) * GAP,
    height: rows * CHEST_H + (rows - 1) * GAP,
    at: (/** @type {number} */ k) => ({ x: (k % perRow) * (CHEST_W + GAP), y: Math.floor(k / perRow) * (CHEST_H + GAP) }),
  };
}

/** Top-left of slot j's 16×16 icon area inside a chest. @param {number} j */
export function slotIcon(j) {
  return { x: SIDE + (j % COLS) * SLOT + 1, y: TOP + Math.floor(j / COLS) * SLOT + 1 };
}

/**
 * The shared texture: chest frame, numbers 2–64, the given titles and flat colours.
 * @param {string[]} titles @param {RGB[]} [colours]
 */
export function renderPanelTexture(titles, colours = []) {
  const width = CHEST_W;
  const colourY = TITLE_Y + titles.length * TITLE_H;
  const height = Math.ceil((colourY + Math.ceil(colours.length / COLOURS_PER_ROW) * COLOUR_SIZE) / 16) * 16;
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

  // Frame: black outline with cut corners, light top-left bevel, dark bottom-right bevel, 54 slots.
  rect(0, 0, CHEST_W, CHEST_H, PANEL);
  rect(1, 0, CHEST_W - 2, 1, EDGE); rect(1, CHEST_H - 1, CHEST_W - 2, 1, EDGE);
  rect(0, 1, 1, CHEST_H - 2, EDGE); rect(CHEST_W - 1, 1, 1, CHEST_H - 2, EDGE);
  rect(1, 1, CHEST_W - 3, 2, LIGHT); rect(1, 1, 2, CHEST_H - 3, LIGHT);
  rect(3, CHEST_H - 3, CHEST_W - 4, 2, SHADE); rect(CHEST_W - 3, 3, 2, CHEST_H - 4, SHADE);
  for (let j = 0; j < PER_CHEST; j++) {
    const sx = SIDE + (j % COLS) * SLOT, sy = TOP + Math.floor(j / COLS) * SLOT;
    rect(sx, sy, SLOT, SLOT, SLOT_BG);
    rect(sx, sy, SLOT - 1, 1, SLOT_DARK); rect(sx, sy, 1, SLOT - 1, SLOT_DARK);
    rect(sx + 1, sy + SLOT - 1, SLOT - 1, 1, LIGHT); rect(sx + SLOT - 1, sy + 1, 1, SLOT - 1, LIGHT);
  }
  // Numbers, right-aligned in their cell, with a shadow.
  for (let n = 2; n <= 64; n++) {
    const [u, v] = numberUV(n), str = String(n), w = str.length * CHAR_W - 1;
    text(str, u + NUM_W - 1 - w + 1, v + 1, COUNT_SHADOW);
    text(str, u + NUM_W - 1 - w, v, COUNT);
  }
  titles.forEach((t, i) => text(t, 0, TITLE_Y + i * TITLE_H, TITLE));
  colours.forEach((c, i) => { const [u, v] = colourUV(i, titles.length); rect(u, v, COLOUR_SIZE, COLOUR_SIZE, [c[0], c[1], c[2], 255]); });

  const png = encodePng(width, height, (x, y) => {
    const o = (y * width + x) * 4;
    return [px[o], px[o + 1], px[o + 2], px[o + 3]];
  });
  return { png, width, height };
}

/** @param {number} n 2..64 @returns {[number, number]} */
function numberUV(n) {
  const i = n - 2;
  return [(i % NUM_PER_ROW) * NUM_W, NUM_Y + Math.floor(i / NUM_PER_ROW) * NUM_H];
}

/** @param {number} i @param {number} titleCount @returns {[number, number]} */
function colourUV(i, titleCount) {
  return [(i % COLOURS_PER_ROW) * COLOUR_SIZE, TITLE_Y + titleCount * TITLE_H + Math.floor(i / COLOURS_PER_ROW) * COLOUR_SIZE];
}

/** Title text that fits a chest: "NAME 27% 2/3". @param {string} name @param {string} extra @param {number} k @param {number} chests */
export function chestTitle(name, extra, k, chests) {
  const tail = `${extra ? ` ${extra}` : ''}${chests > 1 ? ` ${k + 1}/${chests}` : ''}`;
  const room = TITLE_CHARS - tail.length;
  let n = name.toUpperCase();
  if (n.length > room) n = `${n.slice(0, room - 1)}.`;
  return n + tail;
}

/**
 * Parts of the 16×16 icon to draw, as [x, y, w, h] in texture pixels (the same part of the block
 * texture is used). Rough shapes, so that items sharing a texture with a full block (planks and
 * fences, wool and carpet, glass and panes) can be told apart; everything else is the whole texture.
 * @param {string} item @returns {Rect[]}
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

/** Round to 4 decimals (keeps the JSON short and free of float noise). @param {number} v */
const r4 = v => Math.round(v * 1e4) / 1e4;

/**
 * @typedef {object} PanelSpec
 * @property {{ item: string, count: number }[]} stacks
 * @property {'side' | 'stacked'} mode
 * @property {number[]} titles     title index (into the texture's titles) per chest
 */

/**
 * Cubes for one panel, centred over the stand with its bottom at y0, readable from the front (−Z)
 * and, mirrored, from behind. Returns the cubes on the panel texture and the icon cubes per block texture.
 * @param {PanelSpec} spec
 * @param {number} y0 model units
 * @param {number} titleCount titles in the texture (to find the colour cells)
 * @param {(item: string) => { texture: string } | { colour: number } | null} iconOf
 */
export function panelCubes(spec, y0, titleCount, iconOf) {
  const chests = chestCount(spec.stacks.length);
  const arr = arrangeChests(chests, spec.mode);
  const W = arr.width * SCALE, H = arr.height * SCALE;
  /** @type {object[]} */
  const panel = [];
  /** @type {Map<string, object[]>} */
  const icons = new Map();
  /**
   * Front quad and mirrored back quad for a pixel rect of the panel, cut from uv of the texture.
   * @param {Rect} r @param {number} z @param {Rect} uv @param {object[]} out
   */
  const quad = ([x, y, w, h], z, [u, v, uw, uh], out) => {
    const oy = r4(y0 + H - (y + h) * SCALE), size = [r4(w * SCALE), r4(h * SCALE), 0];
    out.push(
      { origin: [r4(-W / 2 + x * SCALE), oy, -z], size, uv: { north: { uv: [u, v], uv_size: [uw, uh] } } },
      { origin: [r4(W / 2 - (x + w) * SCALE), oy, z], size, uv: { south: { uv: [u + uw, v], uv_size: [-uw, uh] } } },
    );
  };
  for (let k = 0; k < chests; k++) {
    const c = arr.at(k);
    quad([c.x, c.y, CHEST_W, CHEST_H], FRAME_Z, [0, 0, CHEST_W, CHEST_H], panel);
    quad([c.x + 8, c.y + 6, TITLE_W, TITLE_H], TEXT_Z, [0, TITLE_Y + spec.titles[k] * TITLE_H, TITLE_W, TITLE_H], panel);
  }
  spec.stacks.forEach((st, i) => {
    const c = arr.at(Math.floor(i / PER_CHEST)), s = slotIcon(i % PER_CHEST);
    const x = c.x + s.x, y = c.y + s.y;
    if (st.count > 1) quad([x + 16 - (NUM_W - 1), y + 16 - 7, NUM_W, NUM_H], TEXT_Z, [...numberUV(st.count), NUM_W, NUM_H], panel);
    const icon = iconOf(st.item);
    if (!icon) return;
    if ('colour' in icon) { quad([x + 2, y + 2, 12, 12], ICON_Z, [...colourUV(icon.colour, titleCount), COLOUR_SIZE, COLOUR_SIZE], panel); return; }
    const list = icons.get(icon.texture) ?? [];
    for (const [ix, iy, iw, ih] of iconRects(st.item)) quad([x + ix, y + iy, iw, ih], ICON_Z, [ix, iy, iw, ih], list);
    icons.set(icon.texture, list);
  });
  /** @type {{ min: [number, number, number], max: [number, number, number] }} */
  const bounds = { min: [-W / 2, y0, -1], max: [W / 2, y0 + H, 1] };
  return { panel, icons, bounds };
}
