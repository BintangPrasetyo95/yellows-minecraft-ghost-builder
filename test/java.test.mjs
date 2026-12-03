import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { TAG } from '../src/nbt/reader.js';
import { loadStructure, parseJavaStructure } from '../src/structure/java.js';
import { javaToBedrock, parseBlockState } from '../src/blocks/java.js';
import { blockAt } from '../src/structure/parse.js';
import { blockTextures } from '../src/blocks/textures.js';
import { blockShape } from '../src/blocks/shapes.js';
import { blockItem } from '../src/blocks/items.js';
import { t, writeNbt } from './helpers/nbt-writer.mjs';

const java = (root, name = '') => zlib.gzipSync(writeNbt(t.compound(root), name, { littleEndian: false }));
const at = (s, x, y, z) => { const e = blockAt(s, x, y, z); return e && e.name.replace('minecraft:', ''); };

/** Sponge varints for a list of ids. */
function varints(ids) {
  const out = [];
  for (let v of ids) { do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v); }
  return out;
}

/** Litematica packing: entries back to back across 64-bit longs. */
function pack(ids, bits) {
  const longs = new Array(Math.ceil((ids.length * bits) / 64)).fill(0n);
  ids.forEach((v, i) => {
    const bit = i * bits, k = Math.floor(bit / 64), off = bit % 64;
    longs[k] |= (BigInt(v) << BigInt(off)) & 0xffffffffffffffffn;
    if (off + bits > 64) longs[k + 1] |= BigInt(v) >> BigInt(64 - off);
  });
  return longs.map(l => BigInt.asIntN(64, l));
}

test('block state strings', () => {
  assert.deepEqual(parseBlockState('minecraft:oak_stairs[facing=east,half=top]'), { name: 'minecraft:oak_stairs', props: { facing: 'east', half: 'top' } });
  assert.deepEqual(parseBlockState('minecraft:stone'), { name: 'minecraft:stone', props: {} });
});

test('Java → Bedrock: states the pipeline reads', () => {
  const j = (s) => { const { name, props } = parseBlockState(s); return javaToBedrock(name, props); };
  assert.deepEqual(j('minecraft:oak_log[axis=x]'), { name: 'minecraft:oak_log', states: { pillar_axis: 'x' } });
  assert.deepEqual(j('minecraft:oak_stairs[facing=north,half=top,shape=straight]').states, { weirdo_direction: 3, upside_down_bit: 1 });
  assert.deepEqual(j('minecraft:stone_brick_slab[type=top]').states, { 'minecraft:vertical_half': 'top' });
  assert.equal(j('minecraft:oak_slab[type=double]').name, 'minecraft:oak_double_slab');
  assert.equal(j('minecraft:furnace[facing=west,lit=true]').name, 'minecraft:lit_furnace');
  assert.equal(blockTextures(j('minecraft:furnace[facing=west,lit=false]')).faces.west, 'textures/blocks/furnace_front_off');
  assert.equal(blockTextures(j('minecraft:observer[facing=up]')).faces.up, 'textures/blocks/observer_front');
  assert.equal(j('minecraft:oak_door[half=upper,facing=east]').states.upper_block_bit, 1);
  assert.equal(blockItem(j('minecraft:red_bed[part=head,facing=east]')), null, 'bed head not counted');
  assert.deepEqual(blockItem(j('minecraft:red_bed[part=foot,facing=east]')), { item: 'bed', count: 1 });
  assert.deepEqual(blockItem(j('minecraft:snow[layers=3]')), { item: 'snow_layer', count: 3 });
  assert.deepEqual(blockItem(j('minecraft:candle[candles=4]')), { item: 'candle', count: 4 });
  assert.equal(blockShape(j('minecraft:oak_trapdoor[half=top]'))[0].from[1], 13);
  assert.equal(j('minecraft:cave_air').name, 'minecraft:air');
  for (const s of ['minecraft:grass_block', 'minecraft:spruce_sign[rotation=4]', 'minecraft:dark_oak_wall_sign', 'minecraft:cobblestone_stairs',
    'minecraft:white_wall_banner', 'minecraft:potted_poppy', 'minecraft:light_gray_glazed_terracotta', 'minecraft:redstone_wall_torch[lit=false]',
    'minecraft:oak_wall_hanging_sign', 'minecraft:skeleton_wall_skull', 'minecraft:powered_rail', 'minecraft:snow_block', 'minecraft:jack_o_lantern']) {
    assert.equal(blockTextures(j(s)).known, true, s);
  }
});

