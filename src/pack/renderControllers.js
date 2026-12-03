// @ts-check
// Render controllers: one per geometry. part_visibility shows layer n when the stand is named
// "<building>" (all layers) or "<building>:<n>" (that layer only).
import { isNameAny } from './names.js';

/**
 * @param {object} p
 * @param {string} p.building
 * @param {string} p.geometryKey   key in the entity's description.geometry
 * @param {string} p.textureKey    key in the entity's description.textures
 * @param {string} p.materialKey   key in the entity's description.materials
 * @param {string[]} p.bones       bone names in the geometry (layer_<n>)
 * @param {boolean} [p.ignoreLighting]
 */
export function renderController({ building, geometryKey, textureKey, materialKey, bones, ignoreLighting }) {
  return {
    geometry: `Geometry.${geometryKey}`,
    materials: [{ '*': `Material.${materialKey}` }],
    textures: [`Texture.${textureKey}`],
    ...(ignoreLighting ? { ignore_lighting: true } : {}),
    part_visibility: [
      { '*': false },
      ...bones.map(b => ({ [b]: isNameAny([building, `${building}:${b.slice('layer_'.length)}`]) })),
    ],
  };
}
