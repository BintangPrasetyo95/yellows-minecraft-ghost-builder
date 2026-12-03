// @ts-check
// UI wiring (DOM only here). Pure work lives in structure/, mesh/ and pack/.
import { countBlocks } from './structure/parse.js';
import { loadStructure } from './structure/java.js';
import { buildGhost } from './mesh/build.js';
import { buildPack, bumpVersion } from './pack/build.js';
import { validatePack } from './pack/validate.js';
import { zipPack, readPackProject, openTexturePack } from './pack/zip.js';
import { newProject, serializeProject, parseProject, DEFAULT_PACK_NAME } from './pack/project.js';
import { loadSavedProject, saveProject, clearSavedProject, loadLegacyPackInfo } from './storage.js';
import { fileKind } from './structure/fileKind.js';
import { nameProblem, nameFromFile } from './pack/names.js';
import { materials, itemLabel } from './blocks/items.js';
/** @typedef {import('./types.js').Project} Project */
/** @typedef {import('./types.js').Building} Building */
/** @typedef {import('./types.js').Anchor} Anchor */

/** @type {any} */ (window).__ghostReady = true;

// Provisional limits from spike S5 (PC). Per pack.
const MAX_CUBES = 20000;
const MAX_CONTROLLERS = 150;

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const status = $('status');
const drop = $('drop');
const filesInput = /** @type {HTMLInputElement} */ ($('files'));
const openPack = /** @type {HTMLInputElement} */ ($('open-pack'));
const cards = $('cards');
const packName = /** @type {HTMLInputElement} */ ($('pack-name'));
const packVersion = $('pack-version');
const downloadBtn = /** @type {HTMLButtonElement} */ ($('download'));
const downloadNote = $('download-note');
const shellSize = /** @type {HTMLSelectElement} */ ($('shell-size'));
const previewWrap = $('preview-wrap');
const previewBox = $('preview');
const previewTitle = $('preview-title');
const layerRange = /** @type {HTMLInputElement} */ ($('layer'));
const layerLabel = $('layer-label');
const newPackBtn = $('new-pack');

/** Building shown in the 3D preview. @type {Building | null} */
let selected = null;
/** @type {{ show: Function, setLayer: Function, setTextures: Function } | null} */
let preview = null;
let previewFailed = false;
/** @type {object | null} */
let shownModel = null;

/** @type {Project} */
let project = freshProject();

/** New project; keeps the pack identity an older version of the page remembered. */
function freshProject() {
  const p = newProject();
  p.settings = {};
  const legacy = loadLegacyPackInfo();
  if (legacy) p.pack = legacy;
  return p;
}

// The project is saved in this browser (IndexedDB) shortly after every change, so it survives a
// reload and later re-exports keep the same pack identity (and replace the old pack in game).
/** @type {ReturnType<typeof setTimeout> | undefined} */
let saveTimer;
let saveWarned = false;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}
async function saveNow() {
  clearTimeout(saveTimer);
  const ok = await saveProject(serializeProject(project));
  if (!ok && !saveWarned) {
    saveWarned = true;
    setStatus("This browser won't let the page save your work, so it will be gone after a reload. Your downloaded pack still contains everything: use Open existing pack to continue later.", true);
  }
}

/**
 * @param {string} tag @param {Record<string, any>} [props] @param {(Node | string)[]} [children]
 * @returns {any}
 */
function h(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) /** @type {any} */ (e)[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...children);
  return e;
}

function setStatus(/** @type {string} */ text, isError = false) {
  status.textContent = text;
  status.className = isError ? 'status error' : 'status';
}

function render() {
  packName.value = project.pack.name;
  packVersion.textContent = project.buildings.length ? `last export v${project.pack.version.join('.')}` : '';
  shellSize.value = String(project.settings?.shellInset ?? 1);
  if (!selected || !project.buildings.includes(selected)) selected = project.buildings[0] ?? null;
  cards.replaceChildren(...project.buildings.map(card));
  updateDownload();
  updatePreview();
  scheduleSave();
}

async function updatePreview() {
  previewWrap.hidden = !selected;
  if (!selected) return;
  const b = selected;
  const m = modelOf(b);
  previewTitle.textContent = b.name || '(unnamed)';
  layerRange.max = String(m.layerCount);
  if (Number(layerRange.value) > m.layerCount) layerRange.value = '0';
  updateLayerLabel();
  if (previewFailed) return;
  if (!preview) {
    try {
      const { createPreview } = await import('./preview/scene.js');
      preview = createPreview(previewBox);
      if (textureReader) preview.setTextures(textureReader);
    } catch (e) {
      previewFailed = true;
      previewBox.replaceChildren(h('p', { class: 'muted', textContent: `3D preview unavailable on this device (${e instanceof Error ? e.message : e}). Everything else still works.` }));
      return;
    }
  }
  if (selected !== b) return; // changed while loading
  if (shownModel !== m) { preview.show(m); shownModel = m; }
  preview.setLayer(Number(layerRange.value));
}

