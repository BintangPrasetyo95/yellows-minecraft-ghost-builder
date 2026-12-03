// @ts-check
// Project → all files of the resource pack (pure; zipping happens in zip.js).
import { buildGhost } from '../mesh/build.js';
import { buildAtlas, buildPackIcon } from './atlas.js';
import { coreGeometry, shellGeometry, boneNames, visibleBounds } from './geometry.js';
import vanillaGeometry from '../data/vanillaArmorStandGeometry.js';
import { renderController } from './renderControllers.js';
import { armorStandEntity, CORE_MATERIAL, SHELL_MATERIAL } from './armorStandEntity.js';
import { manifest } from './manifest.js';
import { serializeProject, PROJECT_PATH } from './project.js';
import { nameProblem, textureSlug, isNameAny, allNames } from './names.js';
import { materials, materialsText, itemBlocks } from '../blocks/items.js';
import { blockTextures } from '../blocks/textures.js';
import { chestStacks, renderChestPanel, panelPlace, chestPanelGeometry, iconCubes, slotIcon } from './materialsPanel.js';
/** @typedef {import('../types.js').Project} Project */
/** @typedef {import('../types.js').PackFiles} PackFiles */
/** @typedef {import('../types.js').GhostModel} GhostModel */

export const STAND_GEOMETRY = 'geometry.armor_stand.ghost';
/** Bottom of the materials panel in model units: just above the armor stand's head. */
export const PANEL_Y = 36;
/** Faces tried, in order, for an item's icon texture (the first one the building has a core for). */
const ICON_FACES = /** @type {const} */ (['south', 'north', 'east', 'west', 'up', 'down']);

/** Smallest box holding both. @param {GhostModel['bounds']} a @param {GhostModel['bounds']} b */
function unionBounds(a, b) {
  return {
    min: /** @type {[number, number, number]} */ (a.min.map((v, i) => Math.min(v, b.min[i]))),
    max: /** @type {[number, number, number]} */ (a.max.map((v, i) => Math.max(v, b.max[i]))),
  };
}

/**
 * Vanilla armor stand geometry (unchanged bones) under STAND_GEOMETRY with large visible bounds.
 * @param {number} width blocks @param {number} height blocks
 */
export function standGeometry(width, height) {
  const g = JSON.parse(JSON.stringify(vanillaGeometry));
  const d = g['minecraft:geometry'][0].description;
  d.identifier = STAND_GEOMETRY;
  d.visible_bounds_width = width;
  d.visible_bounds_height = height;
  d.visible_bounds_offset = [0, height / 2 - 1, 0];
  return g;
}

/**
 * Next version for an export: same UUIDs, patch number + 1.
 * @param {Project} project @returns {Project}
 */
export function bumpVersion(project) {
  const [a, b, c] = project.pack.version;
  return { ...project, pack: { ...project.pack, version: [a, b, c + 1] } };
}

/**
 * Build every file of the pack. Pass the project with the version it should carry
 * (call bumpVersion first when exporting an update).
 * @param {Project} project
 * @returns {{ files: PackFiles, models: Record<string, GhostModel>, warnings: string[] }}
 */
