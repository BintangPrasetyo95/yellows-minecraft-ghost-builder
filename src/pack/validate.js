// @ts-check
// Pack self-check: every JSON parses and every key the entity / controllers reference exists.
/** @typedef {import('../types.js').PackFiles} PackFiles */

/**
 * @param {PackFiles} files
 * @returns {string[]} problems (empty = OK)
 */
export function validatePack(files) {
  const problems = [];
  /** @type {Record<string, any>} */
  const parsed = {};
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.json')) continue;
    if (typeof content !== 'string') { problems.push(`${path}: not text`); continue; }
    try { parsed[path] = JSON.parse(content); } catch (e) { problems.push(`${path}: invalid JSON`); }
  }
  for (const req of ['manifest.json', 'entity/armor_stand.entity.json']) if (!parsed[req]) problems.push(`missing ${req}`);
  if (problems.length) return problems;

  const d = parsed['entity/armor_stand.entity.json']['minecraft:client_entity'].description;
  const geoIds = new Set();
  const controllers = {};
  for (const [path, j] of Object.entries(parsed)) {
    if (path.startsWith('models/')) for (const g of j['minecraft:geometry'] ?? []) geoIds.add(g.description.identifier);
    if (path.startsWith('render_controllers/')) Object.assign(controllers, j.render_controllers);
  }
  for (const [key, id] of Object.entries(d.geometry)) {
    if (id !== 'geometry.armor_stand' && !geoIds.has(id)) problems.push(`entity geometry "${key}" → missing ${id}`);
  }
  for (const [key, path] of Object.entries(d.textures)) {
    const p = /** @type {string} */ (path);
    if (p.startsWith('textures/ghost/') && !files[`${p}.png`]) problems.push(`entity texture "${key}" → missing ${p}.png`);
  }
  for (const entry of d.render_controllers) {
    const name = typeof entry === 'string' ? entry : Object.keys(entry)[0];
    if (name === 'controller.render.armor_stand') continue;
    const c = /** @type {any} */ (controllers)[name];
    if (!c) { problems.push(`entity controller ${name} not defined`); continue; }
    const ref = (/** @type {string} */ s, /** @type {string} */ kind, /** @type {Record<string, any>} */ table) => {
      const k = s.split('.')[1];
      if (!(k in table)) problems.push(`${name}: ${kind} "${k}" not in entity`);
    };
    ref(c.geometry, 'geometry', d.geometry);
    c.textures.forEach((/** @type {string} */ t) => ref(t, 'texture', d.textures));
    c.materials.forEach((/** @type {Record<string, string>} */ m) => Object.values(m).forEach(v => ref(v, 'material', d.materials)));
  }
  return problems;
}
