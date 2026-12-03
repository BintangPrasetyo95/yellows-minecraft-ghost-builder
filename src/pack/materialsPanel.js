// @ts-check
// Materials panels in the style of a double chest: one slot per stack, 9 × 6 slots per chest, more
// chests side by side (or stacked) when needed. Floats above the armor stand's head.
// One small texture per building (our own drawing + a built-in 5×7 pixel font, pure JS, no canvas)
// holds a blank chest frame, the stack numbers 2–64, the titles and flat colour cells; every panel is
// assembled from quads cut out of it. Item icons are vanilla block textures drawn by the core geometries
// (see pack/build.js): blocks as small 3D shapes in the inventory's isometric view, other items as a
// flat picture, so the pack ships no Mojang images.
import { encodePng } from './png.js';
import { stackSize } from '../blocks/items.js';
import { blockShape, FULL } from '../blocks/shapes.js';
/** @typedef {import('../blocks/items.js').MaterialRow} MaterialRow */
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */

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
// 3D icons: a cube of ICON_EDGE px seen from the inventory angle fits the 16 px icon area
// (its outline is 1.63 × the edge tall). Real depth looked messy in game (seen from below, missing
// faces showed and the numbers floated off their slots), so an always-on animation scales the icon
// bones by ICON_FLATTEN in depth about the panel plane: the cubes become a flat drawing of a cube,
// like the inventory. CUBE_Z is chosen so that, once flattened, the whole icon sits just in front of
// the frame; the numbers sit just in front of the flattened icons.
const ICON_EDGE = 9.6;
export const ICON_FLATTEN = 0.08;
const ICON_R = ICON_EDGE * SCALE * 0.87; // furthest a rotated cube's corner reaches from its centre
const CUBE_Z = (FRAME_Z + 0.2) / ICON_FLATTEN + ICON_R;
const COUNT_Z = (CUBE_Z + ICON_R) * ICON_FLATTEN + 0.2;
/**
 * Inventory view (spin 45° about the vertical, tilt the top 35.26° towards the viewer) in Bedrock's
 * x-then-y-then-z order, for the front copy (viewer at −Z) and the back copy (turned 180°).
 * The first version, [-45, -35.264, 30] / [135, 35.264, 150], showed the bottom in game, so the
 * first two angles are negated (the game turns X and Y the other way round from that derivation).
 */
export const ICON_ROT_FRONT = [45, 35.264, 30];
export const ICON_ROT_BACK = [-135, -35.264, 150];
/** All six faces of an icon shape get their texture (seen from an angle, any side can show). */
export const ICON_FACES_3D = /** @type {const} */ (['up', 'down', 'north', 'south', 'east', 'west']);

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
 * x0, y0, z0, x1, y1, z1 in block units 0..16, optionally with fixed texture parts [u, v, w, h] for
 * the sides and the top/bottom (for blocks whose texture is a small model layout, like candles).
 * @typedef {[number, number, number, number, number, number] | [number, number, number, number, number, number, { side: Rect, end: Rect }]} Box6
 */

/**
 * 3D icon shape for an item, as boxes in block units (front = −Z / north), or null when the item
 * shows as a flat picture in the inventory (doors, beds, torches, plants, panes…).
 * @param {string} item @param {PaletteEntry} entry a placed block of this item
 * @returns {Box6[] | null}
 */
export function iconBoxes(item, entry) {
  if (/stairs$/.test(item)) return [[0, 0, 0, 16, 8, 16], [0, 8, 8, 16, 16, 16]];
  if (/slab\d*$/.test(item)) return [[0, 0, 0, 16, 8, 16]];
  if (/carpet$/.test(item)) return [[0, 0, 0, 16, 1, 16]];
  if (/pressure_plate$/.test(item)) return [[1, 0, 1, 15, 1, 15]];
  if (/trapdoor$/.test(item)) return [[0, 0, 0, 16, 3, 16]];
  if (/button$/.test(item)) return [[5, 6, 6, 11, 10, 10]];
  if (/fence_gate$/.test(item)) return [[0, 5, 7, 2, 16, 9], [14, 5, 7, 16, 16, 9], [2, 6, 7, 14, 9, 9], [2, 12, 7, 14, 15, 9]];
  if (/fence$/.test(item)) return [[0, 0, 6, 4, 16, 10], [12, 0, 6, 16, 16, 10], [4, 12, 7, 12, 15, 9], [4, 6, 7, 12, 9, 9]];
  if (/_wall$/.test(item)) return [[4, 0, 4, 12, 16, 12], [0, 0, 5, 16, 13, 11]];
  if (/^(chest|trapped_chest|ender_chest)$/.test(item)) return [[1, 0, 1, 15, 14, 15]];
  // Candle textures are a model layout (body 2×6 px at 0,8, top at 0,6, wick 1×1 at 0,5), not a
  // picture: drawing the whole texture showed an empty slot. Shown bigger than in the world.
  if (/(^|_)candle$/.test(item)) return [[6, 0, 6, 10, 12, 10, { side: [0, 8, 2, 6], end: [0, 6, 2, 2] }], [7.5, 12, 7.5, 8.5, 14, 8.5, { side: [0, 5, 1, 1], end: [0, 5, 1, 1] }]];
  if (/door$/.test(item) || /(^|_)bed$/.test(item)) return null;
  return blockShape(entry) === FULL ? [[0, 0, 0, 16, 16, 16]] : null;
}

