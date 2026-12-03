import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { blockItem, stackText, stackSize, materials, materialsText, itemLabel, itemBlocks } from '../src/blocks/items.js';
import { chestStacks, chestCount, arrangeChests, renderPanelTexture, panelCubes, chestTitle, nameRow, ROW_CHARS, slotIcon, iconBoxes, ICON_ROT_FRONT, ICON_ROT_BACK, ICON_FLATTEN, FONT, PER_CHEST, SCALE, CHEST_W, CHEST_H } from '../src/pack/materialsPanel.js';
import { buildGhost } from '../src/mesh/build.js';
import { buildPack, PANEL_Y, poseSteps, POSE_STEPS, ICON_ANIMATION } from '../src/pack/build.js';
import { holds } from '../src/pack/names.js';
const EGG = holds('minecraft:egg'), FEATHER = holds('minecraft:feather');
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

test('chest arrangement: 54 slots per chest; side by side (3 per row) or stacked', () => {
  assert.equal(chestCount(0), 1);
  assert.equal(chestCount(54), 1);
  assert.equal(chestCount(55), 2);
  const side = arrangeChests(4, 'side');
  assert.deepEqual([side.at(1).y, side.at(3).x], [0, 0]); // chest 4 wraps to a second row
  assert.ok(side.at(3).y > 0 && side.width > 2 * CHEST_W);
  const st = arrangeChests(3, 'stacked');
  assert.equal(st.width, CHEST_W);
  assert.ok(st.at(1).y >= CHEST_H && st.at(2).y > st.at(1).y && st.at(2).x === 0);
  assert.equal(slotIcon(1).x - slotIcon(0).x, 18);
  assert.equal(slotIcon(9).y - slotIcon(0).y, 18);
});

test('panel texture: one small atlas, size within limits', () => {
  const t = renderPanelTexture(Array.from({ length: 40 }, (_, i) => `TITLE ${i}`), [[1, 2, 3]]);
  assert.equal(t.width, CHEST_W);
  assert.equal(t.height % 16, 0);
  assert.ok(t.height <= 1024);
  assert.equal(chestTitle('tree', '27%', 1, 3), 'TREE 27% 2/3');
  // every character a title can use has a glyph (no '?' fallbacks)
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_%/. ') assert.ok(FONT[ch], ch);
  assert.ok(chestTitle('a'.repeat(32), '100%', 0, 3).length <= 26);
});

