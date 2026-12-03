import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blockItem, stackText, stackSize, materials, materialsText, itemLabel, itemBlocks } from '../src/blocks/items.js';
import { chestStacks, layoutChests, renderChestPanel, slotIcon, panelPlace, chestPanelGeometry, iconCubes, iconRects, PER_CHEST, SCALE } from '../src/pack/materialsPanel.js';
import { buildGhost } from '../src/mesh/build.js';
import { buildPack, PANEL_Y } from '../src/pack/build.js';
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

test('chest stacks: one slot per stack, partial stack last', () => {
  const st = chestStacks([
    { item: 'oak_planks', count: 130, stacks: 3, text: '' },
    { item: 'oak_sign', count: 20, stacks: 2, text: '' },
    { item: 'red_bed', count: 2, stacks: 2, text: '' },
  ]);
  assert.deepEqual(st.map(s => `${s.item}:${s.count}`), ['oak_planks:64', 'oak_planks:64', 'oak_planks:2', 'oak_sign:16', 'oak_sign:4', 'red_bed:1', 'red_bed:1']);
  const m = materials(tree);
  assert.equal(chestStacks(m.rows).length, m.slots);
});

test('chest layout: 54 slots per chest, extra chests side by side then wrapped', () => {
  assert.equal(layoutChests(0).chests, 1);
  assert.equal(layoutChests(54).chests, 1);
  assert.equal(layoutChests(55).chests, 2);
  const l = layoutChests(200);
  assert.equal(l.chests, 4);
  assert.equal(l.perRow, 3);
  assert.equal(l.rows, 2);
  // slots in order, 9 per row, 18 px apart; slot 54 starts the second chest
  assert.deepEqual(slotIcon(l, 1).u - slotIcon(l, 0).u, 18);
  assert.deepEqual(slotIcon(l, 9).v - slotIcon(l, 0).v, 18);
  assert.ok(slotIcon(l, PER_CHEST).u > slotIcon(l, 8).u);
});

test('chest panel image: sizes, count overlay below, within limits', () => {
  const m = materials(tree);
  const stacks = chestStacks(m.rows);
  const p = renderChestPanel('tree', stacks);
  assert.equal(p.width % 16, 0);
  assert.equal(p.height, 2 * p.layout.height);
  assert.ok(p.width <= 1024 && p.height <= 1024);
  const big = renderChestPanel('big', Array.from({ length: 400 }, () => ({ item: 'stone', count: 64 })));
  assert.equal(big.layout.chests, 8);
  assert.ok(big.width <= 1024 && big.height <= 1024, `${big.width}×${big.height}`);
});

test('panel geometry and icons: above y0, icons sit on their slot, front and mirrored back', () => {
  const p = renderChestPanel('t', [{ item: 'stone', count: 64 }]);
  const place = panelPlace(p.width, p.layout.height, 100);
  const g = chestPanelGeometry('geometry.x', p.width, p.layout.height, place, {})['minecraft:geometry'][0];
  const [bg, front, back] = g.bones[0].cubes;
  assert.equal(bg.origin[1], 100);
  assert.equal(bg.size[2], 0);
  assert.ok(front.origin[2] < 0 && back.origin[2] > 0);
  assert.equal(g.description.texture_height, 2 * p.layout.height);
  const at = slotIcon(p.layout, 0);
  const [f, b] = iconCubes('stone', at, place);
  assert.ok(f.origin[2] < 0 && f.origin[2] > front.origin[2], 'front icon between panel and counts');
  assert.ok(b.origin[2] > 0 && b.origin[2] < back.origin[2]);
  assert.ok(Math.abs(f.origin[0] - (-place.w / 2 + at.u * SCALE)) < 1e-9);
  assert.ok(Math.abs(b.origin[0] + b.size[0] - (place.w / 2 - at.u * SCALE)) < 1e-9, 'back copy is mirrored');
  assert.ok(Math.abs(f.origin[1] + f.size[1] - (100 + place.h - at.v * SCALE)) < 1e-9);
  assert.deepEqual(iconRects('oak_slab'), [[0, 8, 16, 8]]);
  assert.equal(iconRects('oak_stairs').length, 2);
  for (const it of ['white_carpet', 'oak_fence', 'oak_fence_gate', 'glass_pane', 'cobblestone_wall', 'stone_button', 'stone_pressure_plate']) {
    assert.notDeepEqual(iconRects(it), [[0, 0, 16, 16]], it);
    for (const [x, y, w, h] of iconRects(it)) assert.ok(x >= 0 && y >= 0 && x + w <= 16 && y + h <= 16, it);
  }
  assert.deepEqual(iconRects('oak_planks'), [[0, 0, 16, 16]]);
});

test('itemBlocks picks a placed block for every item', () => {
  const m = materials(tree);
  const reps = itemBlocks(tree);
  for (const r of m.rows) assert.ok(reps.get(r.item), r.item);
});

test('pack contains the chest panel above the stand head, shown only for "<name>:list"', () => {
  const p = newProject('T');
  p.buildings = [{ name: 'tree', anchor: 'centre', structure: tree }];
  const { files } = buildPack(p);
  assert.deepEqual(validatePack(files), []);
  assert.ok(files['materials/tree.txt']);
  assert.ok(files['textures/ghost/tree_list.png']);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  const list = d.render_controllers.find(r => typeof r === 'object' && r['controller.render.ghost.tree.list']);
  assert.equal(list['controller.render.ghost.tree.list'], "query.is_name_any('tree:list')");
  // panel sits just above the stand's head, whatever the build's height
  const model = buildGhost(tree);
  const panel = JSON.parse(files['models/entity/ghost/tree/list.geo.json'])['minecraft:geometry'][0];
  const y0 = panel.bones[0].cubes[0].origin[1];
  assert.equal(y0, PANEL_Y);
  const top = y0 + panel.bones[0].cubes[0].size[1];
  // stand geometry bounds reach the panel top (otherwise it is culled when the stand is off-screen)
  const stand = JSON.parse(files['models/entity/ghost/armor_stand_ghost.geo.json'])['minecraft:geometry'][0].description;
  assert.ok(stand.visible_bounds_height * 16 + (stand.visible_bounds_offset[1] - stand.visible_bounds_height / 2) * 16 >= top);
  // icons ride in the core geometries: no extra controllers, enabled for ":list" with a list_icons bone
  const ctrlCount = d.render_controllers.length;
  assert.equal(ctrlCount, 1 + model.cores.length + 2); // vanilla + cores + shell + list
  const rcs = JSON.parse(files['render_controllers/ghost_tree.render_controllers.json']).render_controllers;
  const withIcons = Object.entries(rcs).filter(([, c]) => c.part_visibility?.some(v => 'list_icons' in v));
  assert.ok(withIcons.length > 0);
  for (const [name, c] of withIcons) {
    const entry = d.render_controllers.find(r => typeof r === 'object' && r[name]);
    assert.match(entry[name], /'tree:list'/);
    assert.deepEqual(c.part_visibility.find(v => 'list_icons' in v), { list_icons: "query.is_name_any('tree:list')" });
    // the layers stay hidden under "tree:list"
    for (const v of c.part_visibility) if (Object.keys(v)[0].startsWith('layer_')) assert.doesNotMatch(Object.values(v)[0], /tree:list/);
  }
});
