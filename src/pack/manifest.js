// @ts-check
/** @typedef {import('../types.js').PackInfo} PackInfo */

/** @param {PackInfo} pack @param {string[]} buildingNames */
export function manifest(pack, buildingNames) {
  return {
    format_version: 2,
    header: {
      name: pack.name,
      description: `Ghost builds: ${buildingNames.join(', ')}. Rename an armor stand to show one. Made with Ghost Builder.`,
      uuid: pack.headerUuid,
      version: pack.version,
      min_engine_version: [1, 20, 0],
    },
    modules: [{ type: 'resources', uuid: pack.moduleUuid, version: pack.version }],
  };
}