test('panel cubes: above y0, icons on their slot, front and mirrored back, counts in front', () => {
  const spec = { stacks: [{ item: 'stone', count: 64 }, { item: 'dirt', count: 1 }], mode: 'side', titles: [0] };
  const c = panelCubes(spec, 100, 1, item => (item === 'stone' ? { texture: 'textures/blocks/stone' } : { colour: 0 }));
  const [frameF, frameB] = c.panel;
  assert.equal(frameF.origin[1], 100);
  assert.ok(frameF.origin[2] < 0 && frameB.origin[2] > 0);
  const W = CHEST_W * SCALE;
  const [f, b] = c.icons.get('textures/blocks/stone');
  const at = slotIcon(0);
  assert.ok(Math.abs(f.origin[0] - (-W / 2 + at.x * SCALE)) < 1e-3);
  assert.ok(Math.abs(b.origin[0] + b.size[0] - (W / 2 - at.x * SCALE)) < 1e-3, 'back copy is mirrored');
  assert.ok(f.origin[2] < frameF.origin[2] && b.origin[2] > frameB.origin[2]);
  // stack of 64 gets a number quad in front of the icon; stack of 1 none; dirt gets a colour quad
  const front = c.panel.filter(q => q.uv.north);
  assert.equal(front.length, 1 + 1 + 1 + 1); // frame, title, number, colour square
  assert.ok(Math.min(...front.map(q => q.origin[2])) < f.origin[2]);
  assert.equal(c.bounds.min[1], 100);
  const stacked = panelCubes({ stacks: Array.from({ length: 120 }, () => ({ item: 'stone', count: 64 })), mode: 'stacked', titles: [0, 0, 0] }, 100, 1, () => null);
  assert.ok(stacked.bounds.max[1] - 100 > 3 * CHEST_H * SCALE - 1, 'three chests on top of each other');
  assert.ok(stacked.bounds.max[0] - stacked.bounds.min[0] < CHEST_W * SCALE + 1e-3);
  // 3D icon: boxes scaled into the icon, rotated about its centre, only the shown faces, filed per face texture
  const faces = { up: 'textures/blocks/t_up', down: 'textures/blocks/t_d', north: 'textures/blocks/t_n', south: 'textures/blocks/t_s', east: 'textures/blocks/t_e', west: 'textures/blocks/t_w' };
  const cube = panelCubes({ stacks: [{ item: 'oak_stairs', count: 5 }], mode: 'side', titles: [0] }, 100, 1,
    item => ({ boxes: iconBoxes(item, e(item)), faces }));
  const ups = cube.icons.get('textures/blocks/t_up');
  assert.equal(ups.length, 2 * 2, 'two boxes × front/back');
  assert.deepEqual(Object.keys(cube.icons.get('textures/blocks/t_n')[0].uv), ['north']);
  for (const t of Object.values(faces)) assert.equal(cube.icons.get(t).length, 4, `all 6 sides textured: ${t}`);
  const [fu, , bu] = ups;
  assert.deepEqual(fu.rotation, ICON_ROT_FRONT);
  assert.deepEqual(bu.rotation, ICON_ROT_BACK);
  assert.ok(fu.pivot[2] < 0 && bu.pivot[2] > 0);
  assert.ok(Math.abs(fu.pivot[0] + bu.pivot[0]) < 1e-3, 'back copy mirrored');
  // once the animation flattens depth (scale ICON_FLATTEN about z = 0), the rotated cube
  // (radius ≤ edge·0.87) sits between the frame and the numbers, close to the panel
  const edge = fu.size[0]; // the stairs' bottom box spans the full icon width
  const num = cube.panel.find(q => q.uv.north && q.size[0] < 6 && q.origin[2] < -0.5);
  assert.ok(num, 'number quad in front');
  const near = (fu.pivot[2] + edge * 0.87) * ICON_FLATTEN, far = (fu.pivot[2] - edge * 0.87) * ICON_FLATTEN;
  const frame = cube.panel.find(q => q.uv.north && q.size[0] > 70);
  assert.ok(near < frame.origin[2], `icon in front of frame (${near})`);
  assert.ok(far > num.origin[2], `numbers in front of icon (${far} vs ${num.origin[2]})`);
  assert.ok(num.origin[2] > -2, 'numbers stay close to the panel');
  // shapes
  assert.deepEqual(iconBoxes('stone', e('stone')), [[0, 0, 0, 16, 16, 16]]);
  assert.deepEqual(iconBoxes('oak_slab', e('oak_slab')), [[0, 0, 0, 16, 8, 16]]);
  assert.equal(iconBoxes('oak_fence', e('oak_fence')).length, 4);
  assert.equal(iconBoxes('oak_door', e('wooden_door')), null, 'doors are flat pictures');
  assert.equal(iconBoxes('red_bed', e('bed')), null);
  assert.equal(iconBoxes('torch', e('torch')), null);
  assert.equal(iconBoxes('glass_pane', e('glass_pane')), null);
  // candles: their texture is a model layout, so the icon cuts the body/top/wick parts out of it (bug: blank slot)
  const candle = iconBoxes('green_candle', e('green_candle', { candles: 0 }));
  assert.equal(candle.length, 2);
  assert.deepEqual(candle[0][6], { side: [0, 8, 2, 6], end: [0, 6, 2, 2] });
  const cc = panelCubes({ stacks: [{ item: 'green_candle', count: 2 }], mode: 'side', titles: [0] }, 100, 1,
    item => ({ boxes: iconBoxes(item, e(item)), faces: Object.fromEntries(['up', 'down', 'north', 'south', 'east', 'west'].map(f => [f, 'textures/blocks/candles/green_candle'])) }));
  const parts = cc.icons.get('textures/blocks/candles/green_candle');
  assert.ok(parts.some(q => q.uv.north && q.uv.north.uv[0] === 0 && q.uv.north.uv[1] === 8 && q.uv.north.uv_size[0] === 2));
  assert.ok(parts.some(q => q.uv.up && q.uv.up.uv[1] === 6));
  // icons are turned to show their top (the first version showed the bottom in game)
  assert.ok(ICON_ROT_FRONT[0] > 0 && ICON_ROT_BACK[0] < 0);
  // flat picture for non-cube items
  const flat = panelCubes({ stacks: [{ item: 'torch', count: 3 }], mode: 'side', titles: [0] }, 100, 1, () => ({ texture: 'textures/blocks/torch_on' }));
  assert.equal(flat.icons.get('textures/blocks/torch_on').length, 2);
});

