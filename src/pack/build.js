// @ts-check
// Project → all files of the resource pack (pure; zipping happens in zip.js).
import { buildGhost } from '../mesh/build.js';
import { buildAtlas, buildPackIcon } from './atlas.js';
import { coreGeometry, shellGeometry, boneNames } from './geometry.js';
import { renderController } from './renderControllers.js';
import { armorStandEntity, CORE_MATERIAL, SHELL_MATERIAL } from './armorStandEntity.js';
import { manifest } from './manifest.js';
import { serializeProject, PROJECT_PATH } from './project.js';
import { nameProblem, textureSlug, isNameAny, allNames } from './names.js';
import { materials, materialsText } from '../blocks/items.js';
import { renderPanel, panelGeometry } from './materialsPanel.js';
/** @typedef {import('../types.js').Project} Project */
/** @typedef {import('../types.js').PackFiles} PackFiles */
/** @typedef {import('../types.js').GhostModel} GhostModel */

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
    const shellGeo = shellGeometry(shellId, model.shells, model.bounds, atlas);
    files[`models/entity/ghost/${b.name}/shell.geo.json`] = json(shellGeo);
    const shellCtrl = `controller.render.ghost.${b.name}.shell`;
    rc[shellCtrl] = renderController({ building: b.name, geometryKey: shellKey, textureKey: shellKey, materialKey: SHELL_MATERIAL, bones: boneNames(shellGeo), ignoreLighting: true });
    controllers.push({ [shellCtrl]: shown });

    // Cores: one geometry + controller per vanilla texture.
    for (const core of model.cores) {
      const slug = textureSlug(core.texture);
      const texKey = `ghost_tex_${slug}`;
      textures[texKey] = core.texture;
      const geoKey = `ghost_${b.name}_${slug}`;
      const geoId = `geometry.ghost.${b.name}.${slug}`;
      geometry[geoKey] = geoId;
      const geo = coreGeometry(geoId, core.layers, model.bounds);
      files[`models/entity/ghost/${b.name}/${slug}.geo.json`] = json(geo);
      const ctrl = `controller.render.ghost.${b.name}.${slug}`;
      rc[ctrl] = renderController({ building: b.name, geometryKey: geoKey, textureKey: texKey, materialKey: CORE_MATERIAL, bones: boneNames(geo) });
      controllers.push({ [ctrl]: shown });
    }
    // Materials list: text file + a panel above the stand when it's named "<building>:list".
    const mats = materials(b.structure);
    files[`materials/${b.name}.txt`] = materialsText(b.name, b.structure);
    const panel = renderPanel(b.name, mats);
    const listTexPath = `textures/ghost/${b.name}_list`;
    files[`${listTexPath}.png`] = panel.png;
    const listKey = `ghost_${b.name}_list`;
    const listId = `geometry.ghost.${b.name}.list`;
    textures[listKey] = listTexPath;
    geometry[listKey] = listId;
    files[`models/entity/ghost/${b.name}/list.geo.json`] = json(panelGeometry(listId, panel.width, panel.height));
    const listCtrl = `controller.render.ghost.${b.name}.list`;
    rc[listCtrl] = {
      geometry: `Geometry.${listKey}`,
      materials: [{ '*': `Material.${SHELL_MATERIAL}` }],
      textures: [`Texture.${listKey}`],
      ignore_lighting: true,
    };
    controllers.push({ [listCtrl]: isNameAny([`${b.name}:list`]) });

    files[`render_controllers/ghost_${b.name}.render_controllers.json`] = json({ format_version: '1.8.0', render_controllers: rc });
  }

  files['manifest.json'] = JSON.stringify(manifest(project.pack, names), null, 2);
  files['pack_icon.png'] = buildPackIcon();
  files['entity/armor_stand.entity.json'] = JSON.stringify(armorStandEntity({ textures, geometry, controllers }), null, 1);
  files[PROJECT_PATH] = serializeProject(project);
  return { files, models, warnings };
}
