// @ts-check
// What kind of file the user dropped, by name, with a clear message for the ones we can't use.

/**
 * @param {string} fileName
 * @returns {{ kind: 'structure' | 'pack' | 'unsupported', message?: string }}
 */
export function fileKind(fileName) {
  const ext = (fileName.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
  switch (ext) {
    case 'mcstructure':
      return { kind: 'structure' };
    case 'mcpack':
    case 'zip':
      return { kind: 'pack' };
    case 'schem':
    case 'schematic':
    case 'litematic':
    case 'nbt':
      return { kind: 'unsupported', message: `${fileName}: this is a Java Edition file. Only Bedrock .mcstructure files are supported (export one with a Structure Block in Bedrock).` };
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
