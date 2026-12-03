// @ts-check
// Render controllers: one per geometry. part_visibility shows layer n when the stand is named
// "<building>" (all layers) or "<building>:<n>" (that layer only).
import { whenNamed, POSE } from './names.js';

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
 * @param {{ r: string, g: string, b: string, a: string }} [p.color]  colour multiplied in (with a colour material)
 * @param {Record<string, string>} [p.aliases]  name → extra Molang condition (held items, see names.js)
 * @param {number[]} [p.poseFrom]  per layer n (index n-1): first armor stand pose that shows it under the
 *   plain building name. Poses 0 and 1 show every layer; poses 2–12 build the ghost up step by step.
 */
export function renderController({ building, geometryKey, textureKey, materialKey, bones, ignoreLighting, showBelow, layerCount, extraBones = {}, poseFrom, color, aliases = {} }) {
  return {
    geometry: `Geometry.${geometryKey}`,
    materials: [{ '*': `Material.${materialKey}` }],
    textures: [`Texture.${textureKey}`],
    ...(ignoreLighting ? { ignore_lighting: true } : {}),
    ...(color ? { color } : {}),
    part_visibility: [
      { '*': false },
      ...bones.filter(b => !(b in extraBones)).map(b => {
        const n = Number(b.slice('layer_'.length));
        const names = [`${building}:${n}`];
        if (showBelow && (layerCount === undefined || n < layerCount)) names.push(`${building}:${n + 1}`);
        const from = poseFrom?.[n - 1] ?? 2;
        if (from <= 2) return { [b]: whenNamed([building, ...names], aliases) };
        return { [b]: `${whenNamed(names, aliases)} || (${whenNamed([building], aliases)} && (${POSE} <= 1 || ${POSE} >= ${from}))` };
      }),
      ...Object.entries(extraBones).map(([b, cond]) => ({ [b]: cond })),
    ],
  };
}
