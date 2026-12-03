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
/** @typedef {import('../types.js').GhostModel} GhostModel */

const colours = /** @type {Record<string, number[]>} */ (blockMap.colours);
const SHELL_OPACITY = 0.28;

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
   * Show a model.
   * @param {GhostModel} model
   */
  function show(model) {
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
        group.add(mesh);
        layerObjects[y].push(mesh);
      }
      const cores = model.cores.flatMap(c => c.layers[y].map(cube => ({ cube, texture: c.texture })));
      if (cores.length) {
        const mesh = new THREE.InstancedMesh(unit, coreMat, cores.length);
        cores.forEach(({ cube, texture }, i) => {
          mesh.setMatrixAt(i, place(cube.origin, cube.size));
          const [r, g, b] = colours[texture] ?? [255, 0, 255];
          mesh.setColorAt(i, col.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));
        });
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

  /** 0 = all layers, n = only layer n (1-based, like the stand names). @param {number} n */
  function setLayer(n) {
    layerObjects.forEach((objs, i) => objs.forEach(o => { o.visible = n === 0 || i === n - 1; }));
    render();
  }

  function dispose() {
    ro.disconnect();
    controls.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }

  return { show, setLayer, dispose };
}
