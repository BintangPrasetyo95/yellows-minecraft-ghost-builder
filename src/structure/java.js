// @ts-check
// Java Edition structure files → Structure model (same shape as a parsed .mcstructure).
//   .schem      Sponge schematic v2 / v3 (WorldEdit, FAWE)
//   .litematic  Litematica (all regions merged into one box)
//   .nbt        vanilla structure block file
// All three are gzip-compressed big-endian NBT. Java and Bedrock share world axes (x east, y up,
// z south), so blocks are only re-indexed into our layout (x*sy*sz + y*sz + z), never flipped.
import { readNbt, NbtError } from '../nbt/reader.js';
import { StructureError, parseStructure } from './parse.js';
import { javaToBedrock, parseBlockState } from '../blocks/java.js';
/** @typedef {import('../types.js').Structure} Structure */
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */
/** @typedef {import('../types.js').NbtValue} NbtValue */
/** @typedef {import('../types.js').NbtCompound} NbtCompound */

/**
 * Largest box we accept. WorldEdit and Litematica selections can be huge (mostly air); every block
 * position is kept in memory, saved in the browser and in the pack's project file, and the game
 * can show only about 10,000 blocks anyway. A Bedrock structure block is at most 64×384×64 ≈ 1.6M.
 */
const MAX_VOLUME = 4_000_000;

/** @param {Uint8Array} b */
export const isGzip = b => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

/**
 * Unzip gzip bytes with the platform's DecompressionStream (browsers and Node 18+).
 * Bytes that aren't gzip are returned unchanged.
 * @param {Uint8Array} bytes
 * @returns {Promise<Uint8Array>}
 */
export async function gunzip(bytes) {
  if (!isGzip(bytes)) return bytes;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new StructureError('The file is damaged (could not unzip it).');
  }
}

/** @param {NbtValue | undefined} v @returns {v is NbtCompound} */
const isCompound = v => typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);
/** @param {NbtValue | undefined} v */
const num = v => (typeof v === 'number' ? v : typeof v === 'bigint' ? Number(v) : NaN);

/**
 * Parse an (already unzipped) Java structure file.
 * @param {Uint8Array} bytes
 * @returns {Structure}
 */
export function parseJavaStructure(bytes) {
  let root;
  try {
    root = readNbt(bytes, { littleEndian: false }).value;
  } catch (e) {
    if (e instanceof NbtError) throw new StructureError(`Not a valid Java structure file: ${e.message}`);
    throw e;
  }
  if (!isCompound(root)) throw new StructureError('Not a Java structure file.');
  if (isCompound(root.Regions)) return litematic(root.Regions);
  const sponge = isCompound(root.Schematic) ? root.Schematic : root;
  if (sponge.Blocks instanceof Int8Array && !('Palette' in sponge)) {
    throw new StructureError('This is an old MCEdit .schematic (from before Minecraft 1.13), which is not supported. Re-save it as .schem with WorldEdit, or export a .mcstructure in Bedrock.');
  }
  if ('Width' in sponge && 'Length' in sponge) return schem(sponge);
  if (Array.isArray(root.blocks) && root.size instanceof Int32Array) return vanilla(root);
  throw new StructureError('Not a .schem, .litematic or structure .nbt file (unknown layout).');
}

/** @param {number} sx @param {number} sy @param {number} sz */
function makeBlocks(sx, sy, sz) {
  if (!(sx > 0 && sy > 0 && sz > 0)) throw new StructureError(`Invalid structure size ${sx}×${sy}×${sz}`);
  if (sx * sy * sz > MAX_VOLUME) throw new StructureError(`The structure is too big (${sx}×${sy}×${sz} = ${(sx * sy * sz).toLocaleString('en')} positions; the limit is ${MAX_VOLUME.toLocaleString('en')}). Split it into smaller parts.`);
  return new Int32Array(sx * sy * sz).fill(-1);
}

/**
 * Java palette (state strings or {Name, Properties}) → Bedrock palette; structure_void → -1.
 * @param {{ name: string, props: Record<string, string> }[]} states
 * @returns {{ palette: PaletteEntry[], map: Int32Array }}
 */
