// @ts-check
// Naming rules shared by the pack writer and the UI.

export const NAME_RE = /^[a-z0-9_]{1,32}$/;
/** Name suffixes with a meaning; a building can't be called this. */
const RESERVED = new Set(['list']);

/**
 * Problem with a building name, or null if it's fine.
 * @param {string} name @param {string[]} [others] names of the other buildings
 */
export function nameProblem(name, others = []) {
  if (!name) return 'Give the building a name.';
  if (!NAME_RE.test(name)) return 'Use only lowercase letters a–z, digits and _ (max 32).';
  if (RESERVED.has(name)) return `"${name}" is reserved.`;
  if (others.includes(name)) return `Another building is already called "${name}".`;
  return null;
}

/** Turn a file name into a valid default building name. @param {string} fileName */
export function nameFromFile(fileName) {
  const base = fileName.replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  return (base || 'building').slice(0, 32);
}

/** Texture path → identifier-safe slug. "textures/blocks/candles/green_candle" → "candles_green_candle" */
export function textureSlug(/** @type {string} */ path) {
  return path.replace(/^textures\/blocks\//, '').replace(/[^a-z0-9_]+/gi, '_').toLowerCase();
}

/** Molang: the armor stand's pose (0–12), synced by the game (spike S6). */
export const POSE = 'variable.armor_stand.pose_index';

/** Molang: true when the stand's name is any of these. @param {string[]} names */
export function isNameAny(names) {
  return `query.is_name_any(${names.map(n => `'${n}'`).join(', ')})`;
}

/** Items that show the pack's first building without naming the stand: egg = ghost, feather = materials. */
export const BUILD_ITEM = 'minecraft:egg';
export const LIST_ITEM = 'minecraft:feather';

/**
 * Molang: the stand holds this item in either hand (same query the vanilla armor stand uses for
 * the heavy core). @param {string} item e.g. "minecraft:egg"
 */
export function holds(item) {
  return `(query.is_item_name_any('slot.weapon.mainhand', '${item}') || query.is_item_name_any('slot.weapon.offhand', '${item}'))`;
}

/**
 * Like isNameAny, but a name can also have an alias condition (e.g. "house" ↔ holding an egg).
 * @param {string[]} names @param {Record<string, string>} [aliases] name → Molang condition
 */
export function whenNamed(names, aliases = {}) {
  const extra = names.filter(n => aliases[n]).map(n => aliases[n]);
  return extra.length ? `(${[isNameAny(names), ...extra].join(' || ')})` : isNameAny(names);
}

/** Every name that shows something of a building with `layerCount` layers. */
export function allNames(/** @type {string} */ building, /** @type {number} */ layerCount) {
  return [building, ...Array.from({ length: layerCount }, (_, i) => `${building}:${i + 1}`)];
}
