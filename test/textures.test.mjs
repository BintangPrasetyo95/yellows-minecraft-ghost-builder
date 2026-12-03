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
