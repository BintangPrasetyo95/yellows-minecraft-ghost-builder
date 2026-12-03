// @ts-check
// Biome-tinted textures (leaves, grass top, vines, ferns, lily pads) are greyscale; the game colours
// placed blocks by biome, but entities get no biome colour, so the ghost's cores were grey.
// S9 (spike/RESULTS.md): the vanilla horse_leather_armor material with a render controller `color`
// looked best but came out pink (it is a 3-layer material); S9b tests how to fill its layers.
import TINTS from '../data/tints.js';

/** Entity material key for tinted cores, and the vanilla material behind it. */
export const TINT_MATERIAL = 'ghost_tint';
export const TINT_VANILLA_MATERIAL = 'horse_leather_armor';

/** Plains colour of a biome-tinted texture as [r, g, b] in 0..1, or null. @param {string} texture */
export function tintOf(texture) {
  const hit = TINTS.find(([re]) => re.test(texture));
  if (!hit) return null;
  const c = hit[1];
  return [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map(v => Math.round(v * 1000) / 1000);
}

/** Render controller `color` for a tinted texture, or null. @param {string} texture */
export function tintColor(texture) {
  const t = tintOf(texture);
  if (!t) return null;
  const [r, g, b] = t.map(String);
  return { r, g, b, a: '1.0' };
}
