// @ts-check
// Structure → GhostModel: per block a small textured core inside a translucent shell
// (decided in spike S2c, see spike/RESULTS.md).
//
// Axes (spike S4): model +X = stand's left, +Z = stand's back, +Y = up. With the stand facing
// south, the stand's left is east (+X) and its back is north (−Z), so model = structure with Z
// flipped. Flipping Z (and swapping north/south faces) keeps builds from coming out mirrored.
import { blockTextures, shortName } from '../blocks/textures.js';
import { blockShape, isSkipped } from '../blocks/shapes.js';
/** @typedef {import('../types.js').Structure} Structure */
/** @typedef {import('../types.js').GhostModel} GhostModel */
/** @typedef {import('../types.js').BuildOptions} BuildOptions */
/** @typedef {import('../types.js').Anchor} Anchor */
/** @typedef {import('../types.js').Box} Box */
/** @typedef {import('../types.js').CoreCube} CoreCube */
/** @typedef {import('../types.js').ShellCube} ShellCube */
/** @typedef {import('../types.js').FaceName} FaceName */

export const DEFAULT_CORE_SCALE = 6 / 16;
export const DEFAULT_SHELL_INSET = 1;

/** @type {FaceName[]} */
const FACES = ['up', 'down', 'north', 'south', 'east', 'west'];
/** Structure face → model face after the Z flip. @type {Record<FaceName, FaceName>} */
const FLIP = { up: 'up', down: 'down', north: 'south', south: 'north', east: 'east', west: 'west' };

/**
 * Structure block that sits on the stand's block.
 * - centre: middle of the footprint (stand inside the build)
 * - front:  one block in front of the middle of the front (south, max-Z) edge; the build is behind the stand
 * - corner: the min-X/min-Z corner block
 * @param {[number, number, number]} size @param {Anchor} anchor @returns {[number, number]} [ax, az]
 */
export function anchorBlock(size, anchor) {
  const [sx, , sz] = size;
  if (anchor === 'front') return [Math.floor(sx / 2), sz];
  if (anchor === 'corner') return [0, 0];
  return [Math.floor(sx / 2), Math.floor(sz / 2)];
}

/**
 * Map a block-local box at block (bx, by, bz) to model units.
 * @param {Box} b @param {number} bx @param {number} by @param {number} bz @param {number} ax @param {number} az
 * @returns {{ origin: [number, number, number], size: [number, number, number] }}
 */
export function toModel(b, bx, by, bz, ax, az) {
  // Relative to the centre of the anchor block, in units.
  const x0 = bx * 16 + b.from[0] - (ax * 16 + 8);
  const z0 = bz * 16 + b.from[2] - (az * 16 + 8);
  const z1 = bz * 16 + b.to[2] - (az * 16 + 8);
  return {
    origin: [x0, by * 16 + b.from[1], -z1],
    size: [b.to[0] - b.from[0], b.to[1] - b.from[1], z1 - z0],
  };
}

/** Scale a box about its centre. @param {Box} b @param {number} f @returns {Box} */
function scaleBox(b, f) {
  const from = /** @type {[number, number, number]} */ ([0, 0, 0]), to = /** @type {[number, number, number]} */ ([0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const c = (b.from[i] + b.to[i]) / 2, h = ((b.to[i] - b.from[i]) * f) / 2;
    from[i] = c - h; to[i] = c + h;
  }
  return { from, to };
}

/** Shrink each side by `inset`, but never more than a quarter of that dimension. @param {Box} b @param {number} inset @returns {Box} */
function insetBox(b, inset) {
  const from = /** @type {[number, number, number]} */ ([0, 0, 0]), to = /** @type {[number, number, number]} */ ([0, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const d = Math.min(inset, (b.to[i] - b.from[i]) / 4);
    from[i] = b.from[i] + d; to[i] = b.to[i] - d;
  }
  return { from, to };
}

/**
 * Build the ghost model of a structure.
 * @param {Structure} s
 * @param {BuildOptions} [opts]
 * @returns {GhostModel}
 */
export function buildGhost(s, opts = {}) {
  const anchor = opts.anchor ?? 'centre';
  const coreScale = opts.coreScale ?? DEFAULT_CORE_SCALE;
  const shellInset = opts.shellInset ?? DEFAULT_SHELL_INSET;
  const [sx, sy, sz] = s.size;
  const [ax, az] = anchorBlock(s.size, anchor);

  // Per palette entry, resolved once.
  const info = s.palette.map(p => (isSkipped(p) ? null : { tex: blockTextures(p), shape: blockShape(p), name: shortName(p.name) }));

  /** @type {Map<string, CoreCube[][]>} */
  const cores = new Map();
  /** @type {ShellCube[][]} */
  const shells = Array.from({ length: sy }, () => []);
  /** @type {Map<string, number>} */
  const colourIndex = new Map();
  /** @type {[number, number, number][]} */
  const colours = [];
  const unknown = new Set();
  /** @type {Record<string, number>} */
  const skipped = {};
  let blockCount = 0, cubeCount = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  /** @param {[number, number, number]} o @param {[number, number, number]} sz3 */
  const grow = (o, sz3) => { for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], o[i]); max[i] = Math.max(max[i], o[i] + sz3[i]); } };

  for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) {
    const pi = s.blocks[x * sy * sz + y * sz + z];
    if (pi < 0) continue;
    const inf = info[pi];
    if (!inf) {
      const n = shortName(s.palette[pi].name);
      if (n !== 'air' && n !== 'structure_void') skipped[n] = (skipped[n] ?? 0) + 1;
      continue;
    }
    blockCount++;
    if (!inf.tex.known) unknown.add(inf.name);

    const key = inf.tex.colour.join(',');
    let ci = colourIndex.get(key);
    if (ci === undefined) { ci = colours.length; colours.push(inf.tex.colour); colourIndex.set(key, ci); }

    for (const b of inf.shape) {
      // Shell
      const sh = toModel(insetBox(b, shellInset), x, y, z, ax, az);
      shells[y].push({ origin: sh.origin, size: sh.size, colour: ci });
      grow(sh.origin, sh.size);
      cubeCount++;

      // Core: one cube per distinct texture, listing only that texture's faces.
      const core = toModel(scaleBox(b, coreScale), x, y, z, ax, az);
      /** @type {Map<string, FaceName[]>} */
      const byTex = new Map();
      for (const f of FACES) {
        const t = inf.tex.faces[f];
        const list = byTex.get(t) ?? [];
        list.push(FLIP[f]);
        byTex.set(t, list);
      }
      for (const [t, faces] of byTex) {
        let layers = cores.get(t);
        if (!layers) { layers = Array.from({ length: sy }, () => []); cores.set(t, layers); }
        layers[y].push({ origin: core.origin, size: core.size, faces });
        cubeCount++;
      }
    }
  }

  if (!blockCount) { min.fill(0); max.fill(0); }
  return {
    size: [sx, sy, sz],
    layerCount: sy,
    cores: [...cores].sort(([a], [b]) => a.localeCompare(b)).map(([texture, layers]) => ({ texture, layers })),
    shells,
    colours,
    bounds: { min: /** @type {[number, number, number]} */ (min), max: /** @type {[number, number, number]} */ (max) },
    blockCount,
    cubeCount,
    unknown: [...unknown].sort(),
    skipped,
  };
}
