import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { buildPack, bumpVersion } from '../src/pack/build.js';
import { validatePack } from '../src/pack/validate.js';
import { newProject, serializeProject, parseProject, ProjectError, PROJECT_PATH } from '../src/pack/project.js';
import { nameProblem, nameFromFile, textureSlug, holds } from '../src/pack/names.js';
// The pack's first building also shows when the stand holds an egg (ghost) or a feather (materials).
const EGG = holds('minecraft:egg'), FEATHER = holds('minecraft:feather');
import { encodePng } from '../src/pack/png.js';
import { buildAtlas } from '../src/pack/atlas.js';
import { parseStructure } from '../src/structure/parse.js';

const tree = parseStructure(fs.readFileSync(new URL('./fixtures/0_0_0_Treee-bloxelizer.mcstructure', import.meta.url)));

function small() {
  const blocks = new Int32Array([1, 2, 0, 1]); // 2×2×1: planks, log, air, planks
  return {
    size: [2, 2, 1], origin: [0, 0, 0], waterlogged: null, blocks,
    palette: [{ name: 'minecraft:air', states: {} }, { name: 'minecraft:oak_planks', states: {} }, { name: 'minecraft:oak_log', states: { pillar_axis: 'y' } }],
  };
}
function project(buildings) {
  const p = newProject('Test Pack');
  p.buildings = buildings;
  return p;
}

test('pack for two buildings passes the self-check', () => {
  const { files, warnings } = buildPack(project([
    { name: 'hut', anchor: 'centre', structure: small() },
    { name: 'tree', anchor: 'front', structure: tree },
  ]));
  assert.deepEqual(validatePack(files), []);
  assert.deepEqual(warnings, []);
  for (const f of ['manifest.json', 'pack_icon.png', 'entity/armor_stand.entity.json', PROJECT_PATH,
    'render_controllers/ghost_hut.render_controllers.json', 'models/entity/ghost/hut/shell.geo.json',
    'models/entity/ghost/hut/planks_oak.geo.json', 'textures/ghost/tree_shell.png']) {
    assert.ok(files[f], `missing ${f}`);
  }
});

test('entity keeps vanilla and adds name-gated controllers', () => {
  const { files } = buildPack(project([{ name: 'hut', anchor: 'centre', structure: small() }]));
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  assert.equal(d.identifier, 'minecraft:armor_stand');
  assert.equal(d.render_controllers[0], 'controller.render.armor_stand');
  assert.equal(d.geometry.default, 'geometry.armor_stand.ghost', 'vanilla stand model copied with bigger bounds');
  assert.equal(d.materials.ghost_shell, 'entity_alphablend');
  const shell = d.render_controllers.find(r => typeof r === 'object' && r['controller.render.ghost.hut.shell']);
  assert.equal(shell['controller.render.ghost.hut.shell'], `(query.is_name_any('hut', 'hut:1', 'hut:2') || ${EGG})`);
});

test('layer bones and part_visibility', () => {
  const { files } = buildPack(project([{ name: 'hut', anchor: 'centre', structure: small() }]));
  const geo = JSON.parse(files['models/entity/ghost/hut/shell.geo.json']);
  assert.deepEqual(geo['minecraft:geometry'][0].bones.map(b => b.name), ['layer_1', 'layer_2']);
  const rc = JSON.parse(files['render_controllers/ghost_hut.render_controllers.json']).render_controllers['controller.render.ghost.hut.shell'];
  assert.equal(rc.ignore_lighting, true);
  assert.deepEqual(rc.part_visibility, [
    { '*': false },
    { layer_1: `(query.is_name_any('hut', 'hut:1', 'hut:2') || ${EGG})` }, // shell also shows under layer 2
    { layer_2: `query.is_name_any('hut:2') || ((query.is_name_any('hut') || ${EGG}) && (variable.armor_stand.pose_index <= 1 || variable.armor_stand.pose_index >= 7))` }, // builds up with the pose
  ]);
  const core = JSON.parse(files['render_controllers/ghost_hut.render_controllers.json']).render_controllers['controller.render.ghost.hut.planks_oak'];
  assert.deepEqual(core.part_visibility[1], { layer_1: `(query.is_name_any('hut', 'hut:1') || ${EGG})` }, 'cores: current layer only');
  // core geometry only has the layers where that texture appears
  const top = JSON.parse(files['models/entity/ghost/hut/log_oak_top.geo.json']);
  assert.deepEqual(top['minecraft:geometry'][0].bones.map(b => b.name).filter(n => n.startsWith('layer_')), ['layer_2']); // log sits at (0,1,0)
});

