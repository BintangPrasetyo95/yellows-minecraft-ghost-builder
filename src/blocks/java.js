// @ts-check
// Java Edition block state ("minecraft:oak_stairs[facing=east,half=top]") → Bedrock palette entry.
// Only the names and states the rest of the pipeline reads are translated (textures, shapes,
// materials list); everything else is dropped. Blocks we can't translate keep their Java name and
// show up as unknown (magenta) like any other unknown block.
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */
/** @typedef {import('../types.js').NbtCompound} NbtCompound */

/** Java ids that have a different Bedrock id. */
const RENAME = /** @type {Record<string, string>} */ ({
  cave_air: 'air', void_air: 'air',
  snow: 'snow_layer', snow_block: 'snow',
  magma_block: 'magma',
  nether_bricks: 'nether_brick', red_nether_bricks: 'red_nether_brick',
  end_stone_bricks: 'end_bricks',
  terracotta: 'hardened_clay',
  note_block: 'noteblock',
  cobweb: 'web',
  spawner: 'mob_spawner',
  jack_o_lantern: 'lit_pumpkin',
  melon: 'melon_block',
  slime_block: 'slime',
  lily_pad: 'waterlily',
  dead_bush: 'deadbush',
  frogspawn: 'frog_spawn',
  rooted_dirt: 'dirt_with_roots',
  nether_portal: 'portal',
  piston_head: 'piston_arm_collision',
  moving_piston: 'moving_block',
  light: 'light_block',
  tripwire: 'trip_wire',
  beetroots: 'beetroot',
  attached_pumpkin_stem: 'pumpkin_stem', attached_melon_stem: 'melon_stem',
  water_cauldron: 'cauldron', lava_cauldron: 'cauldron', powder_snow_cauldron: 'cauldron',
  kelp_plant: 'kelp', tall_seagrass: 'seagrass',
  cave_vines_plant: 'cave_vines', twisting_vines_plant: 'twisting_vines', weeping_vines_plant: 'weeping_vines',
  big_dripleaf_stem: 'big_dripleaf',
  wall_torch: 'torch', soul_wall_torch: 'soul_torch', redstone_wall_torch: 'redstone_torch',
  repeater: 'unpowered_repeater', comparator: 'unpowered_comparator',
  oak_sign: 'standing_sign', oak_wall_sign: 'wall_sign',
  sugar_cane: 'reeds',
  bricks: 'brick_block',
  sea_lantern: 'seaLantern',
  dirt_path: 'grass_path',
  stone_slab: 'normal_stone_slab',
  grass: 'short_grass',
  powered_rail: 'golden_rail',
  stone_stairs: 'normal_stone_stairs', cobblestone_stairs: 'stone_stairs',
  waxed_copper_block: 'waxed_copper',
  small_dripleaf: 'small_dripleaf_block',
  oak_fence_gate: 'fence_gate', oak_button: 'wooden_button', oak_pressure_plate: 'wooden_pressure_plate',
  light_gray_glazed_terracotta: 'silver_glazed_terracotta',
  dark_oak_sign: 'darkoak_standing_sign', dark_oak_wall_sign: 'darkoak_wall_sign',
});

/** Blocks with a lit/unlit pair in Bedrock: Java "lit=true" → the lit_ id. */
const LIT = /^(furnace|smoker|blast_furnace|redstone_lamp|redstone_ore|deepslate_redstone_ore)$/;

/** Blocks whose Java "facing" maps to Bedrock minecraft:facing_direction (six ways) vs cardinal (four). */
const SIX_WAY = /^(dispenser|dropper|observer|barrel|command_block|repeating_command_block|chain_command_block|piston|sticky_piston|end_rod|lightning_rod|shulker_box|.*_shulker_box|amethyst_cluster|.*_amethyst_bud)$/;

/** Stairs: Java facing (side the tall part is on) → Bedrock weirdo_direction. */
const WEIRDO = /** @type {Record<string, number>} */ ({ east: 0, west: 1, south: 2, north: 3 });

/**
 * Split "minecraft:oak_log[axis=y]" into name and properties.
 * @param {string} state
 * @returns {{ name: string, props: Record<string, string> }}
 */
export function parseBlockState(state) {
  const m = state.match(/^([^[]+)(?:\[(.*)\])?$/);
  const name = (m?.[1] ?? state).trim();
  /** @type {Record<string, string>} */
  const props = {};
  for (const kv of (m?.[2] ?? '').split(',')) {
    const i = kv.indexOf('=');
    if (i > 0) props[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  }
  return { name, props };
}

/**
 * Translate one Java block state to a Bedrock palette entry.
 * @param {string} javaName  e.g. "minecraft:oak_stairs"
 * @param {Record<string, string>} [props]
 * @returns {PaletteEntry}
 */
export function javaToBedrock(javaName, props = {}) {
  let n = javaName.replace(/^minecraft:/, '');
  /** @type {NbtCompound} */
  const s = {};

  // Name changes that depend on properties first.
  if (props.lit === 'true' && LIT.test(n)) n = `lit_${n}`;
  if (n === 'redstone_torch' && props.lit === 'false') n = 'unlit_redstone_torch';
  if (/^potted_/.test(n)) n = 'flower_pot';
  if (/_bed$/.test(n)) n = 'bed';
  if (/_wall_banner$/.test(n)) n = 'wall_banner';
  else if (/_banner$/.test(n)) n = 'standing_banner';
  n = n.replace(/_wall_hanging_sign$/, '_hanging_sign');
  // Standing signs: Java "spruce_sign" → Bedrock "spruce_standing_sign" (oak and dark oak are in RENAME).
  if (/_sign$/.test(n) && !/(wall|hanging)_sign$/.test(n) && !RENAME[n]) n = n.replace(/_sign$/, '_standing_sign');
  const wallHead = n.match(/^(.*)_wall_(head|skull)$/);
  if (wallHead) n = `${wallHead[1]}_${wallHead[2]}`;
  n = RENAME[n] ?? n;
  if (/slab$/.test(n) && props.type === 'double') {
    // Bedrock: "oak_double_slab", but copper is "waxed_exposed_double_cut_copper_slab".
    n = /cut_copper_slab$/.test(n) ? n.replace(/cut_copper_slab$/, 'double_cut_copper_slab') : n.replace(/slab$/, 'double_slab');
  }

  // States.
  if (props.axis) s.pillar_axis = props.axis;
  if (/stairs$/.test(n)) {
    s.weirdo_direction = WEIRDO[props.facing] ?? 0;
    s.upside_down_bit = props.half === 'top' ? 1 : 0;
  } else if (/slab$/.test(n)) {
    s['minecraft:vertical_half'] = props.type === 'top' ? 'top' : 'bottom';
  } else if (/trapdoor$/.test(n)) {
    s.upside_down_bit = props.half === 'top' ? 1 : 0;
  } else if (props.facing) {
    if (SIX_WAY.test(n)) s['minecraft:facing_direction'] = props.facing;
    else s['minecraft:cardinal_direction'] = props.facing;
  }
  if (props.half === 'upper') s.upper_block_bit = 1;
  else if (props.half === 'lower') s.upper_block_bit = 0;
  if (n === 'bed') s.head_piece_bit = props.part === 'head' ? 1 : 0;
  if (n === 'snow_layer' && props.layers) s.height = Number(props.layers) - 1;
  if (/candle$/.test(n) && props.candles) s.candles = Number(props.candles) - 1;
  if (n === 'sea_pickle' && props.pickles) s.cluster_count = Number(props.pickles) - 1;

  return { name: `minecraft:${n}`, states: s };
}
