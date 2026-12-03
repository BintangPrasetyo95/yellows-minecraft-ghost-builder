// @ts-check
// UI wiring. M1/M2: confirm libraries load and show what's inside dropped .mcstructure files.
import * as THREE from 'three';
import JSZip from 'jszip';
import { parseStructure, countBlocks } from './structure/parse.js';

/** @type {any} */ (window).__ghostReady = true;

const status = /** @type {HTMLElement} */ (document.getElementById('status'));
const drop = /** @type {HTMLLabelElement} */ (document.getElementById('drop'));
const input = /** @type {HTMLInputElement} */ (document.getElementById('files'));
const cards = /** @type {HTMLElement} */ (document.getElementById('cards'));

status.textContent = `Ready (three.js r${THREE.REVISION}, JSZip ${JSZip.version}).`;

/** @param {string} tag @param {string} [text] @param {string} [cls] */
function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

/** @param {File} file */
async function show(file) {
  const card = el('section', undefined, 'card');
  card.append(el('h2', file.name));
  try {
    const s = parseStructure(await file.arrayBuffer());
    const counts = new Map();
    for (const b of s.blocks) if (b >= 0) counts.set(s.palette[b].name, (counts.get(s.palette[b].name) ?? 0) + 1);
    counts.delete('minecraft:air');
    counts.delete('minecraft:structure_void');
    card.append(el('p', `Size ${s.size.join(' × ')} · ${countBlocks(s).toLocaleString()} blocks · ${counts.size} block types`));
    const ul = el('ul');
    for (const [name, n] of [...counts].sort((a, b) => b[1] - a[1])) ul.append(el('li', `${name.replace(/^minecraft:/, '')} × ${n}`));
    card.append(ul);
  } catch (e) {
    card.append(el('p', e instanceof Error ? e.message : String(e), 'err'));
  }
  cards.prepend(card);
}

/** @param {FileList | null} list */
function handle(list) {
  for (const f of list ?? []) show(f);
}

input.addEventListener('change', () => { handle(input.files); input.value = ''; });
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('over');
  handle(e.dataTransfer?.files ?? null);
});