test('visible bounds cover the tree', () => {
  const { files } = buildPack(project([{ name: 'tree', anchor: 'centre', structure: tree }]));
  const d = JSON.parse(files['models/entity/ghost/tree/shell.geo.json'])['minecraft:geometry'][0].description;
  assert.ok(d.visible_bounds_width >= 53, `width ${d.visible_bounds_width}`);
  assert.ok(d.visible_bounds_height >= 37, `height ${d.visible_bounds_height}`);
});

test('project round trip is lossless; version bump keeps UUIDs', () => {
  const p = project([{ name: 'tree', anchor: 'corner', structure: tree }]);
  const back = parseProject(serializeProject(p));
  assert.deepEqual(back.pack, p.pack);
  assert.equal(back.buildings[0].anchor, 'corner');
  assert.deepEqual(back.buildings[0].structure.size, tree.size);
  assert.deepEqual([...back.buildings[0].structure.blocks], [...tree.blocks]);
  assert.deepEqual(back.buildings[0].structure.palette.map(x => x.name), tree.palette.map(x => x.name));
  const next = bumpVersion(back);
  assert.deepEqual(next.pack.version, [1, 0, 1]);
  assert.equal(next.pack.headerUuid, p.pack.headerUuid);
  // packs built from the original and the round-tripped project are identical apart from the version
  const a = buildPack(p).files, b = buildPack(back).files;
  for (const k of Object.keys(a)) if (k !== PROJECT_PATH && !k.endsWith('.png')) assert.equal(a[k], b[k], k);
});

test('project schema errors are clear', () => {
  assert.throws(() => parseProject('nope'), ProjectError);
  assert.throws(() => parseProject('{"app":"other"}'), /Not a Ghost Builder/);
  assert.throws(() => parseProject('{"app":"ghost-builder","schema":99}'), /different version/);
  const ok = JSON.parse(serializeProject(project([{ name: 'hut', anchor: 'centre', structure: small() }])));
  ok.buildings[0].blocks = ok.buildings[0].blocks.slice(0, 8);
  assert.throws(() => parseProject(JSON.stringify(ok)), /damaged/);
  ok.buildings[0].size = [3, 2, 1];
  ok.buildings[0].blocks = JSON.parse(serializeProject(project([{ name: 'hut', anchor: 'centre', structure: small() }]))).buildings[0].blocks;
  assert.throws(() => parseProject(JSON.stringify(ok)), /block count/);
});

test('names', () => {
  assert.equal(nameProblem('house'), null);
  assert.match(nameProblem('House'), /lowercase/);
  assert.match(nameProblem('my house'), /lowercase/);
  assert.match(nameProblem('list'), /reserved/);
  assert.match(nameProblem('a', ['a']), /already/);
  assert.equal(nameFromFile('0_0_0_Treee-bloxelizer.mcstructure'), '0_0_0_treee_bloxelizer');
  assert.equal(textureSlug('textures/blocks/candles/green_candle'), 'candles_green_candle');
  assert.throws(() => buildPack(project([{ name: 'Bad Name', anchor: 'centre', structure: small() }])));
});

test('empty building is left out with a warning', () => {
  const s = small(); s.blocks = new Int32Array(4); // all air
  const { files, warnings } = buildPack(project([{ name: 'empty', anchor: 'centre', structure: s }]));
  assert.match(warnings[0], /no blocks/);
  assert.deepEqual(validatePack(files), []);
});

test('PNG encoder output decodes', () => {
  const png = encodePng(3, 2, (x, y) => [x * 80, y * 100, 7, 200]);
  assert.deepEqual([...png.subarray(1, 4)].map(c => String.fromCharCode(c)).join(''), 'PNG');
  // IDAT payload inflates back to filter byte + RGBA rows
  const len = new DataView(png.buffer).getUint32(33);
  const raw = zlib.inflateSync(png.subarray(41, 41 + len));
  assert.deepEqual([...raw.subarray(0, 9)], [0, 0, 0, 7, 200, 80, 0, 7, 200]);
  const atlas = buildAtlas([[10, 20, 30], [1, 2, 3], [4, 5, 6]]);
  assert.equal(atlas.width, 32);
  assert.deepEqual(atlas.uv(3), [16, 16]);
});

test('shell size setting is saved in the project and used by the pack', () => {
  const p = project([{ name: 'hut', anchor: 'centre', structure: small() }]);
  p.settings = { shellInset: 2 };
  const back = parseProject(serializeProject(p));
  assert.deepEqual(back.settings, { shellInset: 2 });
  const geo = JSON.parse(buildPack(back).files['models/entity/ghost/hut/shell.geo.json']);
  assert.deepEqual(geo['minecraft:geometry'][0].bones[0].cubes[0].size, [12, 12, 12]);
  // unknown values are dropped (default 14/16)
  const bad = JSON.parse(serializeProject(p)); bad.settings.shellInset = 7;
  assert.deepEqual(parseProject(JSON.stringify(bad)).settings, {});
});

