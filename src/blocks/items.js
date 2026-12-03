// @ts-check
// Block → item + count for the materials list. Stack math for 64/16/1 stacks and shulker boxes.
import { shortName } from './textures.js';
/** @typedef {import('../types.js').Structure} Structure */
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */

/** Blocks that don't count as materials. */
const IGNORE = /^(air|structure_void|water|flowing_water|lava|flowing_lava|bubble_column|fire|soul_fire|portal|end_portal|end_gateway|moving_block|movingBlock|piston_arm_collision|pistonArmCollision|sticky_piston_arm_collision|stickyPistonArmCollision|light_block(_\d+)?|barrier|frosted_ice)$/;

/** Placed-block id → item id when they differ. */
const RENAME = /** @type {Record<string, string>} */ ({
  lit_furnace: 'furnace', lit_blast_furnace: 'blast_furnace', lit_smoker: 'smoker',
  lit_redstone_ore: 'redstone_ore', lit_deepslate_redstone_ore: 'deepslate_redstone_ore', lit_redstone_lamp: 'redstone_lamp',
  lit_pumpkin: 'lit_pumpkin',
  redstone_wire: 'redstone', unpowered_repeater: 'repeater', powered_repeater: 'repeater',
  unpowered_comparator: 'comparator', powered_comparator: 'comparator',
  wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', beetroot: 'beetroot_seeds', cocoa: 'cocoa_beans',
  pumpkin_stem: 'pumpkin_seeds', melon_stem: 'melon_seeds', sweet_berry_bush: 'sweet_berries',
  torchflower_crop: 'torchflower_seeds', pitcher_crop: 'pitcher_pod', cave_vines: 'glow_berries',
  cave_vines_body_with_berries: 'glow_berries', cave_vines_head_with_berries: 'glow_berries',
  tripwire: 'string', trip_wire: 'string', tripWire: 'string',
  standing_sign: 'oak_sign', wall_sign: 'oak_sign', standing_banner: 'banner', wall_banner: 'banner',
  daylight_detector_inverted: 'daylight_detector', unlit_redstone_torch: 'redstone_torch',
  bamboo_sapling: 'bamboo', kelp_plant: 'kelp', reeds: 'sugar_cane',
  powder_snow: 'powder_snow_bucket', wooden_door: 'oak_door', trapdoor: 'oak_trapdoor',
  brick_block: 'bricks', seaLantern: 'sea_lantern',
});

/** Items that stack to 16 or 1 (everything else 64). */
const STACK16 = /sign$|banner$|^snowball$|^egg$|^ender_pearl$|^honey_bottle$/;
const STACK1 = /(^|_)bed$|bucket$|^cake$|shulker_box$/;

/** Two-block-tall blocks: count only the lower half. @param {string} n @param {PaletteEntry} e */
function isUpperHalf(n, e) {
  const s = e.states;
  if (/door$/.test(n) && !/trapdoor$/.test(n)) return s.upper_block_bit === 1;
  if (/(^|_)bed$/.test(n)) return s.head_piece_bit === 1;
  if (/^(double_plant|tall_grass|large_fern|sunflower|lilac|rose_bush|peony|tall_seagrass|pitcher_plant|small_dripleaf_block|tall_dry_grass)$/.test(n)) return s.upper_block_bit === 1;
  return false;
}

/**
 * Item and count for one placed block, or null if it isn't a material.
 * @param {PaletteEntry} e @returns {{ item: string, count: number } | null}
 */
