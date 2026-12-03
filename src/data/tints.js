// @ts-check
// Biome-tinted textures are greyscale in the files; the game colours them. Plains defaults.
// Used for shell colours (scripts/build-block-map.mjs) and the textured preview.
/** @type {[RegExp, number][]} */
export default [
  [/leaves_spruce/, 0x619961],
  [/leaves_birch/, 0x80a755],
  [/leaves_(oak|jungle|acacia|big_oak)|mangrove_leaves/, 0x77ab2f],
  [/grass_top|tallgrass|double_plant_grass|fern|vine|short_grass/, 0x91bd59],
  [/waterlily/, 0x208030],
  [/water_(still|flow)_grey/, 0x44aff5],
];
