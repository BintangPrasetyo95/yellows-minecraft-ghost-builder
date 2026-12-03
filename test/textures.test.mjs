import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blockTextures, MISSING_TEXTURE, shortName } from '../src/blocks/textures.js';
import { parseStructure } from '../src/structure/parse.js';
import blockMap from '../src/data/block-map.js';

const b = (name, states = {}) => blockTextures({ name: `minecraft:${name}`, states });

test('simple block: same texture on all faces', () => {
  const t = b('oak_planks');
  assert.equal(t.known, true);
  assert.deepEqual(new Set(Object.values(t.faces)), new Set(['textures/blocks/planks_oak']));
  assert.deepEqual(t.colour, blockMap.colours['textures/blocks/planks_oak']);
});

test('log: top on the axis ends, bark on the sides', () => {
  const top = 'textures/blocks/log_oak_top', bark = 'textures/blocks/log_oak';
  const y = b('oak_log', { pillar_axis: 'y' }).faces;
  assert.equal(y.up, top); assert.equal(y.down, top); assert.equal(y.north, bark); assert.equal(y.east, bark);
  const x = b('oak_log', { pillar_axis: 'x' }).faces;
  assert.equal(x.east, top); assert.equal(x.west, top); assert.equal(x.up, bark); assert.equal(x.north, bark);
  const z = b('oak_log', { pillar_axis: 'z' }).faces;
  assert.equal(z.north, top); assert.equal(z.south, top); assert.equal(z.up, bark); assert.equal(z.east, bark);
});

test('per-face blocks (furnace) and side expansion (grass)', () => {
  const f = b('furnace').faces;
  assert.equal(f.south, 'textures/blocks/furnace_front_off');
  assert.equal(f.up, 'textures/blocks/furnace_top');
  const g = b('grass_block').faces; // alias → grass
  assert.equal(g.up, 'textures/blocks/grass_top');
  assert.equal(g.down, 'textures/blocks/dirt');
  assert.equal(g.west, 'textures/blocks/grass_side');
});

test('aliases and camelCase ids', () => {
  for (const n of ['oak_door', 'oak_trapdoor', 'dirt_path', 'sea_lantern', 'sugar_cane', 'bricks', 'oak_sign']) {
    assert.equal(b(n).known, true, n);
  }
});

test('doors use one texture per half', () => {
  assert.equal(b('oak_door', { upper_block_bit: 0 }).faces.north, 'textures/blocks/door_wood_lower');
  assert.equal(b('oak_door', { upper_block_bit: 1 }).faces.north, 'textures/blocks/door_wood_upper');
});

test('unknown block → magenta, not known', () => {
  const t = b('definitely_not_a_block');
  assert.equal(t.known, false);
  assert.equal(t.faces.up, MISSING_TEXTURE);
  assert.deepEqual(t.colour, [255, 0, 255]);
});

test('biome-tinted textures get a green shell colour', () => {
  const [r, g, bl] = b('oak_leaves').colour;
  assert.ok(g > r && g > bl, `leaves should be green, got ${[r, g, bl]}`);
});

test('every block in the user fixture is known', () => {
  const s = parseStructure(fs.readFileSync(new URL('./fixtures/0_0_0_Treee-bloxelizer.mcstructure', import.meta.url)));
  const unknown = s.palette.filter(p => shortName(p.name) !== 'air' && !blockTextures(p).known).map(p => p.name);
  assert.deepEqual([...new Set(unknown)], []);
});

test('every texture path in the map has a colour', () => {
  for (const v of Object.values(blockMap.blocks)) {
    for (const p of typeof v === 'string' ? [v] : Object.values(v)) assert.ok(blockMap.colours[p], p);
  }
});

test('facing blocks: front texture goes to the side they face', () => {
  const T = p => `textures/blocks/${p}`;
  const f1 = b('furnace', { 'minecraft:cardinal_direction': 'east' }).faces;
  assert.equal(f1.east, T('furnace_front_off'));
  assert.equal(f1.south, T('furnace_side'));
  assert.equal(f1.up, T('furnace_top'));
  const f2 = b('furnace', { facing_direction: 4 }).faces; // legacy int: west
  assert.equal(f2.west, T('furnace_front_off'));
  const lit = b('lit_furnace', { 'minecraft:cardinal_direction': 'north' }).faces;
  assert.equal(lit.north, T('furnace_front_on'));
  assert.equal(lit.east, T('furnace_side'));
  const pk = b('carved_pumpkin', { direction: 2 }).faces; // legacy: 2 = north
  assert.equal(pk.north, T('pumpkin_face_off'));
  assert.equal(pk.south, T('pumpkin_side'));
  const disp = b('dispenser', { facing_direction: 1 }).faces; // up
  assert.equal(disp.up, T('dispenser_front_vertical'));
  assert.equal(disp.down, T('furnace_top'));
  assert.equal(disp.north, T('furnace_side'));
  const obs = b('observer', { 'minecraft:facing_direction': 'west' }).faces;
  assert.equal(obs.west, T('observer_front'));
  assert.equal(obs.east, T('observer_back'));
  const barrel = b('barrel', { facing_direction: 1, open_bit: 0 }).faces;
  assert.equal(barrel.up, T('barrel_top'));
  assert.equal(barrel.down, T('barrel_bottom'));
  assert.equal(barrel.north, T('barrel_side'));
  // furnaces can't face up: ignored
  assert.equal(b('furnace', { facing_direction: 1 }).faces.south, T('furnace_front_off'));
});

test('plain pumpkin has no face', () => {
  const f = b('pumpkin').faces;
  assert.ok(Object.values(f).every(p => !p.includes('face')), JSON.stringify(f));
});
