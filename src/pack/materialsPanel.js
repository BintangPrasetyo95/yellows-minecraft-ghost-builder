// @ts-check
// Materials list drawn into a PNG with a built-in 5×7 pixel font (pure JS, no canvas), plus a
// flat panel geometry that floats above the stand when it is named "<building>:list".
import { encodePng } from './png.js';
import { itemLabel } from '../blocks/items.js';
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
export const LINE_H = 10;  // 7 px glyph + 3 px gap
const PAD = 6;
const ROWS_PER_COLUMN = 32;
const LABEL_MAX = 22;

/** @typedef {[number, number, number, number]} RGBA */
const BG = /** @type {RGBA} */ ([24, 22, 18, 215]);
const BORDER = /** @type {RGBA} */ ([233, 183, 46, 255]);
const TEXT = /** @type {RGBA} */ ([240, 238, 230, 255]);
const NUM = /** @type {RGBA} */ ([233, 183, 46, 255]);
const DIM = /** @type {RGBA} */ ([160, 156, 146, 255]);

/** Short stack text for the panel: "186 = 2 st + 58". @param {MaterialRow} r */
function stackShort(r) {
  const m = r.text.match(/^(\d+) stacks? ?(?:\+ (\d+))?$/);
  return m ? `${m[1]} st${m[2] ? ` + ${m[2]}` : ''}` : '';
}

/**
 * Lay out the list as text spans.
 * @param {string} name @param {{ rows: MaterialRow[], total: number, slots: number, shulkers: number }} m
 * @returns {{ cols: number, lines: number, spans: { col: number, line: number, x: number, text: string, color: RGBA }[] }}
 */
export function layoutPanel(name, m) {
  const cols = Math.max(1, Math.ceil(m.rows.length / ROWS_PER_COLUMN));
  const perCol = Math.ceil(m.rows.length / cols) || 0;
  const countW = Math.max(5, ...m.rows.map(r => String(r.count).length));
  const stW = Math.max(0, ...m.rows.map(r => stackShort(r).length));
  const colChars = LABEL_MAX + 1 + countW + (stW ? 2 + stW : 0);
  /** @type {{ col: number, line: number, x: number, text: string, color: RGBA }[]} */
  const spans = [];
  const title = `${name.toUpperCase()}: ${m.total} ITEMS, ${m.slots} SLOTS, ${m.shulkers} SHULKER${m.shulkers === 1 ? '' : 'S'}`;
  spans.push({ col: 0, line: 0, x: 0, text: title, color: NUM });
  m.rows.forEach((r, i) => {
    const col = Math.floor(i / perCol), line = 2 + (i % perCol);
    let label = itemLabel(r.item).toUpperCase();
    if (label.length > LABEL_MAX) label = `${label.slice(0, LABEL_MAX - 1)}.`;
    spans.push({ col, line, x: 0, text: label, color: TEXT });
    const c = String(r.count);
    spans.push({ col, line, x: LABEL_MAX + 1 + countW - c.length, text: c, color: NUM });
    const st = stackShort(r);
    if (st) spans.push({ col, line, x: LABEL_MAX + 1 + countW + 2, text: st, color: DIM });
  });
  // Title may be wider than one column; make room.
  const minChars = Math.ceil(title.length / cols);
  return { cols, lines: 2 + perCol, spans: spans.map(s => ({ ...s, x: s.x + s.col * (Math.max(colChars, minChars) + 3) })) };
}

/**
 * Render the materials panel PNG.
 * @param {string} name @param {{ rows: MaterialRow[], total: number, slots: number, shulkers: number }} m
 * @returns {{ png: Uint8Array, width: number, height: number }}
 */
export function renderPanel(name, m) {
  const { lines, spans } = layoutPanel(name, m);
  const chars = Math.max(...spans.map(s => s.x + s.text.length));
  const width = Math.ceil((chars * CHAR_W + 2 * PAD) / 16) * 16;
  const height = Math.ceil((lines * LINE_H + 2 * PAD - 3) / 16) * 16;
  const px = new Uint8Array(width * height * 4);
  const set = (/** @type {number} */ x, /** @type {number} */ y, /** @type {RGBA} */ c) => { if (x >= 0 && y >= 0 && x < width && y < height) px.set(c, (y * width + x) * 4); };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    set(x, y, x === 0 || y === 0 || x === width - 1 || y === height - 1 ? BORDER : BG);
  }
  for (const s of spans) {
    [...s.text].forEach((ch, i) => {
      const g = FONT[ch.toUpperCase()] ?? FONT['?'];
      const ox = PAD + (s.x + i) * CHAR_W, oy = PAD + s.line * LINE_H;
      for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] & (16 >> b)) set(ox + b, oy + r, s.color);
    });
  }
  const png = encodePng(width, height, (x, y) => {
    const o = (y * width + x) * 4;
    return [px[o], px[o + 1], px[o + 2], px[o + 3]];
  });
  return { png, width, height };
}

/**
 * Flat panel above the stand, facing the front (model −Z). The back shows the same image mirrored
 * so it reads correctly from behind too.
 * @param {string} identifier @param {number} width @param {number} height texture size in px
 */
export function panelGeometry(identifier, width, height) {
  const scale = Math.min(0.5, 96 / width); // at most 6 blocks wide
  const w = width * scale, hgt = height * scale;
  const y0 = 36; // just above the armor stand's head
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [{
      description: {
        identifier, texture_width: width, texture_height: height,
        visible_bounds_width: Math.ceil(w / 16) + 2, visible_bounds_height: Math.ceil((y0 + hgt) / 16) + 2, visible_bounds_offset: [0, (y0 + hgt) / 32, 0],
      },
      bones: [{
        name: 'list', pivot: [0, 0, 0],
        cubes: [{
          origin: [-w / 2, y0, 0], size: [w, hgt, 0],
          uv: { north: { uv: [0, 0], uv_size: [width, height] }, south: { uv: [width, 0], uv_size: [-width, height] } },
        }],
      }],
    }],
  };
}
