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