/** Texture part [u, v, w, h] (16 px block texture) a box face shows, like the block in the world. @param {Box6} b @param {string} face */
function faceUV([x0, y0, z0, x1, y1, z1, fixed], face) {
  if (fixed) return face === 'up' || face === 'down' ? fixed.end : fixed.side;
  if (face === 'up' || face === 'down') return [x0, z0, x1 - x0, z1 - z0];
  if (face === 'north' || face === 'south') return [x0, 16 - y1, x1 - x0, y1 - y0];
  return [z0, 16 - y1, z1 - z0, y1 - y0];
}

/** Round to 4 decimals (keeps the JSON short and free of float noise). @param {number} v */
const r4 = v => Math.round(v * 1e4) / 1e4;

/**
 * A chest panel (stacks in slots, chests side by side or stacked) or a names list (one row per item:
 * icon, then "NAME X1708"). Title and row texts are indexes into the texture's titles.
 * @typedef {{ mode: 'side' | 'stacked', stacks: { item: string, count: number }[], titles: number[] }
 *   | { mode: 'names', heading: number, rows: { item: string, text: number }[] }} PanelSpec
 */

// Names list layout (pixels): rows of 18 px, icon then text, up to NAMES_PER_COLUMN rows per column.
const NAMES_PER_COLUMN = 16;
const ROW_H = 18, LIST_PAD = 7, LIST_TOP = 18, TEXT_DX = 20;
const LIST_COL_W = TEXT_DX + CHEST_W, LIST_COL_GAP = 6;
/** Characters a names-list row can hold (its text cell is the full texture width). */
export const ROW_CHARS = Math.floor((CHEST_W + 1) / CHAR_W);

/** "GREEN CANDLE X1708", shortened to fit a row. @param {string} label @param {number} count */
export function nameRow(label, count) {
  const tail = ` X${count}`;
  let l = label.toUpperCase();
  if (l.length + tail.length > ROW_CHARS) l = `${l.slice(0, ROW_CHARS - tail.length - 1)}.`;
  return l + tail;
}

/**
 * How an item's icon is drawn: a flat picture, a 3D shape (texture per shown face), or a colour square.
 * @typedef {{ texture: string } | { boxes: Box6[], faces: Record<typeof ICON_FACES_3D[number], string> } | { colour: number }} Icon
 */

/**
 * Cubes for one panel, centred over the stand with its bottom at y0, readable from the front (−Z)
 * and, mirrored, from behind. Returns the cubes on the panel texture and the icon cubes per block texture.
 * @param {PanelSpec} spec
 * @param {number} y0 model units
 * @param {number} titleCount titles in the texture (to find the colour cells)
 * @param {(item: string) => Icon | null} iconOf
 */
