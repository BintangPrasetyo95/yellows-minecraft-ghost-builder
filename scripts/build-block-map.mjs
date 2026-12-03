// Dev-time only: builds src/data/block-map.js from Mojang/bedrock-samples.
//   npm run block-map
// Reads blocks.json + terrain_texture.json (data) and downloads the vanilla block textures it
// references into a temp folder OUTSIDE the repo, only to compute one average colour per texture
// (user-approved, see CLAUDE.md). No image is ever written into the repo or a pack.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const TAG = 'v1.26.60.5';
const RAW = `https://raw.githubusercontent.com/Mojang/bedrock-samples/${TAG}/resource_pack`;
const TREE = `https://api.github.com/repos/Mojang/bedrock-samples/git/trees/${TAG}?recursive=1`;
const CACHE = path.join(os.tmpdir(), `ghost-builder-vanilla-${TAG}`);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'block-map.js');

// Biome-tinted textures are greyscale in the files; the game colours them. Plains defaults.
const TINTS = [
  [/leaves_spruce/, '#619961'],
  [/leaves_birch/, '#80a755'],
  [/leaves_(oak|jungle|acacia|big_oak)|mangrove_leaves/, '#77ab2f'],
  [/grass_top|tallgrass|double_plant_grass|fern|vine|short_grass/, '#91bd59'],
  [/waterlily/, '#208030'],
  [/water_(still|flow)_grey/, '#44aff5'],
];

async function fetchCached(url, file, binary) {
  const f = path.join(CACHE, file);
  if (!fs.existsSync(f)) {
    let err;
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': 'ghost-builder-block-map' } });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
        err = null;
        break;
      } catch (e) { err = e; }
    }
    if (err) throw err;
  }
  return binary ? fs.readFileSync(f) : fs.readFileSync(f, 'utf8');
}

/** bedrock-samples JSON files start with // comment lines. */
const parseJsonc = s => JSON.parse(s.split('\n').filter(l => !l.trim().startsWith('//')).join('\n'));

// ---------- image decoding (PNG + TGA → RGBA) ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w = 0, h = 0, depth = 0, ctype = 0, interlace = 0, palette = null, trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ctype = d[9]; interlace = d[12]; }
    else if (type === 'PLTE') palette = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  const raw = zlib.inflateSync(Buffer.concat(idat));
  // Adam7 passes: [xStart, yStart, xStep, yStep]. Pixel order doesn't matter for an average,
  // so each pass is decoded as its own small image and the pixels are concatenated.
  const passes = interlace ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
  const parts = [];
  let off = 0;
  for (const [x0, y0, dx, dy] of passes) {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
    if (pw <= 0 || ph <= 0) continue;
    const { data, used } = scanlines(raw, off, pw, ph, ch, depth, ctype, palette, trns);
    parts.push(data);
    off += used;
  }
  const out = new Uint8Array(parts.reduce((n, d) => n + d.length, 0));
  let o = 0; for (const d of parts) { out.set(d, o); o += d.length; }
  return { w, h, data: out };
}

/** Unfilter w×h scanlines starting at raw[off] and convert to RGBA. */
function scanlines(raw, off, w, h, ch, depth, ctype, palette, trns) {
  const bpp = Math.max(1, (ch * depth) >> 3);
  const stride = (w * ch * depth + 7) >> 3;
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[off + y * (stride + 1)], src = off + y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[dst + x] = v & 255;
    }
  }
  const out = new Uint8Array(w * h * 4);
  const sample = (y, i) => {
    if (depth === 8) return px[y * stride + i];
    if (depth === 16) return px[y * stride + i * 2];
    const bit = i * depth, byte = px[y * stride + (bit >> 3)], shift = 8 - depth - (bit & 7);
    return (byte >> shift) & ((1 << depth) - 1);
  };
  const scale = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    if (ctype === 3) {
      const i = sample(y, x);
      out[o] = palette[i * 3]; out[o + 1] = palette[i * 3 + 1]; out[o + 2] = palette[i * 3 + 2];
      out[o + 3] = trns && i < trns.length ? trns[i] : 255;
    } else if (ctype === 0 || ctype === 4) {
      const g = sample(y, x * ch) * scale;
      out[o] = out[o + 1] = out[o + 2] = g;
      out[o + 3] = ctype === 4 ? sample(y, x * ch + 1) : 255;
    } else {
      out[o] = sample(y, x * ch); out[o + 1] = sample(y, x * ch + 1); out[o + 2] = sample(y, x * ch + 2);
      out[o + 3] = ctype === 6 ? sample(y, x * ch + 3) : 255;
    }
  }
  return { data: out, used: (stride + 1) * h };
}

