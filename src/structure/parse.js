// @ts-check
// .mcstructure (Bedrock, little-endian NBT) → Structure model.
import { readNbt, NbtError } from '../nbt/reader.js';
/** @typedef {import('../types.js').Structure} Structure */
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */
/** @typedef {import('../types.js').NbtValue} NbtValue */
/** @typedef {import('../types.js').NbtCompound} NbtCompound */

export class StructureError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'StructureError';
  }
}

/** @param {NbtValue | undefined} v @returns {v is NbtCompound} */
const isCompound = v => typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);

/** @param {NbtValue | undefined} v @param {string} what @returns {[number, number, number]} */
function vec3(v, what) {
  if (!(v instanceof Int32Array) || v.length !== 3) throw new StructureError(`Missing or invalid "${what}"`);
  return [v[0], v[1], v[2]];
}

/**
 * Parse a .mcstructure file.
 * @param {ArrayBuffer | Uint8Array} input
 * @returns {Structure}
 */
export function parseStructure(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    throw new StructureError('This looks like a Java Edition file (.nbt / .schem / .litematic). Only Bedrock .mcstructure files are supported.');
  }
  let root;
  try {
    root = readNbt(bytes).value;
  } catch (e) {
    if (e instanceof NbtError) throw new StructureError(`Not a valid .mcstructure file: ${e.message}`);
    throw e;
  }
  if (!isCompound(root) || !isCompound(root.structure)) throw new StructureError('Not a .mcstructure file (no "structure" data found)');

  const size = vec3(root.size, 'size');
  if (size.some(n => n <= 0)) throw new StructureError(`Invalid structure size ${size.join('×')}`);
  const origin = root.structure_world_origin instanceof Int32Array ? vec3(root.structure_world_origin, 'structure_world_origin') : /** @type {[number, number, number]} */ ([0, 0, 0]);
  const volume = size[0] * size[1] * size[2];

  const s = root.structure;
  const layers = s.block_indices;
  if (!Array.isArray(layers) || layers.length === 0) throw new StructureError('Missing "block_indices"');
  const blocks = toIndices(layers[0], volume, 'block_indices[0]');
  const waterlogged = layers.length > 1 && layers[1] instanceof Int32Array && layers[1].length === volume ? layers[1] : null;

  const pal = isCompound(s.palette) && isCompound(s.palette.default) ? s.palette.default.block_palette : undefined;
  if (!Array.isArray(pal)) throw new StructureError('Missing "palette.default.block_palette"');
  /** @type {PaletteEntry[]} */
  const palette = pal.map((p, i) => {
    if (!isCompound(p) || typeof p.name !== 'string') throw new StructureError(`Invalid palette entry ${i}`);
    return {
      name: p.name,
      states: isCompound(p.states) ? p.states : {},
      ...(typeof p.version === 'number' ? { version: p.version } : {}),
    };
  });

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b < -1 || b >= palette.length) throw new StructureError(`Block index ${b} at position ${i} is outside the palette (${palette.length} entries)`);
  }
  return { size, origin, palette, blocks, waterlogged };
}

/** @param {NbtValue} v @param {number} volume @param {string} what */
function toIndices(v, volume, what) {
  // An empty list has no element type in practice, so it may arrive as [] instead of Int32Array.
  const arr = v instanceof Int32Array ? v : Array.isArray(v) && v.length === 0 ? new Int32Array(0) : null;
  if (!arr) throw new StructureError(`Invalid "${what}"`);
  if (arr.length !== volume) throw new StructureError(`"${what}" has ${arr.length} entries, expected ${volume}`);
  return arr;
}

/**
 * Flat index of a position.
 * @param {Structure} s @param {number} x @param {number} y @param {number} z
 */
export function indexOf(s, x, y, z) {
  return x * s.size[1] * s.size[2] + y * s.size[2] + z;
}

/**
 * Palette entry at a position, or null for structure void.
 * @param {Structure} s @param {number} x @param {number} y @param {number} z
 */
export function blockAt(s, x, y, z) {
  const i = s.blocks[indexOf(s, x, y, z)];
  return i < 0 ? null : s.palette[i];
}

const EMPTY = new Set(['minecraft:air', 'minecraft:structure_void']);

/**
 * Count of real blocks (not void, air or structure_void).
 * @param {Structure} s
 */
export function countBlocks(s) {
  const solid = s.palette.map(p => !EMPTY.has(p.name));
  let n = 0;
  for (const b of s.blocks) if (b >= 0 && solid[b]) n++;
  return n;
}