function updateLayerLabel() {
  if (!selected) return;
  const n = Number(layerRange.value);
  const name = selected.name || 'name';
  layerLabel.textContent = n === 0 ? `All layers: stand name "${name}"` : `Layer ${n} of ${layerRange.max}: stand name "${name}:${n}"${n > 1 ? ` (layer ${n - 1} shown faintly)` : ''}`;
}

/** Per-building stats, cached by structure. @type {WeakMap<object, ReturnType<typeof buildGhost>>} */
const modelCache = new WeakMap();
/** @param {Building} b */
function modelOf(b) {
  const inset = project.settings?.shellInset;
  const key = `${b.anchor}|${inset ?? ''}`;
  let m = modelCache.get(b.structure);
  if (!m || /** @type {any} */ (m).key !== key) {
    m = buildGhost(b.structure, { anchor: b.anchor, shellInset: inset });
    /** @type {any} */ (m).key = key;
    modelCache.set(b.structure, m);
  }
  return m;
}

/** @param {Building} b */
function card(b) {
  const m = modelOf(b);
  const others = () => project.buildings.filter(x => x !== b).map(x => x.name);
  const err = h('p', { class: 'err' });
  const showProblem = () => { err.textContent = nameProblem(b.name, others()) ?? ''; };
  const nameInput = h('input', {
    value: b.name, maxLength: 32, autocomplete: 'off', spellcheck: false,
    oninput: () => {
      b.name = nameInput.value.trim().toLowerCase();
      showProblem();
      usage.textContent = usageText(b.name, m.layerCount, project.buildings[0] === b);
      if (b === selected) { previewTitle.textContent = b.name || '(unnamed)'; updateLayerLabel(); }
      scheduleSave();
      updateDownload();
    },
  });
  const anchor = h('select', {
    onchange: () => { b.anchor = /** @type {Anchor} */ (anchor.value); render(); },
  }, [
    h('option', { value: 'centre', textContent: 'Stand in the middle' }),
    h('option', { value: 'front', textContent: 'Build behind the stand' }),
    h('option', { value: 'corner', textContent: 'Stand on a corner' }),
  ]);
  anchor.value = b.anchor;
  const usage = h('p', { class: 'muted' }, [usageText(b.name, m.layerCount, project.buildings[0] === b)]);

  const mats = materials(b.structure);
  const matTable = (/** @type {ReturnType<typeof materials>} */ mm) => h('table', { class: 'mats' }, mm.rows.map(r =>
    h('tr', {}, [h('td', { textContent: itemLabel(r.item) }), h('td', { class: 'num', textContent: r.count.toLocaleString() }), h('td', { class: 'muted', textContent: r.text })])));
  const layerSelect = h('select', {}, Array.from({ length: m.layerCount }, (_, i) => h('option', { value: String(i), textContent: `Layer ${i + 1}` })));
  const layerBox = h('div');
  const showLayer = () => {
    const lm = materials(b.structure, Number(layerSelect.value));
    layerBox.replaceChildren(h('p', { class: 'muted', textContent: lm.total ? `${lm.total.toLocaleString()} items · stand name "${b.name}:${Number(layerSelect.value) + 1}"` : 'Nothing on this layer.' }), matTable(lm));
  };
  layerSelect.addEventListener('change', showLayer);
  showLayer();
  const warn = [];
  if (m.cubeCount > MAX_CUBES) warn.push(h('p', { class: 'warn', textContent: `This building alone is ${m.cubeCount.toLocaleString()} cubes (2 per block). Above ${MAX_CUBES.toLocaleString()} it may lag, on phones even sooner. Split the structure into smaller parts, or use one layer at a time ("${b.name}:3").` }));
  if (m.cores.length + 1 > MAX_CONTROLLERS) warn.push(h('p', { class: 'warn', textContent: `${m.cores.length + 1} textures: above ${MAX_CONTROLLERS} it may lag.` }));
  if (m.unknown.length) warn.push(h('p', { class: 'warn', textContent: `Shown in magenta (unknown): ${m.unknown.join(', ')}` }));
  const skipped = Object.entries(m.skipped);
  if (skipped.length) warn.push(h('p', { class: 'muted', textContent: `Not shown: ${skipped.map(([n, c]) => `${n} × ${c}`).join(', ')}` }));

  showProblem();
  return h('section', { class: b === selected ? 'card selected' : 'card' }, [
    h('div', { class: 'card-head' }, [
      h('label', { class: 'field' }, ['Name ', nameInput]),
      h('label', { class: 'field' }, ['Placement ', anchor]),
      h('button', { class: 'btn secondary small', textContent: b === selected ? 'In preview' : 'Preview', disabled: b === selected, onclick: () => { selected = b; layerRange.value = '0'; render(); previewWrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } }),
      h('label', { class: 'btn secondary small' }, ['Replace file…', h('input', {
        type: 'file', hidden: true,
        onchange: async (/** @type {Event} */ ev) => {
          const input = /** @type {HTMLInputElement} */ (ev.target);
          const f = input.files?.[0];
          if (!f) return;
          try {
            b.structure = await loadStructure(await f.arrayBuffer(), f.name);
            if (b === selected) shownModel = null;
            render();
            setStatus(`Replaced the structure of "${b.name}" with ${f.name}.`);
          } catch (e) { setStatus(`${f.name}: ${e instanceof Error ? e.message : e}`, true); }
        },
      })]),
      h('button', { class: 'btn secondary small', textContent: 'Remove', onclick: () => { project.buildings = project.buildings.filter(x => x !== b); render(); } }),
    ]),
    err,
    h('p', { textContent: `${b.structure.size.join(' × ')} · ${countBlocks(b.structure).toLocaleString()} blocks · ${m.layerCount} layers · ${m.cubeCount.toLocaleString()} cubes · ${m.cores.length + 1} textures` }),
    usage,
    ...warn,
    h('details', {}, [
      h('summary', { textContent: `Materials: ${mats.total.toLocaleString()} items, ${mats.slots} stacks (${mats.shulkers} shulker box${mats.shulkers === 1 ? '' : 'es'})` }),
      matTable(mats),
    ]),
    h('details', {}, [h('summary', { textContent: 'Materials per layer' }), h('label', { class: 'field' }, ['Show ', layerSelect]), layerBox]),
  ]);
}

