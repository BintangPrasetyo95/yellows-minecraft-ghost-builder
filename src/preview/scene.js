// @ts-check
// three.js preview of a GhostModel: translucent coloured shells, solid cores, a layer selector and
// an armor stand marker. Units: 1 = 1 block.
//
// The model is in armor-stand space (+X stand's left, +Z stand's back), which is the world mirrored
// in Z. The preview flips Z back, so it shows the build as it will stand in the world when the
// stand faces south, seen from in front of the stand.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import blockMap from '../data/block-map.js';
import { decodeTga } from './tga.js';
import TINTS from '../data/tints.js';
/** @typedef {import('../types.js').GhostModel} GhostModel */

const colours = /** @type {Record<string, number[]>} */ (blockMap.colours);
const SHELL_OPACITY = 0.28;
/** Model face → BoxGeometry group (+x, -x, +y, -y, +z, -z). The preview flips model Z, so model north (-Z) is preview +z. */
const GROUP = /** @type {Record<string, number>} */ ({ east: 0, west: 1, up: 2, down: 3, north: 4, south: 5 });

/**
 * Reads a texture from the user's resource pack by vanilla path ("textures/blocks/stone").
 * @typedef {(path: string) => Promise<{ ext: 'png' | 'tga', bytes: Uint8Array } | null>} TextureReader
 */

/**
 * @param {HTMLElement} container
 */
