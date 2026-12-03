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

/**
 * Axis-aligned box in block-local units (0..16), structure space.
 * @typedef {{ from: [number, number, number], to: [number, number, number] }} Box
 */

/** @typedef {'up' | 'down' | 'north' | 'south' | 'east' | 'west'} FaceName */

/** @typedef {'centre' | 'front' | 'corner'} Anchor */

/**
 * A core cube in model units (16 = 1 block, model space: +X stand's left, +Y up, +Z stand's back).
 * Only the listed faces are drawn (a block's faces can use different textures).
 * @typedef {{ origin: [number, number, number], size: [number, number, number], faces: FaceName[] }} CoreCube
 */

/**
 * A shell cube in model units; colour = index into GhostModel.colours.
 * @typedef {{ origin: [number, number, number], size: [number, number, number], colour: number }} ShellCube
 */

/**
 * Neutral ghost model used by the pack writer and the preview.
 * Layers are 0-based here (layer i ↔ bone `layer_<i+1>`).
 * @typedef {object} GhostModel
 * @property {[number, number, number]} size            structure size in blocks
 * @property {number} layerCount                         = size[1]
 * @property {{ texture: string, layers: CoreCube[][] }[]} cores   one entry per texture, sorted by texture
 * @property {ShellCube[][]} shells                      per layer
 * @property {[number, number, number][]} colours        shell colour table
 * @property {{ min: [number, number, number], max: [number, number, number] }} bounds  model units
 * @property {number} blockCount                         blocks that got a ghost
 * @property {number} cubeCount                          total cubes (cores + shells)
 * @property {string[]} unknown                          block ids with no texture mapping
 * @property {Record<string, number>} skipped            block id → count of blocks left out (air excluded)
 */

/**
 * @typedef {object} BuildOptions
 * @property {Anchor} [anchor]       default 'centre'
 * @property {number} [coreScale]    core size as a fraction of the shape box (default 6/16)
 * @property {number} [shellInset]   units removed on each side of the shell (default 1)
 */

/**
 * @typedef {object} Building
 * @property {string} name          lowercase a-z0-9_, unique in the project; the armor stand name
 * @property {Anchor} anchor
 * @property {Structure} structure
 */

/**
 * @typedef {object} PackInfo
 * @property {string} name
 * @property {string} headerUuid
 * @property {string} moduleUuid
 * @property {[number, number, number]} version    version of the last export
 */

/**
 * @typedef {object} ProjectSettings
 * @property {number} [shellInset]   units removed on each side of a shell (default 1 → 14/16 shells)
 */

/**
 * @typedef {object} Project
 * @property {PackInfo} pack
 * @property {Building[]} buildings
 * @property {ProjectSettings} [settings]
 */

/** Files of a pack: path → text (JSON etc.) or bytes (PNG). @typedef {Record<string, string | Uint8Array>} PackFiles */

export {};
