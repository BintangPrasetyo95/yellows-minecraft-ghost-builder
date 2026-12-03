// @ts-check
// In-game test S9b for colouring biome-tinted textures (leaves, grass top), which render grey on
// the ghost. S9 found horse_leather_armor looks best but came out pink: it is a 3-layer material
// (vanilla horses pass coat, markings, armour; `color` tints the 3rd layer) and only one texture
// was given, so the missing layers showed the game's pink placeholder. Each name below shows an oak
// leaves cube and a grass top cube beside the stand, with the 3 layers filled one way:
//   tint_none  as now (grey), for comparison
//   tint_a     [texture, blank, texture]  (tinted copy over an untinted one)
//   tint_b     [blank, blank, texture]    (only the tinted layer)
//   tint_c     [texture, texture, texture]
// "blank" is our own fully transparent 16×16 PNG. Remove once the user has picked one.
import { encodePng } from './png.js';
import { isNameAny } from './names.js';
import { CORE_MATERIAL } from './armorStandEntity.js';
import { tintColor, TINT_MATERIAL } from './tint.js';

export const TINT_TEST_NAMES = ['tint_none', 'tint_a', 'tint_b', 'tint_c'];
export const BLANK_TEXTURE = 'textures/ghost/blank';
const TEXTURES = ['textures/blocks/leaves_oak', 'textures/blocks/grass_top'];

/**
 * Files, entity entries and controllers for the test.
 * @returns {{ files: Record<string, string | Uint8Array>, textures: Record<string, string>, geometry: Record<string, string>,
 *   controllers: Record<string, string>[] }}
 */
export function tintTest() {
  /** @type {Record<string, string | Uint8Array>} */
  const files = {};
  /** @type {Record<string, string>} */
  const textures = { ghost_blank: BLANK_TEXTURE }, geometry = {};
  files[`${BLANK_TEXTURE}.png`] = encodePng(16, 16, () => [0, 0, 0, 0]);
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
    const T = `Texture.${key}`, B = 'Texture.ghost_blank';
    const color = tintColor(tex);
    /** @type {[string, Record<string, any>][]} */
    const variants = [
      ['tint_none', { materials: [{ '*': `Material.${CORE_MATERIAL}` }], textures: [T] }],
      ['tint_a', { materials: [{ '*': `Material.${TINT_MATERIAL}` }], textures: [T, B, T], color }],
      ['tint_b', { materials: [{ '*': `Material.${TINT_MATERIAL}` }], textures: [B, B, T], color }],
      ['tint_c', { materials: [{ '*': `Material.${TINT_MATERIAL}` }], textures: [T, T, T], color }],
    ];
    for (const [name, spec] of variants) {
      const ctrl = `controller.render.ghost.${name}.${slug}`;
      rc[ctrl] = { geometry: `Geometry.${key}`, ...spec };
      controllers.push({ [ctrl]: isNameAny([name]) });
    }
  });
  files['render_controllers/ghost_tint_test.render_controllers.json'] = JSON.stringify({ format_version: '1.8.0', render_controllers: rc });
  return { files, textures, geometry, controllers };
}
