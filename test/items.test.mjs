import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blockItem, stackText, stackSize, materials, materialsText, itemLabel } from '../src/blocks/items.js';
import { layoutPanel, renderPanel, panelGeometry } from '../src/pack/materialsPanel.js';
import { buildPack } from '../src/pack/build.js';
import { validatePack } from '../src/pack/validate.js';
import { newProject } from '../src/pack/project.js';
import { parseStructure } from '../src/structure/parse.js';

const e = (name, states = {}) => ({ name: `minecraft:${name}`, states });
const tree = parseStructure(fs.readFileSync(new URL('./fixtures/0_0_0_Treee-bloxelizer.mcstructure', import.meta.url)));

test('block → item rules', () => {
  assert.deepEqual(blockItem(e('oak_planks')), { item: 'oak_planks', count: 1 });
  assert.deepEqual(blockItem(e('spruce_double_slab')), { item: 'spruce_slab', count: 2 });
  assert.deepEqual(blockItem(e('mossy_cobblestone_double_slab')), { item: 'mossy_cobblestone_slab', count: 2 });
  assert.equal(blockItem(e('air')), null);
  assert.equal(blockItem(e('water')), null);
  assert.equal(blockItem(e('structure_void')), null);
  assert.deepEqual(blockItem(e('lit_furnace')), { item: 'furnace', count: 1 });
  assert.deepEqual(blockItem(e('green_candle', { candles: 2, lit: 0 })), { item: 'green_candle', count: 3 });
  assert.deepEqual(blockItem(e('sea_pickle', { cluster_count: 3 })), { item: 'sea_pickle', count: 4 });
  assert.deepEqual(blockItem(e('wheat')), { item: 'wheat_seeds', count: 1 });
  assert.deepEqual(blockItem(e('oak_wall_sign')), { item: 'oak_sign', count: 1 });
  assert.deepEqual(blockItem(e('redstone_wire')), { item: 'redstone', count: 1 });
});

test('two-block-tall things count once', () => {
  assert.deepEqual(blockItem(e('oak_door', { upper_block_bit: 0 })), { item: 'oak_door', count: 1 });
  assert.equal(blockItem(e('oak_door', { upper_block_bit: 1 })), null);
  assert.equal(blockItem(e('red_bed', { head_piece_bit: 1 })), null);
  assert.equal(blockItem(e('tall_grass', { upper_block_bit: 1 })), null);
  assert.deepEqual(blockItem(e('oak_trapdoor', { upper_block_bit: 1 })), { item: 'oak_trapdoor', count: 1 });
});

test('stack math', () => {
  assert.equal(stackText(212), '3 stacks + 20');
  assert.equal(stackText(64), '1 stack');
  assert.equal(stackText(128), '2 stacks');
  assert.equal(stackText(10), '10');
  assert.equal(stackText(20, 16), '1 stack + 4');
  assert.equal(stackSize('oak_sign'), 16);
  assert.equal(stackSize('red_bed'), 1);
  assert.equal(stackSize('stone'), 64);
  assert.equal(itemLabel('spruce_slab'), 'Spruce Slab');
});

test('materials of the user fixture', () => {
  const m = materials(tree);
  const get = item => m.rows.find(r => r.item === item);
  assert.equal(get('oak_leaves').count, 1748);
  assert.equal(get('spruce_slab').count, 186 + 7 * 2, 'double slabs count as two slabs');
  assert.equal(get('spruce_double_slab'), undefined);
  assert.ok(get('green_candle').count >= 761, 'candle clusters count each candle');
  assert.equal(m.rows[0].item, 'oak_leaves', 'sorted by count');
  assert.equal(m.slots, m.rows.reduce((n, r) => n + Math.ceil(r.count / 64), 0));
  assert.equal(m.shulkers, Math.ceil(m.slots / 27));
  // per-layer counts add up to the total
  let sum = 0;
  for (let y = 0; y < tree.size[1]; y++) sum += materials(tree, y).total;
  assert.equal(sum, m.total);
});

test('materials text', () => {
  const t = materialsText('tree', tree);
  assert.match(t, /^Materials for "tree" \(52 x 37 x 35, \d+ items, \d+ slots = \d+ shulker boxes\)/);
  assert.match(t, /Oak Leaves\s+1748\s+27 stacks \+ 20/);
});

test('panel layout and render', () => {
  const m = materials(tree);
  const { cols, spans } = layoutPanel('tree', m);
  assert.equal(cols, 1);
  assert.ok(spans.some(s => s.text === 'OAK LEAVES'));
  assert.ok(spans.some(s => s.text === '27 st + 20'));
  const p = renderPanel('tree', m);
  assert.equal(p.width % 16, 0);
  assert.equal(p.height % 16, 0);
  assert.ok(p.width <= 1024 && p.height <= 1024);
  // many item types → several columns, still within limits
  const many = { rows: Array.from({ length: 70 }, (_, i) => ({ item: `item_${i}`, count: 100 + i, stacks: 2, text: '1 stack + 36' })), total: 1, slots: 1, shulkers: 1 };
  assert.equal(layoutPanel('big', many).cols, 3);
  const big = renderPanel('big', many);
  assert.ok(big.width <= 1024 && big.height <= 1024, `${big.width}×${big.height}`);
  const g = panelGeometry('geometry.x', p.width, p.height)['minecraft:geometry'][0];
  assert.ok(g.bones[0].cubes[0].size[0] <= 96);
  assert.equal(g.bones[0].cubes[0].size[2], 0);
});

test('pack contains the list panel and text, shown only for "<name>:list"', () => {
  const p = newProject('T');
  p.buildings = [{ name: 'tree', anchor: 'centre', structure: tree }];
  const { files } = buildPack(p);
  assert.deepEqual(validatePack(files), []);
  assert.ok(files['materials/tree.txt']);
  assert.ok(files['textures/ghost/tree_list.png']);
  assert.ok(files['models/entity/ghost/tree/list.geo.json']);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  const list = d.render_controllers.find(r => typeof r === 'object' && r['controller.render.ghost.tree.list']);
  assert.equal(list['controller.render.ghost.tree.list'], "query.is_name_any('tree:list')");
});
