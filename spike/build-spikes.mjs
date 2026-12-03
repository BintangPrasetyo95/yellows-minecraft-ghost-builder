// Dev-time generator for the hand-test spike packs S2–S6 (Milestone 0).
// Usage: node spike/build-spikes.mjs   (then zip; see spike/README in RESULTS.md)
// Writes spike/S2-S4/ (materials, layers, axes, pose) and spike/S5/ (scale).
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import texturePaths from './vanilla/texture-paths.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const vanilla = JSON.parse(fs.readFileSync(path.join(here, 'vanilla/armor_stand.entity.json'), 'utf8'));

const FACE = { uv: [0, 0], uv_size: [16, 16] };
const UV = { north: FACE, south: FACE, east: FACE, west: FACE, up: FACE, down: FACE };

/** Block at (bx,by,bz); stand's own block is (0,0,0). inset = units removed on each side. */
function cube(bx, by, bz, inset = 1) {
  return {
    origin: [bx * 16 - 8 + inset, by * 16 + inset, bz * 16 - 8 + inset],
    size: [16 - 2 * inset, 16 - 2 * inset, 16 - 2 * inset],
    uv: UV,
  };
}

function geo(id, bones, bounds = { w: 10, h: 6 }) {
  return {
    format_version: '1.12.0',
    'minecraft:geometry': [{
      description: {
        identifier: `geometry.ghost.${id}`,
        texture_width: 16,
        texture_height: 16,
        visible_bounds_width: bounds.w,
        visible_bounds_height: bounds.h,
        visible_bounds_offset: [0, bounds.h / 2, 0],
      },
      bones: bones.map(b => ({ name: b.name, pivot: [0, 0, 0], cubes: b.cubes })),
    }],
  };
}

const q = names => `query.is_name_any(${names.map(n => `'${n}'`).join(', ')})`;

/** Build a pack folder from a list of ghost parts. */
function writePack(dir, header, parts, materials, files = {}) {
  fs.rmSync(dir, { recursive: true, force: true });
  const entity = structuredClone(vanilla);
  const d = entity['minecraft:client_entity'].description;
  Object.assign(d.materials, materials);
  const controllers = {};
  for (const p of parts) {
    d.textures[`ghost_${p.key}`] = p.texture;
    d.geometry[`ghost_${p.key}`] = `geometry.ghost.${p.geoId}`;
    d.render_controllers.push({ [`controller.render.ghost.${p.key}`]: p.when });
    controllers[`controller.render.ghost.${p.key}`] = {
      geometry: `Geometry.ghost_${p.key}`,
      materials: [{ '*': `Material.${p.material}` }],
      textures: [`Texture.ghost_${p.key}`],
      ...(p.extra ?? {}),
    };
  }
  const geos = new Map(parts.map(p => [p.geoId, p.geo]));
  const w = (rel, obj, compact = false) => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, compact ? JSON.stringify(obj) : JSON.stringify(obj, null, 1));
  };
  const { moduleUuid, ...head } = header;
  w('manifest.json', {
    format_version: 2,
    header: { ...head, version: [1, 0, 0], min_engine_version: [1, 20, 0] },
    modules: [{ type: 'resources', uuid: moduleUuid, version: [1, 0, 0] }],
  });
  w('entity/armor_stand.entity.json', entity);
  for (const [rel, buf] of Object.entries(files)) {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
  for (const [id, g] of geos) w(`models/entity/ghost/${id}.geo.json`, g, true);
  w('render_controllers/ghost.render_controllers.json', { format_version: '1.8.0', render_controllers: controllers });
  let cubes = 0;
  for (const g of geos.values()) for (const b of g['minecraft:geometry'][0].bones) cubes += b.cubes.length;
  console.log(`${path.basename(dir)}: ${parts.length} controllers, ${geos.size} geometries, ${cubes} cubes`);
}

