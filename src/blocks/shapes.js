// @ts-check
// Block → list of boxes in block-local units (0..16), in STRUCTURE space (x east, y up, z south).
// Kept simple on purpose: a ghost only needs to show roughly what goes where.
import { shortName } from './textures.js';
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */
/** @typedef {import('../types.js').Box} Box */

/** @param {number} x0 @param {number} y0 @param {number} z0 @param {number} x1 @param {number} y1 @param {number} z1 @returns {Box} */
const box = (x0, y0, z0, x1, y1, z1) => ({ from: [x0, y0, z0], to: [x1, y1, z1] });

export const FULL = Object.freeze([box(0, 0, 0, 16, 16, 16)]);

/** Blocks that get no ghost at all. */
const SKIP = /^(air|structure_void|water|flowing_water|lava|flowing_lava|barrier|light_block(_\d+)?|bubble_column|moving_block|movingBlock)$/;

/** @param {PaletteEntry} entry */
export function isSkipped(entry) {
  return SKIP.test(shortName(entry.name));
}

/** @param {PaletteEntry} e */
const isTop = e => e.states['minecraft:vertical_half'] === 'top' || e.states.top_slot_bit === 1;

/**
 * [test, boxes] in priority order. First match wins.
 * @type {[RegExp, (e: PaletteEntry) => readonly Box[]][]}
 */
const RULES = [
  [/double_slab$|(^|_)double_(cut_copper_slab|stone_slab\d*|wooden_slab)$/, () => FULL],
  [/slab\d*$/, e => (isTop(e) ? [box(0, 8, 0, 16, 16, 16)] : [box(0, 0, 0, 16, 8, 16)])],
  [/stairs$/, e => {
    const up = e.states.upside_down_bit === 1;
    const half = up ? box(0, 8, 0, 16, 16, 16) : box(0, 0, 0, 16, 8, 16);
    const y0 = up ? 0 : 8, y1 = up ? 8 : 16;
    // weirdo_direction: 0 east, 1 west, 2 south, 3 north (side the step rises towards)
    const d = Number(e.states.weirdo_direction ?? 0);
    const step = [
      box(8, y0, 0, 16, y1, 16),
      box(0, y0, 0, 8, y1, 16),
      box(0, y0, 8, 16, y1, 16),
      box(0, y0, 0, 16, y1, 8),
    ][d] ?? box(8, y0, 0, 16, y1, 16);
    return [half, step];
  }],
  [/carpet$/, () => [box(0, 0, 0, 16, 1, 16)]],
  [/^snow_layer$/, e => [box(0, 0, 0, 16, Math.min(16, (Number(e.states.height ?? 0) + 1) * 2), 16)]],
  [/pressure_plate$/, () => [box(1, 0, 1, 15, 1, 15)]],
  [/rail$/, () => [box(0, 0, 0, 16, 1, 16)]],
  [/trapdoor$/, e => (e.states.upside_down_bit === 1 ? [box(0, 13, 0, 16, 16, 16)] : [box(0, 0, 0, 16, 3, 16)])],
  [/(^|_)bed$/, () => [box(0, 0, 0, 16, 9, 16)]],
  [/glass_pane$|^iron_bars$/, () => [box(7, 0, 7, 9, 16, 9)]],
  [/fence_gate$/, () => [box(0, 0, 7, 16, 16, 9)]],
  [/fence$/, () => [box(6, 0, 6, 10, 16, 10)]],
  [/_wall$/, e => (/sign|banner|torch|head|skull|fan|hanging/.test(shortName(e.name)) ? FULL : [box(4, 0, 4, 12, 16, 12)])],
  [/^flower_pot$/, () => [box(5, 0, 5, 11, 6, 11)]],
  [/torch$|lantern$|candle$|^end_rod$|^lightning_rod$|chain$/, () => [box(6, 0, 6, 10, 10, 10)]],
  [/^(chest|trapped_chest|ender_chest)$/, () => [box(1, 0, 1, 15, 14, 15)]],
  [/^(enchanting_table|stonecutter_block|stonecutter)$/, () => [box(0, 0, 0, 16, 12, 16)]],
  [/^(cake|campfire|soul_campfire|daylight_detector|daylight_detector_inverted)$/, () => [box(1, 0, 1, 15, 8, 15)]],
  [
    /flower|sapling|tallgrass|short_grass|tall_grass|fern$|dandelion|poppy|tulip|orchid|allium|azure_bluet|oxeye|cornflower|lily_of_the_valley|wither_rose|mushroom$|dead_?bush|sweet_berry|seagrass|kelp|^vine$|reeds|sugar_cane|^wheat$|carrots|potatoes|beetroot|^bamboo$|propagule|roots$|sprouts|pink_petals|wildflowers|leaf_litter|^bush$|dry_grass|pitcher_plant|pitcher_crop|^cobweb$|^web$/,
    () => [box(3, 0, 3, 13, 13, 13)],
  ],
];

/**
 * Boxes for a palette entry (structure space, 0..16).
 * @param {PaletteEntry} entry
 * @returns {readonly Box[]}
 */
export function blockShape(entry) {
  const name = shortName(entry.name);
  if (/leaves/.test(name)) return FULL;
  for (const [re, fn] of RULES) if (re.test(name)) return fn(entry);
  return FULL;
}
