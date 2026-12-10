// Bird lab: a small stage with only the birds — shore, water strip, sky, 5 cm grid — orbit camera,
// view buttons, the pose gallery from the approved sheets and a wing-fold slider.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createBird } from './birdlab/rig.js';
import { POSES, getPose, foldPose, normalize, blend } from './birdlab/poses.js';
import { SPECIES } from './birdlab/spec.js';

const KEY = 'birds-lab-settings';
const st = { kind: 'drake', pose: 'stand', view: 'side', skel: false, grid: true, fold: null, all: false };
try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* ignore */ }
st.fold = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ kind: st.kind, pose: st.pose, view: st.view, skel: st.skel, grid: st.grid, all: st.all })); } catch (e) { /* ignore */ } };

// ---------------------------------------------------------------- renderer, scene
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9d3e6);
scene.fog = new THREE.Fog(0xb9d3e6, 12, 40);
const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 100);
scene.add(new THREE.HemisphereLight(0xdcecff, 0xd6cfbd, 1.35));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.2);
sun.position.set(-2.5, 5, 3); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 2.5, bottom: -2.5, near: 0.5, far: 15 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01;
scene.add(sun); scene.add(sun.target);

// shore: flat sand that slopes under the water from x≈1
const groundH = (x) => (x < 1.0 ? 0 : -0.45 * Math.min(1, (x - 1.0) / 1.3) ** 1.3);
{
  const g = new THREE.PlaneGeometry(40, 30, 200, 6); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, cs = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = groundH(x) + 0.004 * Math.sin(x * 9 + z * 3) * (x < 1 ? 1 : 0);
    p.setY(i, h);
    c.set(x < 0.9 ? 0xd9c49a : 0xa9926b); if (x > 1.6) c.set(0x6f6450);
    cs.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true; scene.add(m);
}
const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f7392, transparent: true, opacity: 0.72, roughness: 0.12, metalness: 0.05 });
{
  const g = new THREE.PlaneGeometry(19, 30, 1, 1); g.rotateX(-Math.PI / 2); g.translate(1.0 + 9.5, 0, 0);
  const w = new THREE.Mesh(g, waterMat); w.receiveShadow = true; w.renderOrder = 2; scene.add(w);
}
// 5 cm grids: on the floor and a vertical one behind the birds
const grids = new THREE.Group(); scene.add(grids);
{
  const mk = (size, div) => { const g = new THREE.GridHelper(size, div, 0x55606a, 0x8a96a0); g.material.transparent = true; g.material.opacity = 0.55; g.material.depthWrite = false; return g; };
  const floor = mk(2, 40); floor.position.y = 0.003; grids.add(floor);
  const wall = mk(2, 40); wall.rotation.x = Math.PI / 2; wall.position.set(0, 1, -0.32); grids.add(wall);
}

// ---------------------------------------------------------------- birds
const ANCH = { land: new THREE.Vector3(-1.0, 0, 0), water: new THREE.Vector3(3.2, 0, 0), air: new THREE.Vector3(-1.0, 0.55, 0) };
const KINDS = ['drake', 'hen', 'gull'];
const birds = {};
for (const k of KINDS) {
  const b = createBird(k);
  b.cur = null; b.from = null; b.to = null; b.t = 1; b.pos = new THREE.Vector3(); b.posFrom = new THREE.Vector3(); b.posTo = new THREE.Vector3();
  scene.add(b.root); birds[k] = b;
}
const where = () => (st.fold != null ? 'land' : POSES[st.pose].where);
function targetFor(k) {
  const sp = SPECIES[k];
  const p = st.fold != null ? foldPose(sp, st.fold) : getPose(k, st.pose);
  return normalize(sp, p);
}
function slotX(k) { return st.all ? (KINDS.indexOf(k) - 1) * 0.75 : 0; }
function retarget(instant) {
  for (const k of KINDS) {
    const b = birds[k];
    b.root.visible = st.all || k === st.kind;
    const tgt = targetFor(k);
    const a = ANCH[where()];
    const P = new THREE.Vector3(a.x + slotX(k), a.y, a.z);
    if (!b.cur || instant || st.fold != null) { b.cur = tgt; b.from = tgt; b.to = tgt; b.t = 1; b.pos.copy(P); b.posFrom.copy(P); b.posTo.copy(P); }
    else { b.from = b.cur; b.to = tgt; b.t = 0; b.posFrom.copy(b.pos); b.posTo.copy(P); }
    b.showSkeleton(st.skel);
  }
  grids.visible = st.grid;
  const a = ANCH[where()];
  grids.position.set(a.x, where() === 'water' ? 0.0 : 0, 0);
  save(); syncUI();
}
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- camera
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minDistance = 0.25; controls.maxDistance = 8;
controls.target.set(-1, 0.18, 0);
const VIEWS = {
  side: [0, 0.05], front: [Math.PI / 2, 0.05], back: [-Math.PI / 2, 0.05], top: [0, 1.52], bottom: [0, -1.25], q34: [0.7, 0.42],
};
let camAnim = null;
function setView(v, instant) {
  st.view = v;
  const [az, el] = VIEWS[v];
  const big = st.all || st.kind === 'gull';
  const d = (st.all ? 2.4 : (big ? 1.45 : 1.15)) * (where() === 'air' ? 1.55 : ((st.pose === 'takeoff' || st.pose === 'raised' || st.fold != null) ? 1.4 : 1));
  const tgt = birdCenter();
  const off = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d);
  // from below the camera looks up through the ground and the water (both are one-sided from above)
  if (v === 'bottom') off.set(0, -d, 0.02);
  const to = tgt.clone().add(off);
  if (instant) { camera.position.copy(to); controls.target.copy(tgt); camAnim = null; }
  else camAnim = { p0: camera.position.clone(), p1: to, t0: controls.target.clone(), t1: tgt, t: 0 };
  save(); syncUI();
}
function birdCenter() {
  const a = ANCH[where()];
  let yb = where() === 'air' ? 0.05 : (where() === 'water' ? 0.1 : 0.17);
  if (st.fold != null || st.pose === 'raised') yb = st.kind === 'gull' || st.all ? 0.36 : 0.26;
  return new THREE.Vector3(a.x, a.y + yb, 0);
}