/** Minimal RGBA PNG encoder. pixel(x, y) → [r, g, b, a]. */
function png(w, h, pixel) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (1 + w * 4) + 1 + x * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- S2–S4 (+S6) ----------
{
  const parts = [];
  // S2: same 3-cube row (blocks +1..+3 along model X), different materials.
  const s2geo = geo('s2', [{ name: 'root', cubes: [cube(1, 0, 0), cube(2, 0, 0), cube(3, 0, 0)] }]);
  const s2full = geo('s2full', [{ name: 'root', cubes: [cube(1, 0, 0, 0), cube(2, 0, 0, 0), cube(3, 0, 0, 0)] }]);
  const variants = [
    ['alphatest', 'm_alphatest'],
    ['alphablend', 'm_alphablend'],
    ['slime', 'm_slime'],
    ['guardian', 'm_guardian'],
    ['additive', 'm_additive'],
    ['beam', 'm_beam'],
    ['wind', 'm_wind'],
    ['phantom', 'm_phantom'],
  ];
  for (const [name, mat] of variants) {
    parts.push({ key: `s2_${name}`, geoId: 's2', geo: s2geo, texture: 'textures/blocks/planks_oak', material: mat, when: q([name]) });
  }
  parts.push({ key: 's2_bright', geoId: 's2', geo: s2geo, texture: 'textures/blocks/planks_oak', material: 'm_alphatest', when: q(['bright']), extra: { ignore_lighting: true } });
  parts.push({ key: 's2_full', geoId: 's2full', geo: s2full, texture: 'textures/blocks/planks_oak', material: 'm_alphatest', when: q(['full']) });

  // S3: three layers as a staircase going along model -X.
  const s3geo = geo('s3', [1, 2, 3].map(n => ({ name: `layer_${n}`, cubes: [cube(-n, n - 1, 0), cube(-n, n - 1, 1)] })));
  parts.push({
    key: 's3', geoId: 's3', geo: s3geo, texture: 'textures/blocks/planks_oak', material: 'm_alphatest',
    when: q(['layers', 'layers:1', 'layers:2', 'layers:3', 'layers:upto2']),
    extra: {
      part_visibility: [
        { '*': true },
        { layer_1: q(['layers', 'layers:1', 'layers:upto2']) },
        { layer_2: q(['layers', 'layers:2', 'layers:upto2']) },
        { layer_3: q(['layers', 'layers:3']) },
      ],
    },
  });

  // S4: gold = stand's own block, red row = model +X, blue row = model +Z, yellow = 2 blocks above stand.
  const s4 = [
    ['gold', 'textures/blocks/gold_block', [cube(0, 0, 0)]],
    ['red', 'textures/blocks/wool_colored_red', [cube(1, 0, 0), cube(2, 0, 0), cube(3, 0, 0)]],
    ['blue', 'textures/blocks/wool_colored_blue', [cube(0, 0, 1), cube(0, 0, 2), cube(0, 0, 3)]],
    ['yellow', 'textures/blocks/wool_colored_yellow', [cube(0, 2, 0)]],
  ];
  for (const [c, tex, cubes] of s4) {
    parts.push({ key: `s4_${c}`, geoId: `s4_${c}`, geo: geo(`s4_${c}`, [{ name: 'root', cubes }]), texture: tex, material: 'm_alphatest', when: q(['axes']) });
  }

  // S6: column above the stand; cube k (k = 0..12) visible when pose_index >= k.
  const s6geo = geo('s6', Array.from({ length: 13 }, (_, k) => ({ name: `p${k}`, cubes: [cube(0, 2 + k, 0, 4)] })), { w: 4, h: 18 });
  parts.push({
    key: 's6', geoId: 's6', geo: s6geo, texture: 'textures/blocks/wool_colored_lime', material: 'm_alphatest', when: q(['pose']),
    extra: { part_visibility: [{ '*': false }, ...Array.from({ length: 13 }, (_, k) => ({ [`p${k}`]: `variable.armor_stand.pose_index >= ${k}` }))] },
  });

  writePack(path.join(here, 'S2-S4'), {
    name: 'Ghost Builder Spike S2-S4',
    description: 'S2 materials, S3 layers, S4 axes, S6 pose',
    uuid: 'eb6d0e42-590d-435e-9d6a-933667f3982b',
    moduleUuid: 'e13cdb79-8940-4fcc-9077-1c94180bd2b4',
  }, parts, {
    m_alphatest: 'entity_alphatest',
    m_alphablend: 'entity_alphablend',
    m_slime: 'slime_outer',
    m_guardian: 'guardian_ghost',
    m_additive: 'entity_beam_additive',
    m_beam: 'entity_beam',
    m_wind: 'breeze_wind',
    m_phantom: 'phantom_invisible',
  });
}