test('.schem v2: varints, X-fastest order re-indexed', async () => {
  // 3×2×2: palette 0 air, 1 stone, 2 oak_log[axis=z]; put 200 dummy ids in the palette so ids > 127 need 2-byte varints.
  const pal = { 'minecraft:air': t.int(0), 'minecraft:stone': t.int(1) };
  for (let i = 2; i < 200; i++) pal[`minecraft:dummy_${i}`] = t.int(i);
  pal['minecraft:oak_log[axis=z]'] = t.int(200);
  const W = 3, H = 2, L = 2, ids = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) ids.push(x === 2 && y === 1 && z === 0 ? 200 : y === 0 ? 1 : 0);
  const file = java({ Version: t.int(2), Width: t.short(W), Height: t.short(H), Length: t.short(L), Palette: t.compound(pal), BlockData: t.byteArray(varints(ids)) }, 'Schematic');
  const s = await loadStructure(file, 'house.schem');
  assert.deepEqual(s.size, [3, 2, 2]);
  assert.equal(at(s, 0, 0, 0), 'stone');
  assert.equal(at(s, 1, 0, 1), 'stone');
  assert.equal(at(s, 2, 1, 0), 'oak_log');
  assert.equal(blockAt(s, 2, 1, 0).states.pillar_axis, 'z');
  assert.equal(at(s, 0, 1, 1), 'air');
});

test('.schem v3: Blocks.{Palette, Data} inside Schematic', async () => {
  const file = java({ Schematic: t.compound({
    Version: t.int(3), Width: t.short(1), Height: t.short(1), Length: t.short(2),
    Blocks: t.compound({ Palette: t.compound({ 'minecraft:air': t.int(0), 'minecraft:glass': t.int(1) }), Data: t.byteArray([1, 0]) }),
  }) });
  const s = await loadStructure(file);
  assert.equal(at(s, 0, 0, 0), 'glass');
  assert.equal(at(s, 0, 0, 1), 'air');
});

test('.litematic: entries across long boundaries, negative size, two regions merged', async () => {
  // Region A: 4×2×3 with 20 palette entries → 5 bits, so some entries span two longs. Negative x size.
  const palA = [{ Name: t.string('minecraft:air') }, { Name: t.string('minecraft:stone') }];
  for (let i = 2; i < 19; i++) palA.push({ Name: t.string(`minecraft:dummy_${i}`) });
  palA.push({ Name: t.string('minecraft:oak_stairs'), Properties: t.compound({ facing: t.string('south'), half: t.string('bottom') }) });
  const [sx, sy, sz] = [4, 2, 3], ids = [];
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) ids.push(y === 1 && x === 3 && z === 2 ? 19 : y === 0 ? 1 : 0);
  const regionA = t.compound({
    Position: t.compound({ x: t.int(3), y: t.int(0), z: t.int(0) }),
    Size: t.compound({ x: t.int(-4), y: t.int(2), z: t.int(3) }), // covers x 0..3
    BlockStatePalette: t.list(TAG.Compound, palA.map(p => t.compound(p))),
    BlockStates: t.longArray(pack(ids, 5)),
  });
  // Region B: one gold block at x=5 (leaves a gap of air/void at x=4).
  const regionB = t.compound({
    Position: t.compound({ x: t.int(5), y: t.int(0), z: t.int(0) }),
    Size: t.compound({ x: t.int(1), y: t.int(1), z: t.int(1) }),
    BlockStatePalette: t.list(TAG.Compound, [t.compound({ Name: t.string('minecraft:air') }), t.compound({ Name: t.string('minecraft:gold_block') })]),
    BlockStates: t.longArray(pack([1], 2)),
  });
  const file = java({ Version: t.int(6), Regions: t.compound({ a: regionA, b: regionB }) });
  const s = await loadStructure(file, 'farm.litematic');
  assert.deepEqual(s.size, [6, 2, 3]);
  assert.equal(at(s, 0, 0, 0), 'stone');
  assert.equal(at(s, 3, 0, 2), 'stone');
  assert.equal(at(s, 3, 1, 2), 'oak_stairs');
  assert.equal(blockAt(s, 3, 1, 2).states.weirdo_direction, 2);
  assert.equal(at(s, 5, 0, 0), 'gold_block');
  assert.equal(blockAt(s, 4, 0, 0), null, 'gap between regions is empty');
});

