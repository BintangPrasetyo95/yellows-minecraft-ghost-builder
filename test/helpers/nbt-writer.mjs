// Test-only NBT writer (little-endian by default, big-endian for Java files) for building synthetic fixtures.
// Values are tagged explicitly: t.int(5), t.list(TAG.Int, [...]), t.compound({...}) ...
import { TAG } from '../../src/nbt/reader.js';

export const t = {
  byte: v => ({ type: TAG.Byte, v }),
  short: v => ({ type: TAG.Short, v }),
  int: v => ({ type: TAG.Int, v }),
  long: v => ({ type: TAG.Long, v: BigInt(v) }),
  float: v => ({ type: TAG.Float, v }),
  double: v => ({ type: TAG.Double, v }),
  string: v => ({ type: TAG.String, v }),
  byteArray: v => ({ type: TAG.ByteArray, v }),
  intArray: v => ({ type: TAG.IntArray, v }),
  longArray: v => ({ type: TAG.LongArray, v: v.map(BigInt) }),
  list: (elemType, items) => ({ type: TAG.List, elemType, v: items }),
  compound: obj => ({ type: TAG.Compound, v: obj }),
};

/** Write a named root tag. */
export function writeNbt(root, name = '', { littleEndian = true } = {}) {
  const le = littleEndian;
  const out = [];
  const b = n => { const a = new Uint8Array(n); out.push(a); return new DataView(a.buffer); };
  const str = s => { const e = new TextEncoder().encode(s); b(2).setUint16(0, e.length, le); out.push(e); };
  const payload = tag => {
    const { type, v } = tag;
    switch (type) {
      case TAG.Byte: b(1).setInt8(0, v); break;
      case TAG.Short: b(2).setInt16(0, v, le); break;
      case TAG.Int: b(4).setInt32(0, v, le); break;
      case TAG.Long: b(8).setBigInt64(0, v, le); break;
      case TAG.Float: b(4).setFloat32(0, v, le); break;
      case TAG.Double: b(8).setFloat64(0, v, le); break;
      case TAG.String: str(v); break;
      case TAG.ByteArray: b(4).setInt32(0, v.length, le); out.push(Uint8Array.from(v, x => x & 255)); break;
      case TAG.IntArray: { b(4).setInt32(0, v.length, le); const d = b(4 * v.length); v.forEach((x, i) => d.setInt32(i * 4, x, le)); break; }
      case TAG.LongArray: { b(4).setInt32(0, v.length, le); const d = b(8 * v.length); v.forEach((x, i) => d.setBigInt64(i * 8, x, le)); break; }
      case TAG.List: {
        const d = b(5); d.setUint8(0, tag.elemType); d.setInt32(1, v.length, le);
        for (const item of v) payload(typeof item === 'object' && 'type' in item ? item : { type: tag.elemType, v: item });
        break;
      }
      case TAG.Compound:
        for (const [k, child] of Object.entries(v)) { b(1).setUint8(0, child.type); str(k); payload(child); }
        b(1).setUint8(0, TAG.End);
        break;
      default: throw new Error(`bad type ${type}`);
    }
  };
  b(1).setUint8(0, root.type); str(name); payload(root);
  const total = out.reduce((n, a) => n + a.length, 0);
  const res = new Uint8Array(total);
  let p = 0; for (const a of out) { res.set(a, p); p += a.length; }
  return res;
}

/**
 * Build a .mcstructure from a size, palette and a block function.
 * @param {[number,number,number]} size
 * @param {{name:string, states?:object}[]} palette  states values must already be tagged
 * @param {(x:number,y:number,z:number)=>number} at  palette index or -1
 */
export function makeStructure(size, palette, at, { waterlog = null } = {}) {
  const [sx, sy, sz] = size;
  const main = [], water = [];
  for (let x = 0; x < sx; x++) for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) {
    main.push(at(x, y, z));
    water.push(waterlog ? waterlog(x, y, z) : -1);
  }
  return writeNbt(t.compound({
    format_version: t.int(1),
    size: t.list(TAG.Int, size),
    structure: t.compound({
      block_indices: t.list(TAG.List, [t.list(TAG.Int, main), t.list(TAG.Int, water)]),
      entities: t.list(TAG.Compound, []),
      palette: t.compound({
        default: t.compound({
          block_palette: t.list(TAG.Compound, palette.map(p => t.compound({
            name: t.string(p.name),
            states: t.compound(p.states ?? {}),
            version: t.int(18090528),
          }))),
          block_position_data: t.compound({}),
        }),
      }),
    }),
    structure_world_origin: t.list(TAG.Int, [10, 64, -20]),
  }));
}
