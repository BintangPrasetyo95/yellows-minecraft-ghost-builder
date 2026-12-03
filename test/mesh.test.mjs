import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildGhost, anchorBlock, toModel } from '../src/mesh/build.js';
import { blockShape } from '../src/blocks/shapes.js';
import { parseStructure } from '../src/structure/parse.js';

/** Build a Structure object directly (no NBT needed). */
function struct(size, palette, at) {
  const [sx, sy, sz] = size;
  const blocks = new Int32Array(sx * sy * sz);
  for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) blocks[x * sy * sz + y * sz + z] = at(x, y, z);
  return { size, origin: [0, 0, 0], palette: palette.map(p => (typeof p === 'string' ? { name: `minecraft:${p}`, states: {} } : p)), blocks, waterlogged: null };
}

test('one block: shell 14/16 and core 6/16 centred on the stand', () => {
  const g = buildGhost(struct([1, 1, 1], ['oak_planks'], () => 0));
  assert.equal(g.blockCount, 1);
  assert.equal(g.cubeCount, 2);
  assert.deepEqual(g.shells[0], [{ origin: [-7, 1, -7], size: [14, 14, 14], colour: 0 }]);
  assert.equal(g.cores.length, 1);
  assert.equal(g.cores[0].texture, 'textures/blocks/planks_oak');
  assert.deepEqual(g.cores[0].layers[0], [{ origin: [-3, 5, -3], size: [6, 6, 6], faces: ['up', 'down', 'south', 'north', 'east', 'west'] }]);
  assert.deepEqual(g.bounds, { min: [-7, 1, -7], max: [7, 15, 7] });
});

test('structure +Z (south) goes to the stand front (model −Z); +X to model +X', () => {
  // corner anchor: block (0,0,0) on the stand; marker at (2,0,0) and (0,0,3)
  const g = buildGhost(struct([3, 1, 4], ['air', 'red_wool', 'blue_wool'], (x, y, z) => (x === 2 && z === 0 ? 1 : x === 0 && z === 3 ? 2 : 0)), { anchor: 'corner' });
  const red = g.cores.find(c => c.texture.endsWith('wool_colored_red')).layers[0][0];
  const blue = g.cores.find(c => c.texture.endsWith('wool_colored_blue')).layers[0][0];
  assert.deepEqual(red.origin, [2 * 16 - 3, 5, -3]);
  assert.deepEqual(blue.origin, [-3, 5, -3 * 16 - 3]);
});

test('north/south faces swap with the Z flip (furnace front faces structure south)', () => {
  const g = buildGhost(struct([1, 1, 1], ['furnace'], () => 0));
  const front = g.cores.find(c => c.texture.endsWith('furnace_front_off'));
  assert.deepEqual(front.layers[0][0].faces, ['north']);
});

test('anchors', () => {
  assert.deepEqual(anchorBlock([5, 3, 4], 'centre'), [2, 2]);
  assert.deepEqual(anchorBlock([5, 3, 4], 'front'), [2, 4]);
  assert.deepEqual(anchorBlock([5, 3, 4], 'corner'), [0, 0]);
  // grid aligned: every shell origin sits 1 unit inside a block cell
  const g = buildGhost(struct([4, 1, 4], ['stone'], () => 0), { anchor: 'centre' });
  for (const c of g.shells[0]) for (const i of [0, 2]) assert.equal(((c.origin[i] + 8 - 1) % 16 + 16) % 16, 0);
});

test('toModel flips z correctly for a half box', () => {
  // south half of block (0,0,0) with anchor (0,0): structure z 8..16 → model z −8..0
  assert.deepEqual(toModel({ from: [0, 0, 8], to: [16, 16, 16] }, 0, 0, 0, 0, 0), { origin: [-8, 0, -8], size: [16, 16, 8] });
});

test('layers: one entry per Y', () => {
  const g = buildGhost(struct([1, 3, 1], ['stone', 'air'], (x, y) => (y === 1 ? 1 : 0)));
  assert.equal(g.layerCount, 3);
  assert.equal(g.shells[0].length, 1);
  assert.equal(g.shells[1].length, 0);
  assert.equal(g.shells[2].length, 1);
  assert.equal(g.shells[2][0].origin[1], 2 * 16 + 1);
});

test('water/lava skipped and counted, unknown listed, colours shared', () => {
  const g = buildGhost(struct([4, 1, 1], ['water', 'stone', 'stone', 'mystery_block'], x => x));
  assert.deepEqual(g.skipped, { water: 1 });
  assert.deepEqual(g.unknown, ['mystery_block']);
  assert.equal(g.blockCount, 3);
  assert.equal(g.colours.length, 2, 'two stones share one colour');
});

test('log: two textures → two core cubes with split faces', () => {
  const g = buildGhost(struct([1, 1, 1], [{ name: 'minecraft:oak_log', states: { pillar_axis: 'y' } }], () => 0));
  assert.equal(g.cubeCount, 3);
  const top = g.cores.find(c => c.texture.endsWith('log_oak_top')).layers[0][0];
  assert.deepEqual(top.faces.sort(), ['down', 'up']);
});

test('shapes: slabs, stairs, fences, plants', () => {
  const e = (name, states = {}) => ({ name: `minecraft:${name}`, states });
  assert.deepEqual(blockShape(e('spruce_slab', { 'minecraft:vertical_half': 'bottom' })), [{ from: [0, 0, 0], to: [16, 8, 16] }]);
  assert.deepEqual(blockShape(e('spruce_slab', { 'minecraft:vertical_half': 'top' })), [{ from: [0, 8, 0], to: [16, 16, 16] }]);
  assert.equal(blockShape(e('spruce_double_slab')).length, 1);
  assert.deepEqual(blockShape(e('spruce_double_slab'))[0].to, [16, 16, 16]);
  const st = blockShape(e('spruce_stairs', { weirdo_direction: 0, upside_down_bit: 0 }));
  assert.equal(st.length, 2);
  assert.deepEqual(st[1], { from: [8, 8, 0], to: [16, 16, 16] });
  assert.deepEqual(blockShape(e('spruce_fence'))[0], { from: [6, 0, 6], to: [10, 16, 10] });
  assert.deepEqual(blockShape(e('mud_brick_wall'))[0], { from: [4, 0, 4], to: [12, 16, 12] });
  assert.deepEqual(blockShape(e('oak_leaves'))[0].to, [16, 16, 16]);
  assert.equal(blockShape(e('poppy'))[0].to[1], 13);
  assert.equal(blockShape(e('green_candle'))[0].to[1], 10);
});

test('thin shapes keep a positive shell size', () => {
  const g = buildGhost(struct([1, 1, 1], ['white_carpet'], () => 0));
  const s = g.shells[0][0];
  assert.ok(s.size[1] > 0 && s.size[1] < 1);
  assert.ok(s.origin[1] > 0);
});

test('user fixture builds within the cube budget', () => {
  const s = parseStructure(fs.readFileSync(new URL('./fixtures/0_0_0_Treee-bloxelizer.mcstructure', import.meta.url)));
  const g = buildGhost(s);
  assert.equal(g.blockCount, 6494);
  assert.deepEqual(g.unknown, []);
  assert.ok(g.cubeCount < 20000, `cubes: ${g.cubeCount}`);
  assert.ok(g.cores.length < 150, `textures: ${g.cores.length}`);
  assert.equal(g.shells.reduce((n, l) => n + l.length, 0) >= 6494, true);
});