function translatePalette(states) {
  /** @type {PaletteEntry[]} */
  const palette = [];
  const map = new Int32Array(states.length);
  states.forEach((st, i) => {
    if (/^(minecraft:)?structure_void$/.test(st.name)) { map[i] = -1; return; }
    map[i] = palette.length;
    palette.push(javaToBedrock(st.name, st.props));
  });
  return { palette, map };
}

/** @param {NbtValue} e  {Name, Properties} compound */
function stateOf(e) {
  if (!isCompound(e) || typeof e.Name !== 'string') throw new StructureError('Invalid block palette entry.');
  /** @type {Record<string, string>} */
  const props = {};
  if (isCompound(e.Properties)) for (const [k, v] of Object.entries(e.Properties)) props[k] = String(v);
  return { name: e.Name, props };
}

/** Sponge .schem v2 (Palette + BlockData at top) or v3 (Blocks.{Palette, Data}). @param {NbtCompound} s */
function schem(s) {
  const W = num(s.Width) & 0xffff, H = num(s.Height) & 0xffff, L = num(s.Length) & 0xffff;
  const container = isCompound(s.Blocks) ? s.Blocks : s;
  const pal = container.Palette;
  const data = container.Data ?? container.BlockData;
  if (!isCompound(pal) || !(data instanceof Int8Array)) throw new StructureError('The .schem file has no block data.');
  /** @type {{ name: string, props: Record<string, string> }[]} */
  const states = [];
  for (const [state, id] of Object.entries(pal)) states[num(id)] = parseBlockState(state);
  for (let i = 0; i < states.length; i++) states[i] ??= { name: 'minecraft:air', props: {} };
  const { palette, map } = translatePalette(states);
  const blocks = makeBlocks(W, H, L);
  // BlockData: one varint palette id per block, index = x + z*W + y*W*L.
  let p = 0;
  const volume = W * H * L;
  for (let i = 0; i < volume; i++) {
    let v = 0, shift = 0, b;
    do {
      if (p >= data.length) throw new StructureError('The .schem block data is shorter than the structure.');
      b = data[p++] & 0xff;
      v |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80);
    const x = i % W, z = Math.floor(i / W) % L, y = Math.floor(i / (W * L));
    blocks[x * H * L + y * L + z] = v < map.length ? map[v] : -1;
  }
  return { size: [W, H, L], origin: [0, 0, 0], palette, blocks, waterlogged: null };
}