test('names list: one row per item with icon and "NAME X1708", columns of 16', () => {
  assert.equal(nameRow('Green Candle', 1708), 'GREEN CANDLE X1708');
  const long = nameRow('Waxed Weathered Cut Copper Stairs', 12345);
  assert.ok(long.length <= ROW_CHARS && long.endsWith(' X12345'), long);
  const rows = Array.from({ length: 20 }, (_, i) => ({ item: i % 2 ? 'stone' : 'torch', text: i + 1 }));
  const c = panelCubes({ mode: 'names', heading: 0, rows }, 100, 21,
    item => (item === 'stone' ? { boxes: [[0, 0, 0, 16, 16, 16]], faces: Object.fromEntries(['up', 'down', 'north', 'south', 'east', 'west'].map(f => [f, 'textures/blocks/stone'])) } : { texture: 'textures/blocks/torch_on' }));
  const front = c.panel.filter(q => q.uv.north);
  const texts = front.filter(q => q.origin[2] === -0.8); // heading + row texts (text layer)
  assert.equal(texts.length, 21);
  assert.equal(c.icons.get('textures/blocks/torch_on').length, 10 * 2, 'flat icon per torch row, front + back');
  assert.equal(c.icons.get('textures/blocks/stone').length, 10 * 6 * 2, '3D stone: 6 faces (all stone) × front/back');
  // 20 rows → 2 columns: wider than one column, 16 rows tall
  assert.ok(c.bounds.max[0] - c.bounds.min[0] > 2 * CHEST_W * SCALE);
  assert.ok(Math.abs((c.bounds.max[1] - 100) - (18 + 16 * 18 + 7) * SCALE) < 1e-6);
  // every text quad points at its own row in the texture (row text index i → v = TITLE_Y + i·8)
  const vs = new Set(texts.map(q => q.uv.north.uv[1]));
  assert.equal(vs.size, 21);
});

test('pose steps: 11 equal cumulative steps to 100%, merged when there are fewer layers', () => {
  const big = poseSteps(33);
  assert.equal(big.steps.length, POSE_STEPS);
  assert.deepEqual(big.steps[0], { from: 1, to: 3, poses: [2, 2] });
  assert.deepEqual(big.steps.at(-1), { from: 31, to: 33, poses: [12, 12] });
  assert.equal(big.poseFrom[3], 3); // layer 4 from pose 3
  const small = poseSteps(5);
  assert.deepEqual(small.steps.map(s => [s.from, s.to, ...s.poses]), [[1, 1, 2, 3], [2, 2, 4, 5], [3, 3, 6, 7], [4, 4, 8, 9], [5, 5, 10, 12]]);
  assert.deepEqual(small.poseFrom, [2, 4, 6, 8, 10]);
  const one = poseSteps(1);
  assert.deepEqual(one.steps, [{ from: 1, to: 1, poses: [2, 12] }]);
  // every layer is covered exactly once
  for (const n of [1, 2, 7, 11, 12, 37, 100]) {
    const { steps } = poseSteps(n);
    assert.equal(steps[0].from, 1); assert.equal(steps.at(-1).to, n); assert.equal(steps.at(-1).poses[1], 12);
    for (let i = 1; i < steps.length; i++) { assert.equal(steps[i].from, steps[i - 1].to + 1); assert.equal(steps[i].poses[0], steps[i - 1].poses[1] + 1); }
  }
});

test('itemBlocks picks a placed block for every item', () => {
  const m = materials(tree);
  const reps = itemBlocks(tree);
  for (const r of m.rows) assert.ok(reps.get(r.item), r.item);
});

