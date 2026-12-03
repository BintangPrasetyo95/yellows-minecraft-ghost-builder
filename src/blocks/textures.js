// @ts-check
// Block (name + states) → per-face vanilla texture paths and a shell colour.
import blockMap from '../data/block-map.js';
/** @typedef {import('../types.js').PaletteEntry} PaletteEntry */
/** @typedef {import('../types.js').BlockTextures} BlockTextures */
/** @typedef {import('../types.js').Faces} Faces */

/** Core texture for blocks we can't map (magenta, easy to spot). */
export const MISSING_TEXTURE = 'textures/blocks/concrete_magenta';
/** @type {[number, number, number]} */
export const MISSING_COLOUR = [255, 0, 255];

/** Structure ids that differ from the keys in vanilla blocks.json. */
const ALIASES = /** @type {Record<string, string>} */ ({
  grass_block: 'grass',
  oak_door: 'wooden_door',
  oak_trapdoor: 'trapdoor',
  dirt_path: 'grass_path',
  sea_lantern: 'seaLantern',
  oak_sign: 'standing_sign',
  oak_standing_sign: 'standing_sign',
  oak_wall_sign: 'wall_sign',
  sugar_cane: 'reeds',
  bricks: 'brick_block',
  moving_block: 'movingBlock',
  piston_arm_collision: 'pistonArmCollision',
  sticky_piston_arm_collision: 'stickyPistonArmCollision',
  trip_wire: 'tripWire',
  invisible_bedrock: 'invisibleBedrock',
});

const blocks = /** @type {Record<string, string | Record<string, string>>} */ (blockMap.blocks);
const colours = /** @type {Record<string, number[]>} */ (blockMap.colours);

/** "minecraft:oak_log" → "oak_log" */
export const shortName = (/** @type {string} */ name) => name.replace(/^minecraft:/, '');

/** @param {string} name short name @returns {string | Record<string, string> | undefined} */
function lookup(name) {
  if (blocks[name]) return blocks[name];
  const alias = ALIASES[name];
  if (alias && blocks[alias]) return blocks[alias];
  const camel = name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
  return blocks[camel];
}

/**
 * Per-face texture paths for a palette entry.
 * @param {PaletteEntry} entry
 * @returns {BlockTextures}
 */
export function blockTextures(entry) {
  const name = shortName(entry.name);
  const def = lookup(name);
  if (!def) {
    const f = MISSING_TEXTURE;
    return { faces: { up: f, down: f, north: f, south: f, east: f, west: f }, colour: MISSING_COLOUR, known: false };
  }
  /** @type {Faces} */
  let faces;
  if (typeof def === 'string') {
    faces = { up: def, down: def, north: def, south: def, east: def, west: def };
  } else {
    const any = def.side ?? def.up ?? def.down ?? Object.values(def)[0];
    const side = def.side ?? any;
    faces = {
      up: def.up ?? any, down: def.down ?? any,
      north: def.north ?? side, south: def.south ?? side, east: def.east ?? side, west: def.west ?? side,
    };
  }

  const s = entry.states;
  // Logs, pillars, basalt, etc.: rotate the top texture onto the axis ends.
  if (s.pillar_axis === 'x') {
    faces = { up: faces.north, down: faces.north, north: faces.north, south: faces.south, east: faces.up, west: faces.down };
  } else if (s.pillar_axis === 'z') {
    faces = { up: faces.east, down: faces.east, north: faces.up, south: faces.down, east: faces.east, west: faces.west };
  }
  // Doors: blocks.json gives lower (up/down) and upper (side) halves; use one per half.
  if (/door$/.test(name) && !/trapdoor$/.test(name) && typeof def === 'object') {
    const t = s.upper_block_bit ? def.side ?? faces.north : def.down ?? faces.down;
    faces = { up: t, down: t, north: t, south: t, east: t, west: t };
  }
  return { faces, colour: averageColour(faces), known: true };
}

/** Mean of the six face colours. @param {Faces} faces @returns {[number, number, number]} */
function averageColour(faces) {
  const sum = [0, 0, 0];
  const list = [faces.up, faces.down, faces.north, faces.south, faces.east, faces.west];
  let n = 0;
  for (const p of list) {
    const c = colours[p];
    if (!c) continue;
    sum[0] += c[0]; sum[1] += c[1]; sum[2] += c[2]; n++;
  }
  if (!n) return MISSING_COLOUR;
  return [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)];
}