function usageText(/** @type {string} */ name, /** @type {number} */ layers, first = false) {
  const items = first ? 'Give the stand an egg to show this build, or a feather for its materials (no name needed). ' : '';
  return name ? `${items}Rename the stand "${name}" for the whole build, "${name}:1" … "${name}:${layers}" for one layer (with the shells of the layer below), or "${name}:list" for the materials as double chests above the stand (pose 3: item names list). Pose the stand to step through the build with the materials of each step.` : '';
}

function updateDownload() {
  const names = project.buildings.map(b => b.name);
  const bad = project.buildings.some((b, i) => nameProblem(b.name, names.slice(0, i)) || nameProblem(b.name, names.slice(i + 1)));
  let cubes = 0, controllers = 0;
  for (const b of project.buildings) { const m = modelOf(b); cubes += m.cubeCount; controllers += m.cores.length + 1; }
  downloadBtn.disabled = !project.buildings.length || bad;
  const notes = [];
  if (project.buildings.length) notes.push(`${cubes.toLocaleString()} cubes, ${controllers} textures in total.`);
  if (cubes > MAX_CUBES) notes.push(`Over ${MAX_CUBES.toLocaleString()} cubes: may lag, especially on phones.`);
  if (controllers > MAX_CONTROLLERS) notes.push(`Over ${MAX_CONTROLLERS} textures: may lag.`);
  if (bad) notes.push('Fix the building names first.');
  const [ma, mi, pa] = project.pack.version;
  if (project.buildings.length && pa > 0) notes.push(`Downloads v${ma}.${mi}.${pa + 1}, which replaces v${ma}.${mi}.${pa} in game.`);
  downloadNote.textContent = notes.join(' ');
  downloadNote.className = cubes > MAX_CUBES || controllers > MAX_CONTROLLERS || bad ? 'warn' : 'muted';
}

/** Unique default name. @param {string} file */
function uniqueName(file) {
  const base = nameFromFile(file);
  const taken = new Set(project.buildings.map(b => b.name));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) { const n = `${base.slice(0, 29)}_${i}`; if (!taken.has(n)) return n; }
}