test('stand geometry gets bounds covering the biggest build (fixes culling when looking away)', () => {
  const { files } = buildPack(project([{ name: 'hut', anchor: 'centre', structure: small() }, { name: 'tree', anchor: 'front', structure: tree }]));
  assert.deepEqual(validatePack(files), []);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  assert.equal(d.geometry.default, 'geometry.armor_stand.ghost');
  const g = JSON.parse(files['models/entity/ghost/armor_stand_ghost.geo.json'])['minecraft:geometry'][0];
  const treeGeo = JSON.parse(files['models/entity/ghost/tree/shell.geo.json'])['minecraft:geometry'][0].description;
  assert.equal(g.description.visible_bounds_width, treeGeo.visible_bounds_width);
  assert.ok(g.description.visible_bounds_height >= treeGeo.visible_bounds_height);
  assert.equal(g.bones.length, 11, 'vanilla bones unchanged');
  assert.equal(g.description.texture_width, 64);
});

test('leaves and grass use vanilla pre-coloured carried textures (grey/pink leaves fix)', async () => {
  const { carriedTexture } = await import('../src/pack/carried.js');
  assert.equal(carriedTexture('textures/blocks/leaves_oak'), 'textures/blocks/leaves_oak_carried');
  assert.equal(carriedTexture('textures/blocks/grass_top'), 'textures/blocks/grass_carried');
  assert.equal(carriedTexture('textures/blocks/waterlily'), 'textures/blocks/carried_waterlily');
  assert.equal(carriedTexture('textures/blocks/stone'), 'textures/blocks/stone');
  assert.equal(carriedTexture('textures/blocks/double_plant_grass_top'), 'textures/blocks/double_plant_grass_top');
  const { files } = buildPack(project([{ name: 'tree', anchor: 'centre', structure: tree }]));
  assert.deepEqual(validatePack(files), []);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  assert.equal(d.textures.ghost_tex_leaves_oak, 'textures/blocks/leaves_oak_carried');
  assert.equal(d.textures.ghost_tex_leaves_birch, 'textures/blocks/leaves_birch_carried');
  // plain core material, no colour tricks, no test leftovers
  const own = JSON.parse(files['render_controllers/ghost_tree.render_controllers.json']).render_controllers;
  assert.deepEqual(own['controller.render.ghost.tree.leaves_oak'].materials, [{ '*': 'Material.ghost_core' }]);
  assert.equal(own['controller.render.ghost.tree.leaves_oak'].color, undefined);
  assert.equal(d.materials.ghost_tint, undefined);
  assert.ok(!files['render_controllers/ghost_tint_test.render_controllers.json']);
  assert.equal(nameProblem('tint_a'), null);
});

test('held items: egg/feather show the first building only; manifest credits the author', () => {
  const { files } = buildPack(project([{ name: 'hut', anchor: 'centre', structure: small() }, { name: 'barn', anchor: 'centre', structure: small() }]));
  assert.deepEqual(validatePack(files), []);
  const d = JSON.parse(files['entity/armor_stand.entity.json'])['minecraft:client_entity'].description;
  const cond = name => Object.values(d.render_controllers.find(r => typeof r === 'object' && r[name]))[0];
  assert.match(cond('controller.render.ghost.hut.shell'), /minecraft:egg/);
  assert.doesNotMatch(cond('controller.render.ghost.barn.shell'), /minecraft:egg|minecraft:feather/);
  assert.match(cond('controller.render.ghost.hut.list'), /minecraft:feather/);
  assert.equal(EGG, "(query.is_item_name_any('slot.weapon.mainhand', 'minecraft:egg') || query.is_item_name_any('slot.weapon.offhand', 'minecraft:egg'))");
  const m = JSON.parse(files['manifest.json']);
  assert.match(m.header.description, /Made by bintangprasetyo95/);
  assert.match(m.header.description, /egg to show "hut"/);
  assert.match(m.header.description, /hut, barn/);
});

test('pack icon is the project star (PNG) and the default pack name', () => {
  const { files } = buildPack(project([{ name: 'hut', anchor: 'centre', structure: small() }]));
  const icon = files['pack_icon.png'];
  assert.deepEqual([...icon.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(new DataView(icon.buffer, icon.byteOffset).getUint32(16), 256); // width
  assert.equal(newProject().pack.name, "Yellow's Minecraft Ghost Builder");
});
