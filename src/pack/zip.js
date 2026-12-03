// @ts-check
// The only module that uses JSZip (browser).
import JSZip from 'jszip';
import { PROJECT_PATH, parseProject, ProjectError } from './project.js';
/** @typedef {import('../types.js').PackFiles} PackFiles */
/** @typedef {import('../types.js').Project} Project */

/** @param {PackFiles} files @returns {Promise<Blob>} */
export async function zipPack(files) {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/zip' });
}

/**
 * Read the project out of a previously exported .mcpack.
 * @param {Blob} file @returns {Promise<Project>}
 */
export async function readPackProject(file) {
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new ProjectError('This file is not a .mcpack (zip) file.'); }
  // Accept the project at the root or one folder down (some tools re-zip packs inside a folder).
  const entry = zip.file(PROJECT_PATH) ?? zip.file(new RegExp(`^[^/]+/${PROJECT_PATH.replace('.', '\\.')}$`))[0];
  if (!entry) throw new ProjectError("This pack wasn't made by Ghost Builder (no project file inside), so it can't be updated.");
  return parseProject(await entry.async('string'));
}

/**
 * Open a resource pack (.mcpack / .zip) for the textured preview. Nothing is stored or copied
 * into the generated pack; textures are read on demand and only shown in the page.
 * @param {Blob} file
 * @returns {Promise<{ name: string, read: (path: string) => Promise<{ ext: 'png' | 'tga', bytes: Uint8Array } | null> }>}
 */
export async function openTexturePack(file) {
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new Error('This file is not a resource pack (.mcpack or .zip).'); }
  // The pack root is the folder holding manifest.json (packs are sometimes zipped inside a folder).
  const manifests = zip.file(/(^|\/)manifest\.json$/).map(f => f.name).sort((a, b) => a.length - b.length);
  if (!manifests.length) throw new Error('No manifest.json inside: this is not a resource pack.');
  const root = manifests[0].slice(0, -'manifest.json'.length);
  if (!Object.keys(zip.files).some(n => n.startsWith(`${root}textures/blocks/`))) {
    throw new Error('This pack has no block textures (textures/blocks).');
  }
  let name = file instanceof File ? file.name : 'texture pack';
  try {
    const m = JSON.parse(await /** @type {JSZip.JSZipObject} */ (zip.file(manifests[0])).async('string'));
    if (typeof m?.header?.name === 'string') name = m.header.name;
  } catch { /* keep the file name */ }
  return {
    name,
    async read(path) {
      for (const ext of /** @type {const} */ (['png', 'tga'])) {
        const f = zip.file(`${root}${path}.${ext}`);
        if (f) return { ext, bytes: await f.async('uint8array') };
      }
      return null;
    },
  };
}