export function buildPack(project) {
  /** @type {PackFiles} */
  const files = {};
  /** @type {string[]} */
  const warnings = [];
  /** @type {Record<string, GhostModel>} */
  const models = {};
  /** @type {Record<string, string>} */
  const textures = {};
  /** @type {Record<string, string>} */
  const geometry = {};
  /** @type {Record<string, string>[]} */
  const controllers = [];
  const json = (/** @type {any} */ o) => JSON.stringify(o);
  // Largest visible bounds of any building, for the stand's own geometry (see standGeometry).
  let boundsW = 0, boundsH = 0;

  const names = project.buildings.map(b => b.name);
  names.forEach((n, i) => {
    const problem = nameProblem(n, names.slice(0, i));
    if (problem) throw new Error(`Building "${n}": ${problem}`);
  });

  for (const b of project.buildings) {
    const model = buildGhost(b.structure, { anchor: b.anchor, shellInset: project.settings?.shellInset });
    models[b.name] = model;
    if (!model.blockCount) { warnings.push(`"${b.name}" has no blocks and was left out.`); continue; }
    if (model.unknown.length) warnings.push(`"${b.name}": unknown blocks shown in magenta: ${model.unknown.join(', ')}`);

    // Materials panel (double-chest style) just above the stand's head, shown when named "<building>:list"
    // (the ghost itself is hidden then). Same height for every build, so huge builds don't push it out of reach.
    // Icons reuse the core geometries (extra bone "list_icons"), so they cost no extra controllers.
    const mats = materials(b.structure);
    files[`materials/${b.name}.txt`] = materialsText(b.name, b.structure);
    const stacks = chestStacks(mats.rows);
    const coreTextures = new Set(model.cores.map(c => c.texture));
    /** @type {Map<string, { texture: string | null, colour: [number, number, number] }>} */
    const icons = new Map();
    for (const [item, entry] of itemBlocks(b.structure)) {
      const t = blockTextures(entry);
      icons.set(item, { texture: ICON_FACES.map(f => t.faces[f]).find(x => coreTextures.has(x)) ?? null, colour: t.colour });
    }
    const panel = renderChestPanel(b.name, stacks, item => (icons.get(item)?.texture ? null : icons.get(item)?.colour ?? null));
    const place = panelPlace(panel.width, panel.layout.height, PANEL_Y);
    /** @type {Map<string, object[]>} */
    const iconsByTexture = new Map();
    stacks.forEach((st, i) => {
      const tex = icons.get(st.item)?.texture;
      if (!tex) return;
      const list = iconsByTexture.get(tex) ?? [];
      list.push(...iconCubes(st.item, slotIcon(panel.layout, i), place));
      iconsByTexture.set(tex, list);
    });
    const allBounds = unionBounds(model.bounds, place.bounds);
    const listName = `${b.name}:list`;

    const vb = visibleBounds(allBounds);
    boundsW = Math.max(boundsW, vb.visible_bounds_width);
    boundsH = Math.max(boundsH, vb.visible_bounds_height);
    const shown = isNameAny(allNames(b.name, model.layerCount));
    /** @type {Record<string, any>} */
    const rc = {};

    // Shell: one geometry + controller with our own atlas texture.
    const atlas = buildAtlas(model.colours);
    const shellTexPath = `textures/ghost/${b.name}_shell`;
    files[`${shellTexPath}.png`] = atlas.png;
    const shellKey = `ghost_${b.name}_shell`;
    textures[shellKey] = shellTexPath;
    const shellId = `geometry.ghost.${b.name}.shell`;
    geometry[shellKey] = shellId;
    const shellGeo = shellGeometry(shellId, model.shells, allBounds, atlas);
    files[`models/entity/ghost/${b.name}/shell.geo.json`] = json(shellGeo);
    const shellCtrl = `controller.render.ghost.${b.name}.shell`;
    rc[shellCtrl] = renderController({ building: b.name, geometryKey: shellKey, textureKey: shellKey, materialKey: SHELL_MATERIAL, bones: boneNames(shellGeo), ignoreLighting: true, showBelow: true, layerCount: model.layerCount });
    controllers.push({ [shellCtrl]: shown });

    // Cores: one geometry + controller per vanilla texture (+ the list icons using that texture).
    for (const core of model.cores) {
      const slug = textureSlug(core.texture);
      const texKey = `ghost_tex_${slug}`;
      textures[texKey] = core.texture;
      const geoKey = `ghost_${b.name}_${slug}`;
      const geoId = `geometry.ghost.${b.name}.${slug}`;
      geometry[geoKey] = geoId;
      const geo = coreGeometry(geoId, core.layers, allBounds);
      const iconCubesHere = iconsByTexture.get(core.texture);
      if (iconCubesHere) geo['minecraft:geometry'][0].bones.push({ name: 'list_icons', pivot: [0, 0, 0], cubes: iconCubesHere });
      files[`models/entity/ghost/${b.name}/${slug}.geo.json`] = json(geo);
      const ctrl = `controller.render.ghost.${b.name}.${slug}`;
      rc[ctrl] = renderController({
        building: b.name, geometryKey: geoKey, textureKey: texKey, materialKey: CORE_MATERIAL, bones: boneNames(geo),
        extraBones: iconCubesHere ? { list_icons: isNameAny([listName]) } : {},
      });
      controllers.push({ [ctrl]: iconCubesHere ? isNameAny([...allNames(b.name, model.layerCount), listName]) : shown });
    }

    // The chest image (frames, slots, counts).
    const listTexPath = `textures/ghost/${b.name}_list`;
    files[`${listTexPath}.png`] = panel.png;
    const listKey = `ghost_${b.name}_list`;
    const listId = `geometry.ghost.${b.name}.list`;
    textures[listKey] = listTexPath;
    geometry[listKey] = listId;
    files[`models/entity/ghost/${b.name}/list.geo.json`] = json(chestPanelGeometry(listId, panel.width, panel.layout.height, place, vb));
    const listCtrl = `controller.render.ghost.${b.name}.list`;
    rc[listCtrl] = {
      geometry: `Geometry.${listKey}`,
      materials: [{ '*': `Material.${CORE_MATERIAL}` }],
      textures: [`Texture.${listKey}`],
      ignore_lighting: true,
    };
    controllers.push({ [listCtrl]: isNameAny([listName]) });

    files[`render_controllers/ghost_${b.name}.render_controllers.json`] = json({ format_version: '1.8.0', render_controllers: rc });
  }

  // The game culls the whole entity using the bounds of its *default* geometry (vanilla: 1.5 blocks),
  // ignoring the ghost geometries' bounds, so the ghost vanished when the stand left the screen.
  // Ship the vanilla stand model under our own identifier with bounds covering every building.
  if (boundsW) {
    files['models/entity/ghost/armor_stand_ghost.geo.json'] = json(standGeometry(boundsW, Math.max(boundsH, 3)));
    geometry.default = STAND_GEOMETRY;
  }

  files['manifest.json'] = JSON.stringify(manifest(project.pack, names), null, 2);
  files['pack_icon.png'] = buildPackIcon();
  files['entity/armor_stand.entity.json'] = JSON.stringify(armorStandEntity({ textures, geometry, controllers }), null, 1);
  files[PROJECT_PATH] = serializeProject(project);
  return { files, models, warnings };
}
