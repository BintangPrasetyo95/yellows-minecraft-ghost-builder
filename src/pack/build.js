// @ts-check
// Project → all files of the resource pack (pure; zipping happens in zip.js).
import { buildGhost } from '../mesh/build.js';
import { buildAtlas, buildPackIcon } from './atlas.js';
import { coreGeometry, shellGeometry, boneNames, visibleBounds } from './geometry.js';
import vanillaGeometry from '../data/vanillaArmorStandGeometry.js';
import { renderController } from './renderControllers.js';
import { armorStandEntity, CORE_MATERIAL, SHELL_MATERIAL } from './armorStandEntity.js';
import { manifest } from './manifest.js';
import { carriedTexture } from './carried.js';
import { serializeProject, PROJECT_PATH } from './project.js';
import { nameProblem, textureSlug, whenNamed, holds, allNames, POSE, BUILD_ITEM, LIST_ITEM } from './names.js';
import { materials, materialsText, itemBlocks, itemLabel } from '../blocks/items.js';
import { blockTextures } from '../blocks/textures.js';
import { chestStacks, chestCount, chestTitle, nameRow, renderPanelTexture, panelCubes, iconBoxes, ICON_FACES_3D, ICON_FLATTEN } from './materialsPanel.js';
/** @typedef {import('../types.js').Project} Project */
/** @typedef {import('../types.js').PackFiles} PackFiles */
/** @typedef {import('../types.js').GhostModel} GhostModel */
/** @typedef {[number, number, number]} RGB */

export const STAND_GEOMETRY = 'geometry.armor_stand.ghost';
/** Always-on animation that flattens the 3D chest icons onto the panel (see ICON_FLATTEN). */
export const ICON_ANIMATION = 'animation.ghost.flat_icons';
/** Bottom of the materials panel in model units: just above the armor stand's head. */
export const PANEL_Y = 36;
/** Faces tried, in order, for an item's icon texture (the first one the building has a core for). */
const ICON_FACES = /** @type {const} */ (['south', 'north', 'east', 'west', 'up', 'down']);

/** Pose steps that build the ghost up under the plain name: poses 2–12. */
export const POSE_STEPS = 11;
/** Pose of a "<building>:list" stand that shows the names list instead of the chests. */
export const NAMES_POSE = 3;

/**
 * Pose steps for a building with `layerCount` layers: step s (pose s+1) shows layers 1..top, the
 * top rising in equal parts to 100%. With fewer layers than steps some steps repeat the one before;
 * those are merged, so each step lists the poses it covers and the layers it adds.
 * @param {number} layerCount
 * @returns {{ steps: { from: number, to: number, poses: [number, number] }[], poseFrom: number[] }}
 *   from/to: 1-based layers the step adds; poseFrom[n-1]: first pose that shows layer n
 */