test('vanilla structure .nbt: listed positions only, structure_void skipped', async () => {
  const file = java({
    DataVersion: t.int(3700),
    size: t.list(TAG.Int, [2, 1, 1]),
    palette: t.list(TAG.Compound, [t.compound({ Name: t.string('minecraft:bricks') }), t.compound({ Name: t.string('minecraft:structure_void') })]),
    blocks: t.list(TAG.Compound, [
      t.compound({ pos: t.list(TAG.Int, [0, 0, 0]), state: t.int(0) }),
      t.compound({ pos: t.list(TAG.Int, [1, 0, 0]), state: t.int(1) }),
    ]),
    entities: t.list(TAG.End, []),
  });
  const s = await loadStructure(file, 'tower.nbt');
  assert.equal(at(s, 0, 0, 0), 'brick_block');
  assert.equal(blockAt(s, 1, 0, 0), null);
});

test('old MCEdit .schematic gets a clear message', () => {
  const raw = writeNbt(t.compound({ Width: t.short(1), Height: t.short(1), Length: t.short(1), Blocks: t.byteArray([1]), Data: t.byteArray([0]) }), 'Schematic', { littleEndian: false });
  assert.throws(() => parseJavaStructure(raw), /before Minecraft 1\.13/);
});

test('damaged gzip and Bedrock files still load or fail cleanly', async () => {
  await assert.rejects(loadStructure(new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3])), /damaged/);
});

test('Java double slabs: renamed after the id table, copper naming, full block, 2 items', () => {
  const cases = {
    'minecraft:stone_slab': 'normal_stone_double_slab',
    'minecraft:petrified_oak_slab': 'petrified_oak_double_slab',
    'minecraft:oak_slab': 'oak_double_slab',
    'minecraft:cut_copper_slab': 'double_cut_copper_slab',
    'minecraft:waxed_exposed_cut_copper_slab': 'waxed_exposed_double_cut_copper_slab',
  };
  for (const [java, bedrock] of Object.entries(cases)) {
    const e = javaToBedrock(java, { type: 'double' });
    assert.equal(e.name, `minecraft:${bedrock}`, java);
    assert.equal(blockTextures(e).known, true, java);
    assert.deepEqual(blockShape(e), [{ from: [0, 0, 0], to: [16, 16, 16] }], java);
    assert.equal(blockItem(e).count, 2, java);
  }
  assert.equal(blockItem(javaToBedrock('minecraft:cut_copper_slab', { type: 'double' })).item, 'cut_copper_slab');
});

test('Java structures above the size cap are refused with a hint', async () => {
  const file = java({ Version: t.int(2), Width: t.short(1000), Height: t.short(300), Length: t.short(1000), Palette: t.compound({ 'minecraft:air': t.int(0) }), BlockData: t.byteArray([0]) }, 'Schematic');
  await assert.rejects(loadStructure(file, 'world.schem'), /too big.*smaller parts/);
});