export function panelCubes(spec, y0, titleCount, iconOf) {
  // Panel size in pixels.
  let pw, ph;
  /** @type {ReturnType<typeof arrangeChests> | null} */
  let arr = null;
  let columns = 1;
  if (spec.mode === 'names') {
    columns = Math.max(1, Math.ceil(spec.rows.length / NAMES_PER_COLUMN));
    const rows = Math.min(NAMES_PER_COLUMN, Math.max(1, spec.rows.length));
    pw = 2 * LIST_PAD + columns * LIST_COL_W + (columns - 1) * LIST_COL_GAP;
    ph = LIST_TOP + rows * ROW_H + LIST_PAD;
  } else {
    arr = arrangeChests(chestCount(spec.stacks.length), spec.mode);
    pw = arr.width; ph = arr.height;
  }
  const W = pw * SCALE, H = ph * SCALE;
  /** @type {object[]} */
  const panel = [];
  /** @type {Map<string, object[]>} */
  const icons = new Map();
  const iconList = (/** @type {string} */ tex) => { let l = icons.get(tex); if (!l) { l = []; icons.set(tex, l); } return l; };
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
  const textCell = (/** @type {number} */ i, /** @type {number} */ w) => /** @type {Rect} */ ([0, TITLE_Y + i * TITLE_H, w, TITLE_H]);
  /** Icon for an item with its 16×16 area's top-left at pixel (x, y). @param {string} item @param {number} x @param {number} y */
  const drawIcon = (item, x, y) => {
    const icon = iconOf(item);
    if (!icon) return;
    if ('colour' in icon) { quad([x + 2, y + 2, 12, 12], ICON_Z, [...colourUV(icon.colour, titleCount), COLOUR_SIZE, COLOUR_SIZE], panel); return; }
    if ('texture' in icon) { quad([x, y, 16, 16], ICON_Z, [0, 0, 16, 16], iconList(icon.texture)); return; }
    // 3D: boxes scaled to the icon cube, rotated about the icon's centre; one cube per face,
    // filed under that face's texture.
    const k = (ICON_EDGE * SCALE) / 16, cy = r4(y0 + H - (y + 8) * SCALE);
    const copies = /** @type {[number, number, number[]][]} */ ([[-W / 2 + (x + 8) * SCALE, -CUBE_Z, ICON_ROT_FRONT], [W / 2 - (x + 8) * SCALE, CUBE_Z, ICON_ROT_BACK]]);
    for (const [cx, cz, rotation] of copies) {
      const pivot = [r4(cx), cy, r4(cz)];
      for (const b of icon.boxes) {
        // The back copy is the front turned 180° about the vertical, so it uses the same box.
        const origin = [r4(cx + (b[0] - 8) * k), r4(cy + (b[1] - 8) * k), r4(cz + (b[2] - 8) * k)];
        const size = [r4((b[3] - b[0]) * k), r4((b[4] - b[1]) * k), r4((b[5] - b[2]) * k)];
        for (const f of ICON_FACES_3D) {
          const [u, v, uw, uh] = faceUV(b, f);
          iconList(icon.faces[f]).push({ origin, size, pivot, rotation, uv: { [f]: { uv: [u, v], uv_size: [uw, uh] } } });
        }
      }
    }
  };

  if (spec.mode === 'names') {
    // Background: the plain grey of the chest frame's title strip, stretched, with a black outline.
    quad([0, 0, pw, ph], FRAME_Z, [8, 4, 4, 4], panel);
    for (const r of /** @type {Rect[]} */ ([[0, 0, pw, 1], [0, ph - 1, pw, 1], [0, 0, 1, ph], [pw - 1, 0, 1, ph]])) quad(r, ICON_Z, [10, 0, 4, 1], panel);
    quad([LIST_PAD + 1, 6, TITLE_W, TITLE_H], TEXT_Z, textCell(spec.heading, TITLE_W), panel);
    spec.rows.forEach((row, i) => {
      const x = LIST_PAD + Math.floor(i / NAMES_PER_COLUMN) * (LIST_COL_W + LIST_COL_GAP);
      const y = LIST_TOP + (i % NAMES_PER_COLUMN) * ROW_H;
      drawIcon(row.item, x, y + 1);
      quad([x + TEXT_DX, y + 5, CHEST_W, TITLE_H], TEXT_Z, textCell(row.text, CHEST_W), panel);
    });
  } else if (arr) {
    for (let k = 0; k < chestCount(spec.stacks.length); k++) {
      const c = arr.at(k);
      quad([c.x, c.y, CHEST_W, CHEST_H], FRAME_Z, [0, 0, CHEST_W, CHEST_H], panel);
      quad([c.x + 8, c.y + 6, TITLE_W, TITLE_H], TEXT_Z, textCell(spec.titles[k], TITLE_W), panel);
    }
    spec.stacks.forEach((st, i) => {
      const c = arr.at(Math.floor(i / PER_CHEST)), s = slotIcon(i % PER_CHEST);
      const x = c.x + s.x, y = c.y + s.y;
      if (st.count > 1) quad([x + 16 - (NUM_W - 1), y + 16 - 7, NUM_W, NUM_H], COUNT_Z, [...numberUV(st.count), NUM_W, NUM_H], panel);
      drawIcon(st.item, x, y);
    });
  }
  /** @type {{ min: [number, number, number], max: [number, number, number] }} */
  const bounds = { min: [-W / 2, y0, -1], max: [W / 2, y0 + H, 1] };
  return { panel, icons, bounds };
}