function decodeTga(buf) {
  const idLen = buf[0], cmapType = buf[1], type = buf[2];
  if (cmapType !== 0 || ![2, 3, 10, 11].includes(type)) throw new Error(`TGA type ${type} not supported`);
  const w = buf.readUInt16LE(12), h = buf.readUInt16LE(14), bits = buf[16], desc = buf[17];
  const bpp = bits >> 3, topDown = (desc & 0x20) !== 0;
  let p = 18 + idLen;
  const pix = Buffer.alloc(w * h * bpp);
  if (type === 2 || type === 3) buf.copy(pix, 0, p, p + pix.length);
  else {
    let o = 0;
    while (o < pix.length) {
      const hdr = buf[p++], n = (hdr & 127) + 1;
      if (hdr & 128) { for (let i = 0; i < n; i++) buf.copy(pix, o + i * bpp, p, p + bpp); p += bpp; }
      else { buf.copy(pix, o, p, p + n * bpp); p += n * bpp; }
      o += n * bpp;
    }
  }
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sy = topDown ? y : h - 1 - y, s = (sy * w + x) * bpp, o = (y * w + x) * 4;
    if (bpp === 1) { out[o] = out[o + 1] = out[o + 2] = pix[s]; out[o + 3] = 255; }
    else { out[o] = pix[s + 2]; out[o + 1] = pix[s + 1]; out[o + 2] = pix[s]; out[o + 3] = bpp === 4 ? pix[s + 3] : 255; }
  }
  return { w, h, data: out };
}

/** Alpha-weighted average colour. */
function average({ data }) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < data.length; i += 4) {
    const al = data[i + 3];
    r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al;
  }
  return a ? [r / a, g / a, b / a] : [255, 0, 255];
}

function tint(texPath, rgb) {
  const hit = TINTS.find(([re]) => re.test(texPath));
  if (!hit) return rgb;
  const t = parseInt(hit[1].slice(1), 16);
  return [rgb[0] * ((t >> 16) & 255) / 255, rgb[1] * ((t >> 8) & 255) / 255, rgb[2] * (t & 255) / 255];
}

// ---------- texture resolution ----------
/** First texture path of a terrain_texture entry (variants: use the first). */
function firstPath(entry) {
  let x = entry?.textures;
  if (Array.isArray(x)) x = x[0];
  if (x && typeof x === 'object' && Array.isArray(x.variations)) x = x.variations[0];
  if (x && typeof x === 'object') x = x.path;
  return typeof x === 'string' ? x : null;
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  const blocksJson = parseJsonc(await fetchCached(`${RAW}/blocks.json`, 'blocks.json'));
  const terrain = parseJsonc(await fetchCached(`${RAW}/textures/terrain_texture.json`, 'terrain_texture.json')).texture_data;
  const tree = JSON.parse(await fetchCached(TREE, 'tree.json'));
  const files = new Set(tree.tree.map(e => e.path.replace(/^resource_pack\//, '')));

  const resolve = key => firstPath(terrain[key]);
  /** @type {Record<string, string | Record<string, string>>} */
  const blocks = {};
  const missing = [];
  for (const [name, def] of Object.entries(blocksJson)) {
    if (name === 'format_version' || !def?.textures) continue;
    const t = def.textures;
    if (typeof t === 'string') {
      const p = resolve(t);
      if (p) blocks[name] = p; else missing.push(`${name} → ${t}`);
    } else {
      const faces = {};
      for (const [face, key] of Object.entries(t)) {
        const p = resolve(key);
        if (p) faces[face] = p; else missing.push(`${name}.${face} → ${key}`);
      }
      const vals = Object.values(faces);
      if (vals.length) blocks[name] = vals.every(v => v === vals[0]) ? vals[0] : faces;
    }
  }

  const paths = new Set();
  for (const v of Object.values(blocks)) (typeof v === 'string' ? [v] : Object.values(v)).forEach(p => paths.add(p));
  const colours = {};
  const failed = [];
  const list = [...paths].sort();
  let done = 0;
  const worker = async () => {
    while (list.length) {
      const p = list.shift();
      const ext = files.has(`${p}.png`) ? 'png' : files.has(`${p}.tga`) ? 'tga' : null;
      try {
        if (!ext) throw new Error('no image file');
        const buf = await fetchCached(`${RAW}/${p}.${ext}`, `${p}.${ext}`, true);
        const img = ext === 'png' ? decodePng(buf) : decodeTga(buf);
        colours[p] = tint(p, average(img)).map(Math.round);
      } catch (e) {
        failed.push(`${p}: ${e.message}`);
      }
      if (++done % 100 === 0) process.stdout.write(`  ${done} textures\n`);
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));

  const sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  const body = {
    source: `Mojang/bedrock-samples ${TAG} (blocks.json, textures/terrain_texture.json)`,
    blocks: sorted(blocks),
    colours: sorted(colours),
  };
  const header = `// @ts-check
// GENERATED by scripts/build-block-map.mjs — do not edit by hand. Run: npm run block-map
// blocks: block id (no "minecraft:") → texture path for all faces, or per-face object
//         (keys: up, down, side, north, south, east, west).
// colours: texture path → average [r, g, b] (biome-tinted textures use plains tint). Numbers only.
`;
  fs.writeFileSync(OUT, `${header}export default ${JSON.stringify(body)};\n`);
  console.log(`blocks: ${Object.keys(blocks).length}, textures: ${paths.size}, colours: ${Object.keys(colours).length}`);
  if (missing.length) console.log(`unresolved texture keys (${missing.length}):\n  ${missing.join('\n  ')}`);
  if (failed.length) console.log(`colour failures (${failed.length}):\n  ${failed.join('\n  ')}`);
  console.log(`cache: ${CACHE}`);
}

main().catch(e => { console.error(e); process.exit(1); });
