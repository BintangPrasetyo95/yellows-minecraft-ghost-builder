// @ts-check
// NBT reader: little-endian (Bedrock) by default, big-endian (Java) on request. No dependencies.
/** @typedef {import('../types.js').NbtValue} NbtValue */
/** @typedef {import('../types.js').NbtCompound} NbtCompound */

export const TAG = Object.freeze({
  End: 0, Byte: 1, Short: 2, Int: 3, Long: 4, Float: 5, Double: 6,
  ByteArray: 7, String: 8, List: 9, Compound: 10, IntArray: 11, LongArray: 12,
});

const MAX_DEPTH = 512;

export class NbtError extends Error {
  /** @param {string} message @param {number} offset */
  constructor(message, offset) {
    super(`${message} (at byte ${offset})`);
    this.name = 'NbtError';
    this.offset = offset;
  }
}

const utf8 = new TextDecoder('utf-8');

/**
 * Parse an uncompressed NBT file with a named root tag.
 * @param {ArrayBuffer | Uint8Array} input
 * @param {{ littleEndian?: boolean }} [opts]  Bedrock files are little-endian (default), Java files big-endian
 * @returns {{ name: string, type: number, value: NbtValue }}
 */
export function readNbt(input, { littleEndian = true } = {}) {
  const le = littleEndian;
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;

  /** @param {number} n */
  const need = n => {
    if (n < 0 || pos + n > bytes.length) throw new NbtError('File is truncated or not valid NBT', pos);
  };
  const u8 = () => { need(1); return view.getUint8(pos++); };
  const i8 = () => { need(1); return view.getInt8(pos++); };
  const i16 = () => { need(2); const v = view.getInt16(pos, le); pos += 2; return v; };
  const u16 = () => { need(2); const v = view.getUint16(pos, le); pos += 2; return v; };
  const i32 = () => { need(4); const v = view.getInt32(pos, le); pos += 4; return v; };
  const i64 = () => { need(8); const v = view.getBigInt64(pos, le); pos += 8; return v; };
  const f32 = () => { need(4); const v = view.getFloat32(pos, le); pos += 4; return v; };
  const f64 = () => { need(8); const v = view.getFloat64(pos, le); pos += 8; return v; };
  const str = () => {
    const len = u16();
    need(len);
    const s = utf8.decode(bytes.subarray(pos, pos + len));
    pos += len;
    return s;
  };
  /** Array length, checked against the bytes left. @param {number} elemSize */
  const len = elemSize => {
    const at = pos;
    const n = i32();
    if (n < 0) throw new NbtError(`Negative array length ${n}`, at);
    if (n * elemSize > bytes.length - pos) throw new NbtError(`Array length ${n} is larger than the file`, at);
    return n;
  };

  /**
   * @param {number} type
   * @param {number} depth
   * @returns {NbtValue}
   */
  function payload(type, depth) {
    if (depth > MAX_DEPTH) throw new NbtError('NBT nested too deeply', pos);
    switch (type) {
      case TAG.Byte: return i8();
      case TAG.Short: return i16();
      case TAG.Int: return i32();
      case TAG.Long: return i64();
      case TAG.Float: return f32();
      case TAG.Double: return f64();
      case TAG.String: return str();
      case TAG.ByteArray: {
        const n = len(1);
        const out = new Int8Array(bytes.slice(pos, pos + n).buffer);
        pos += n;
        return out;
      }
      case TAG.IntArray: {
        const n = len(4);
        const out = new Int32Array(n);
        for (let i = 0; i < n; i++) out[i] = i32();
        return out;
      }
      case TAG.LongArray: {
        const n = len(8);
        const out = new BigInt64Array(n);
        for (let i = 0; i < n; i++) out[i] = i64();
        return out;
      }
      case TAG.List: {
        const at = pos;
        const elemType = u8();
        const n = i32();
        if (n < 0) throw new NbtError(`Negative list length ${n}`, at);
        if (n > 0 && elemType === TAG.End) throw new NbtError('List of End tags with items', at);
        if (n > bytes.length - pos) throw new NbtError(`List length ${n} is larger than the file`, at);
        if (elemType === TAG.Int) {
          need(n * 4);
          const out = new Int32Array(n);
          for (let i = 0; i < n; i++) out[i] = i32();
          return out;
        }
        /** @type {NbtValue[]} */
        const out = [];
        for (let i = 0; i < n; i++) out.push(payload(elemType, depth + 1));
        return out;
      }
      case TAG.Compound: {
        /** @type {NbtCompound} */
        const out = {};
        for (;;) {
          const t = u8();
          if (t === TAG.End) return out;
          const name = str();
          out[name] = payload(t, depth + 1);
        }
      }
      default:
        throw new NbtError(`Unknown tag type ${type}`, pos - 1);
    }
  }

  if (bytes.length === 0) throw new NbtError('File is empty', 0);
  const type = u8();
  if (type === TAG.End || type > TAG.LongArray) throw new NbtError(`Unknown root tag type ${type}`, 0);
  const name = str();
  const value = payload(type, 0);
  return { name, type, value };
}