/** @param {FileList | File[] | null} list */
async function addFiles(list) {
  const errors = [];
  for (const f of list ?? []) {
    const k = fileKind(f.name);
    if (k.kind === 'unsupported') { errors.push(k.message ?? f.name); continue; }
    if (k.kind === 'pack') { await openExisting(f); continue; }
    if (f.size === 0) { errors.push(`${f.name}: the file is empty.`); continue; }
    try {
      const structure = await loadStructure(await f.arrayBuffer(), f.name);
      project.buildings.push({ name: uniqueName(f.name), anchor: 'centre', structure });
    } catch (e) {
      errors.push(`${f.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
  render();
  setStatus(errors.length ? errors.join(' ') : 'Ready.', errors.length > 0);
}

async function download() {
  downloadBtn.disabled = true;
  setStatus('Building pack…');
  try {
    project.pack.name = packName.value.trim() || DEFAULT_PACK_NAME;
    const next = bumpVersion(project);
    const { files, warnings } = buildPack(next);
    const problems = validatePack(files);
    if (problems.length) throw new Error(`Pack self-check failed: ${problems.slice(0, 3).join('; ')}`);
    const blob = await zipPack(files);
    project = { ...project, pack: next.pack };
    await saveNow();
    const a = h('a', { href: URL.createObjectURL(blob), download: `${project.pack.name.replace(/[^\w-]+/g, '_')}.mcpack` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    setStatus(`Downloaded v${project.pack.version.join('.')}. ${warnings.join(' ')}`);
  } catch (e) {
    setStatus(e instanceof Error ? e.message : String(e), true);
  }
  render();
}

async function openExisting(/** @type {File} */ file) {
  try {
    const p = await readPackProject(file);
    if (project.buildings.length && !confirm('Replace the buildings on this page with the ones from the pack?')) return;
    project = p;
    selected = null;
    render();
    await saveNow();
    setStatus(`Opened "${p.pack.name}" v${p.pack.version.join('.')} with ${p.buildings.length} building(s). Add or change buildings, then download to update it.`);
  } catch (e) {
    setStatus(e instanceof Error ? e.message : String(e), true);
  }
}

packName.addEventListener('input', () => { project.pack.name = packName.value; });
shellSize.addEventListener('change', () => { project.settings = { ...project.settings, shellInset: Number(shellSize.value) }; render(); });
// Textured preview from the user's own resource pack (kept in memory only).
const texInput = /** @type {HTMLInputElement} */ ($('tex-pack'));
const texOff = /** @type {HTMLButtonElement} */ ($('tex-off'));
const texNote = $('tex-note');
const texNoteDefault = texNote.textContent;
/** @type {((path: string) => Promise<any>) | null} */
let textureReader = null;
texInput.addEventListener('change', async () => {
  const f = texInput.files?.[0];
  texInput.value = '';
  if (!f) return;
  texNote.textContent = `Reading ${f.name}…`;
  try {
    const pack = await openTexturePack(f);
    textureReader = pack.read;
    preview?.setTextures(textureReader);
    texNote.textContent = `Textures from "${pack.name}". Blocks it has no texture for keep their colour.`;
    texOff.hidden = false;
  } catch (e) {
    texNote.textContent = e instanceof Error ? e.message : String(e);
  }
});
texOff.addEventListener('click', () => {
  textureReader = null;
  preview?.setTextures(null);
  texOff.hidden = true;
  texNote.textContent = texNoteDefault;
});

layerRange.addEventListener('input', () => { updateLayerLabel(); preview?.setLayer(Number(layerRange.value)); });
downloadBtn.addEventListener('click', download);
openPack.addEventListener('change', () => { if (openPack.files?.[0]) openExisting(openPack.files[0]); openPack.value = ''; });
filesInput.addEventListener('change', () => { addFiles(filesInput.files); filesInput.value = ''; });
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('over');
  addFiles([...(e.dataTransfer?.files ?? [])]);
});
newPackBtn.addEventListener('click', async () => {
  if (project.buildings.length && !confirm('Start a new, empty pack? The buildings on this page will be cleared. (Packs you already downloaded keep everything and can be reopened.)')) return;
  await clearSavedProject();
  project = newProject();
  project.settings = {};
  selected = null;
  render();
  setStatus('New pack started. It gets a new ID, so in game it installs next to your old Ghost Builder pack: use only one at a time.');
});

(async () => {
  const saved = await loadSavedProject();
  if (saved) {
    try {
      project = parseProject(saved);
      render();
      setStatus(project.buildings.length ? `Welcome back: restored "${project.pack.name}" with ${project.buildings.length} building(s).` : 'Ready. Add .mcstructure (Bedrock) or .schem / .litematic / .nbt (Java) files to start.');
      return;
    } catch { /* damaged save: start fresh */ }
  }
  render();
  setStatus('Ready. Add .mcstructure (Bedrock) or .schem / .litematic / .nbt (Java) files to start.');
})();