// ---------- S5: scale ----------
{
  const parts = [];
  for (const [label, n] of [['1k', 10], ['5k', 17], ['20k', 27]]) {
    const cubes = [];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) cubes.push(cube(2 + x, y, z - Math.floor(n / 2)));
    parts.push({
      key: `s5_${label}`, geoId: `s5_${label}`, geo: geo(`s5_${label}`, [{ name: 'root', cubes }], { w: 64, h: 32 }),
      texture: 'textures/blocks/planks_oak', material: 'm_alphatest', when: q([`s5_${label}`]),
    });
  }
  // 150 controllers, each its own texture + geometry (a row of 10 cubes).
  for (let i = 0; i < 150; i++) {
    const names = ['s5_c150'];
    if (i < 50) names.push('s5_c50');
    if (i < 10) names.push('s5_c10');
    const bx = 2 + (i % 15), by = Math.floor(i / 15);
    const cubes = Array.from({ length: 10 }, (_, z) => cube(bx, by, z - 5));
    parts.push({
      key: `s5_c${i}`, geoId: `s5_c${i}`, geo: geo(`s5_c${i}`, [{ name: 'root', cubes }], { w: 40, h: 24 }),
      texture: texturePaths[i], material: 'm_alphatest', when: q(names),
    });
  }
  writePack(path.join(here, 'S5'), {
    name: 'Ghost Builder Spike S5',
    description: 'S5 scale test: cube count and render controller count',
    uuid: '1e11f097-5943-4bbc-9aa4-45f7d6f6bd36',
    moduleUuid: 'd4d4d858-43e1-4eac-b6a4-c1ffa070574b',
  }, parts, { m_alphatest: 'entity_alphatest' });
}

// ---------- S2b: real transparency ----------
// Vanilla block textures are fully opaque, so blending materials look solid. These variants
// test ways to get see-through ghosts. Our own textures: a plain brown chosen by hand (not sampled from Mojang art).
{
  const edge = (x, y) => x === 0 || y === 0 || x === 15 || y === 15;
  const files = {
    'textures/ghost/tint.png': png(16, 16, (x, y) => edge(x, y) ? [92, 64, 30, 230] : [156, 120, 70, 110]),
    'textures/ghost/frame.png': png(16, 16, (x, y) => edge(x, y) ? [92, 64, 30, 255] : [0, 0, 0, 0]),
  };
  const row = geo('s2b', [{ name: 'root', cubes: [cube(1, 0, 0), cube(2, 0, 0), cube(3, 0, 0)] }]);
  const core = geo('s2b_core', [{ name: 'root', cubes: [cube(1, 0, 0, 5), cube(2, 0, 0, 5), cube(3, 0, 0, 5)] }]);
  const oak = 'textures/blocks/planks_oak';
  const P = (key, name, texture, material, extra, g = row, geoId = 's2b') =>
    ({ key, geoId, geo: g, texture, material, when: q([name]), ...(extra ? { extra } : {}) });
  const parts = [
    P('t_color', 't_color', oak, 'm_blend', { color: { r: 1.0, g: 1.0, b: 1.0, a: 0.4 } }),
    P('t_tint', 't_tint', 'textures/ghost/tint', 'm_blend'),
    P('t_tint_bright', 't_tint_bright', 'textures/ghost/tint', 'm_blend', { ignore_lighting: true }),
    P('t_tint_guardian', 't_tint_guardian', 'textures/ghost/tint', 'm_guardian'),
    P('t_frame', 't_frame', 'textures/ghost/frame', 'm_alphatest'),
    P('t_glass', 't_glass', 'textures/blocks/glass_brown', 'm_blend'),
    // combo: small real-texture core (6/16) inside a see-through tinted shell
    P('t_combo_core', 't_combo', oak, 'm_alphatest', null, core, 's2b_core'),
    P('t_combo_shell', 't_combo', 'textures/ghost/tint', 'm_blend'),
  ];
  writePack(path.join(here, 'S2b'), {
    name: 'Ghost Builder Spike S2b',
    description: 'S2b: transparent ghost tests',
    uuid: 'e7c1790a-052d-4041-9766-5c7059df2404',
    moduleUuid: 'b629b7a7-d6d5-4df0-9747-2800757d397f',
  }, parts, { m_blend: 'entity_alphablend', m_alphatest: 'entity_alphatest', m_guardian: 'guardian_ghost' }, files);
}

