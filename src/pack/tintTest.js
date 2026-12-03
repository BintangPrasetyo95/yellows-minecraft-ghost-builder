// @ts-check
// In-game test (spike S9) for colouring biome-tinted textures (leaves, grass top), which render grey
// on the ghost because entities get no biome colour. A stand named one of TINT_TEST_NAMES shows an
// oak leaves cube and a grass top cube beside it, coloured one way:
//   tint_none     as now (grey), for comparison
//   tint_overlay  render controller overlay_color (a blend over the texture, like the damage flash)
//   tint_horse    vanilla material horse_leather_armor + render controller color (multiply)
//   tint_leather  vanilla material armor_leather + render controller color (multiply)
// Remove once the user has picked one (see spike/RESULTS.md, S9).
import TINTS from '../data/tints.js';
import { isNameAny } from './names.js';
import { CORE_MATERIAL } from './armorStandEntity.js';

export const TINT_TEST_NAMES = ['tint_none', 'tint_overlay', 'tint_horse', 'tint_leather'];
const TEXTURES = ['textures/blocks/leaves_oak', 'textures/blocks/grass_top'];
/** Extra entity materials the test needs: key → vanilla material. */
export const TINT_TEST_MATERIALS = { ghost_tint_horse: 'horse_leather_armor', ghost_tint_leather: 'armor_leather' };

/** Plains colour of a biome-tinted texture as [r, g, b] in 0..1, or null. @param {string} texture */
export function tintOf(texture) {
  const hit = TINTS.find(([re]) => re.test(texture));
  if (!hit) return null;
  const c = hit[1];
  return [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map(v => Math.round(v * 1000) / 1000);
}

/**
 * Files, entity entries and controllers for the test.
 * @returns {{ files: Record<string, string>, textures: Record<string, string>, geometry: Record<string, string>,
 *   controllers: Record<string, string>[], renderControllers: Record<string, any> }}
 */
export function tintTest() {
  /** @type {Record<string, string>} */
  const files = {}, textures = {}, geometry = {};
  /** @type {Record<string, string>[]} */
  const controllers = [];
  /** @type {Record<string, any>} */
  const rc = {};
  TEXTURES.forEach((tex, i) => {
    const slug = tex.split('/').pop();
    const key = `ghost_tint_${slug}`, id = `geometry.ghost.tint_test.${slug}`;
    textures[key] = tex;
    geometry[key] = id;
    const full = { uv: [0, 0], uv_size: [16, 16] };
    // Full block cubes on the viewer's right of the stand (model +X), 2 and 3 blocks out.
    files[`models/entity/ghost/tint_test/${slug}.geo.json`] = JSON.stringify({
      format_version: '1.12.0',
      'minecraft:geometry': [{
        description: { identifier: id, texture_width: 16, texture_height: 16, visible_bounds_width: 10, visible_bounds_height: 3, visible_bounds_offset: [0, 1, 0] },
        bones: [{ name: 'cube', pivot: [0, 0, 0], cubes: [{ origin: [24 + i * 16, 0, -8], size: [16, 16, 16], uv: { north: full, south: full, east: full, west: full, up: full, down: full } }] }],
      }],
    });
    const [r, g, b] = (tintOf(tex) ?? [1, 1, 1]).map(String);
    /** @type {[string, string, Record<string, any>][]} */
    const variants = [
      ['tint_none', CORE_MATERIAL, {}],
      ['tint_overlay', CORE_MATERIAL, { overlay_color: { r, g, b, a: '0.5' } }],
      ['tint_horse', 'ghost_tint_horse', { color: { r, g, b, a: '1.0' } }],
      ['tint_leather', 'ghost_tint_leather', { color: { r, g, b, a: '1.0' } }],
    ];
    for (const [name, material, extra] of variants) {
      const ctrl = `controller.render.ghost.${name}.${slug}`;
      rc[ctrl] = { geometry: `Geometry.${key}`, materials: [{ '*': `Material.${material}` }], textures: [`Texture.${key}`], ...extra };
      controllers.push({ [ctrl]: isNameAny([name]) });
    }
  });
  files['render_controllers/ghost_tint_test.render_controllers.json'] = JSON.stringify({ format_version: '1.8.0', render_controllers: rc });
  return { files, textures, geometry, controllers, renderControllers: rc };
}
