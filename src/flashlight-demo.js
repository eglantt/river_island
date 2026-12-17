// Flashlight demo: a closed dark room set on the island's shore, run by the game's own engine (renderer, shaders,
// water, tone mapping, bloom), with a birch, a bush, reeds, a patch of grass, a pool of the real river water and the
// tent, all made by the game's code; a hand torch to walk around with, and a panel of sliders. The "build" box holds
// every value as text: copy it, send it, and the values go into the game's torch.
import * as THREE from 'three';
import { U, patch } from './shaders.js';
import { applyWindParams, WIND_BUILD } from './windparams.js';
import { tentGeometries } from './tent.js';

const VERSION = 1, KEY = 'flash-demo-params-4', SKEY = 'flash-demo-settings';
// [key, label, min, max, step, default]
const GROUPS = [
  ['Фонарик', [
    ['power', 'Яркость, кд', 0, 400, 1, 55],
    ['angle', 'Ширина луча (половина угла), °', 5, 45, 0.5, 17],
    ['soft', 'Мягкость края', 0, 1, 0.01, 0.4],
    ['ring', 'Светлое кольцо в пятне', 0, 1, 0.01, 0.45],
    ['spill', 'Свет за краем пятна', 0, 0.3, 0.005, 0.06],
    ['kelvin', 'Оттенок, К (меньше — теплее)', 3000, 9000, 50, 6500],
    ['range', 'Дальность, м', 8, 80, 1, 45],
    ['lag', 'Запаздывание руки', 0, 1, 0.01, 0.35],
  ]],
  ['Тени', [
    ['shadows', 'Тени от фонаря (0 — нет, 1 — есть)', 0, 1, 1, 1],
    ['shadowQ', 'Качество теней (512 / 1024 / 2048)', 0, 2, 1, 1],
  ]],
  ['Комната', [
    ['room', 'Свет в комнате (0 — полная тьма)', 0, 1, 0.01, 0.1],
    ['wind', 'Ветер для растений', 0, 1, 0.01, 0.15],
  ]],
];
const DEF = {}; for (const [, items] of GROUPS) for (const [k, , , , , d] of items) DEF[k] = d;
let P = Object.assign({}, DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.params) Object.assign(P, s.params); } catch (e) { /* ignore */ }
// the game's own settings for this page: night, clear, the camp hidden, high quality
try { if (!localStorage.getItem(SKEY)) localStorage.setItem(SKEY, JSON.stringify({ hour: 1.5, day: 3, weather: 'clear', paused: true, auto: false, quality: 'high', mode: 'fly', wind: 0.15, camp: false })); } catch (e) { /* ignore */ }

const demo = { key: SKEY, timeScale: 1, tOff: 0, t: 0, tick, onWorld };
globalThis.__WIND_DEMO = demo;

// ---- the room: 24 x 16 m, 6 m high; a pool of river water along one long wall ----
const RW = 24, RD = 16, RH = 6, FL = 0.45, POOL = { x0: -4.5, x1: 4.5, z0: -7.6, z1: -3.2 };
let E = null, room = null, spot = null, beamTex = null, on = false, built = false;
const me = { x: 9, z: 2, yaw: Math.PI / 2, pitch: -0.08, dir: new THREE.Vector3(-1, 0, 0) };

