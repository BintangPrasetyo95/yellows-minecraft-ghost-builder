// @ts-check
// Minimal TGA decoder (true-colour / greyscale, raw or RLE) → RGBA, top row first.
// Vanilla Bedrock ships some block textures (leaves, grass side) as .tga, which browsers can't show.

/**
 * @param {Uint8Array} buf
 * @returns {{ width: number, height: number, data: Uint8ClampedArray }}
 */
export function decodeTga(buf) {
  if (buf.length < 18) throw new Error('TGA file is too short');
  const idLen = buf[0], cmapType = buf[1], type = buf[2];
  if (cmapType !== 0 || ![2, 3, 10, 11].includes(type)) throw new Error(`TGA type ${type} not supported`);
  const w = buf[12] | (buf[13] << 8), h = buf[14] | (buf[15] << 8), bpp = buf[16] >> 3, topDown = (buf[17] & 0x20) !== 0;
  if (!w || !h || ![1, 3, 4].includes(bpp)) throw new Error('TGA format not supported');
  let p = 18 + idLen;
  const pix = new Uint8Array(w * h * bpp);
  if (type === 2 || type === 3) pix.set(buf.subarray(p, p + pix.length));
  else {
    let o = 0;
    while (o < pix.length && p < buf.length) {
      const hdr = buf[p++], n = (hdr & 127) + 1;
      if (hdr & 128) { for (let i = 0; i < n && o + i * bpp < pix.length; i++) pix.set(buf.subarray(p, p + bpp), o + i * bpp); p += bpp; }
      else { pix.set(buf.subarray(p, p + Math.min(n * bpp, pix.length - o)), o); p += n * bpp; }
      o += n * bpp;
    }
  }
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((topDown ? y : h - 1 - y) * w + x) * bpp, o = (y * w + x) * 4;
    if (bpp === 1) { out[o] = out[o + 1] = out[o + 2] = pix[s]; out[o + 3] = 255; }
    else { out[o] = pix[s + 2]; out[o + 1] = pix[s + 1]; out[o + 2] = pix[s]; out[o + 3] = bpp === 4 ? pix[s + 3] : 255; }
  }
  return { width: w, height: h, data: out };
}
