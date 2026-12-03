// @ts-check
// GhostModel parts → Bedrock geometry JSON (format 1.12.0). One bone per layer: layer_<n>, bottom = 1.
/** @typedef {import('../types.js').GhostModel} GhostModel */
/** @typedef {import('../types.js').CoreCube} CoreCube */
/** @typedef {import('../types.js').ShellCube} ShellCube */

const FULL_UV = Object.freeze({ uv: [0, 0], uv_size: [16, 16] });

/**
 * visible_bounds (in blocks) that cover the whole model, so it doesn't vanish when the stand is off-screen.
 * @param {GhostModel['bounds']} b
 */
export function visibleBounds(b) {
  const r = Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]), Math.abs(b.min[2]), Math.abs(b.max[2])) / 16;
  const width = Math.ceil(2 * r) + 2;
  const height = Math.ceil(Math.max(b.max[1], 16) / 16) + 2;
  return { visible_bounds_width: width, visible_bounds_height: height, visible_bounds_offset: [0, height / 2 - 1, 0] };
}

/**
 * @param {string} identifier e.g. "geometry.ghost.house.planks_oak"
 * @param {{ name: string, cubes: object[] }[]} bones
 * @param {{ width: number, height: number }} tex
 * @param {GhostModel['bounds']} bounds
 */
function geometry(identifier, bones, tex, bounds) {
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [{
      description: { identifier, texture_width: tex.width, texture_height: tex.height, ...visibleBounds(bounds) },
      bones: bones.map(b => ({ name: b.name, pivot: [0, 0, 0], cubes: b.cubes })),
    }],
  };
}

/** @template T @param {T[][]} layers @param {(c: T) => object} cube */
function layerBones(layers, cube) {
  const bones = [];
  for (let i = 0; i < layers.length; i++) if (layers[i].length) bones.push({ name: `layer_${i + 1}`, cubes: layers[i].map(cube) });
  return bones;
}

/**
 * Core geometry for one texture.
 * @param {string} identifier @param {CoreCube[][]} layers @param {GhostModel['bounds']} bounds
 */
export function coreGeometry(identifier, layers, bounds) {
  const bones = layerBones(layers, c => ({
    origin: c.origin,
    size: c.size,
    uv: Object.fromEntries(c.faces.map(f => [f, FULL_UV])),
  }));
  return geometry(identifier, bones, { width: 16, height: 16 }, bounds);
}

/**
 * Shell geometry for a whole building, UVs pointing at atlas cells.
 * @param {string} identifier @param {ShellCube[][]} layers @param {GhostModel['bounds']} bounds
 * @param {{ width: number, height: number, uv: (i: number) => [number, number] }} atlas
 */
export function shellGeometry(identifier, layers, bounds, atlas) {
  const bones = layerBones(layers, c => {
    const face = { uv: atlas.uv(c.colour), uv_size: [16, 16] };
    return { origin: c.origin, size: c.size, uv: { north: face, south: face, east: face, west: face, up: face, down: face } };
  });
  return geometry(identifier, bones, atlas, bounds);
}

/** Bone names present in a geometry JSON (for part_visibility). @param {any} geo @returns {string[]} */
export function boneNames(geo) {
  return geo['minecraft:geometry'][0].bones.map((/** @type {{ name: string }} */ b) => b.name);
}
