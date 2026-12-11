// Bird lab: a small stage with only the birds — shore, water strip, sky, 5 cm grid — orbit camera,
// view buttons, the pose gallery from the approved sheets and a wing-fold slider.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createBird } from './birdlab/rig.js';
import { POSES, getPose, foldPose, normalize, blend } from './birdlab/poses.js';
import { SPECIES } from './birdlab/spec.js';
import { ACTIONS, ACTION_ORDER, SCENARIO, ANIM_DEF, ANIM_SLIDERS } from './birdlab/actions.js';

const KEY = 'birds-lab-settings';
const st = { kind: 'drake', pose: 'stand', view: 'side', skel: false, grid: true, fold: null, all: false, mode: 'poses', act: 'idle', speedK: 1, follow: true };
try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* ignore */ }
st.fold = null;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ kind: st.kind, pose: st.pose, view: st.view, skel: st.skel, grid: st.grid, all: st.all, mode: st.mode, act: st.act, speedK: st.speedK, follow: st.follow })); } catch (e) { /* ignore */ } };
const PKEY = 'birds-lab-anim';
let P = Object.assign({}, ANIM_DEF);
try { const s = JSON.parse(localStorage.getItem(PKEY) || 'null'); if (s && s.params) Object.assign(P, s.params); } catch (e) { /* ignore */ }
if (P.neckExt != null) { if (P.neckExtGull == null || P.neckExtGull === ANIM_DEF.neckExtGull) P.neckExtGull = P.neckExt; delete P.neckExt; }   // an old build: its neck value was for the gull
const saveP = () => { try { localStorage.setItem(PKEY, JSON.stringify({ params: P })); } catch (e) { /* ignore */ } };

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
    const x = p.getX(i), h = groundH(x);
    p.setY(i, h);
    c.set(x < 0.9 ? 0xd9c49a : 0xa9926b); if (x > 1.6) c.set(0x6f6450);
    cs.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true; scene.add(m);
}
const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f7392, transparent: true, opacity: 0.72, roughness: 0.22, metalness: 0.05 });
const waterU = { uT: { value: 0 } };
waterMat.onBeforeCompile = (sh) => {
  sh.uniforms.uT = waterU.uT;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform float uT;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      // small wind waves: a few travelling sines, their slopes tilt the normal
      vec2 p = vWP.xz; float t = uT;
      vec2 g = vec2(0.0);
      g += 0.030 * vec2(0.9, 0.4) * cos(dot(p, vec2(0.9, 0.4)) * 9.0 + t * 2.3);
      g += 0.024 * vec2(-0.3, 1.0) * cos(dot(p, vec2(-0.3, 1.0)) * 13.0 + t * 2.9);
      g += 0.016 * vec2(0.7, -0.7) * cos(dot(p, vec2(0.7, -0.7)) * 23.0 + t * 3.7);
      g += 0.010 * vec2(-0.8, -0.5) * cos(dot(p, vec2(-0.8, -0.5)) * 41.0 + t * 5.1);
      normal = normalize(normal + (viewMatrix * vec4(-g.x * 3.5, 0.0, -g.y * 3.5, 0.0)).xyz);`);
};
waterMat.customProgramCacheKey = () => 'labwater';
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
  b.kind = k; b.anim = null;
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
  [['drake', 'Селезень'], ['hen', 'Утка'], ['gull', 'Чайка']].forEach(([k, n]) => { ui.kinds[k] = button(kp, n, () => { st.kind = k; st.all = false; retarget(false); for (const q of KINDS) birds[q].anim = null; setView(st.view); }); });
  ui.all = button(kp, 'Все три', () => { st.all = !st.all; retarget(false); for (const k of KINDS) birds[k].anim = null; setView(st.view); });
  const pp = $('poses');
  for (const id in POSES) ui.poses[id] = button(pp, POSES[id].name, () => { st.pose = id; st.fold = null; $('fold').value = 0; retarget(false); setView(st.view); });
  const vp = $('views');
  [['side', 'Сбоку'], ['front', 'Спереди'], ['back', 'Сзади'], ['top', 'Сверху'], ['bottom', 'Снизу'], ['q34', '3/4']].forEach(([v, n]) => { ui.views[v] = button(vp, n, () => setView(v)); });
  ui.modes = {};
  [['poses', 'Позы'], ['anim', 'Анимации']].forEach(([m, n]) => { ui.modes[m] = button($('modes'), n, () => setMode(m)); });
  ui.acts = {};
  for (const id of ACTION_ORDER) ui.acts[id] = button($('acts'), ACTIONS[id].name, () => { st.act = id; scen = false; for (const k of KINDS) if (birds[k].root.visible) startAnim(k, id, true); animCamera(id); save(); syncUI(); });
  $('scen').onclick = () => { scen = true; for (const k of KINDS) if (birds[k].root.visible) startScenario(k); animCamera('fly'); syncUI(); };
  ui.speeds = {};
  [[0.1, '×0,1'], [0.25, '×0,25'], [0.5, '×0,5'], [1, '×1']].forEach(([v, n]) => { ui.speeds[v] = button($('speeds'), n, () => { st.speedK = v; save(); syncUI(); }); });
  ui.pause = button($('speeds'), 'Пауза', () => { paused = !paused; syncUI(); });
  button($('speeds'), 'Шаг', () => { paused = true; stepOnce = 1 / 30; syncUI(); });
  ui.follow = button($('shows'), 'Камера следит', () => { st.follow = !st.follow; save(); syncUI(); });
  // sliders + build box
  for (const [key, label, mn, mx, stp] of ANIM_SLIDERS) {
    const d = document.createElement('div'); d.className = 'sl';
    d.innerHTML = '<label><span>' + label + '</span><b></b></label><input type="range" min="' + mn + '" max="' + mx + '" step="' + stp + '">';
    const inp = d.querySelector('input'), val = d.querySelector('b');
    inp.value = P[key]; val.textContent = (+P[key]).toFixed(2);
    inp.oninput = () => { P[key] = +inp.value; val.textContent = (+inp.value).toFixed(2); saveP(); writeBuild(); };
    ui['sl_' + key] = { inp, val };
    $('sliders').appendChild(d);
  }
  $('copy').onclick = () => { const t = $('build'); t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand('copy'); } };
  $('reset').onclick = () => { P = Object.assign({}, ANIM_DEF); for (const [key] of ANIM_SLIDERS) { ui['sl_' + key].inp.value = P[key]; ui['sl_' + key].val.textContent = (+P[key]).toFixed(2); } saveP(); writeBuild(); };
  ui.skel = button($('shows'), 'Скелет', () => { st.skel = !st.skel; retarget(true); });
  ui.grid = button($('shows'), 'Сетка 5 см', () => { st.grid = !st.grid; retarget(true); });
  $('fold').oninput = (e) => { playing = false; st.fold = +e.target.value; $('foldv').textContent = st.fold.toFixed(2); retarget(true); };
  $('play').onclick = () => { playing = !playing; playT = 0; if (playing) { st.fold = 0; retarget(true); setView(st.view); } syncUI(); };
  $('hide').onclick = () => document.body.classList.toggle('nopanel');
}
let playing = false, playT = 0;
function writeBuild() { const o = {}; for (const [k] of ANIM_SLIDERS) o[k] = +(+P[k]).toFixed(3); document.getElementById('build').value = JSON.stringify(o); }
// camera for animations: keep the viewing direction, step back far enough for the action
function animCamera(id) {
  const k = st.all ? 'hen' : st.kind, b = birds[k];
  const o = b.anim ? b.anim.o : ORIG.land;
  const far = scen || ['fly', 'takeoffWater', 'takeoffGround', 'landWater', 'landGround'].includes(id);
  const d = (far ? 3.2 : 1.9) * (st.all ? 1.4 : 1) * (st.kind === 'gull' ? 1.2 : 1);
  const dir = camera.position.clone().sub(controls.target); if (dir.lengthSq() < 1e-6) dir.set(0, 0.2, 1);
  dir.normalize(); if (dir.y < 0.12) { dir.y = 0.12; dir.normalize(); }
  const tgt = new THREE.Vector3(o.x, o.y + 0.15, o.z);
  camAnim = { p0: camera.position.clone(), p1: tgt.clone().addScaledVector(dir, d), t0: controls.target.clone(), t1: tgt, t: 0 };
}
function setMode(m) {
  st.mode = m; save();
  for (const k of KINDS) birds[k].anim = null;
  if (m === 'poses') { retarget(false); setView(st.view); }
  else { for (const k of KINDS) if (birds[k].root.visible) startAnim(k, st.act, true); animCamera(st.act); }
  syncUI();
}
function syncUI() {
  for (const k in ui.kinds) ui.kinds[k].classList.toggle('on', !st.all && st.kind === k);
  ui.all.classList.toggle('on', st.all);
  for (const id in ui.poses) ui.poses[id].classList.toggle('on', st.fold == null && st.pose === id);
  for (const v in ui.views) ui.views[v].classList.toggle('on', st.view === v);
  ui.skel.classList.toggle('on', st.skel); ui.grid.classList.toggle('on', st.grid);
  $('play').textContent = playing ? 'Стоп' : 'Проиграть складывание';
  for (const m in ui.modes) ui.modes[m].classList.toggle('on', st.mode === m);
  $('posePanel').hidden = st.mode !== 'poses'; $('animPanel').hidden = st.mode !== 'anim';
  for (const id in ui.acts) ui.acts[id].classList.toggle('on', !scen && st.act === id);
  $('scen').classList.toggle('on', scen);
  for (const v in ui.speeds) ui.speeds[v].classList.toggle('on', +v === st.speedK);
  ui.pause.classList.toggle('on', paused); ui.follow.classList.toggle('on', st.follow);
  if (st.fold == null) $('foldv').textContent = '—';
}

// ---------------------------------------------------------------- loop
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
retarget(true); setView(st.view, true); writeBuild();

// ---------------------------------------------------------------- animation runtime
const ORIG = {
  land: { x: -0.9, y: 0, z: 0, yaw: 0 }, water: { x: 3.0, y: 0, z: 0, yaw: 0 }, air: { x: -0.8, y: 0.9, z: 0.75, yaw: 0 },
  landWater: { x: 3.0, y: 0, z: 0, yaw: 0 }, landGround: { x: -0.6, y: 0, z: 0, yaw: 0 }, scen: { x: -2.2, y: 0, z: 0, yaw: 0 },
};
let paused = false, stepOnce = 0, scen = false;
function startAnim(k, id, keepFrom) {
  if (birds[k].wake) birds[k].wake.pts.length = 0;
  const b = birds[k], i = KINDS.indexOf(k), off = st.all ? (i - 1) * 0.7 : 0;
  const o = Object.assign({}, ORIG[id === 'landWater' || id === 'landGround' ? id : ACTIONS[id].where]);
  o.z += off;
  b.anim = { id, t: st.all ? i * 0.37 : 0, o, si: -1, bl: keepFrom ? 0 : 1, from: keepFrom ? b.cur : null, fromPos: b.root.position.clone(), fromYaw: b.root.rotation.y };
}
function startScenario(k) {
  if (birds[k].wake) birds[k].wake.pts.length = 0;
  const b = birds[k], i = KINDS.indexOf(k);
  const o = Object.assign({}, ORIG.scen); o.z += st.all ? (i - 1) * 0.7 : 0;
  b.anim = { id: SCENARIO[0].id, t: 0, o, si: 0, bl: 0, from: b.cur, fromPos: b.root.position.clone(), fromYaw: b.root.rotation.y };
}
function nextScenarioStep(b, res) {  // (the landing origin is its touch-down point)
  b.anim.si = (b.anim.si + 1) % SCENARIO.length;
  const step = SCENARIO[b.anim.si];
  let o;
  if (b.anim.si === 0) { const i = KINDS.indexOf(b.kind); o = Object.assign({}, ORIG.scen); o.z += st.all ? (i - 1) * 0.7 : 0; }
  else {
    o = { x: res.pos[0], y: res.pos[1], z: res.pos[2], yaw: res.yaw, straight: !!step.straight };
    if (step.id === 'landWater' || step.id === 'landGround') {   // the landing's origin is its touch-down point ahead
      const lead = -ACTIONS[step.id].f(b.kind, P, 0, { x: 0, y: 0, z: 0, yaw: 0 }).pos[0];
      o = { x: o.x + lead * Math.cos(o.yaw), y: 0, z: o.z - lead * Math.sin(o.yaw), yaw: o.yaw };
    }
    if (ACTIONS[step.id].where !== 'air' && step.id !== 'landWater' && step.id !== 'landGround') o.y = 0;
  }
  b.anim = { id: step.id, t: 0, o, si: b.anim.si, bl: 0, from: b.cur, fromPos: b.root.position.clone(), fromYaw: b.root.rotation.y };
}
function animStepDur(b) { const s = b.anim.si >= 0 ? SCENARIO[b.anim.si] : null; return (s && s.dur) || ACTIONS[b.anim.id].dur; }
function runAnim(b, dt) {
  const A = b.anim, act = ACTIONS[A.id];
  A.t += dt;
  let res = act.f(b.kind, P, A.t, A.o);
  if (A.t >= animStepDur(b)) {
    if (A.si >= 0) { nextScenarioStep(b, res); res = ACTIONS[b.anim.id].f(b.kind, P, 0, b.anim.o); }
    else if (!act.loop) { A.t = 0; A.bl = 0; A.from = b.cur; A.fromPos = b.root.position.clone(); A.fromYaw = b.root.rotation.y; res = act.f(b.kind, P, 0, A.o); }
    else A.t -= act.dur;
  }
  const B = b.anim;
  let pose = normalize(b.sp, res.p), pos = new THREE.Vector3(...res.pos), yaw = res.yaw;
  if (B.bl < 1 && B.from) {
    B.bl = Math.min(1, B.bl + dt / 0.45); const e = ease(B.bl);
    pose = blend(B.from, pose, e); pos.lerpVectors(B.fromPos, pos, e);
    let dy = yaw - B.fromYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw = B.fromYaw + dy * e;
  }
  b.cur = pose; b.root.position.copy(pos); b.root.rotation.y = yaw;
  if (res.splash > 0.05 && pos.x > 1.05) splashAt(pos, res.splash);
}
// ripples: expanding rings on the water (from a swimming bird they add up to a V-wake), foam patches on landing
const RING_N = 90, ringGeo = new THREE.PlaneGeometry(2, 2); ringGeo.rotateX(-Math.PI / 2);
const rings = [];
for (let i = 0; i < RING_N; i++) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uA: { value: 0 }, uW: { value: 0.12 }, uFoam: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uA, uW, uFoam;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ float r = length(vUv);
        float ring = smoothstep(1.0, 1.0 - uW, r) * smoothstep(1.0 - 2.5 * uW, 1.0 - uW, r);
        float foam = uFoam * smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * h(floor(vUv * 18.0)));
        float a = uA * max(ring, foam); if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.93, 0.97, 1.0), a); }` });
  const mesh = new THREE.Mesh(ringGeo, m); mesh.visible = false; mesh.renderOrder = 3; scene.add(mesh);
  rings.push({ mesh, m, t: 1, life: 1, r0: 0, r1: 0, a0: 0, foam: 0 });
}
let ringI = 0;
function ripple(x, z, r0, r1, life, a0, foam = 0, sx = 1) {
  const R = rings[ringI++ % RING_N];
  R.mesh.position.set(x, 0.002 + (ringI % 7) * 0.0003, z); R.t = 0; R.life = life; R.r0 = r0; R.r1 = r1; R.a0 = a0; R.foam = foam; R.sx = sx;
  R.mesh.visible = true;
}
function stepRings(dt) {
  for (const R of rings) {
    if (!R.mesh.visible) continue;
    R.t += dt / R.life;
    if (R.t >= 1) { R.mesh.visible = false; continue; }
    const e = 1 - (1 - R.t) * (1 - R.t), r = R.r0 + (R.r1 - R.r0) * e;
    R.mesh.scale.set(r * R.sx, 1, r);
    R.m.uniforms.uA.value = R.a0 * (1 - R.t) * (1 - R.t);
    R.m.uniforms.uW.value = R.foam ? 0.2 : 0.035 + 0.03 * (1 - R.t);
    R.m.uniforms.uFoam.value = R.foam;
  }
}
// wake: a V of two arms behind a bird moving on the water. Points are dropped along the path; each point's
// arm offset grows with its age (the arms spread), its line widens and fades.
const WAKE_N = 90, WAKE_LIFE = 3.2;
const wakeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
  vertexShader: 'attribute float aA; varying float vA; varying float vS; attribute float aS; void main(){ vA = aA; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying float vA; varying float vS; void main(){ float e = 1.0 - abs(vS); float a = vA * smoothstep(0.0, 0.6, e); if (a < 0.01) discard; gl_FragColor = vec4(0.93, 0.97, 1.0, a); }' });