function vcolPlane(w, h, sw, sh, colFn) {
  const g = new THREE.PlaneGeometry(w, h, sw, sh), p = g.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) { colFn(p.getX(i), p.getY(i), col); c.set([col.r, col.g, col.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

function buildRoom() {
  const { world, scene } = E, H = world.H;
  room = new THREE.Group(); room.name = 'flash-room';
  // place it: the pool over the river a little off the island's shore (real water, real depth below it)
  let best = null;
  for (const sg of [1, -1]) for (let d = 4; d < 60; d += 0.5) { const z = world.zc0 + sg * d; if (H(0, z) < -0.7) { if (!best || d < best.d) best = { d, sg, z }; break; } }
  const sg = best ? best.sg : 1, pz = (best ? best.z : world.zc0 + 20) + sg * 2.5, poolC = new THREE.Vector3(0, 0, pz);
  room.rotation.y = sg > 0 ? Math.PI : 0; // local -z points out over the water
  room.updateMatrixWorld();
  const pcL = new THREE.Vector3((POOL.x0 + POOL.x1) / 2, 0, (POOL.z0 + POOL.z1) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), room.rotation.y);
  room.position.set(poolC.x - pcL.x, 0, poolC.z - pcL.z); room.updateMatrixWorld();
  const toW = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(room.matrixWorld);
  const mat = (hex) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, color: hex }), 'room', 0);
  const add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; room.add(o); return o; };
  // floor with the pool cut out: four slabs
  const fcol = (x, y, c) => c.setRGB(0.25, 0.24, 0.22).multiplyScalar(0.85 + 0.3 * hash(Math.floor(x * 2), Math.floor(y * 2)));
  const slab = (x0, x1, z0, z1) => { const g = vcolPlane(x1 - x0, z1 - z0, Math.ceil((x1 - x0) * 2), Math.ceil((z1 - z0) * 2), fcol); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, FL, (z0 + z1) / 2); add(g, mat(0xffffff), false); };
  slab(-RW / 2, RW / 2, POOL.z1, RD / 2); slab(-RW / 2, RW / 2, -RD / 2, POOL.z0); slab(-RW / 2, POOL.x0, POOL.z0, POOL.z1); slab(POOL.x1, RW / 2, POOL.z0, POOL.z1);
  // walls and ceiling: dark grey panels, so the beam's spot and edge show
  const wcol = (x, y, c) => { const px = Math.floor((x + 50) / 1.2); c.setRGB(0.36, 0.35, 0.33).multiplyScalar((px % 2 ? 0.94 : 1.04) * (0.93 + 0.14 * hash(px, Math.floor(y * 3)))); };
  for (const [w, x, z, ry] of [[RW, 0, -RD / 2, 0], [RW, 0, RD / 2, Math.PI], [RD, -RW / 2, 0, Math.PI / 2], [RD, RW / 2, 0, -Math.PI / 2]]) {
    const g = vcolPlane(w, RH, Math.ceil(w * 2), RH * 2, wcol); g.translate(0, FL + RH / 2, 0); g.rotateY(ry); g.translate(x, 0, z); add(g, mat(0xffffff));
  }
  { const g = vcolPlane(RW, RD, 24, 16, (x, y, c) => c.setRGB(0.2, 0.2, 0.19)); g.rotateX(Math.PI / 2); g.translate(0, FL + RH, 0); add(g, mat(0xffffff)); }
  // the pool: its sides down to the river bed, the bed itself at the real depth (the water is the game's river)
  {
    const bed = new THREE.PlaneGeometry(POOL.x1 - POOL.x0, POOL.z1 - POOL.z0, 18, 9); bed.rotateX(-Math.PI / 2);
    const p = bed.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const lx = p.getX(i) + (POOL.x0 + POOL.x1) / 2, lz = p.getZ(i) + (POOL.z0 + POOL.z1) / 2, w = toW(lx, lz); p.setXYZ(i, lx, Math.min(H(w.x, w.z), -0.25), lz); const k = 0.8 + 0.4 * hash(i, 3); c.set([0.2 * k, 0.17 * k, 0.11 * k], i * 3); }
    bed.setAttribute('color', new THREE.BufferAttribute(c, 3)); bed.computeVertexNormals(); add(bed, mat(0xffffff), false);
    const sides = [[POOL.x0, POOL.z0, POOL.x1, POOL.z0], [POOL.x1, POOL.z0, POOL.x1, POOL.z1], [POOL.x1, POOL.z1, POOL.x0, POOL.z1], [POOL.x0, POOL.z1, POOL.x0, POOL.z0]];
    for (const [ax, az, bx, bz] of sides) {
      const L = Math.hypot(bx - ax, bz - az), g = vcolPlane(L, FL + 2.5, Math.ceil(L), 3, (x, y, cc) => cc.setRGB(0.22, 0.2, 0.17));
      g.translate(0, (FL - 2.5) / 2, 0); g.rotateY(Math.atan2(-(bz - az), bx - ax) + Math.PI); g.translate((ax + bx) / 2, 0, (az + bz) / 2); add(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'room', 0), false);
    }
  }
  const kit = world.demoKit && world.demoKit();
  // the birch, grown by the game's code
  if (kit) {
    const parts = kit.grow('birch', 11), tg = new THREE.Group(); tg.position.set(-7, FL, -1);
    const leafMatI = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'leafI', 0.32, { FOLI: '', LEAFI: '' });
    for (const pt of parts) {
      if (pt.leaves) { const im = new THREE.InstancedMesh(pt.geo, leafMatI, pt.leaves.length); pt.leaves.forEach(([m, c], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c); }); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; tg.add(im); }
      else { const o = new THREE.Mesh(pt.geo, pt.map ? patch(new THREE.MeshLambertMaterial({ vertexColors: true, map: pt.map }), 'barkT', 0.32) : patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'bark', 0.32)); o.castShadow = true; o.receiveShadow = true; tg.add(o); }
    }
    room.add(tg);
    // the bush: the island's bush cards
    if (kit.bushGeo && kit.bushGeo[0]) { const b = new THREE.Mesh(kit.bushGeo[0], kit.FM.mk('bushfol', 0.32)); b.customDepthMaterial = kit.FM.depth; b.castShadow = true; b.receiveShadow = true; b.position.set(-1.5, FL, 4.2); b.scale.setScalar(1.15); room.add(b); }
  }
  // grass and reeds: the game's own blades and materials, sizes and colours taken from the island's instances
  const copyInst = (src, n, place) => {
    if (!src) return;
    const m = new THREE.InstancedMesh(src.geometry, src.material, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const j = Math.floor(hash(i, 7.7) * src.count); src.getMatrixAt(j, m4); m4.decompose(v, q, s);
      const [x, y, z] = place(i); m4.compose(new THREE.Vector3(x, y, z), q, s); m.setMatrixAt(i, m4);
      if (src.instanceColor) { src.getColorAt(j, col); m.setColorAt(i, col); }
    }
    m.instanceMatrix.needsUpdate = true; m.castShadow = src.castShadow; m.receiveShadow = true; m.frustumCulled = false; room.add(m);
  };
  copyInst(world.meshes.grass, 5000, (i) => [1 + hash(i, 1.3) * 6.5, FL, 1 + hash(i, 2.9) * 6]);
  // reeds: a bed in the shallow end of the pool and along its rim
  copyInst(world.meshes.reeds, 160, (i) => { const a = hash(i, 5.1); return a < 0.55 ? [POOL.x0 + 0.3 + hash(i, 4.2) * 3.2, -0.35, POOL.z1 - 0.2 - hash(i, 6.6) * 1.6] : [POOL.x0 - 1.4 + hash(i, 8.8) * 2.2, FL, POOL.z1 + 0.1 + hash(i, 9.4) * 1.4]; });
  // the tent: the game's model, its door facing the middle of the room
  {
    const G = tentGeometries({ sway: () => 0, groups: { cloth: ['canvas', 'inner'], fixed: ['trim', 'gear', 'cap'] } });
    const tg = new THREE.Group(); tg.position.set(-8.5, FL, 5); tg.rotation.y = Math.PI / 2;
    const cloth = new THREE.Mesh(G.cloth, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tent', 0.12)), fixed = new THREE.Mesh(G.fixed, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'tentin', 0));
    for (const o of [cloth, fixed]) { o.castShadow = true; o.receiveShadow = true; tg.add(o); }
    room.add(tg);
  }
  scene.add(room);
  // the torch: a spot light that always exists (switching it on changes only its strength: no shader rebuild, no hitch)
  beamTex = makeBeam();
  spot = new THREE.SpotLight(0xffffff, 0, P.range, P.angle * Math.PI / 180, P.soft, 2);
  spot.map = beamTex; spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.02; spot.shadow.camera.near = 0.1;
  spot.shadow.autoUpdate = false;
  scene.add(spot, spot.target);
  built = true;
}

