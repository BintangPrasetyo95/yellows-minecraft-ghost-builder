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
 * @param {number} [p.layerCount]  caps showBelow at the top layer
 * @param {boolean} [p.showBelow]  also show layer n-1 when the stand is named "<building>:<n>"
 *   (used for shells, so the layer below shows faintly, without its cores)
 * @param {Record<string, string>} [p.extraBones]  other bones → Molang condition (e.g. the list icons)
 */
export function renderController({ building, geometryKey, textureKey, materialKey, bones, ignoreLighting, showBelow, layerCount, extraBones = {} }) {
  return {
    geometry: `Geometry.${geometryKey}`,
    materials: [{ '*': `Material.${materialKey}` }],
    textures: [`Texture.${textureKey}`],
    ...(ignoreLighting ? { ignore_lighting: true } : {}),
    part_visibility: [
      { '*': false },
      ...bones.filter(b => !(b in extraBones)).map(b => {
        const n = Number(b.slice('layer_'.length));
        const names = [building, `${building}:${n}`];
        if (showBelow && (layerCount === undefined || n < layerCount)) names.push(`${building}:${n + 1}`);
        return { [b]: isNameAny(names) };
      }),
      ...Object.entries(extraBones).map(([b, cond]) => ({ [b]: cond })),
    ],
  };
}
