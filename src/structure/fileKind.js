// @ts-check
// What kind of file the user dropped, by name, with a clear message for the ones we can't use.

/**
 * @param {string} fileName
 * @returns {{ kind: 'structure' | 'pack' | 'unsupported', message?: string }}
 * 'structure' covers Bedrock .mcstructure and Java .schem / .litematic / structure .nbt.
 */
export function fileKind(fileName) {
  const ext = (fileName.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
  switch (ext) {
    case 'mcstructure':
    case 'schem':
    case 'litematic':
    case 'nbt':
      return { kind: 'structure' };
    case 'mcpack':
    case 'zip':
      return { kind: 'pack' };
    case 'schematic':
      return { kind: 'unsupported', message: `${fileName}: this is an old MCEdit .schematic (from before Minecraft 1.13), which is not supported. Re-save it as .schem with WorldEdit, or export a .mcstructure in Bedrock.` };
    case 'mcworld':
    case 'mctemplate':
      return { kind: 'unsupported', message: `${fileName}: this is a whole world. Use a Structure Block in Bedrock to export the build as a .mcstructure file.` };
    case 'mcaddon':
      return { kind: 'unsupported', message: `${fileName}: this is an add-on, not a structure or a Ghost Builder pack.` };
    default:
      // Unknown or missing extension (phones sometimes rename downloads): try it as a structure.
      return { kind: 'structure' };
  }
}