export function createPreview(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777766, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(0.6, 1, 0.4);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.addEventListener('change', render);

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const shellMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: SHELL_OPACITY, depthWrite: false });
  const coreMat = new THREE.MeshLambertMaterial();
  // The layer below the selected one: faint, so you can see what the current layer sits on.
  const faintMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.08, depthWrite: false });
  const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });
  /** @type {TextureReader | null} */
  let reader = null;
  /** Loaded texture materials by path (null = not in the pack / unreadable). @type {Map<string, Promise<THREE.Material | null>>} */
  let texCache = new Map();
  /** @type {Map<string, THREE.Material | null>} */
  const texReady = new Map();
  /** @type {GhostModel | null} */
  let current = null;
  let currentLayer = 0;
  /** @type {THREE.Group} */
  let group = new THREE.Group();
  scene.add(group);
  /** @type {THREE.Object3D[][]} */
  let layerObjects = [];

  function render() { renderer.render(scene, camera); }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), rot = new THREE.Quaternion(), col = new THREE.Color();
  /** Model-space cube → world-space instance matrix (Z flipped). */
  function place(/** @type {[number, number, number]} */ o, /** @type {[number, number, number]} */ s) {
    pos.set((o[0] + s[0] / 2) / 16, (o[1] + s[1] / 2) / 16, -(o[2] + s[2] / 2) / 16);
    scl.set(Math.max(s[0], 0.01) / 16, Math.max(s[1], 0.01) / 16, Math.max(s[2], 0.01) / 16);
    return m4.compose(pos, rot, scl);
  }

  function standMarker() {
    const g = new THREE.Group();
    const gold = new THREE.MeshLambertMaterial({ color: 0xe9b72e });
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.12), gold);
    post.position.y = 0.95;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.7), gold);
    base.position.y = 0.03;
    const arms = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.1), gold);
    arms.position.y = 1.45;
    // Arrow on the ground pointing the way the stand faces (world +Z, towards the viewer).
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4), gold);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 0.05, 0.75);
    g.add(post, base, arms, arrow);
    return g;
  }

  /**
   * Show a model and frame it.
   * @param {GhostModel} model
   */
  function show(model) {
    current = model;
    build(model);
    frame(model);
    loadTextures();
  }

  /** (Re)build the meshes for a model, with textures where loaded. @param {GhostModel} model */
  function build(model) {
    scene.remove(group);
    group.traverse(o => {
      if (o instanceof THREE.InstancedMesh || o instanceof THREE.LineSegments) o.dispose?.();
    });
    group = new THREE.Group();
    layerObjects = Array.from({ length: model.layerCount }, () => []);

    for (let y = 0; y < model.layerCount; y++) {
      const shells = model.shells[y];
      if (shells.length) {
        const mesh = new THREE.InstancedMesh(unit, shellMat, shells.length);
        shells.forEach((c, i) => {
          mesh.setMatrixAt(i, place(c.origin, c.size));
          const [r, g, b] = model.colours[c.colour];
          mesh.setColorAt(i, col.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));
        });
        mesh.renderOrder = 1;
        mesh.userData.shell = true;
        mesh.userData.mat = shellMat;
        group.add(mesh);
        layerObjects[y].push(mesh);
      }
      // Cores: textured ones grouped by texture + face set (only those faces are drawn);
      // the rest in one mesh coloured with each texture's average colour.
      /** @type {{ cube: import('../types.js').CoreCube, texture: string }[]} */
      const plain = [];
      /** @type {Map<string, { mat: THREE.Material, faces: string[], cubes: import('../types.js').CoreCube[] }>} */
      const textured = new Map();
      for (const c of model.cores) {
        const mat = texReady.get(c.texture);
        for (const cube of c.layers[y]) {
          if (!mat) { plain.push({ cube, texture: c.texture }); continue; }
          const key = `${c.texture}|${cube.faces.join(',')}`;
          let g = textured.get(key);
          if (!g) textured.set(key, g = { mat, faces: cube.faces, cubes: [] });
          g.cubes.push(cube);
        }
      }
      if (plain.length) {
        const mesh = new THREE.InstancedMesh(unit, coreMat, plain.length);
        plain.forEach(({ cube, texture }, i) => {
          mesh.setMatrixAt(i, place(cube.origin, cube.size));
          const [r, g, b] = colours[texture] ?? [255, 0, 255];
          mesh.setColorAt(i, col.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));
        });
        mesh.userData.mat = coreMat;
        group.add(mesh);
        layerObjects[y].push(mesh);
      }
      for (const { mat, faces, cubes } of textured.values()) {
        const mats = [0, 1, 2, 3, 4, 5].map(i => (faces.some(f => GROUP[f] === i) ? mat : hiddenMat));
        const mesh = new THREE.InstancedMesh(unit, mats, cubes.length);
        cubes.forEach((cube, i) => mesh.setMatrixAt(i, place(cube.origin, cube.size)));
        mesh.userData.mat = mats;
        group.add(mesh);
        layerObjects[y].push(mesh);
      }
    }

    // Ground grid on block edges, covering the footprint.
    const b = model.bounds;
    const extent = Math.max(Math.abs(b.min[0]), Math.abs(b.max[0]), Math.abs(b.min[2]), Math.abs(b.max[2])) / 16;
    const size = 2 * Math.ceil(extent + 1);
    const grid = new THREE.GridHelper(size, size, 0x888888, 0x888888);
    /** @type {THREE.Material} */ (grid.material).transparent = true;
    /** @type {THREE.Material} */ (grid.material).opacity = 0.25;
    grid.position.set(0.5, 0, 0.5);
    group.add(grid, standMarker());
    scene.add(group);
    applyLayer();
  }

  /** Point the camera at a model from in front of the stand. @param {GhostModel} model */
  function frame(model) {
    const b = model.bounds;
    // Frame the build from in front of the stand, slightly above.
    const centre = new THREE.Vector3((b.min[0] + b.max[0]) / 32, (b.min[1] + b.max[1]) / 32, -(b.min[2] + b.max[2]) / 32);
    const radius = Math.max(2, new THREE.Vector3((b.max[0] - b.min[0]) / 16, (b.max[1] - b.min[1]) / 16, (b.max[2] - b.min[2]) / 16).length() / 2);
    controls.target.copy(centre);
    camera.position.copy(centre).add(new THREE.Vector3(radius * 0.6, radius * 0.9, radius * 1.9));
    camera.near = radius / 100;
    camera.far = radius * 20;
    camera.updateProjectionMatrix();
    controls.update();
    resize();
  }

  /**
   * 0 = all layers, n = layer n (1-based, like the stand names) in full, with the layer below it
   * as faint shells (in game the layer below shows as shells without cores).
   * @param {number} n
   */
  function setLayer(n) {
    layerObjects.forEach((objs, i) => objs.forEach(o => {
      const mesh = /** @type {THREE.InstancedMesh} */ (o);
      const below = n > 1 && i === n - 2;
      mesh.visible = n === 0 || i === n - 1 || (below && mesh.userData.shell);
      mesh.material = below ? faintMat : mesh.userData.mat;
    }));
    currentLayer = n;
    render();
  }
  const applyLayer = () => setLayer(currentLayer);

  /**
   * Use textures from a resource pack (null = back to average colours).
   * @param {TextureReader | null} read
   */
  function setTextures(read) {
    reader = read;
    texCache = new Map();
    for (const m of texReady.values()) disposeMat(m);
    texReady.clear();
    if (current) { build(current); loadTextures(); }
  }

  /** Load the current model's textures that aren't loaded yet, then rebuild once. */
  async function loadTextures() {
    const model = current, read = reader;
    if (!model || !read) return;
    const missing = model.cores.map(c => c.texture).filter(t => !texReady.has(t));
    if (!missing.length) return;
    const mats = await Promise.all(missing.map(t => {
      let p = texCache.get(t);
      if (!p) texCache.set(t, p = makeMaterial(read, t));
      return p;
    }));
    if (reader !== read) { mats.forEach(disposeMat); return; } // pack changed while loading
    missing.forEach((t, i) => texReady.set(t, mats[i]));
    if (current === model) build(model);
  }

  /** @param {TextureReader} read @param {string} path @returns {Promise<THREE.Material | null>} */
  async function makeMaterial(read, path) {
    try {
      const file = await read(path);
      if (!file) return null;
      /** @type {CanvasImageSource} */
      let img;
      let w, h;
      if (file.ext === 'tga') {
        const t = decodeTga(file.bytes);
        const c = document.createElement('canvas');
        c.width = w = t.width; c.height = h = t.height;
        /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).putImageData(new ImageData(t.data, t.width, t.height), 0, 0);
        img = c;
      } else {
        const bmp = await createImageBitmap(new Blob([file.bytes], { type: 'image/png' }));
        w = bmp.width; h = bmp.height;
        img = bmp;
      }
      // Animated textures are a vertical strip of square frames: use the first one.
      const size = Math.min(w, h);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(img, 0, 0, size, size, 0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      return new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, color: TINTS.find(([re]) => re.test(path))?.[1] ?? 0xffffff });
    } catch {
      return null; // unreadable: fall back to the colour
    }
  }

  /** @param {THREE.Material | null} m */
  function disposeMat(m) {
    if (!m) return;
    /** @type {THREE.MeshLambertMaterial} */ (m).map?.dispose();
    m.dispose();
  }

  function dispose() {
    ro.disconnect();
    controls.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { show, setLayer, setTextures, dispose };
}