export function blockItem(e) {
  let n = shortName(e.name);
  if (IGNORE.test(n)) return null;
  if (isUpperHalf(n, e)) return null;
  const s = e.states;
  // Wall variants of signs, torches, heads, fans, banners → the item.
  const wall = n.match(/^(.*)_wall_(sign|banner|hanging_sign|torch|head|skull|fan)$/);
  if (wall) n = `${wall[1]}_${wall[2]}`;
  if (/_standing_sign$/.test(n)) n = n.replace('_standing_sign', '_sign');
  if (/double_slab$/.test(n)) return { item: n.replace(/double_slab$/, 'slab'), count: 2 };
  if (/double_cut_copper_slab$/.test(n)) return { item: n.replace(/double_cut_copper_slab$/, 'cut_copper_slab'), count: 2 };
  if (/candle$/.test(n) && typeof s.candles === 'number') return { item: n, count: s.candles + 1 };
  if (n === 'sea_pickle' && typeof s.cluster_count === 'number') return { item: n, count: s.cluster_count + 1 };
  if (n === 'snow_layer' && typeof s.height === 'number') return { item: 'snow_layer', count: s.height + 1 };
  return { item: RENAME[n] ?? n, count: 1 };
}

/** @param {string} item */
export function stackSize(item) {
  if (STACK1.test(item)) return 1;
  if (STACK16.test(item)) return 16;
  return 64;
}

/**
 * "212" → "3 stacks + 20", "64" → "1 stack", "10" → "10".
 * @param {number} count @param {number} [size]
 */
export function stackText(count, size = 64) {
  if (size === 1) return `${count}`;
  const st = Math.floor(count / size), rest = count % size;
  if (!st) return `${rest}`;
  return `${st} stack${st === 1 ? '' : 's'}${rest ? ` + ${rest}` : ''}`;
}

/** "spruce_slab" → "Spruce Slab" */
export function itemLabel(/** @type {string} */ item) {
  return item.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * @typedef {object} MaterialRow
 * @property {string} item
 * @property {number} count
 * @property {number} stacks   slots needed (each partial stack counts as one)
 * @property {string} text     stack text, e.g. "3 stacks + 20"
 */

/**
 * Materials of a whole structure, or of layers `layer`..`last` (0-based, inclusive) if `layer` is given.
 * @param {Structure} s @param {number} [layer] @param {number} [last] defaults to `layer`
 * @returns {{ rows: MaterialRow[], total: number, slots: number, shulkers: number }}
 */
export function materials(s, layer, last = layer) {
  const [sx, sy, sz] = s.size;
  const perPalette = s.palette.map(blockItem);
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (let x = 0; x < sx; x++) for (let y = layer ?? 0; y < (last == null ? sy : last + 1); y++) for (let z = 0; z < sz; z++) {
    const pi = s.blocks[x * sy * sz + y * sz + z];
    if (pi < 0) continue;
    const it = perPalette[pi];
    if (it) counts.set(it.item, (counts.get(it.item) ?? 0) + it.count);
  }
  const rows = [...counts].map(([item, count]) => {
    const size = stackSize(item);
    return { item, count, stacks: Math.ceil(count / size), text: stackText(count, size) };
  }).sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
  const total = rows.reduce((n, r) => n + r.count, 0);
  const slots = rows.reduce((n, r) => n + r.stacks, 0);
  return { rows, total, slots, shulkers: Math.ceil(slots / 27) };
}

/**
 * Plain-text list (materials/<name>.txt).
 * @param {string} name @param {Structure} s
 */
export function materialsText(name, s) {
  const m = materials(s);
  const w = Math.max(4, ...m.rows.map(r => itemLabel(r.item).length));
  const lines = [
    `Materials for "${name}" (${s.size.join(' x ')}, ${m.total} items, ${m.slots} slots = ${m.shulkers} shulker box${m.shulkers === 1 ? '' : 'es'})`,
    '',
    ...m.rows.map(r => `${itemLabel(r.item).padEnd(w)}  ${String(r.count).padStart(6)}  ${r.text}`),
    '',
  ];
  return lines.join('\n');
}

/**
 * One placed palette entry per item, used to pick the item's icon (shape and textures).
 * @param {Structure} s @returns {Map<string, PaletteEntry>}
 */
export function itemBlocks(s) {
  /** @type {Map<string, PaletteEntry>} */
  const out = new Map();
  const used = new Set(s.blocks);
  for (const [i, e] of s.palette.entries()) {
    if (!used.has(i)) continue;
    const it = blockItem(e);
    if (it && !out.has(it.item)) out.set(it.item, e);
  }
  return out;
}