// the beam's pattern: a bright centre, a lighter ring, a soft edge and a faint spill (a canvas drawn by code)
function makeBeam() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const t = new THREE.CanvasTexture(c); t.userData.c = c; drawBeam(t); return t;
}
function drawBeam(t) {
  const c = t.userData.c, S = c.width, x = c.getContext('2d'), im = x.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const r = Math.hypot(i + 0.5 - S / 2, j + 0.5 - S / 2) / (S / 2);
    const core = Math.exp(-r * r * 9), ring = P.ring * 0.5 * Math.exp(-Math.pow((r - 0.62) / 0.09, 2)), body = 0.55 * (1 - Math.min(1, r / 0.8)) ** 0.7;
    const v = Math.min(1, Math.max(core + ring + body, P.spill * (1 - Math.min(1, r))));
    const k = (i + j * S) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.round(v * 255); im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); t.needsUpdate = true;
}
let beamKey = '';
// a colour for a temperature (approximation good for 1000-12000 K)
function kelvin(K, out) {
  const t = K / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  return out.setRGB(Math.min(255, Math.max(0, r)) / 255, Math.min(255, Math.max(0, g)) / 255, Math.min(255, Math.max(0, b)) / 255, THREE.SRGBColorSpace);
}

function onWorld(e) { E = e; built = false; room = null; }

