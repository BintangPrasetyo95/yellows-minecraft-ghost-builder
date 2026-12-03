// @ts-check
// Project file stored inside every pack (ghost_builder/project.json), so the page can re-open a
// pack and update it. Stores the parsed structures, not the original .mcstructure files.
import { nameProblem } from './names.js';
/** @typedef {import('../types.js').Project} Project */
/** @typedef {import('../types.js').Building} Building */
/** @typedef {import('../types.js').Structure} Structure */
/** @typedef {import('../types.js').NbtValue} NbtValue */

export const PROJECT_PATH = 'ghost_builder/project.json';
export const SCHEMA = 1;
const ANCHORS = ['centre', 'front', 'corner'];
/** Allowed shell insets (units per side): 15/16, 14/16 (default), 12/16 shells. */
export const SHELL_INSETS = [0.5, 1, 2];

export class ProjectError extends Error {
  /** @param {string} message */
  constructor(message) { super(message); this.name = 'ProjectError'; }
}

/** Default name of a new pack. */
export const DEFAULT_PACK_NAME = "Yellow's Minecraft Ghost Builder";

/** New empty project with fresh UUIDs. @param {string} [name] @returns {Project} */
export function newProject(name = DEFAULT_PACK_NAME) {
  return { pack: { name, headerUuid: crypto.randomUUID(), moduleUuid: crypto.randomUUID(), version: [1, 0, 0] }, buildings: [] };
}

// ---------- base64 for Int32Array (little-endian) ----------
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** @param {Int32Array} arr */
function int32ToBase64(arr) {
  const bytes = new Uint8Array(arr.length * 4);
  const v = new DataView(bytes.buffer);
  arr.forEach((n, i) => v.setInt32(i * 4, n, true));
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return s;
}
/** @param {string} s */
function base64ToInt32(s) {
  const clean = s.replace(/=+$/, '');
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c = [0, 1, 2, 3].map(k => (i + k < clean.length ? B64.indexOf(clean[i + k]) : 0));
    if (c.some(x => x < 0)) throw new ProjectError('Project file is damaged (bad block data)');
    const n = (c[0] << 18) | (c[1] << 12) | (c[2] << 6) | c[3];
    if (p < bytes.length) bytes[p++] = (n >> 16) & 255;
    if (p < bytes.length) bytes[p++] = (n >> 8) & 255;
    if (p < bytes.length) bytes[p++] = n & 255;
  }
  if (bytes.length % 4) throw new ProjectError('Project file is damaged (bad block data length)');
  const out = new Int32Array(bytes.length / 4);
  const v = new DataView(bytes.buffer);
  for (let i = 0; i < out.length; i++) out[i] = v.getInt32(i * 4, true);
  return out;
}

/** Make NBT state values JSON-safe (bigint → number, typed arrays → arrays). @param {NbtValue} v @returns {any} */
function jsonSafe(v) {
  if (typeof v === 'bigint') return Number(v);
  if (ArrayBuffer.isView(v)) return Array.from(/** @type {any} */ (v), x => (typeof x === 'bigint' ? Number(x) : x));
  if (Array.isArray(v)) return v.map(jsonSafe);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonSafe(x)]));
  return v;
}

/** @param {Project} project @returns {string} */
export function serializeProject(project) {
  return JSON.stringify({
    schema: SCHEMA,
    app: 'ghost-builder',
    pack: project.pack,
    settings: project.settings ?? {},
    buildings: project.buildings.map(b => ({
      name: b.name,
      anchor: b.anchor,
      size: b.structure.size,
      origin: b.structure.origin,
      palette: b.structure.palette.map(p => ({ name: p.name, states: jsonSafe(p.states) })),
      blocks: int32ToBase64(b.structure.blocks),
    })),
  });
}

/** @param {string} text @returns {Project} */
export function parseProject(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new ProjectError('Project file is not valid JSON'); }
  if (!d || d.app !== 'ghost-builder') throw new ProjectError('Not a Ghost Builder project');
  if (d.schema !== SCHEMA) throw new ProjectError(`This pack was made with a different version of Ghost Builder (project schema ${d.schema}); it can't be updated here.`);
  const p = d.pack;
  if (!p || typeof p.name !== 'string' || typeof p.headerUuid !== 'string' || typeof p.moduleUuid !== 'string' || !Array.isArray(p.version) || p.version.length !== 3) {
    throw new ProjectError('Project file is damaged (pack info)');
  }
  if (!Array.isArray(d.buildings)) throw new ProjectError('Project file is damaged (buildings)');
  /** @type {Building[]} */
  const buildings = [];
  for (const b of d.buildings) {
    const problem = nameProblem(b?.name, buildings.map(x => x.name));
    if (problem) throw new ProjectError(`Project file is damaged (building name: ${problem})`);
    if (!Array.isArray(b.size) || b.size.length !== 3 || !Array.isArray(b.palette)) throw new ProjectError(`Project file is damaged (building "${b.name}")`);
    const blocks = base64ToInt32(b.blocks ?? '');
    if (blocks.length !== b.size[0] * b.size[1] * b.size[2]) throw new ProjectError(`Project file is damaged (building "${b.name}" block count)`);
    buildings.push({
      name: b.name,
      anchor: ANCHORS.includes(b.anchor) ? b.anchor : 'centre',
      structure: {
        size: /** @type {[number, number, number]} */ (b.size),
        origin: Array.isArray(b.origin) && b.origin.length === 3 ? b.origin : [0, 0, 0],
        palette: b.palette.map((/** @type {any} */ e) => ({ name: String(e.name), states: e.states ?? {} })),
        blocks,
        waterlogged: null,
      },
    });
  }
  const inset = d.settings?.shellInset;
  return {
    pack: { name: p.name, headerUuid: p.headerUuid, moduleUuid: p.moduleUuid, version: [p.version[0], p.version[1], p.version[2]] },
    buildings,
    settings: SHELL_INSETS.includes(inset) ? { shellInset: inset } : {},
  };
}