export function poseSteps(layerCount) {
  /** @type {{ from: number, to: number, poses: [number, number] }[]} */
  const steps = [];
  const poseFrom = Array(layerCount).fill(2);
  let prev = 0;
  for (let s = 1; s <= POSE_STEPS; s++) {
    const top = Math.ceil((s * layerCount) / POSE_STEPS), pose = s + 1;
    if (top <= prev) { if (steps.length) steps[steps.length - 1].poses[1] = pose; continue; }
    for (let n = prev + 1; n <= top; n++) poseFrom[n - 1] = pose;
    steps.push({ from: prev + 1, to: top, poses: [pose, pose] });
    prev = top;
  }
  return { steps, poseFrom };
}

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
  /** Building shown by the held items (the first one with blocks). @type {string | null} */
  let itemBuilding = null;
  /** Icon bone names (shared by every building), flattened by ICON_ANIMATION. */
  const iconBoneNames = new Set();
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

    // Materials panels (double-chest style) just above the stand's head; the same height for every
    // build, so huge builds don't push them out of reach. Shown:
    //   "<b>:list" pose 0 → whole build, chests side by side; pose 3 → names list ("GREEN CANDLE X1708"
    //   with icon); any other pose → chests stacked vertically
    //   "<b>" pose 1 → whole ghost + whole-build chests; poses 2–12 → ghost built up step by step,
    //   with the chests for the layers that step adds.
    // Icons ride in the core geometries (extra bones), so they cost no extra controllers.
    const listName = `${b.name}:list`;
    // The pack's first building also shows without a name: egg in hand = "<b>", feather = "<b>:list".
    /** @type {Record<string, string>} */
    const aliases = itemBuilding === null ? { [b.name]: holds(BUILD_ITEM), [listName]: holds(LIST_ITEM) } : {};
    if (itemBuilding === null) itemBuilding = b.name;
    const named = (/** @type {string[]} */ n) => whenNamed(n, aliases);
    const { steps, poseFrom } = poseSteps(model.layerCount);
    files[`materials/${b.name}.txt`] = materialsText(b.name, b.structure);
    const coreTextures = new Set(model.cores.map(c => c.texture));
    /** @type {RGB[]} */
    const flatColours = [];
    /** @type {Map<string, import('./materialsPanel.js').Icon>} */
    const icons = new Map();
    for (const [item, entry] of itemBlocks(b.structure)) {
      const t = blockTextures(entry);
      const boxes = iconBoxes(item, entry);
      const tex = ICON_FACES.map(f => t.faces[f]).find(x => coreTextures.has(x));
      if (boxes && ICON_FACES_3D.every(f => coreTextures.has(t.faces[f]))) icons.set(item, { boxes, faces: t.faces });
      else if (tex) icons.set(item, { texture: tex });
      else { icons.set(item, { colour: flatColours.length }); flatColours.push(t.colour); }
    }
    /** @type {string[]} */
    const titles = [];
    const titleIndex = (/** @type {string} */ t) => { let i = titles.indexOf(t); if (i < 0) { i = titles.push(t) - 1; } return i; };
    const titlesFor = (/** @type {number} */ n, /** @type {string} */ extra) => Array.from({ length: n }, (_, k) => titleIndex(chestTitle(b.name, extra, k, n)));
    const wholeRows = materials(b.structure).rows;
    const whole = chestStacks(wholeRows);
    const total = wholeRows.reduce((n, r) => n + r.count, 0);
    /** @type {{ bone: string, cond: string, spec: import('./materialsPanel.js').PanelSpec }[]} */
    const panels = [
      { bone: 'full', cond: `(${named([listName])} && ${POSE} == 0) || (${named([b.name])} && ${POSE} == 1)`, spec: { stacks: whole, mode: 'side', titles: titlesFor(chestCount(whole.length), '') } },
      { bone: 'full_v', cond: `${named([listName])} && ${POSE} != 0 && ${POSE} != ${NAMES_POSE}`, spec: { stacks: whole, mode: 'stacked', titles: titlesFor(chestCount(whole.length), '') } },
      { bone: 'names', cond: `${named([listName])} && ${POSE} == ${NAMES_POSE}`, spec: {
        mode: 'names', heading: titleIndex(chestTitle(b.name, `${total} ITEMS`, 0, 1)),
        rows: wholeRows.map(r => ({ item: r.item, text: titleIndex(nameRow(itemLabel(r.item), r.count)) })),
      } },
      ...steps.map((st, j) => {
        const stacks = chestStacks(materials(b.structure, st.from - 1, st.to - 1).rows);
        const pct = `${Math.round((st.to / model.layerCount) * 100)}%`;
        const [p0, p1] = st.poses;
        const when = p0 === p1 ? `${POSE} == ${p0}` : `${POSE} >= ${p0} && ${POSE} <= ${p1}`;
        return { bone: `step_${j + 1}`, cond: `${named([b.name])} && ${when}`, spec: { stacks, mode: /** @type {'side'} */ ('side'), titles: titlesFor(chestCount(stacks.length), pct) } };
      }),
    ];
    const panelTex = renderPanelTexture(titles, flatColours);
    /** @type {object[]} */
    const listBones = [];
    /** @type {Map<string, object[]>} icon bones per core texture */
    const iconBones = new Map();
    /** @type {Record<string, string>} */
    const iconConds = {};
    let allBounds = model.bounds;
    for (const p of panels) {
      const c = panelCubes(p.spec, PANEL_Y, titles.length, item => icons.get(item) ?? null);
      listBones.push({ name: `list_${p.bone}`, pivot: [0, 0, 0], cubes: c.panel });
      iconConds[`icons_${p.bone}`] = p.cond;
      iconBoneNames.add(`icons_${p.bone}`);
      for (const [tex, cubes] of c.icons) {
        const list = iconBones.get(tex) ?? [];
        list.push({ name: `icons_${p.bone}`, pivot: [0, 0, 0], cubes });
        iconBones.set(tex, list);
      }
      allBounds = unionBounds(allBounds, c.bounds);
    }

    const vb = visibleBounds(allBounds);
    boundsW = Math.max(boundsW, vb.visible_bounds_width);
    boundsH = Math.max(boundsH, vb.visible_bounds_height);
    const shown = named(allNames(b.name, model.layerCount));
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
    rc[shellCtrl] = renderController({ building: b.name, geometryKey: shellKey, textureKey: shellKey, materialKey: SHELL_MATERIAL, bones: boneNames(shellGeo), ignoreLighting: true, showBelow: true, layerCount: model.layerCount, poseFrom, aliases });
    controllers.push({ [shellCtrl]: shown });

    // Cores: one geometry + controller per vanilla texture (+ the list icons using that texture).
    for (const core of model.cores) {
      const slug = textureSlug(core.texture);
      const texKey = `ghost_tex_${slug}`;
      // Leaves, grass… are grey in the files: use vanilla's pre-coloured carried version (see carried.js).
      textures[texKey] = carriedTexture(core.texture);
      const geoKey = `ghost_${b.name}_${slug}`;
      const geoId = `geometry.ghost.${b.name}.${slug}`;
      geometry[geoKey] = geoId;
      const geo = coreGeometry(geoId, core.layers, allBounds);
      const extra = iconBones.get(core.texture) ?? [];
      geo['minecraft:geometry'][0].bones.push(...extra);
      files[`models/entity/ghost/${b.name}/${slug}.geo.json`] = json(geo);
      const ctrl = `controller.render.ghost.${b.name}.${slug}`;
      rc[ctrl] = renderController({
        building: b.name, geometryKey: geoKey, textureKey: texKey, materialKey: CORE_MATERIAL, bones: boneNames(geo), poseFrom, aliases,
        extraBones: Object.fromEntries(extra.map(bone => [bone.name, iconConds[bone.name]])),
      });
      controllers.push({ [ctrl]: extra.length ? named([...allNames(b.name, model.layerCount), listName]) : shown });
    }

    // The panels: one texture, one geometry with a bone per panel, one controller.
    const listTexPath = `textures/ghost/${b.name}_list`;
    files[`${listTexPath}.png`] = panelTex.png;
    const listKey = `ghost_${b.name}_list`;
    const listId = `geometry.ghost.${b.name}.list`;
    textures[listKey] = listTexPath;
    geometry[listKey] = listId;
    files[`models/entity/ghost/${b.name}/list.geo.json`] = json({
      format_version: '1.12.0',
      'minecraft:geometry': [{ description: { identifier: listId, texture_width: panelTex.width, texture_height: panelTex.height, ...vb }, bones: listBones }],
    });
    const listCtrl = `controller.render.ghost.${b.name}.list`;
    rc[listCtrl] = {
      geometry: `Geometry.${listKey}`,
      materials: [{ '*': `Material.${CORE_MATERIAL}` }],
      textures: [`Texture.${listKey}`],
      ignore_lighting: true,
      part_visibility: [{ '*': false }, ...panels.map(p => ({ [`list_${p.bone}`]: p.cond }))],
    };
    controllers.push({ [listCtrl]: named([b.name, listName]) });

    files[`render_controllers/ghost_${b.name}.render_controllers.json`] = json({ format_version: '1.8.0', render_controllers: rc });
  }

  // The game culls the whole entity using the bounds of its *default* geometry (vanilla: 1.5 blocks),
  // ignoring the ghost geometries' bounds, so the ghost vanished when the stand left the screen.
  // Ship the vanilla stand model under our own identifier with bounds covering every building.
  if (boundsW) {
    files['models/entity/ghost/armor_stand_ghost.geo.json'] = json(standGeometry(boundsW, Math.max(boundsH, 3)));
    geometry.default = STAND_GEOMETRY;
  }

  files['manifest.json'] = JSON.stringify(manifest(project.pack, names, itemBuilding), null, 2);
  files['pack_icon.png'] = buildPackIcon();
  /** @type {Record<string, string>} */
  const animations = {};
  if (iconBoneNames.size) {
    files['animations/ghost_icons.animation.json'] = JSON.stringify({
      format_version: '1.8.0',
      animations: { [ICON_ANIMATION]: { loop: true, bones: Object.fromEntries([...iconBoneNames].sort().map(n => [n, { scale: [1, 1, ICON_FLATTEN] }])) } },
    }, null, 1);
    animations.ghost_flat_icons = ICON_ANIMATION;
  }
  files['entity/armor_stand.entity.json'] = JSON.stringify(armorStandEntity({ textures, geometry, controllers, animations }), null, 1);
  files[PROJECT_PATH] = serializeProject(project);
  return { files, models, warnings };
}