// ---- walking: mouse to look (click the scene), WASD / arrows, Shift to hurry; F or the button: the torch ----
const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'KeyF' && !e.repeat) setOn(!on); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('mousemove', (e) => { if (document.pointerLockElement) { me.yaw -= e.movementX * 0.0022; me.pitch = Math.max(-1.3, Math.min(1.3, me.pitch - e.movementY * 0.0022)); } });
let touch = null;
addEventListener('touchstart', (e) => { if (e.target.tagName === 'CANVAS' && e.touches.length === 1) touch = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
addEventListener('touchmove', (e) => { if (!touch || e.touches.length !== 1) return; const t = e.touches[0]; me.yaw -= (t.clientX - touch[0]) * 0.005; me.pitch = Math.max(-1.3, Math.min(1.3, me.pitch - (t.clientY - touch[1]) * 0.005)); touch = [t.clientX, t.clientY]; }, { passive: true });
addEventListener('touchend', () => { touch = null; });
function setOn(v) { on = v; if (onBtn) { onBtn.textContent = on ? '🔦 Выключить (F)' : '🔦 Включить (F)'; onBtn.classList.toggle('on', on); } }

function tick(dt) {
  const I = window.__island; if (!E || !I) return;
  if (!built) { buildRoom(); I.freeze = true; }
  I.noDucks = true; I.noFish = true;
  // only the room, the river water under the pool and the lights are drawn
  const water = E.world.group.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.tWaterN);
  for (const o of E.scene.children) if (o !== room && !o.isLight && o !== spot.target && o !== E.world.group && !(o.isObject3D && o.type === 'Object3D' && o.children.length === 0)) o.visible = false;
  for (const o of E.world.group.children) o.visible = o === water;
  // the room light: the game's night, scaled
  for (const l of [E.sun, E.sun2]) l.intensity *= 0.0001; // the room is closed: no moon inside
  E.hemi.intensity = P.room * 1.6; E.hemi.color.setRGB(0.75, 0.8, 0.95); E.hemi.groundColor.setRGB(0.3, 0.28, 0.25);
  U.uAmb.value.setRGB(0.22, 0.24, 0.28).multiplyScalar(P.room); U.uSunVis.value = 0;
  U.uWind.value = P.wind; applyWindParams(U, WIND_BUILD);
  // walk
  const fw = new THREE.Vector3(-Math.sin(me.yaw), 0, -Math.cos(me.yaw)), rt = new THREE.Vector3(-fw.z, 0, fw.x);
  const sp = (keys.ShiftLeft || keys.ShiftRight ? 3.2 : 1.6) * dt, mv = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) mv.add(fw); if (keys.KeyS || keys.ArrowDown) mv.sub(fw); if (keys.KeyD || keys.ArrowRight) mv.add(rt); if (keys.KeyA || keys.ArrowLeft) mv.sub(rt);
  if (mv.lengthSq()) { mv.normalize().multiplyScalar(sp); const nx = Math.max(-RW / 2 + 0.4, Math.min(RW / 2 - 0.4, me.x + mv.x)), nz = Math.max(-RD / 2 + 0.4, Math.min(RD / 2 - 0.4, me.z + mv.z)); if (!(nx > POOL.x0 - 0.3 && nx < POOL.x1 + 0.3 && nz > POOL.z0 - 0.3 && nz < POOL.z1 + 0.3)) { me.x = nx; me.z = nz; } }
  const cam = E.camera, eye = new THREE.Vector3(me.x, FL + 1.65, me.z).applyMatrix4(room.matrixWorld);
  cam.position.copy(eye); cam.rotation.set(me.pitch, me.yaw + room.rotation.y, 0, 'YXZ'); cam.updateMatrixWorld();
  // the torch in the right hand at the chest, its beam following the look with a little lag
  const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  me.dir.lerp(look, P.lag > 0 ? 1 - Math.exp(-dt * (2 + (1 - P.lag) * 30)) : 1).normalize();
  const hand = new THREE.Vector3(0.28, -0.32, -0.15).applyQuaternion(cam.quaternion).add(cam.position);
  spot.position.copy(hand); spot.target.position.copy(hand).add(me.dir); spot.target.updateMatrixWorld();
  spot.intensity = on ? P.power : 0; spot.distance = P.range; spot.angle = P.angle * Math.PI / 180; spot.penumbra = P.soft; kelvin(P.kelvin, spot.color);
  const q = [512, 1024, 2048][P.shadowQ | 0];
  if (spot.shadow.mapSize.x !== q) { spot.shadow.mapSize.set(q, q); if (spot.shadow.map) { spot.shadow.map.dispose(); spot.shadow.map = null; } }
  spot.shadow.autoUpdate = on && P.shadows > 0.5; if (on && P.shadows <= 0.5) { spot.shadow.needsUpdate = false; }
  spot.castShadow = true; // stays on (switching it rebuilds every shader); with the shadows off the map is simply not redrawn
  const bk = P.ring + ',' + P.spill; if (bk !== beamKey) { beamKey = bk; drawBeam(beamTex); }
  // the water: the same torch for its own shader (glint and spot on the surface)
  const ca = Math.cos(spot.angle), ci = Math.cos(spot.angle * (1 - P.soft));
  U.uFlashP.value.set(hand.x, hand.y, hand.z, on ? P.power * 0.02 : 0); U.uFlashD.value.set(me.dir.x, me.dir.y, me.dir.z, ca); U.uFlashC.value.set(spot.color.r, spot.color.g, spot.color.b, ci);
  // fps
  fpsN++; fpsT += dt; if (fpsT > 0.5) { if (fpsEl) fpsEl.textContent = Math.round(fpsN / fpsT) + ' к/с' + (on ? (P.shadows > 0.5 ? ' · фонарь с тенями' : ' · фонарь без теней') : ' · фонарь выкл.'); fpsN = 0; fpsT = 0; }
}
let fpsN = 0, fpsT = 0, fpsEl = null, onBtn = null, box = null;