function makeWake() {
  const nv = 3 * WAKE_N * 2;   // left arm, right arm, centre strip; two vertices per point
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(nv * 3), al = new Float32Array(nv), sd = new Float32Array(nv), idx = [];
  for (let s = 0; s < 3; s++) for (let i = 0; i < WAKE_N - 1; i++) { const a = (s * WAKE_N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let v = 0; v < nv; v++) sd[v] = v % 2 ? 1 : -1;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aS', new THREE.BufferAttribute(sd, 1));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, wakeMat); m.frustumCulled = false; m.renderOrder = 3; scene.add(m);
  return { m, g, pos, al, pts: [], time: 0 };
}
function stepWake(b, dt, onWater, v) {
  const W = b.wake || (b.wake = makeWake()); W.m.visible = true;
  W.time += dt;
  const p = b.root.position;
  const last = W.pts[W.pts.length - 1];
  if (onWater && v > 0.04 && (!last || Math.hypot(p.x - last.x, p.z - last.z) > 0.025)) {
    let dx = last ? p.x - last.x : Math.cos(b.root.rotation.y), dz = last ? p.z - last.z : -Math.sin(b.root.rotation.y);
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    W.pts.push({ x: p.x, z: p.z, nx: -dz, nz: dx, t0: W.time, v: Math.min(1, v / 0.3) });
    if (W.pts.length > WAKE_N) W.pts.shift();
  }
  while (W.pts.length && W.time - W.pts[0].t0 > WAKE_LIFE) W.pts.shift();
  const big = b.kind === 'gull' ? 1.15 : 1, n = W.pts.length;
  W.al.fill(0);
  for (let s = 0; s < 3; s++) {
    const side = s === 0 ? 1 : (s === 1 ? -1 : 0);
    for (let i = 0; i < WAKE_N; i++) {
      const q = W.pts[Math.min(n - 1, Math.max(0, n - WAKE_N + i))];
      const base = (s * WAKE_N + i) * 2;
      if (!q || i < WAKE_N - n) { for (let k = 0; k < 2; k++) W.pos.set([p.x, -1, p.z], (base + k) * 3); continue; }
      const age = W.time - q.t0, u = age / WAKE_LIFE;
      const off = side ? (0.06 * big + 0.075 * age) : 0;        // arms spread sideways with age: a V behind the bird
      const w = side ? 0.012 + 0.03 * u : 0.035 * big + 0.04 * u;
      const cx = q.x + q.nx * off * side, cz = q.z + q.nz * off * side;
      const fade = Math.pow(1 - u, 1.6) * Math.min(1, age / 0.12) * q.v;
      for (let k = 0; k < 2; k++) {
        const sg = k ? 1 : -1;
        W.pos.set([cx + q.nx * w * sg, 0.003, cz + q.nz * w * sg], (base + k) * 3);
        W.al[base + k] = (side ? 0.85 : 0.3) * fade;
      }
    }
  }
  W.g.attributes.position.needsUpdate = true; W.g.attributes.aA.needsUpdate = true;
}

// per bird: rings while it sits on the water and moves, bow rings when it paddles, impacts when it hits the water
function waterFx(b, dt) {
  const p = b.root.position, onWater = p.x > 1.05 && p.y < 0.05;
  const prev = b.fxPrev || p.clone(); b.fxPrev = p.clone();
  const v = dt > 0 ? prev.distanceTo(p) / dt : 0;
  b.fxT = (b.fxT || 0) + dt;
  if (onWater) {
    const big = b.kind === 'gull' ? 1.15 : 1;
    // quiet rings round the body, faster when it swims; spawned along the path they form the wake
    const every = v > 0.05 ? 1e9 : 1.1;     // when it moves, the wake takes over from the rings
    if (b.fxT > every) {
      b.fxT = 0;
      const back = new THREE.Vector3(-Math.cos(b.root.rotation.y), 0, Math.sin(b.root.rotation.y)).multiplyScalar(0.12 * big);
      ripple(p.x + back.x, p.z + back.z, 0.09 * big, (v > 0.05 ? 0.45 : 0.3) * big, v > 0.05 ? 1.8 : 2.6, v > 0.05 ? 0.32 : 0.2);
    }
    if (!b.wasOnWater && v > 0.2) { ripple(p.x, p.z, 0.1, 0.9, 2.2, 0.6); ripple(p.x, p.z, 0.08, 0.3, 1.2, 0.55, 1); }
  }
  b.wasOnWater = onWater;
  stepWake(b, dt, onWater, v);
}

// splashes: a small pool of droplets
const NSPL = 700, splP = new Float32Array(NSPL * 3), splV = new Float32Array(NSPL * 3), splL = new Float32Array(NSPL);
const splG = new THREE.BufferGeometry(); splG.setAttribute('position', new THREE.BufferAttribute(splP, 3).setUsage(THREE.DynamicDrawUsage));
const splash = new THREE.Points(splG, new THREE.PointsMaterial({ color: 0xf2f8ff, size: 0.016, transparent: true, opacity: 0.9, depthWrite: false }));
splash.frustumCulled = false; scene.add(splash);
let splI = 0;
function splashAt(p, k) {
  if (Math.random() < 0.2 * k) ripple(p.x + (Math.random() - 0.5) * 0.15, p.z + (Math.random() - 0.5) * 0.15, 0.04, 0.3, 1.2, 0.45, 0.7);
  const n = Math.ceil(10 * k);
  for (let i = 0; i < n; i++) {
    const j = splI++ % NSPL, a = Math.random() * Math.PI * 2, r = 0.4 + Math.random();
    splP[j * 3] = p.x + (Math.random() - 0.5) * 0.12; splP[j * 3 + 1] = 0.01; splP[j * 3 + 2] = p.z + (Math.random() - 0.5) * 0.12;
    splV[j * 3] = Math.cos(a) * r * 0.6; splV[j * 3 + 1] = 0.8 + Math.random() * 1.2; splV[j * 3 + 2] = Math.sin(a) * r * 0.6; splL[j] = 1;
  }
}
function stepSplash(dt) {
  for (let j = 0; j < NSPL; j++) {
    if (splL[j] <= 0) { splP[j * 3 + 1] = -10; continue; }
    splV[j * 3 + 1] -= 9.8 * dt;
    splP[j * 3] += splV[j * 3] * dt; splP[j * 3 + 1] += splV[j * 3 + 1] * dt; splP[j * 3 + 2] += splV[j * 3 + 2] * dt;
    if (splP[j * 3 + 1] < 0) splL[j] = 0;
  }
  splG.attributes.position.needsUpdate = true;
}

let last = performance.now(), fpsT = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (playing) {
    playT += dt / 4.5;
    st.fold = Math.min(1, playT); $('fold').value = st.fold; $('foldv').textContent = st.fold.toFixed(2);
    retarget(true);
    if (playT >= 1.25) { playing = false; syncUI(); }
  }
  const adt = st.mode === 'anim' ? (paused ? stepOnce : dt * st.speedK) : 0; stepOnce = 0;
  for (const k of KINDS) {
    const b = birds[k];
    if (!b.root.visible) continue;
    if (st.mode === 'anim') {
      if (!b.anim) startAnim(k, st.act, true);
      runAnim(b, adt);
    } else {
      if (b.t < 1) { b.t = Math.min(1, b.t + dt / 0.8); const e = ease(b.t); b.cur = blend(b.from, b.to, e); b.pos.lerpVectors(b.posFrom, b.posTo, e); }
      b.root.position.copy(b.pos); b.root.rotation.y = 0;
      if (b.wake) { b.wake.pts.length = 0; b.wake.m.visible = false; }
    }
    b.setPose(b.cur);
  }
  stepSplash(adt);
  waterU.uT.value += dt;
  if (st.mode === 'anim') for (const k of KINDS) if (birds[k].root.visible) waterFx(birds[k], adt);
  stepRings(adt);
  if (st.mode === 'anim' && st.follow && !camAnim) {
    const b = birds[st.all ? 'hen' : st.kind];
    const tgt = b.root.position.clone(); tgt.y += 0.12;
    const d = tgt.sub(controls.target).multiplyScalar(Math.min(1, dt * 4));
    controls.target.add(d); camera.position.add(d);
  }
  if (st.mode === 'anim') {
    const b = birds[st.all ? 'hen' : st.kind];
    if (b.anim) $('tinfo').textContent = (b.anim.si >= 0 ? 'Сценарий: ' : '') + ACTIONS[b.anim.id].name + ' — ' + b.anim.t.toFixed(2) + ' с' + (paused ? ' (пауза)' : '');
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
  anim(o) {   // {kind, act, t, scenario, follow}
    if (o.kind) { st.kind = o.kind; st.all = !!o.all; retarget(true); }
    st.mode = 'anim'; paused = true; if (o.follow != null) st.follow = o.follow;
    for (const k of KINDS) { birds[k].anim = null; if (!birds[k].root.visible) continue;
      if (o.scenario) startScenario(k); else { st.act = o.act; startAnim(k, o.act, false); }
      birds[k].anim.bl = 1; }
    stepOnce = o.t || 0; syncUI();
  },
  advance(sec) { for (let t = 0; t < sec; t += 1 / 30) { for (const k of KINDS) if (birds[k].root.visible && birds[k].anim) { runAnim(birds[k], 1 / 30); birds[k].setPose(birds[k].cur); waterFx(birds[k], 1 / 30); } stepSplash(1 / 30); stepRings(1 / 30); waterU.uT.value += 1 / 30; } },
  look(az, el, d) {
    const b = birds[st.all ? 'hen' : st.kind], t = b.root.position.clone(); t.y += 0.1;
    camera.position.set(t.x + Math.sin(az) * Math.cos(el) * d, t.y + Math.sin(el) * d, t.z + Math.cos(az) * Math.cos(el) * d);
    controls.target.copy(t); camera.lookAt(t);
  },
  P,
};