// ---------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
function button(parent, label, on, cls) { const b = document.createElement('button'); b.textContent = label; b.onclick = on; if (cls) b.className = cls; parent.appendChild(b); return b; }
const ui = { kinds: {}, poses: {}, views: {} };
{
  const kp = $('kinds');
  [['drake', 'Селезень'], ['hen', 'Утка'], ['gull', 'Чайка']].forEach(([k, n]) => { ui.kinds[k] = button(kp, n, () => { st.kind = k; st.all = false; retarget(false); setView(st.view); }); });
  ui.all = button(kp, 'Все три', () => { st.all = !st.all; retarget(false); setView(st.view); });
  const pp = $('poses');
  for (const id in POSES) ui.poses[id] = button(pp, POSES[id].name, () => { st.pose = id; st.fold = null; $('fold').value = 0; retarget(false); setView(st.view); });
  const vp = $('views');
  [['side', 'Сбоку'], ['front', 'Спереди'], ['back', 'Сзади'], ['top', 'Сверху'], ['bottom', 'Снизу'], ['q34', '3/4']].forEach(([v, n]) => { ui.views[v] = button(vp, n, () => setView(v)); });
  ui.skel = button($('shows'), 'Скелет', () => { st.skel = !st.skel; retarget(true); });
  ui.grid = button($('shows'), 'Сетка 5 см', () => { st.grid = !st.grid; retarget(true); });
  $('fold').oninput = (e) => { playing = false; st.fold = +e.target.value; $('foldv').textContent = st.fold.toFixed(2); retarget(true); };
  $('play').onclick = () => { playing = !playing; playT = 0; if (playing) { st.fold = 0; retarget(true); setView(st.view); } syncUI(); };
  $('hide').onclick = () => document.body.classList.toggle('nopanel');
}
let playing = false, playT = 0;
function syncUI() {
  for (const k in ui.kinds) ui.kinds[k].classList.toggle('on', !st.all && st.kind === k);
  ui.all.classList.toggle('on', st.all);
  for (const id in ui.poses) ui.poses[id].classList.toggle('on', st.fold == null && st.pose === id);
  for (const v in ui.views) ui.views[v].classList.toggle('on', st.view === v);
  ui.skel.classList.toggle('on', st.skel); ui.grid.classList.toggle('on', st.grid);
  $('play').textContent = playing ? 'Стоп' : 'Проиграть складывание';
  if (st.fold == null) $('foldv').textContent = '—';
}

// ---------------------------------------------------------------- loop
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
retarget(true); setView(st.view, true);

let last = performance.now(), fpsT = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) {
    playT += dt / 4.5;
    st.fold = Math.min(1, playT); $('fold').value = st.fold; $('foldv').textContent = st.fold.toFixed(2);
    retarget(true);
    if (playT >= 1.25) { playing = false; syncUI(); }
  }
  for (const k of KINDS) {
    const b = birds[k];
    if (!b.root.visible) continue;
    if (b.t < 1) { b.t = Math.min(1, b.t + dt / 0.8); const e = ease(b.t); b.cur = blend(b.from, b.to, e); b.pos.lerpVectors(b.posFrom, b.posTo, e); }
    b.root.position.copy(b.pos);
    b.setPose(b.cur);
  }
  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + dt / 0.7); const e = ease(camAnim.t);
    camera.position.lerpVectors(camAnim.p0, camAnim.p1, e); controls.target.lerpVectors(camAnim.t0, camAnim.t1, e);
    if (camAnim.t >= 1) camAnim = null;
  }
  controls.update();
  renderer.render(scene, camera);
  fpsN++; fpsT += dt; if (fpsT > 0.5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' к/с'; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hooks
window.__lab = {
  set(o) {
    if (o.kind) { st.kind = o.kind; st.all = false; }
    if (o.all != null) st.all = o.all;
    if (o.pose) { st.pose = o.pose; st.fold = null; }
    if (o.fold != null) st.fold = o.fold;
    if (o.skel != null) st.skel = o.skel;
    if (o.grid != null) st.grid = o.grid;
    retarget(true);
    setView(o.view || st.view, true);
  },
  orbit(az, el, d) {
    const t = birdCenter();
    camera.position.set(t.x + Math.sin(az) * Math.cos(el) * d, t.y + Math.sin(el) * d, t.z + Math.cos(az) * Math.cos(el) * d);
    controls.target.copy(t);
  },
  birds, renderer, scene, camera,
};