// ---- the panel ----
const inputs = {};
const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, params: P })); } catch (e) { /* ignore */ } if (box) box.value = buildText(); }
function buildText() { return JSON.stringify({ flashDemo: VERSION, params: P }); }
function syncInputs() { for (const k in inputs) { inputs[k][0].value = P[k]; inputs[k][1].textContent = fmt(P[k]); } }
function el(tag, attrs = {}, kids = []) { const e = document.createElement(tag); Object.assign(e, attrs); for (const k of kids) e.append(k); return e; }
function buildPanel() {
  document.head.append(el('style', { textContent: `
  #fd{position:fixed;left:0;top:0;bottom:0;width:min(320px,88vw);background:rgba(16,18,20,.9);color:#e8ece4;font:13px/1.35 system-ui,sans-serif;z-index:50;display:flex;flex-direction:column;transition:transform .2s}
  #fd.hid{transform:translateX(-100%)} #fdTog{position:fixed;left:min(320px,88vw);top:8px;z-index:51;background:rgba(16,18,20,.9);color:#e8ece4;border:0;border-radius:0 8px 8px 0;padding:8px 10px;font-size:15px}
  #fd.hid + #fdTog{left:0} #fd .sc{overflow:auto;padding:8px 10px 14px;flex:1}
  #fd h3{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#a8c4e0;margin:12px 0 4px}
  #fd .row{display:grid;grid-template-columns:1fr 44px;gap:2px 6px;align-items:center;margin:3px 0} #fd .row label{grid-column:1/3;font-size:12px;color:#cfd6dc}
  #fd input[type=range]{width:100%;accent-color:#8fb8df} #fd .val{text-align:right;font-variant-numeric:tabular-nums;color:#fff}
  #fd .btns{display:flex;flex-wrap:wrap;gap:4px} #fd button,#fdOn{background:#26313b;color:#e8ece4;border:1px solid #4a5d70;border-radius:6px;padding:5px 8px;font-size:12px}
  #fd button.on,#fdOn.on{background:#3f6f9a;border-color:#8fb8df} #fd textarea{width:100%;height:86px;font:11px monospace;background:#0d1013;color:#cfe0f0;border:1px solid #4a5d70;border-radius:6px;box-sizing:border-box}
  #fdOn{position:fixed;right:14px;bottom:18px;z-index:52;font-size:15px;padding:10px 14px} #fd .fps{font-size:12px;color:#a8c4e0;margin-left:auto}
  #fd p{margin:4px 0;color:#b9c2ca;font-size:12px}` }));
  const sc = el('div', { className: 'sc' }), panel = el('div', { id: 'fd', className: 'hid' }, [sc]);
  const en = document.getElementById('enter'); if (en) en.addEventListener('click', () => { if (innerWidth > 700) setTimeout(() => panel.classList.remove('hid'), 800); });
  const tog = el('button', { id: 'fdTog', textContent: '☰ Фонарик' }); tog.onclick = () => panel.classList.toggle('hid');
  fpsEl = el('span', { className: 'fps' });
  sc.append(el('div', { style: 'display:flex;align-items:center;gap:6px' }, [el('b', { textContent: 'Демо фонарика' }), fpsEl]));
  sc.append(el('p', { textContent: 'Щёлкните по сцене — мышь поворачивает взгляд (Esc — отпустить). WASD или стрелки — идти, Shift — быстрее, F — фонарик.' }));
  const pos = el('div', { className: 'btns' });
  for (const [name, x, z, yaw, pitch] of [['У входа', 9, 2, Math.PI / 2, -0.08], ['К берёзе', -2, -0.5, Math.PI / 2 - 0.1, 0.1], ['К воде и камышу', 0, -1.2, 0, -0.3], ['К палатке', -3, 5, Math.PI / 2, -0.15], ['К траве', 10.5, 3.5, Math.PI / 2 + 0.2, -0.45]]) pos.append(el('button', { textContent: name, onclick: () => Object.assign(me, { x, z, yaw, pitch }) }));
  sc.append(el('h3', { textContent: 'Встать' }), pos);
  for (const [title, items] of GROUPS) {
    sc.append(el('h3', { textContent: title }));
    for (const [k, label, min, max, step] of items) {
      const inp = el('input', { type: 'range', min, max, step, value: P[k] }), val = el('span', { className: 'val', textContent: fmt(P[k]) });
      inp.oninput = () => { P[k] = parseFloat(inp.value); val.textContent = fmt(P[k]); save(); };
      inputs[k] = [inp, val]; sc.append(el('div', { className: 'row' }, [el('label', { textContent: label }), inp, val]));
    }
  }
  sc.append(el('h3', { textContent: 'Сборка (все значения текстом)' }));
  box = el('textarea', { value: buildText(), spellcheck: false });
  const msg = el('span', { style: 'font-size:12px;color:#a8c4e0' }), note = (t) => { msg.textContent = t; setTimeout(() => { msg.textContent = ''; }, 2500); };
  const copy = el('button', { textContent: 'Копировать', onclick: async () => { box.value = buildText(); try { await navigator.clipboard.writeText(box.value); note('Скопировано'); } catch (e) { box.select(); try { document.execCommand('copy'); note('Скопировано'); } catch (e2) { note('Выделите и скопируйте'); } } } });
  const applyB = el('button', { textContent: 'Применить', onclick: () => { try { const o = JSON.parse(box.value), p = o.params || o; let n = 0; for (const k in DEF) if (typeof p[k] === 'number') { P[k] = p[k]; n++; } syncInputs(); save(); note('Применено: ' + n); } catch (e) { note('Не читается'); } } });
  const reset = el('button', { textContent: 'Сбросить', onclick: () => { P = Object.assign({}, DEF); syncInputs(); save(); note('По умолчанию'); } });
  sc.append(box, el('div', { className: 'btns', style: 'margin-top:4px;align-items:center' }, [copy, applyB, reset, msg]));
  onBtn = el('button', { id: 'fdOn', textContent: '🔦 Включить (F)', onclick: () => setOn(!on) });
  document.body.append(panel, tog, onBtn);
  addEventListener('click', (e) => { if (e.target.tagName === 'CANVAS' && built && !document.pointerLockElement && e.target.requestPointerLock) e.target.requestPointerLock(); });
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', buildPanel); else buildPanel();
// for checks
window.__flash = { P, me, setOn, get on() { return on; }, get spot() { return spot; }, get room() { return room; }, redraw: () => drawBeam(beamTex) };
