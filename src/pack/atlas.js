// @ts-check
// Shell colour atlas: one 16×16 cell per colour, translucent fill + darker frame edge
// (the look picked in spikes S2b/S2c). Our own image, no Mojang art.
import { encodePng } from './png.js';

export const CELL = 16;
export const FILL_ALPHA = 90;
export const EDGE_ALPHA = 235;
export const EDGE_DARKEN = 0.55;

/**
 * @param {[number, number, number][]} colours
 * @returns {{ png: Uint8Array, width: number, height: number, uv: (i: number) => [number, number] }}
 */
export function buildAtlas(colours) {
  const n = Math.max(1, colours.length);
  // Power-of-two square grid.
  let cols = 1;
  while (cols * cols < n) cols *= 2;
  const width = cols * CELL, height = cols * CELL;
  const png = encodePng(width, height, (x, y) => {
    const i = Math.floor(y / CELL) * cols + Math.floor(x / CELL);
    const c = colours[i];
    if (!c) return [0, 0, 0, 0];
    const lx = x % CELL, ly = y % CELL;
    const edge = lx === 0 || ly === 0 || lx === CELL - 1 || ly === CELL - 1;
    return edge
      ? [Math.round(c[0] * EDGE_DARKEN), Math.round(c[1] * EDGE_DARKEN), Math.round(c[2] * EDGE_DARKEN), EDGE_ALPHA]
      : [c[0], c[1], c[2], FILL_ALPHA];
  });
  return { png, width, height, uv: i => [(i % cols) * CELL, Math.floor(i / cols) * CELL] };
}

/** Pack icon: a 2×2 stack of ghost blocks on transparent, in the app's yellow. */
export function buildPackIcon() {
  const S = 64, cell = 28, gap = 4, off = 2;
  return encodePng(S, S, (x, y) => {
    const cx = x - off, cy = y - off;
    if (cx < 0 || cy < 0 || cx >= 2 * cell + gap || cy >= 2 * cell + gap) return [0, 0, 0, 0];
    const lx = cx % (cell + gap), ly = cy % (cell + gap);
    if (lx >= cell || ly >= cell) return [0, 0, 0, 0];
    const edge = lx < 2 || ly < 2 || lx >= cell - 2 || ly >= cell - 2;
    return edge ? [140, 104, 14, 255] : [233, 183, 46, 150];
  });
}
