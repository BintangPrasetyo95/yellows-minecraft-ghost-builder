// @ts-check
// Vanilla armor stand client entity + ghost additions. Vanilla fields are kept untouched.
import vanilla from '../data/vanillaArmorStand.js';

export const CORE_MATERIAL = 'ghost_core';
export const SHELL_MATERIAL = 'ghost_shell';

/**
 * @param {object} add
 * @param {Record<string, string>} add.textures      key → texture path
 * @param {Record<string, string>} add.geometry      key → geometry identifier
 * @param {Record<string, string>[]} add.controllers [{ "controller.render.ghost.x": "<molang>" }]
 * @param {Record<string, string>} [add.animations] key → animation id, run always (added to scripts.animate)
 * @param {Record<string, string>} [add.materials]  extra key → vanilla material
 */
export function armorStandEntity({ textures, geometry, controllers, animations = {}, materials = {} }) {
  const entity = JSON.parse(JSON.stringify(vanilla));
  const d = entity['minecraft:client_entity'].description;
  Object.assign(d.materials, { [CORE_MATERIAL]: 'entity_alphatest', [SHELL_MATERIAL]: 'entity_alphablend' }, materials);
  Object.assign(d.textures, textures);
  Object.assign(d.geometry, geometry);
  d.render_controllers.push(...controllers);
  Object.assign(d.animations, animations);
  d.scripts.animate.push(...Object.keys(animations));
  return entity;
}
