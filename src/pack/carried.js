// @ts-check
// Biome-tinted block textures (leaves, grass, ferns, vines, lily pads) are greyscale in the files;
// the game colours placed blocks by biome, but an entity gets no biome colour, so ghost cores and
// chest icons were grey. Colouring them through materials failed in game (S9/S9b: overlay too
// weak, horse_leather_armor pink or grey). Vanilla ships pre-coloured "carried" versions of these
// textures (used for inventory icons), so the pack points at those instead: still vanilla paths,
// no Mojang image is copied. Double plants have no carried top/bottom halves and stay grey.

/** Tinted vanilla texture → its pre-coloured carried version. */
const CARRIED = /** @type {Record<string, string>} */ ({
  leaves_oak: 'leaves_oak_carried',
  leaves_spruce: 'leaves_spruce_carried',
  leaves_birch: 'leaves_birch_carried',
  leaves_jungle: 'leaves_jungle_carried',
  leaves_acacia: 'leaves_acacia_carried',
  leaves_big_oak: 'leaves_big_oak_carried',
  mangrove_leaves: 'mangrove_leaves_carried',
  grass_top: 'grass_carried',
  grass_side: 'grass_side_carried',
  tallgrass: 'tallgrass_carried',
  fern: 'fern_carried',
  vine: 'vine_carried',
  waterlily: 'carried_waterlily',
});

/** Texture path the pack should use for a block texture: the carried version if there is one. @param {string} path */
export function carriedTexture(path) {
  const m = path.match(/^textures\/blocks\/([a-z_]+)$/);
  const c = m && CARRIED[m[1]];
  return c ? `textures/blocks/${c}` : path;
}
