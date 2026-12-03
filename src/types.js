// @ts-check
// Shared JSDoc typedefs. Import with: /** @typedef {import('./types.js').Structure} Structure */

/**
 * A parsed NBT value. Compounds are plain objects, lists are arrays
 * (a list of Int tags is returned as an Int32Array), Long is a bigint.
 * @typedef {number | bigint | string | Int8Array | Int32Array | BigInt64Array | NbtValue[] | NbtCompound} NbtValue
 */

/** @typedef {{ [key: string]: NbtValue }} NbtCompound */

/**
 * @typedef {object} PaletteEntry
 * @property {string} name     Block id, e.g. "minecraft:oak_planks"
 * @property {NbtCompound} states
 * @property {number} [version]
 */

/**
 * Parsed .mcstructure.
 * Flat index of (x, y, z): x * sizeY * sizeZ + y * sizeZ + z (Z changes fastest).
 * @typedef {object} Structure
 * @property {[number, number, number]} size            [x, y, z]
 * @property {[number, number, number]} origin          structure_world_origin
 * @property {PaletteEntry[]} palette
 * @property {Int32Array} blocks                        palette index per position, -1 = structure void
 * @property {Int32Array | null} waterlogged            second layer (palette index or -1), null if absent
 */

/**
 * Vanilla texture path per face, e.g. "textures/blocks/planks_oak".
 * @typedef {{ up: string, down: string, north: string, south: string, east: string, west: string }} Faces
 */

/**
 * @typedef {object} BlockTextures
 * @property {Faces} faces
 * @property {[number, number, number]} colour   shell colour (average of the face textures)
 * @property {boolean} known                     false → block not in the map (magenta, warn in UI)
 */

export {};
