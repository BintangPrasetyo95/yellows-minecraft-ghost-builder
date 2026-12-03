// @ts-check
/** @typedef {import('../types.js').PackInfo} PackInfo */

/**
 * @param {PackInfo} pack @param {string[]} buildingNames
 * @param {string | null} [itemBuilding] building shown by holding an egg / feather
 */
export function manifest(pack, buildingNames, itemBuilding = null) {
  return {
    format_version: 2,
    header: {
      name: pack.name,
      description: [
        'Ghost previews of your builds on an armor stand. Made by bintangprasetyo95.',
        itemBuilding ? `Give the stand an egg to show "${itemBuilding}", a feather for its materials.` : '',
        `Builds: ${buildingNames.join(', ')} (rename the stand to show one).`,
      ].filter(Boolean).join(' '),
      uuid: pack.headerUuid,
      version: pack.version,
      min_engine_version: [1, 20, 0],
    },
    modules: [{ type: 'resources', uuid: pack.moduleUuid, version: pack.version }],
  };
}
