// @ts-check
// Minimal RGBA PNG encoder, pure JS (no zlib): uses stored (uncompressed) deflate blocks.
// Fine for our small generated images; the zip compresses them anyway.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** @param {Uint8Array} bytes @param {number} [start] @param {number} [end] */
function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** zlib stream with stored blocks. @param {Uint8Array} data */
function zlibStored(data) {
  const blocks = Math.max(1, Math.ceil(data.length / 65535));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  let p = 0;
  out[p++] = 0x78; out[p++] = 0x01;
  for (let i = 0; i < blocks; i++) {
    const start = i * 65535, len = Math.min(65535, data.length - start);
    out[p++] = i === blocks - 1 ? 1 : 0;
    out[p++] = len & 255; out[p++] = len >> 8;
    out[p++] = ~len & 255; out[p++] = (~len >> 8) & 255;
    out.set(data.subarray(start, start + len), p);
    p += len;
  }
  let a = 1, b = 0;
  for (let i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  out[p++] = b >> 8; out[p++] = b & 255; out[p++] = a >> 8; out[p++] = a & 255;
  return out;
}

/**
 * Encode an RGBA image.
 * @param {number} width @param {number} height
 * @param {(x: number, y: number) => [number, number, number, number]} pixel
 * @returns {Uint8Array}
 */
export function encodePng(width, height, pixel) {
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), row + 1 + x * 4);
  }
  const idat = zlibStored(raw);
  /** @type {Uint8Array[]} */
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])];
  /** @param {string} type @param {Uint8Array} data */
  const chunk = (type, data) => {
    const c = new Uint8Array(12 + data.length);
    const v = new DataView(c.buffer);
    v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
    c.set(data, 8);
    v.setUint32(8 + data.length, crc32(c, 4, 8 + data.length));
    parts.push(c);
  };
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, width); hv.setUint32(4, height);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  chunk('IHDR', ihdr);
  chunk('IDAT', idat);
  chunk('IEND', new Uint8Array(0));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