test('pack: chest panels above the stand head, by name and pose; icons cost no controllers', () => {
  const p = newProject('T');
  p.buildings = [{ name: 'tree', anchor: 'centre', structure: tree }];
  const { files } = buildPack(p);
  assert.deepEqual(validatePack(files), []);
  assert.ok(files['materials/tree.txt']);
  assert.ok(files['textures/ghost/tree_list.png']);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  const list = d.render_controllers.find(r => typeof r === 'object' && r['controller.render.ghost.tree.list']);
  assert.equal(list['controller.render.ghost.tree.list'], `(query.is_name_any('tree', 'tree:list') || ${EGG} || ${FEATHER})`);
  const rcs = JSON.parse(files['render_controllers/ghost_tree.render_controllers.json']).render_controllers;
  const P = 'variable.armor_stand.pose_index';
  const vis = Object.assign({}, ...rcs['controller.render.ghost.tree.list'].part_visibility);
  const TREE = `(query.is_name_any('tree') || ${EGG})`, LIST = `(query.is_name_any('tree:list') || ${FEATHER})`;
  assert.equal(vis.list_full, `(${LIST} && ${P} == 0) || (${TREE} && ${P} == 1)`);
  assert.equal(vis.list_full_v, `${LIST} && ${P} != 0 && ${P} != 3`);
  assert.equal(vis.list_names, `${LIST} && ${P} == 3`);
  assert.equal(vis.list_step_1, `${TREE} && ${P} == 2`);
  assert.equal(vis.list_step_11, `${TREE} && ${P} == 12`);
  // panel bottom just above the stand's head, whatever the build's height
  const model = buildGhost(tree);
  const geo = JSON.parse(files['models/entity/ghost/tree/list.geo.json'])['minecraft:geometry'][0];
  assert.equal(geo.bones.length, 3 + POSE_STEPS);
  for (const bone of geo.bones) assert.equal(Math.min(...bone.cubes.map(c => c.origin[1])), PANEL_Y, bone.name);
  const top = Math.max(...geo.bones.flatMap(bn => bn.cubes.map(c => c.origin[1] + c.size[1])));
  const stand = JSON.parse(files['models/entity/ghost/armor_stand_ghost.geo.json'])['minecraft:geometry'][0].description;
  assert.ok((stand.visible_bounds_height / 2 + stand.visible_bounds_offset[1]) * 16 >= top, 'stand bounds reach the panel top');
  // icons ride in the core geometries: no extra controllers
  assert.equal(d.render_controllers.length, 1 + model.cores.length + 2); // vanilla + cores + shell + list
  const withIcons = Object.entries(rcs).filter(([, c]) => c.part_visibility?.some(v => Object.keys(v)[0].startsWith('icons_')));
  assert.ok(withIcons.length > 0);
  for (const [name, c] of withIcons) {
    const entry = d.render_controllers.find(r => typeof r === 'object' && r[name]);
    assert.match(entry[name], /'tree:list'/);
    for (const v of c.part_visibility) {
      const [bone, cond] = Object.entries(v)[0];
      if (bone.startsWith('icons_')) assert.equal(cond, vis[bone.replace('icons_', 'list_')]);
      if (bone.startsWith('layer_')) assert.doesNotMatch(cond, /tree:list/); // ghost hidden under ":list"
    }
  }
  // an always-on animation flattens every icon bone; vanilla animations are kept
  const anim = JSON.parse(files['animations/ghost_icons.animation.json']).animations[ICON_ANIMATION];
  assert.equal(anim.loop, true);
  for (const [, c] of withIcons) for (const v of c.part_visibility) {
    const bone = Object.keys(v)[0];
    if (bone.startsWith('icons_')) assert.deepEqual(anim.bones[bone], { scale: [1, 1, ICON_FLATTEN] }, bone);
  }
  assert.equal(d.animations.ghost_flat_icons, ICON_ANIMATION);
  assert.ok(d.scripts.animate.includes('ghost_flat_icons') && d.scripts.animate.includes('controller.pose'));
  // layers build up with the pose under the plain name
  const shell = Object.assign({}, ...rcs['controller.render.ghost.tree.shell'].part_visibility);
  assert.equal(shell.layer_1, `(query.is_name_any('tree', 'tree:1', 'tree:2') || ${EGG})`);
  assert.equal(shell[`layer_${model.layerCount}`], `query.is_name_any('tree:${model.layerCount}') || (${TREE} && (${P} <= 1 || ${P} >= 12))`);
});