// ---------- S2c: chosen look at building scale ----------
// Core (6/16, real texture) inside a translucent framed shell (14/16) coloured from our own atlas.
// Buildings: solid 5x5x5 stone cube (x 2..6) and a hollow plank room with cobblestone floor (x 8..12).
{
  /** @type {Map<string, string>} "x,y,z" → texture key */
  const blocks = new Map();
  const put = (x, y, z, k) => blocks.set(`${x},${y},${z}`, k);
  for (let x = 2; x <= 6; x++) for (let y = 0; y < 5; y++) for (let z = -2; z <= 2; z++) put(x, y, z, 'stone');
  for (let x = 8; x <= 12; x++) for (let y = 0; y < 4; y++) for (let z = -2; z <= 2; z++) {
    const wall = x === 8 || x === 12 || z === -2 || z === 2;
    if (y === 0) put(x, y, z, 'cobblestone');
    else if (wall && !(x === 8 && z === 0 && y < 3)) put(x, y, z, 'planks'); // walls, door gap at x=8,z=0
    else if (y === 3) put(x, y, z, 'planks'); // roof
  }
  const tex = { stone: 'textures/blocks/stone', planks: 'textures/blocks/planks_oak', cobblestone: 'textures/blocks/cobblestone' };
  // Hand-picked shell colours (not sampled from Mojang images); atlas cell index per key.
  const colours = { stone: [150, 150, 150], planks: [176, 136, 80], cobblestone: [110, 110, 118] };
  const cellOf = { stone: 0, planks: 1, cobblestone: 2 };
  const atlas = png(64, 64, (x, y) => {
    const cell = Math.floor(y / 16) * 4 + Math.floor(x / 16);
    const key = Object.keys(cellOf).find(k => cellOf[k] === cell);
    if (!key) return [0, 0, 0, 0];
    const [r, g, b] = colours[key];
    const lx = x % 16, ly = y % 16;
    const edge = lx === 0 || ly === 0 || lx === 15 || ly === 15;
    return edge ? [Math.round(r * 0.55), Math.round(g * 0.55), Math.round(b * 0.55), 235] : [r, g, b, 90];
  });

  const DIRS = { east: [1, 0, 0], west: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0], south: [0, 0, 1], north: [0, 0, -1] };
  const has = (x, y, z) => blocks.has(`${x},${y},${z}`);
  const exposed = (x, y, z) => Object.values(DIRS).some(([dx, dy, dz]) => !has(x + dx, y + dy, z + dz));

  function shellCubes(cull) {
    const out = [];
    for (const [pos, k] of blocks) {
      const [x, y, z] = pos.split(',').map(Number);
      const c = cellOf[k];
      const face = { uv: [(c % 4) * 16, Math.floor(c / 4) * 16], uv_size: [16, 16] };
      const uv = {};
      for (const [f, [dx, dy, dz]] of Object.entries(DIRS)) if (!cull || !has(x + dx, y + dy, z + dz)) uv[f] = face;
      if (Object.keys(uv).length) out.push({ ...cube(x, y, z, 1), uv });
    }
    return out;
  }
  function coreCubes(k, onlyExposed) {
    const out = [];
    for (const [pos, kk] of blocks) {
      if (kk !== k) continue;
      const [x, y, z] = pos.split(',').map(Number);
      if (!onlyExposed || exposed(x, y, z)) out.push(cube(x, y, z, 5));
    }
    return out;
  }
  const bounds = { w: 30, h: 8 };
  const shellGeo = (id, cull) => {
    const g = geo(id, [{ name: 'root', cubes: shellCubes(cull) }], bounds);
    g['minecraft:geometry'][0].description.texture_width = 64;
    g['minecraft:geometry'][0].description.texture_height = 64;
    return g;
  };
  const shellCulled = shellGeo('s2c_shell', true);
  const shellAll = shellGeo('s2c_shell_nocull', false);
  const coreGeos = {};
  for (const k of Object.keys(tex)) {
    coreGeos[`${k}_all`] = geo(`s2c_core_${k}_all`, [{ name: 'root', cubes: coreCubes(k, false) }], bounds);
    coreGeos[`${k}_exp`] = geo(`s2c_core_${k}_exp`, [{ name: 'root', cubes: coreCubes(k, true) }], bounds);
  }

  const variants = [
    // name, shell culled?, cores: 'all' | 'exp', cores ignore lighting?
    ['c_all', true, 'all', false],
    ['c_exposed', true, 'exp', false],
    ['c_exposed_bright', true, 'exp', true],
    ['c_nocull', false, 'exp', false],
  ];
  const parts = [];
  for (const [name, cull, cores, bright] of variants) {
    parts.push({
      key: `${name}_shell`, geoId: cull ? 's2c_shell' : 's2c_shell_nocull', geo: cull ? shellCulled : shellAll,
      texture: 'textures/ghost/atlas', material: 'm_blend', when: q([name]), extra: { ignore_lighting: true },
    });
    for (const k of Object.keys(tex)) {
      parts.push({
        key: `${name}_core_${k}`, geoId: `s2c_core_${k}_${cores}`, geo: coreGeos[`${k}_${cores}`],
        texture: tex[k], material: 'm_alphatest', when: q([name]), ...(bright ? { extra: { ignore_lighting: true } } : {}),
      });
    }
  }
  writePack(path.join(here, 'S2c'), {
    name: 'Ghost Builder Spike S2c',
    description: 'S2c: chosen ghost look on small buildings',
    uuid: 'a6c90d6e-427b-4af7-8abe-09ee325ab85e',
    moduleUuid: 'abb0f28d-c466-46f6-aeb8-74cd04124439',
  }, parts, { m_blend: 'entity_alphablend', m_alphatest: 'entity_alphatest' }, { 'textures/ghost/atlas.png': atlas });
}