/** Litematica: merge all regions into one bounding box. @param {NbtCompound} regions */
function litematic(regions) {
  /** @type {{ min: number[], size: number[], states: { name: string, props: Record<string, string> }[], longs: BigInt64Array }[]} */
  const list = [];
  for (const r of Object.values(regions)) {
    if (!isCompound(r) || !isCompound(r.Position) || !isCompound(r.Size)) continue;
    const pos = [num(r.Position.x), num(r.Position.y), num(r.Position.z)];
    const sz = [num(r.Size.x), num(r.Size.y), num(r.Size.z)];
    if (sz.some(n => !n)) continue;
    // A negative size means the region extends from Position towards negative coordinates.
    const min = pos.map((p, i) => (sz[i] < 0 ? p + sz[i] + 1 : p));
    const pal = r.BlockStatePalette;
    if (!Array.isArray(pal) || !(r.BlockStates instanceof BigInt64Array)) throw new StructureError('The .litematic file has no block data.');
    list.push({ min, size: sz.map(Math.abs), states: pal.map(stateOf), longs: r.BlockStates });
  }
  if (!list.length) throw new StructureError('The .litematic file has no regions.');
  const lo = [0, 1, 2].map(i => Math.min(...list.map(r => r.min[i])));
  const hi = [0, 1, 2].map(i => Math.max(...list.map(r => r.min[i] + r.size[i])));
  const [SX, SY, SZ] = [0, 1, 2].map(i => hi[i] - lo[i]);
  const blocks = makeBlocks(SX, SY, SZ);

  // One shared palette for all regions.
  /** @type {PaletteEntry[]} */
  const palette = [];
  /** @type {Map<string, number>} */
  const seen = new Map();
  for (const r of list) {
    const { palette: rp, map } = translatePalette(r.states);
    const remap = Array.from(map, i => {
      if (i < 0) return -1;
      const key = JSON.stringify(rp[i]);
      let j = seen.get(key);
      if (j === undefined) { j = palette.length; palette.push(rp[i]); seen.set(key, j); }
      return j;
    });
    const air = remap[0] ?? -1; // Litematica: palette entry 0 is air
    const bits = Math.max(2, 32 - Math.clz32(Math.max(1, r.states.length - 1)));
    const mask = bits === 32 ? 0xffffffff : (1 << bits) - 1;
    // Longs → 32-bit words (low word first). Entries are packed back to back and may span two longs.
    const words = new Uint32Array(r.longs.length * 2);
    for (let k = 0; k < r.longs.length; k++) {
      const v = BigInt.asUintN(64, r.longs[k]);
      words[2 * k] = Number(v & 0xffffffffn);
      words[2 * k + 1] = Number(v >> 32n);
    }
    const [sx, sy, sz] = r.size;
    const volume = sx * sy * sz;
    if (volume * bits > words.length * 32) throw new StructureError('The .litematic block data is shorter than the region.');
    const ox = r.min[0] - lo[0], oy = r.min[1] - lo[1], oz = r.min[2] - lo[2];
    for (let i = 0; i < volume; i++) {
      const bit = i * bits, w = bit >>> 5, off = bit & 31;
      let v = words[w] >>> off;
      if (off + bits > 32) v |= words[w + 1] << (32 - off);
      v = (v & mask) >>> 0;
      const id = v < remap.length ? remap[v] : -1;
      // Index in region: (y*sz + z)*sx + x
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
      const at = (ox + x) * SY * SZ + (oy + y) * SZ + (oz + z);
      // Where regions overlap, a real block wins over air; structure void never overwrites.
      if (id >= 0 && (id !== air || blocks[at] < 0)) blocks[at] = id;
    }
  }
  return { size: [SX, SY, SZ], origin: [0, 0, 0], palette, blocks, waterlogged: null };
}

/** Vanilla structure block file: size, palette (or palettes[0]), blocks [{pos, state}]. @param {NbtCompound} root */
function vanilla(root) {
  const size = /** @type {Int32Array} */ (root.size);
  const [SX, SY, SZ] = size;
  const pal = Array.isArray(root.palette) ? root.palette : Array.isArray(root.palettes) && Array.isArray(root.palettes[0]) ? root.palettes[0] : null;
  if (!pal) throw new StructureError('The structure .nbt file has no palette.');
  const { palette, map } = translatePalette(pal.map(stateOf));
  const blocks = makeBlocks(SX, SY, SZ); // positions not listed are structure void
  for (const b of /** @type {NbtValue[]} */ (root.blocks)) {
    if (!isCompound(b) || !(b.pos instanceof Int32Array)) continue;
    const [x, y, z] = b.pos;
    const st = num(b.state);
    if (x < 0 || y < 0 || z < 0 || x >= SX || y >= SY || z >= SZ || !(st >= 0 && st < map.length)) continue;
    blocks[x * SY * SZ + y * SZ + z] = map[st];
  }
  return { size: [SX, SY, SZ], origin: [0, 0, 0], palette, blocks, waterlogged: null };
}

/**
 * Parse any supported structure file: Bedrock .mcstructure, or a Java .schem / .litematic / .nbt
 * (gzip-compressed, or uncompressed when the name says it's a Java file).
 * @param {ArrayBuffer | Uint8Array} input
 * @param {string} [fileName]
 * @returns {Promise<Structure>}
 */
export async function loadStructure(input, fileName = '') {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (isGzip(bytes)) return parseJavaStructure(await gunzip(bytes));
  if (/\.(schem|litematic|nbt)$/i.test(fileName)) return parseJavaStructure(bytes);
  return parseStructure(bytes);
}
