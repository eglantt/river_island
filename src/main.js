import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { U, WOPT } from './shaders.js';
// wind demo page: the same scene with the new wind (wind v2) and a panel of sliders (wind-demo.js)
const DEMO = globalThis.__WIND_DEMO || null;
WOPT.v2 = true; // wind v2 (the build tuned in the wind demo) in the game too since 0.0.52
import { WIND_BUILD, applyWindParams, makeGustCPU } from './windparams.js';
import { noiseTextureData, waterNormalData } from './noise.js';
import { buildWorld, disposeGroup, sm } from './world.js';
import { createFauna } from './fauna.js';
import { createAudio, testThunder, testCrackle, testFrogs, testMix } from './audio.js';
import { createCamp } from './camp.js';
import { createDucks } from './ducks.js';
import { createGulls } from './gulls.js';
import { createWaterFx } from './waterfx.js';
import { createSnakes } from './snakes.js';
import { createFish } from './fish.js';
import { createLightning } from './lightning.js';
import { createFlashlight } from './flashlight.js';
import { createGrass2 } from './grass2.js';
import { createReeds2 } from './reeds2.js';

const VERSION = '0.0.106 alpha';
const $ = (id) => document.getElementById(id);
document.querySelectorAll('.ver').forEach((e) => { e.textContent = 'Версия ' + VERSION; });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const coarse = matchMedia('(pointer: coarse)').matches;
const dpr = window.devicePixelRatio || 1;

// ---------- quality tiers ----------
const TIERS = {
  low: { name: 'Низкое', scale: 0.9, terr: 150, mtn: 256, grass: 11000, flowers: 380, reeds: 1700, forest: 650, far: 260, shadows: 0, bloom: 0, rain: 1800, ff: 20, ffIsle: 10, lily: 500, dust: 60, bf: 8, df: 4, ducks: 2, smoke: 14, atlas: 192, cards: 34, bushCards: 13, spruceLv: 12, sprucePer: 6, forestCards: 20, variants: 2, reedWall: 1500, reedIsle: 800, leaves: 2400, leafMode: 'leaves', algae: 2000, bankBush: 50 },
  med: { name: 'Среднее', scale: 1, terr: 190, mtn: 256, grass: 24000, flowers: 800, reeds: 2400, forest: 1300, far: 500, shadows: 1024, bloom: 0, rain: 4000, ff: 35, ffIsle: 15, lily: 800, dust: 120, bf: 14, df: 6, ducks: 4, smoke: 22, atlas: 320, cards: 56, bushCards: 20, spruceLv: 17, sprucePer: 8, forestCards: 36, variants: 3, reedWall: 2600, reedIsle: 1500, leaves: 5000, leafMode: 'leaves', algae: 3600, bankBush: 80 },
  high: { name: 'Высокое', scale: Math.min(dpr, 1.25), terr: 230, mtn: 512, grass: 45000, flowers: 1500, reeds: 3500, forest: 2300, far: 900, shadows: 1536, bloom: 1, rain: 8000, ff: 55, ffIsle: 20, lily: 1100, dust: 200, bf: 22, df: 8, ducks: 5, smoke: 30, atlas: 512, cards: 80, bushCards: 27, spruceLv: 20, sprucePer: 9, forestCards: 50, variants: 4, reedWall: 4000, reedIsle: 2200, leaves: 10000, leafMode: 'leaves', algae: 5500, bankBush: 110 },
};
const WEATHER = {
  clear: { name: 'Ясно', cover: 0.1, dark: 0, rain: 0, near: 120, far: 6500, wind: 0.1, mist: 0, storm: 0 },
  partly: { name: 'Облачно', cover: 0.46, dark: 0.05, rain: 0, near: 120, far: 6000, wind: 0.25, mist: 0, storm: 0 },
  overcast: { name: 'Пасмурно', cover: 0.86, dark: 0.42, rain: 0, near: 80, far: 3800, wind: 0.4, mist: 0.15, storm: 0 },
  fog: { name: 'Туман', cover: 0.62, dark: 0.3, rain: 0, near: 2, far: 150, wind: 0.03, mist: 1, storm: 0 },
  rain: { name: 'Дождь', cover: 0.93, dark: 0.55, rain: 0.75, near: 30, far: 1100, wind: 0.6, mist: 0.3, storm: 0 },
  storm: { name: 'Гроза', cover: 1, dark: 0.75, rain: 1, near: 20, far: 750, wind: 0.8, mist: 0.2, storm: 1 },
};
// phones: 'Среднее' without live shadows
const tier = (k) => Object.assign({}, TIERS[k], coarse && k === 'med' ? { shadows: 0 } : {}, { wind2: true });
const NEXT = { clear: ['partly', 'partly', 'clear'], partly: ['clear', 'overcast', 'partly'], overcast: ['partly', 'rain', 'fog'], fog: ['clear', 'partly'], rain: ['overcast', 'storm', 'partly'], storm: ['rain'] };

// ---------- settings ----------
const DEF = { cycle: 25, paused: false, hour: 17, day: 0, weather: 'clear', auto: true, quality: 'auto', wind: 0.35, volume: 0.7, mode: 'walk', clock: true, fps: false, seed: 20261124, camp: false, cap: 0, veg: 'gen' };
let S = Object.assign({}, DEF);
const SKEY = DEMO ? (DEMO.key || 'wind-demo-settings') : 'island-settings';
try { Object.assign(S, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { /* storage unavailable */ }
S.seed = DEF.seed; // always the standard island (11.12): a number saved by an older version is ignored
const save = () => { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };

// ---------- renderer ----------
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarse, powerPreference: 'high-performance' }); }
catch (e) { $('loadmsg').textContent = 'Не удалось запустить 3D-графику на этом устройстве.'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x9fb8d0, 120, 6000);
const camera = new THREE.PerspectiveCamera(70, 1, 0.08, 9000);
const sun = new THREE.DirectionalLight(0xffffff, 2); scene.add(sun, sun.target);
// (11.12) shadows from a moving sun: a shadow map redrawn for a slightly new sun direction every frame makes long
// shadows crawl like water. The light direction steps instead (every 4 s), and each step cross-fades over 0.6 s
// between two lights (the old and the new direction), so the shadows stand still and never jump.
const sun2 = new THREE.DirectionalLight(0xffffff, 0); scene.add(sun2, sun2.target);
// (0.0.69) the shadows follow the sun smoothly: two shadow maps, each from a fixed direction (fixed directions: no
// shimmering edges), always cross-fading — the old one (a) out, the new one (b) in — and when the new one is fully in,
// the next is made where the light will be at the end of the next step. The step is as long as it takes the shadow of
// a 12 m tree to move ~1.5 shadow-map texels (0.1–30 s: ~0.7 s at noon with a 25 min day, 30 s with a real-time
// day): the blend of two so close shadows reads as a gliding edge, not a tick (was: a jump every 4 s).
// (0.0.70) one shadow pass a frame: the two maps are redrawn in turn (each 30 times a second on a 60 Hz screen; only the
// snakes move in them), a map whose direction just changed first. A light is moved only in the frame its map is
// redrawn, so the map always matches where its light is.
const SH = { L: [sun, sun2], a: 0, k: 0, T: 1, dir: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0)], init: false, sun: true, turn: 0, fresh: [true, true], passes: 0 };
// (0.0.65) the simplified crowns exist only for the shadow maps: shown just while they are drawn (the scene's own
// draw list is made before that, so the camera never sees them)
if (renderer) { const sm = renderer.shadowMap, f0 = sm.render.bind(sm); sm.render = (...a) => { const px = world ? world.shadowProxies : []; for (const o of px) o.visible = true; f0(...a); for (const o of px) o.visible = false; }; }
const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x334422, 1); scene.add(hemi);
// lightning bolt
const bolts = createLightning(scene, U);

const noiseData = noiseTextureData(256), gustAt = makeGustCPU(noiseData, U);
const nt = new THREE.DataTexture(noiseData, 256, 256, THREE.RGBAFormat);
nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.magFilter = nt.minFilter = THREE.LinearFilter; nt.needsUpdate = true; U.tNoise.value = nt;
const wn = new THREE.DataTexture(waterNormalData(256), 256, 256, THREE.RGBAFormat);
wn.wrapS = wn.wrapT = THREE.RepeatWrapping; wn.magFilter = THREE.LinearFilter; wn.minFilter = THREE.LinearMipmapLinearFilter; wn.generateMipmaps = true; wn.needsUpdate = true; U.tWaterN.value = wn;

let tierKey = S.quality === 'auto' ? (coarse ? 'med' : 'high') : S.quality, Q = tier(tierKey);
let world = null, fauna = null, ducks = null, gulls = null, wfx = null, snakes = null, fish = null, camp = null, composer = null, bloom = null;
const audio = createAudio();
// (0.0.78) the hand torch: walk only; F or the round button; its light always exists (switching changes only its strength)
const torch = DEMO ? null : createFlashlight(scene, { shadows: true });
let torchOn = false;
function setTorch(v) { if (v === torchOn) return; torchOn = v; audio.click(v); const b = document.getElementById('torch'); if (b) { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); } }
{ const tb = document.getElementById('torch'); if (tb) tb.addEventListener('click', (e) => { e.stopPropagation(); setTorch(!torchOn); }); }

function applyRenderQuality() {
  let pr = Q.scale;
  const px = innerWidth * innerHeight * pr * pr; if (px > 3.2e6) pr *= Math.sqrt(3.2e6 / px);
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false);
  
  renderer.shadowMap.enabled = !!Q.shadows;
  for (const l of SH.L) {
    l.castShadow = !!Q.shadows;
    if (Q.shadows) {
      l.shadow.mapSize.set(Q.shadows, Q.shadows); if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; }
      const c = l.shadow.camera; c.left = c.bottom = -32; c.right = c.top = 32; c.near = 1; c.far = 260; c.updateProjectionMatrix(); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.015; // (11.12) less normal offset: at a low sun 0.04 lifted the shadow of a lying trunk ~15 cm off it
    }
  }
  for (const l of SH.L) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = true; } SH.fresh = [true, true]; // (0.0.70) redrawn in turn, one a frame (updateEnv)
  if (Q.bloom) {
    if (!composer) {
      composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.32, 0.55, 0.88); composer.addPass(bloom); composer.addPass(new OutputPass());
    }
    composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  }
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 78 : 66; camera.updateProjectionMatrix();
  U.uPx.value = innerHeight * pr * 0.5 / Math.tan(camera.fov * Math.PI / 360); // pixels per metre at 1 m
  scene.traverse((o) => { if (o.material && 'needsUpdate' in o.material) o.material.needsUpdate = true; });
}

// ---------- vegetation (0.0.82): «Генерация» (the grass and reeds as they were) / «Реализм» ----------
// «Реализм»: the new grass (blades in clumps over a carpet of cards painted by code: crosses and cups), the undercoat
// under it (the terrain's ground with a thatch, its bump, dark roots), cattail instead of the reeds (cards and a share in
// 3D) - the build chosen in the grass demo a5 (the modules' defaults). Built over the world, switched on the fly; the
// old grass and reeds are only hidden. Not on «Низкое» (the button is off; the choice is kept for a higher quality);
// on «Среднее» thinner.
let veg = null;
const vegOn = () => !DEMO && S.veg === 'real' && tierKey !== 'low';
function disposeVeg() {
  if (!veg) return;
  veg.g.dispose(); veg.r.dispose(); veg = null;
  if (world && world.meshes.grass) world.meshes.grass.visible = true;
}
function buildVeg() {
  disposeVeg();
  if (world && world.setFlowerMode) world.setFlowerMode(vegOn()); // (0.0.105) the new flowers with Realism, the old stars with Generation
  if (!vegOn() || !world) return;
  const med = tierKey === 'med', Qv = { atlas: Q.atlas, bloom: Q.bloom, shadows: Q.shadows };
  const g = createGrass2(world, Qv, scene, med ? { blades: 48, cards: 12.2 } : {});
  const mats = []; world.group.traverse((o) => { if (o.isMesh && o.material && o.material.customProgramCacheKey && /^terrain/.test(o.material.customProgramCacheKey())) mats.push(o.material); });
  g.applyUndercoat(mats);
  const r = createReeds2(world, Qv, scene, med ? { reed3D: 0.32 } : {});
  if (world.meshes.grass) world.meshes.grass.visible = false;
  veg = { g, r };
}

// ---------- player ----------
const P = { pos: new THREE.Vector3(), yaw: Math.PI / 2, pitch: 0.02, eye: 1.65, bob: 0, vy: 0, jy: 0, squat: 0, gy: 0, lastStep: 0, crouch: 0 };
let curve = null, flyU = 0;
function build() {
  disposeVeg();
  if (world) { scene.remove(world.group); disposeGroup(world.group); world.disposeExtra(); fauna.dispose(); ducks.dispose(); gulls.dispose(); wfx.dispose(); snakes.dispose(); camp.dispose(); fish.dispose(); }
  world = buildWorld(S.seed, Q); world.bakeImpostors(renderer); scene.add(world.group);
  { // frogs live at the lily pads and in the reeds near the island
    const pts = [], m4 = new THREE.Matrix4(), pads = world.meshes.pads;
    if (pads) for (let i = 0; i < pads.count && pts.length < 3; i += Math.max(1, Math.floor(pads.count / 3))) { pads.getMatrixAt(i, m4); pts.push([m4.elements[12], m4.elements[14]]); }
    const rp = world.reedPts.slice().sort((a, b) => Math.hypot(a.x, a.z - world.zc0) - Math.hypot(b.x, b.z - world.zc0));
    for (let i = 0; i < rp.length && pts.length < 7; i += 3) pts.push([rp[i].x, rp[i].z]);
    audio.setFrogs(pts);
  }
  fauna = createFauna(world, Q, scene); ducks = createDucks(world, Q, scene); gulls = createGulls(world, Q, scene); wfx = createWaterFx(scene, Q); snakes = createSnakes(world, Q, scene); fish = createFish(world, Q, scene);
  if (DEMO && DEMO.onWorld) DEMO.onWorld({ ducks, fauna, world, scene, camera, renderer, sun, sun2, hemi });
  camp = createCamp(world, Q, scene, coarse); camp.setVisible(!!S.camp);
  buildVeg();
  U.uCampA.value.set(camp.tentP.x, camp.tentP.z, camp.fireP.x, camp.fireP.z); U.uCampB.value.set(Math.cos(camp.yaw), Math.sin(camp.yaw), camp.halfW, camp.halfL); U.uPit.value.set(camp.pitR + 0.11, camp.pitR + 0.7); U.uTentY.value = camp.tentP.y;
  P.pos.set(world.spawn[0], world.H(world.spawn[0], world.spawn[1]) + P.eye, world.spawn[1]); P.pitch = 0.02; P.gy = P.pos.y; P.jy = 0; P.vy = 0;
  // face roughly west along the river, avoiding a trunk right in front
  let best = Math.PI / 2, bestScore = -1;
  for (let k = -8; k <= 8; k++) {
    const yaw = Math.PI / 2 + k * 0.12, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let score = 3;
    for (const [tx, tz] of world.trunks) {
      const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz); if (d > 16) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))); score = Math.min(score, ang + d * 0.02);
    }
    score -= Math.abs(k) * 0.02;
    if (score > bestScore) { bestScore = score; best = yaw; }
  }
  P.yaw = best;
  const c = new THREE.Vector3(0, 0, world.zc0), pts = [];
  const ring = [[1.9, 2.2, 0], [1.6, 1.2, 0.8], [1.15, 3.5, 1.6], [2.4, 9, 2.4], [3.2, 22, 3.2], [2.2, 5, 4.0], [1.25, 1.1, 4.8], [1.7, 1.4, 5.6]];
  ring.forEach(([r, y, a]) => pts.push(new THREE.Vector3(c.x + Math.cos(a) * world.irx * r, y, c.z + Math.sin(a) * world.irz * r * 1.4)));
  curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  for (const l of SH.L) if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } SH.fresh = [true, true];
  applyRenderQuality();
}

const walkable = (x, z) => world.H(x, z) > 0.08 && (world.islandE(x, z) < 1.25 || world.bar.q(x, z) < 1.2) && !world.trunks.some(([tx, tz, r, k]) => k !== 'stone' && (tx - x) ** 2 + (tz - z) ** 2 < r * r) && !(world.stoneTop(x, z) - world.H(x, z) > 0.9) && !camp.blocks(x, z, P.jy > 0.25, P.pos.x, P.pos.z); // (0.0.99) over the fire in a jump

// ---------- input ----------
const keys = {}; let joy = null, look = null, rjoy = null; const jv = { x: 0, y: 0 }, rv = { x: 0, y: 0 }; let lookDX = 0, lookDY = 0, jumpReq = false;
const rstickEl = $('rstick'), rknob = $('rknob'), jumpEl = $('jump');
let ctlLast = 0, upId = null; const ctlTouch = () => { ctlLast = performance.now(); };
const showEl = (el, x, y) => { el.style.left = x + 'px'; el.style.top = y + 'px'; el.classList.add('vis'); };
const onJumpBtn = (x, y) => { if (!jumpEl.classList.contains('vis')) return false; const b = jumpEl.getBoundingClientRect(); return Math.hypot(x - (b.left + b.width / 2), y - (b.top + b.height / 2)) < b.width * 0.7; };
addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; keys[e.code] = true; if (e.code === 'Space' && started) { jumpReq = true; e.preventDefault(); } if (e.code === 'Escape' && photo) setPhoto(false); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
// debug: U in the free camera shows markers above the snakes
let snakeMarks = null, showMarks = false;
addEventListener('keydown', (e) => { if (e.code === 'KeyU' && freeCam) showMarks = !showMarks; });
addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat && e.target.tagName !== 'INPUT' && started && S.mode === 'walk' && !freeCam && !photo) setTorch(!torchOn); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const pad = $('pad'), stick = $('stick'), knob = $('knob');
pad.addEventListener('pointerdown', (e) => {
  if (!started) return; closePanel();
  try { pad.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  if (e.pointerType !== 'mouse') ctlTouch();
  if (freeCam && e.pointerType !== 'mouse' && touchUI()) { const db = $('down').getBoundingClientRect(); if (onJumpBtn(e.clientX, e.clientY)) { upHeld = 1; upId = e.pointerId; return; } if ($('down').classList.contains('vis') && Math.hypot(e.clientX - db.left - 36, e.clientY - db.top - 36) < 50) { upHeld = -1; upId = e.pointerId; return; } }
  if (e.pointerType !== 'mouse' && touchUI() && $('crouch').classList.contains('vis')) { const cb = $('crouch').getBoundingClientRect(); if (Math.hypot(e.clientX - cb.left - 36, e.clientY - cb.top - 36) < 44) { crouchT = !crouchT; $('crouch').classList.toggle('down', crouchT); return; } }
  if (e.pointerType !== 'mouse' && touchUI() && onJumpBtn(e.clientX, e.clientY)) { jumpReq = true; jumpEl.classList.add('down'); setTimeout(() => jumpEl.classList.remove('down'), 150); return; }
  if (e.pointerType !== 'mouse' && touchUI() && !rjoy && e.clientX >= innerWidth * 0.5 && e.clientY > innerHeight * 0.5) {
    // right joystick appears under the finger, jump button just below it (or to its left near the bottom edge)
    const r = 58, cx = Math.min(e.clientX, innerWidth - r - 8), cy = Math.min(e.clientY, innerHeight - r - 8);
    rjoy = { id: e.pointerId, x: cx, y: cy, r };
    showEl(rstickEl, cx - r, cy - r);
    const below = cy + r + 14 + 72 < innerHeight - 6;
    showEl(jumpEl, below ? cx - 36 : cx - r - 14 - 72, below ? cy + r + 14 : cy - 36);
    { const jb = jumpEl.getBoundingClientRect(); if (freeCam) showEl($('down'), jb.left - 84, jb.top); showEl($('crouch'), jb.left - (freeCam ? 168 : 84), jb.top); }
    return;
  }
  if (e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.5 && !joy && (S.mode === 'walk' || freeCam)) {
    joy = { id: e.pointerId, x: e.clientX, y: e.clientY }; showEl(stick, e.clientX - 60, e.clientY - 60);
  } else if (e.pointerType === 'mouse' && !coarse && !locked() && pad.requestPointerLock) {
    try { const r = pad.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) { /* not allowed here */ }
    if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  } else if (!look && !locked()) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
const locked = () => document.pointerLockElement === pad;
document.addEventListener('mousemove', (e) => { if (locked()) { lookDX += e.movementX || 0; lookDY += e.movementY || 0; } });
pad.addEventListener('pointermove', (e) => {
  if (joy && e.pointerId === joy.id) {
    let dx = e.clientX - joy.x, dy = e.clientY - joy.y; const l = Math.hypot(dx, dy), r = 46; if (l > r) { dx *= r / l; dy *= r / l; }
    jv.x = dx / r; jv.y = dy / r; knob.style.transform = `translate(${dx}px,${dy}px)`;
  }
  if (look && e.pointerId === look.id && !locked()) { lookDX += e.clientX - look.x; lookDY += e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; }
  if (rjoy && e.pointerId === rjoy.id) {
    let dx = e.clientX - rjoy.x, dy = e.clientY - rjoy.y; const l = Math.hypot(dx, dy), r = rjoy.r * 0.75; if (l > r) { dx *= r / l; dy *= r / l; }
    rv.x = dx / r; rv.y = dy / r; rknob.style.transform = `translate(${dx}px,${dy}px)`;
  }
});
const up = (e) => {
  if (e.pointerId === upId) { upHeld = 0; upId = null; }
  if (e.pointerType !== 'mouse') ctlTouch();
  if (joy && e.pointerId === joy.id) { joy = null; jv.x = jv.y = 0; knob.style.transform = ''; }
  if (look && e.pointerId === look.id) look = null;
  if (rjoy && e.pointerId === rjoy.id) { rjoy = null; rv.x = rv.y = 0; rknob.style.transform = ''; }
};
const touchUI = () => coarse && started && (S.mode === 'walk' || freeCam) && !photo;
pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);

// ---------- environment state ----------
const W = { cover: 0.1, dark: 0, rain: 0, near: 120, far: 6500, wind: 0, mist: 0, storm: 0 };
Object.assign(W, WEATHER[S.weather]);
let weatherRate = 1 / 30, nextAuto = 3 + Math.random() * 3, autoClock = 0;
let dbgA = null, dbgK = null, flash = 0, nextStrike = 5, strikeSeq = [], strikeKind = 'ground';
let windS = S.wind, gameTime = 0;
// how close the nearest leafy crown is (0 far .. 1 under it), for the leaf rustle; refreshed twice a second
let treeNearV = 0, treeNearT = 0;
function treeNear() {
  if ((treeNearT -= 1) > 0) return treeNearV; treeNearT = 30;
  let d = 1e9; const c = camera.position;
  for (const t of world.trunks) if (t[4] && t[3] !== 'dead') d = Math.min(d, Math.hypot(t[0] - c.x, t[1] - c.z) - t[4] * 0.3);
  return (treeNearV = Math.min(1, Math.max(0, 1 - d / 22)));
}
// (0.0.71) the twilight in more steps (was -9 -> -3 in one): the afterglow builds from ~12 deg below the horizon,
// strongest near it, fading to ~+10 deg; no steep stretch (the glow no longer comes on "like a switch")
const keysPal = [
  [-18, '#03050c', '#0a1020', '#000000'], [-12, '#070b1c', '#121a38', '#0d0a18'], [-9, '#0b1430', '#1f2852', '#2a1a3a'],
  [-6, '#12204a', '#4a3a62', '#7a3a40'], [-4, '#182856', '#86525e', '#c8503a'], [-2, '#213560', '#c06a56', '#ff6a3a'],
  [0, '#2a4478', '#e08258', '#ff854a'], [2, '#365791', '#f0915a', '#ff9a5a'], [5, '#4068a8', '#f0aa78', '#ffb072'],
  [9, '#4a78c0', '#f0c391', '#ffc78e'], [24, '#3f7bd6', '#b8d3ec', '#ffeccc'], [60, '#2f6fd6', '#c4ddf3', '#fff4dd'],
].map(([e, z, h, g]) => [e, new THREE.Color(z), new THREE.Color(h), new THREE.Color(g)]);
const sunPal = [[-3, '#ff4a1a'], [2, '#ff7a35'], [8, '#ffa865'], [20, '#ffdcb5'], [50, '#fff4e6']].map(([e, c]) => [e, new THREE.Color(c)]);
function pal(list, e, idx, out) {
  if (e <= list[0][0]) return out.copy(list[0][idx]);
  for (let i = 1; i < list.length; i++) if (e <= list[i][0]) { const t = (e - list[i - 1][0]) / (list[i][0] - list[i - 1][0]); return out.copy(list[i - 1][idx]).lerp(list[i][idx], t); }
  return out.copy(list[list.length - 1][idx]);
}
const zen = new THREE.Color(), hor = new THREE.Color(), glow = new THREE.Color(), sc = new THREE.Color(), tc = new THREE.Color();
const lCol = new THREE.Color(), tc2 = new THREE.Vector3(), tc3 = new THREE.Vector3(), tc4 = new THREE.Vector3(), tc5 = new THREE.Vector3(); let dtEnv = 0;
function grey(c, k) { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; return tc.setRGB(l * 0.92 * k, l * 0.96 * k, l * k); }
function dirFor(h, maxEl) {
  const phi = Math.PI * (h - 5.5) / 15, el = maxEl * Math.cos(Math.PI * (h - 13) / 15);
  return new THREE.Vector3(Math.cos(phi) * Math.cos(el), Math.sin(el), -Math.sin(phi) * Math.cos(el));
}
// (0.0.69) where the light that casts the shadows (the sun by day, the moon by night) is at hour h of the day
function lightAt(h, day) {
  const sd = dirFor(h, 0.98); if (Math.asin(sd.y) * 57.3 > -3) return [sd, true];
  const phase = (((day + h / 24) / 29.5) + 0.42) % 1; return [dirFor(((h - phase * 24) % 24 + 24) % 24, 0.85), false];
}
// how far the shadow of a 12 m tall thing lies from its foot, along the ground (x, z), for a light direction
const shOff = (d) => { const y = Math.max(d.y, 0.087); return [12 * d.x / y, 12 * d.z / y]; };
let env = {};
// frog chorus by the clock of the island: starts 19:30, full 21:00-04:00, fades out by 06:00
const frogNight = (h) => (h >= 12 ? sm(19.5, 21, h) : 1 - sm(4, 6, h));
function updateEnv(dt) {
  dtEnv = dt;
  const h = S.hour;
  const sd = dirFor(h, 0.98), el = Math.asin(sd.y) * 57.3;
  const phase = (((S.day + h / 24) / 29.5) + 0.42) % 1;
  const md = dirFor(((h - phase * 24) % 24 + 24) % 24, 0.85), mBright = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  U.uSunDir.value.copy(sd); U.uMoonDir.value.copy(md); U.uMoonPhase.value = phase;
  const night = sm(-2, -12, el); U.uNight.value = night * (1 - W.cover * 0.85);
  U.uMoonVis.value = 0.25 + 0.75 * night; // (0.0.71) the disc is cut by the horizon and hidden by the mountains in front, not dimmed before
  // weather transitions
  const tw = WEATHER[S.weather], k = Math.min(1, dt * weatherRate * 3);
  for (const key of ['cover', 'dark', 'rain', 'near', 'far', 'wind', 'mist', 'storm']) W[key] += (tw[key] - W[key]) * k;
  U.uWet.value = clamp(U.uWet.value + (W.rain > 0.2 ? dt / 35 : -dt / 200), 0, 1);
  U.uCover.value = W.cover; U.uDark.value = W.dark; U.uRain.value = W.rain;
  const dawnMist = sm(3.8, 5.8, h) * (1 - sm(6.5, 9, h)) * 0.85 * (1 - W.rain);
  U.uMist.value = Math.max(W.mist, dawnMist);
  // sky colors
  pal(keysPal, el, 1, zen); pal(keysPal, el, 2, hor); pal(keysPal, el, 3, glow); pal(sunPal, el, 1, sc);
  const c = W.cover, dk = W.dark;
  zen.lerp(grey(zen, 1 - dk * 0.6), c * 0.85); hor.lerp(grey(hor, 1.02 - dk * 0.5), c * 0.8); glow.multiplyScalar(1 - c * 0.6);
  // (0.0.71) the direct sun weakens a little low in the sky and ends as the disc goes under the true horizon (it used to
  // fade from 7 deg up, while the disc still shone); the mountains take it off as they cover the disc (sOcc below)
  const sunEl = sm(-1.0, 0.8, el) * (0.4 + 0.6 * sm(0, 12, el));
  const sunInt = sunEl * (1 - 0.8 * dk - 0.12 * c);
  // (0.0.68) in fog and under a closed sky the light comes from all round, not from the sun: the direct share (what
  // casts shadows, glints on the water, shines through the leaves) drops — fog ~13%, overcast / rain ~25% — and as
  // much goes to the sky light, so the scene keeps its brightness. Clear and partly cloudy are unchanged.
  const kDir = 1 - Math.max(0.87 * W.mist, 0.75 * sm(0.55, 0.9, c)), kDiff = 1 - kDir;
  U.uZen.value.copy(zen); U.uHor.value.copy(hor); U.uGlow.value.copy(glow); U.uSunCol.value.copy(sc);
  U.uSunVis.value = sunEl * (1 - dk * 0.85) * kDir;
  const day = sm(-6, 6, el);
  U.uCloudLit.value.copy(sc).multiplyScalar(sunInt * 1.1).add(tc.copy(zen).multiplyScalar(0.55)).add(tc.copy(hor).multiplyScalar(0.35 * day))
    .add(tc.setRGB(0.05, 0.06, 0.09).multiplyScalar(mBright * night)).multiplyScalar(1 - dk * 0.5);
  U.uCloudDark.value.copy(hor).lerp(zen, 0.5).multiplyScalar(0.55 - dk * 0.25 + night * 0.1);
  // occlusion by the ridge line (horizon profile)
  // (0.0.71) the share of the disc above the ridge (disc radii as drawn: sun ~1.5 deg, moon ~1.6 deg): the light goes as
  // the disc goes behind the mountains, and is gone only when the whole disc is
  const occ = (d, R) => { const hz = world.horizonEl(Math.atan2(d.z, d.x)); return sm(hz - R, hz + R, Math.asin(d.y)); };
  const sOcc = occ(sd, 0.026), mOcc = occ(md, 0.028);
  U.uSunOccM.value = (1 - dk * 0.85) * kDir; // the disc itself: only clouds and fog dim it
  U.uSunOcc.value = sOcc; U.uMoonOcc.value = mOcc;
  // lights
  let lI; const lDir = tc2.copy(el > -3 ? sd : md).normalize();
  // (0.0.71) sun and moon hand over where both are ~0 (sun light ends at -1 deg, the moon's grows from -3 to -10 deg of
  // the sun as the sky darkens): no moonlight coming on like a switch
  if (el > -3) { lCol.copy(sc); lI = 2.7 * sunInt * sOcc; }
  else { lCol.setRGB(0.5, 0.62, 1.0); lI = 0.4 * mBright /* (0.0.82) -20% */ * (0.5 + 0.5 * sm(0, 0.15, md.y)) * (1 - 0.75 * c) * mOcc * sm(-3, -10, el); }
  const lOff = lI * kDiff * Math.max(0.15, lDir.y); lI *= kDir; // (0.0.68) the direct share; lOff goes to the sky light
  {
    const isSun = el > -3, hr = S.paused ? 0 : 24 / (S.cycle * 60); // game hours per second
    // the next step: as long as the 12 m shadow takes to move ~1.5 texels (0.1–30 s); the new map is made where the
    // light will be at its end, so the shadow on screen keeps up with the sun
    const newStep = () => {
      const D = 1.5 * 64 / (Q.shadows || 1024), o0 = shOff(lDir), o1 = shOff(lightAt((h + hr) % 24, S.day)[0]);
      const v = Math.hypot(o1[0] - o0[0], o1[1] - o0[1]); // metres a second
      SH.T = hr > 0 ? clamp(D / Math.max(v, 1e-6), 0.1, 30) : 1;
      SH.dir[1 - SH.a].copy(hr > 0 ? lightAt((h + hr * SH.T) % 24, S.day)[0] : lDir); SH.fresh[1 - SH.a] = true;
    };
    const B0 = 1 - SH.a;
    if (!SH.init || isSun !== SH.sun || Math.acos(Math.min(1, SH.dir[B0].dot(lDir))) > 0.2) { // first frame, sun <-> moon, a jump in time: no fade
      SH.init = true; SH.sun = isSun; SH.dir[SH.a].copy(lDir); SH.fresh[SH.a] = true; SH.k = 0; newStep();
    } else {
      SH.k += dtEnv / SH.T;
      if (SH.k >= 1) { SH.a = 1 - SH.a; SH.k = Math.min(SH.k - 1, 0.99); newStep(); }
    }
    const kk = SH.k, a2 = SH.a, b2 = 1 - a2;
    SH.L[a2].intensity = lI * (1 - kk); SH.L[b2].intensity = lI * kk;
    const tgt = new THREE.Vector3(P.pos.x * 0.3, 0, world.zc0 * 0.7 + P.pos.z * 0.3);
    // which map is redrawn this frame: one with a new direction first (the incoming one before the outgoing), else in turn
    const r = SH.fresh[b2] ? b2 : SH.fresh[a2] ? a2 : (SH.turn = 1 - SH.turn);
    SH.fresh[r] = false; SH.L[r].shadow.needsUpdate = true; SH.passes++;
    for (let i = 0; i < 2; i++) {
      const l = SH.L[i], d = SH.dir[i]; l.color.copy(lCol);
      if (i !== r) continue; // the other light stays where its map was drawn
      // the shadow box moves only by whole shadow-map texels (in the light's own frame): no crawling edges
      const ts = 64 / (Q.shadows || 1024), rx = tc3.set(0, 1, 0).cross(d); if (rx.lengthSq() < 1e-6) rx.set(1, 0, 0); rx.normalize(); const ux = tc4.copy(d).cross(rx).normalize();
      const pr0 = tgt.dot(rx), pu0 = tgt.dot(ux), snapT = tc5.copy(tgt).addScaledVector(rx, Math.round(pr0 / ts) * ts - pr0).addScaledVector(ux, Math.round(pu0 / ts) * ts - pu0);
      l.target.position.copy(snapT); l.position.copy(d).multiplyScalar(120).add(snapT);
    }
  }
  hemi.color.copy(zen).lerp(hor, 0.45).lerp(tc.setRGB(0.09, 0.12, 0.26), night * 0.85);
  hemi.groundColor.setRGB(0.16, 0.17, 0.09).multiplyScalar(0.3 + 0.7 * day);
  hemi.intensity = (0.55 + 0.55 * day) * (1 - dk * 0.3) + U.uFlash.value * 3 + DIFF_G * (el > -3 ? 1 : 2) * lOff; // (0.0.68) the sun- or moonlight taken off the direct share
  U.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.65);
  renderer.toneMappingExposure = 0.85 + 0.75 * night + 0.25 * dk;
  // fog
  // the horizon under clouds is the clouds' own (darker) colour: the distant haze and fog follow it, so mountains
  // are not lighter than the overcast or night sky above them
  U.uHaze.value.copy(hor).lerp(U.uCloudDark.value, Math.min(1, W.cover * 0.9) * (0.6 + 0.4 * night));
  const fogC = tc.copy(U.uHaze.value).lerp(zen, 0.15);
  { // mountains read darker than the sky at night and under clouds: dimmer haze, less of it, darker slopes;
    // moonlight lifts them a little (the lit side comes from the moon light itself)
    const moon = mBright * sm(0, 0.15, md.y) * (1 - c);
    U.uMtnK.value.set(
      (1 - 0.65 * c * c) * (1 - night) + (0.2 + 0.08 * moon) * night,
      1 - 0.65 * night,
      (1 - 0.4 * c * c) * (1 - night) + (0.1 + 0.08 * moon) * night);
  }
  if (W.mist > 0.3) fogC.lerp(grey(hor, 1.05), 0.5);
  // (0.0.92) night in the "fog" weather (nf: 0 by day, at dusk it comes in with the night): the fog a pale veil, not dark
  // (+25%, +50% under a full moon, a little cool), an extra exponential fog (0.015/m), the sky wholly covered
  const nf = night * sm(0.5, 1, W.mist), moonL = mBright * sm(0, 0.15, md.y);
  U.uNFog.value.set(0.015 * nf, nf, 0, 0);
  scene.fog.color.copy(fogC); scene.fog.near = W.near; scene.fog.far = W.far * (1 - dawnMist * 0.4); U.uFogNear.value = scene.fog.near; U.uFogFar.value = scene.fog.far;
  U.uFogCol.value.copy(fogC).lerp(tc.setRGB(0.6, 0.65, 0.7).multiplyScalar(day * 0.8 + 0.1), 0.25);
  renderer.setClearColor(fogC); U.uSkyFog.value.copy(fogC); U.uFogSky.value = 1 - sm(300, 5200, scene.fog.far);
  // (0.0.92) note: tc is fogC, so the line above it hands the sky (uSkyFog) the cool grey of uFogCol's lerp, not the fog
  // colour (kept: by day that is the look). At night in fog the woods, the water and the ground fog took the far darker
  // fog colour while the sky was this grey: black outlines on a grey sky. Now at night in fog both go to the sky's grey,
  // lifted into a pale veil (+25%, +50% under a full moon, a little cool)
  if (nf > 0) {
    NFTINT.copy(U.uSkyFog.value).multiplyScalar(1 + 0.25 + 0.25 * moonL).multiply(NFT2.setRGB(0.96, 1, 1.06));
    scene.fog.color.lerp(NFTINT, nf); U.uSkyFog.value.lerp(NFTINT, nf); renderer.setClearColor(U.uSkyFog.value);
    screenColour(U.uSkyFog.value, renderer.toneMappingExposure, U.uNFogC.value);
  }
  // wind
  // weather sets the wind (storm 0.8 ... fog 0.03); the settings slider shifts it around its middle (0.35)
  windS += (clamp(W.wind + (S.wind - 0.35), 0, 1) - windS) * Math.min(1, dt * 0.4);
  U.uWind.value = windS;
  if (!DEMO) applyWindParams(U, WIND_BUILD);
  if (camp) U.uFireGust.value = gustAt(camp.fireP.x, camp.fireP.z);
  const wa = Math.sin(gameTime * 0.01) * 0.4; U.uWindDir.value.set(Math.cos(wa) * 0.9 + 0.1, Math.sin(wa) * 0.5 + 0.4).normalize();
  U.uCloudOff.value.addScaledVector(U.uWindDir.value, dt * (0.0012 + windS * 0.0035));
  U.uCloudOff.value.set(U.uCloudOff.value.x % 1, U.uCloudOff.value.y % 1);
  // (0.0.85) ground fog (HFOG in shaders.js): as thick as the old mist sheets were (dawn, fog, a little in overcast / rain);
  // thicker and taller in the "fog" weather; clumps off on low; glows towards a low sun
  // (0.0.92) at night in fog thicker (x1.5) and higher (+0.5 m): the night and dawn ground fog is the densest
  const nh = night * Math.max(sm(0.5, 1, W.mist), dawnMist / 0.85); // only in the 'fog' weather and the dawn mist (not the rain's)
  U.uHF.value.set(0.055 * U.uMist.value * (1 + 0.5 * nh), 0.8 + 0.7 * clamp(W.mist, 0, 1) + 0.5 * nh, 0, tierKey === 'low' ? 0 : 1);
  U.uHFS.value.set(sd.x, sd.y, sd.z, sm(-0.06, 0.08, sd.y) * (1 - W.dark) * (1 - 0.7 * c) * 0.9);
  U.uHFW.value.x = (U.uHFW.value.x + dt * (0.004 + windS * 0.03)) % 1000;
  if ((fogScan += dt) > 1) { fogScan = 0; fogMats(); }
  // particles
  const dry = 1 - sm(0.1, 0.4, W.rain);
  U.uFF.value = sm(-3, -9, el) * dry; U.uDust.value = sunInt * sOcc * (1 - c) * (1 - night);
  world.meshes.rain.visible = W.rain > 0.02;
  world.meshes.rain.geometry.setDrawRange(0, Math.floor(Q.rain * 2 * clamp(W.rain, 0, 1)));
  world.meshes.mist.visible = U.uMist.value > 0.02;
  world.meshes.ff.visible = U.uFF.value * (1 - sm(0.2, 0.6, W.mist)) > 0.01; world.meshes.dust.visible = U.uDust.value > 0.02;
  // rainbow: after rain, sun low behind the viewer
  const rbT = (U.uWet.value > 0.25 && W.rain < 0.08 && W.cover < 0.8 && el > 2 && el < 40 && sOcc > 0.5) ? Math.min(1, (U.uWet.value - 0.25) * 2) : 0;
  U.uRainbow.value += (rbT - U.uRainbow.value) * Math.min(1, dt * 0.3);
  U.uOpen.value += (sm(4, 14, el) - U.uOpen.value) * Math.min(1, dt * 0.05);
  // (0.0.90) no butterflies, dragonflies, fireflies or bats in fog (the "fog" weather and the dawn mist), fading out and back
  // in as it comes and goes, as with the rain (dry)
  // (0.0.91) the night ones (fireflies, bats) only mind the "fog" weather: in the clear dawn mist they stay till it gets light
  const clearAir = 1 - sm(0.2, 0.6, U.uMist.value), clearAirN = 1 - sm(0.2, 0.6, W.mist);
  U.uFF.value *= clearAirN;
  env = { el, night, day, sunInt, dry, h,
    bfly: sm(7, 18, el) * dry * (1 - dk * 0.7) * clearAir, dfly: sm(1, 10, el) * dry * clearAir, birds: sm(-3, 5, el) * (1 - sm(0.4, 0.8, W.rain)),
    bats: sm(-5, -10, el) * dry * clearAirN, fish: 1 - W.storm * 0.9 };
}

function lightning(dt) {
  if (W.storm > 0.6) {
    nextStrike -= dt;
    if (nextStrike <= 0) {
      nextStrike = Math.random() < 0.25 ? 1 + Math.random() * 1.5 : 6 + Math.random() * 9;
      const r = Math.random(), kind = dbgK || (r < 0.3 ? 'cloud' : r < 0.45 ? 'near' : 'ground');
      const s = bolts.strike(camera.position, kind, Math.random, dbgA); dbgA = dbgK = null;
      U.uBolt.value.set(s.pos.x, s.pos.z, kind === 'cloud' ? 0 : 1, 0);
      const n = 2 + Math.floor(Math.random() * 3); strikeSeq = [];
      for (let i = 0, t = 0; i < n; i++) { strikeSeq.push([t, i === 0 ? 1 : 0.55 + Math.random() * 0.4]); t += 0.06 + Math.random() * 0.1; }
      flash = 0.001; strikeKind = kind;
      audio.thunder(s.dist / 340, kind === 'cloud' ? 0.25 : Math.max(0, 1 - s.dist / 2600));
    }
  }
  if (flash > 0) {
    flash += dt; let f = 0;
    for (const [d, v] of strikeSeq) if (flash > d && flash < d + 0.07) f = Math.max(f, v);
    f = Math.max(f, Math.exp(-(flash - 0.3) * 8) * 0.3 * (flash > 0.3 ? 1 : 0));
    const lastS = strikeSeq[strikeSeq.length - 1][0] + 0.07;
    const glowB = flash < lastS ? f : Math.max(0, 0.35 * (1 - (flash - lastS) / 0.35));
    U.uFlash.value = f * (strikeKind === 'cloud' ? 0.7 : 1); bolts.set(glowB); U.uBolt.value.w = glowB;
    if (flash > 1.2) { flash = 0; U.uFlash.value = 0; bolts.set(0); U.uBolt.value.w = 0; }
  }
}

let ripIdx = 0;
const fenv = {
  ripple: (x, z, a) => { U.uRip.value[ripIdx].set(x, z, gameTime % 3600, a); ripIdx = (ripIdx + 1) % 4; },
  splash: (p, v) => audio.splash(v * clamp(1 - p.distanceTo(camera.position) / 35, 0.1, 1)),
};

// ---------- movement ----------
const fwd = new THREE.Vector3(), right = new THREE.Vector3();
function surface() {
  const x = P.pos.x, z = P.pos.z, h = world.H(x, z);
  if (h < 0.18) return 'water';
  if (world.stoneTop(x, z) > world.H(x, z) + 0.05) return 'stone';   // standing on a stone
  if (world.trunks.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r + 0.5 && r > 0.5) || (camp.blocks(x, z))) return 'stone';
  if (h < 0.42) return 'sand';
  return 'grass';
}
let crouchT = false; // touch crouch / slow toggle
const duckLast = new THREE.Vector3(); let duckStill = 0;
let freeCam = false; const FC = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 }; let upHeld = 0;
function updatePlayer(dt) {
  if (freeCam) {
    FC.yaw -= lookDX * (coarse ? 0.0055 : 0.0035) + rv.x * Math.abs(rv.x) * dt * 2.4; FC.pitch = clamp(FC.pitch - lookDY * (coarse ? 0.0045 : 0.003) - rv.y * Math.abs(rv.y) * dt * 1.6, -1.5, 1.5); lookDX = lookDY = 0;
    let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - jv.y, s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + jv.x;
    const u = (keys.KeyE || keys.Space ? 1 : 0) - (keys.KeyQ ? 1 : 0) + upHeld;
    const slow = keys.KeyC || crouchT;
    const sp = (slow ? 4.5 : keys.ShiftLeft || keys.ShiftRight ? 120 : 18) * (1 + Math.max(0, FC.pos.y - 30) / 120);
    const cp = Math.cos(FC.pitch);
    fwd.set(-Math.sin(FC.yaw) * cp, Math.sin(FC.pitch), -Math.cos(FC.yaw) * cp); right.set(Math.cos(FC.yaw), 0, -Math.sin(FC.yaw));
    FC.pos.addScaledVector(fwd, f * sp * dt).addScaledVector(right, s * sp * dt); FC.pos.y += u * sp * dt;
    const r = Math.hypot(FC.pos.x, FC.pos.z), gnd = r < 1150 ? Math.max(world.H(FC.pos.x, FC.pos.z), 0) : (r < 5600 ? world.mh(r, Math.atan2(FC.pos.z, FC.pos.x)) : 0);
    FC.pos.y = Math.max(FC.pos.y, gnd + 0.8);
    camera.position.copy(FC.pos); camera.rotation.set(FC.pitch, FC.yaw, 0, 'YXZ'); return;
  }
  if (S.mode === 'fly') {
    flyU = (flyU + dt / 75) % 1;
    const p = curve.getPointAt(flyU), q = curve.getPointAt((flyU + 0.02) % 1);
    const minY = Math.max(world.H(p.x, p.z), 0) + 1.2; if (p.y < minY) p.y = minY;
    camera.position.copy(p);
    const center = new THREE.Vector3(0, 1.5, world.zc0), look = q.clone().lerp(center, 0.55); look.y = Math.min(look.y, p.y - 0.3);
    camera.lookAt(look); return;
  }
  P.yaw -= lookDX * (coarse ? 0.0055 : 0.0035); P.pitch = clamp(P.pitch - lookDY * (coarse ? 0.0045 : 0.003), -1.35, 1.35); lookDX = lookDY = 0;
  if (keys.ArrowLeft) P.yaw += dt * 1.8; if (keys.ArrowRight) P.yaw -= dt * 1.8;
  P.yaw -= rv.x * Math.abs(rv.x) * dt * 2.4; P.pitch = clamp(P.pitch - rv.y * Math.abs(rv.y) * dt * 1.6, -1.35, 1.35);
  let f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - jv.y;
  let s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + jv.x;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const crouch = !!(keys.KeyC || crouchT); P.crouch += ((crouch ? 1 : 0) - P.crouch) * Math.min(1, dt * 12);
  const run = (keys.ShiftLeft || keys.ShiftRight) && !crouch;
  const speed = (crouch ? 1.05 : run ? 4.2 : 2.3) * (joy ? 1.3 : 1);
  fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
  const dx = (fwd.x * f + right.x * s) * speed * dt, dz = (fwd.z * f + right.z * s) * speed * dt;
  if (l > 0.05) {
    if (walkable(P.pos.x + dx, P.pos.z + dz)) { P.pos.x += dx; P.pos.z += dz; }
    else if (walkable(P.pos.x + dx, P.pos.z)) P.pos.x += dx; else if (walkable(P.pos.x, P.pos.z + dz)) P.pos.z += dz;
    if (P.jy <= 0) P.bob += dt * Math.min(1, l) * speed * 3.2;
  }
  // jump
  if (jumpReq) { jumpReq = false; if (P.jy <= 0 && P.vy === 0) P.vy = crouch ? 2.2 : 3.2; }
  if (P.vy !== 0 || P.jy > 0) {
    P.vy -= 9.8 * dt; P.jy += P.vy * dt;
    if (P.jy <= 0) { P.jy = 0; P.vy = 0; P.squat = 0.09; audio.step(surface(), 1.6); }
  }
  P.squat = Math.max(0, P.squat - dt * 0.45);
  // footsteps on each down-beat of the walk bob
  const beat = Math.floor(P.bob / Math.PI); if (beat !== P.lastStep) { P.lastStep = beat; if (P.jy <= 0) audio.step(surface(), crouch ? 0.45 : run ? 1.2 : 0.9); }
  // (11.12) on a stone the feet are on its top (the stones are low: the player steps up onto them)
  const gy = Math.max(world.H(P.pos.x, P.pos.z), world.stoneTop(P.pos.x, P.pos.z)) + P.eye - 0.65 * P.crouch + Math.sin(P.bob) * 0.035 * (1 - 0.5 * P.crouch);
  P.gy += (gy - P.gy) * Math.min(1, dt * 10);
  P.pos.y = P.gy + P.jy - P.squat;
  camera.position.copy(P.pos);
  camera.rotation.set(P.pitch, P.yaw, Math.sin(P.bob * 0.5) * 0.004, 'YXZ');
}

// ---------- UI ----------
const panel = $('panel'), menuBtn = $('menu');
function closePanel() { panel.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); }
menuBtn.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; $('hint').classList.remove('on'); menuBtn.setAttribute('aria-expanded', String(!panel.hidden)); syncUI(); });
$('close').addEventListener('click', closePanel);
const fmt = (h) => { const m = Math.floor((h % 1) * 60); return `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
function seg(id, val) { document.querySelectorAll(`#${id} button`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(val)))); }
function syncUI() {
  seg('speed', S.cycle); $('pause').checked = S.paused; seg('wx', S.weather); seg('qual', S.quality); seg('mode', S.mode); seg('fcap', S.cap || 0);
  $('hour').value = S.hour; $('hourval').textContent = fmt(S.hour); $('auto').checked = S.auto; $('wind').value = S.wind; $('vol').value = S.volume;
  $('showclock').checked = S.clock; $('showfps').checked = S.fps; $('camp').checked = !!S.camp;
  { const low = tierKey === 'low'; seg('veg', low ? 'gen' : S.veg); document.querySelector('#veg button[data-v=real]').disabled = low; $('vnote').textContent = low ? 'Реализм доступен на среднем и высоком качестве' : S.veg === 'real' ? 'Плотнее и живее; кадров меньше' : ''; }
  $('qnote').textContent = S.quality === 'auto' ? `Сейчас: ${Q.name.toLowerCase()}` : '';
}
$('speed').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; S.cycle = +v; save(); syncUI(); });
$('pause').addEventListener('change', (e) => { S.paused = e.target.checked; save(); });
$('preset').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; S.hour = +v; save(); syncUI(); });
$('hour').addEventListener('input', (e) => { S.hour = +e.target.value; $('hourval').textContent = fmt(S.hour); });
$('hour').addEventListener('change', save);
$('wx').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; S.weather = v; weatherRate = 1 / 8; save(); syncUI(); });
$('auto').addEventListener('change', (e) => { S.auto = e.target.checked; save(); });
$('wind').addEventListener('input', (e) => { S.wind = +e.target.value; save(); });
$('vol').addEventListener('input', (e) => { S.volume = +e.target.value; save(); });
$('showclock').addEventListener('change', (e) => { S.clock = e.target.checked; save(); });
$('showfps').addEventListener('change', (e) => { S.fps = e.target.checked; save(); });
// (0.0.65) frame limit: 30 frames a second, each frame held for exactly two refreshes of a 60 Hz screen
$('fcap').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (v == null) return; S.cap = +v; save(); syncUI(); });
let camTaps = [];
$('camhead').addEventListener('pointerdown', (e) => {
  e.preventDefault(); const now = performance.now(); camTaps = camTaps.filter((t) => now - t < 3000); camTaps.push(now);
  if (camTaps.length >= 7) { // (0.0.69) 7 taps within 3 s, from the walk or the flyover
    camTaps = []; freeCam = !freeCam;
    if (freeCam) { FC.pos.copy(camera.position); const eu = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); FC.yaw = eu.y; FC.pitch = eu.x; }
    document.body.classList.toggle('freecam', freeCam);
    $('snapmsg').textContent = freeCam ? 'Свободная камера' : 'Свободная камера выключена'; $('snapmsg').classList.add('on'); setTimeout(() => { $('snapmsg').classList.remove('on'); $('snapmsg').textContent = 'Снимок сохранён'; }, 1800);
  }
});
$('mode').addEventListener('click', (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; if (freeCam) { freeCam = false; document.body.classList.remove('freecam'); } S.mode = v; save(); syncUI(); if (v === 'walk') camera.position.copy(P.pos); });
$('qual').addEventListener('click', (e) => {
  const v = e.target.dataset && e.target.dataset.v; if (!v) return; S.quality = v; save();
  const nk = v === 'auto' ? (coarse ? 'med' : 'high') : v; autoDone = v !== 'auto';
  if (nk !== tierKey) { tierKey = nk; Q = tier(nk); rebuildSoon(); }
  syncUI();
});
$('veg').addEventListener('click', (e) => {
  const v = e.target.dataset && e.target.dataset.v; if (!v || e.target.disabled || v === S.veg) return;
  S.veg = v; save(); $('busy').hidden = false; setTimeout(() => { buildVeg(); $('busy').hidden = true; syncUI(); }, 60);
});
$('camp').addEventListener('change', (e) => { S.camp = e.target.checked; save(); camp.setVisible(S.camp); for (const l of SH.L) if (l.shadow.map) { l.shadow.map.dispose(); l.shadow.map = null; } SH.fresh = [true, true]; applyRenderQuality(); });
let photo = false;
function setPhoto(v) { photo = v; document.body.classList.toggle('photo', v); closePanel(); }
$('photo').addEventListener('click', (e) => { e.stopPropagation(); setPhoto(true); });
$('photoexit').addEventListener('click', () => setPhoto(false));
let snapReq = false;
$('snap').addEventListener('click', () => { snapReq = true; });
function doSnap() {
  try {
    canvas.toBlob((b) => {
      if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b);
      const d = new Date(); a.download = `ostrov-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}.png`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      $('snapmsg').classList.add('on'); setTimeout(() => $('snapmsg').classList.remove('on'), 1800);
    }, 'image/png');
  } catch (err) { /* downloads blocked here */ }
}
function rebuildSoon() { $('busy').hidden = false; setTimeout(() => { build(); $('busy').hidden = true; syncUI(); }, 60); }

// ---------- auto quality ----------
let autoDone = S.quality !== 'auto', autoT = 0, autoFrames = 0, upgraded = false;
function autoQuality(dt) {
  if (autoDone || !started) return;
  autoT += dt; autoFrames++;
  if (autoT > 5) {
    const fps = autoFrames / autoT * (S.cap ? 60 / S.cap : 1); autoT = 0; /* (0.0.65) with the frame limit on, judged as if it were off */ autoFrames = 0;
    if (fps < 40 && tierKey === 'high') { tierKey = 'med'; Q = tier('med'); rebuildSoon(); }
    else if (fps < (coarse ? 33 : 27) && tierKey === 'med') { tierKey = 'low'; Q = tier('low'); rebuildSoon(); autoDone = true; }
    else if (fps < 24 && tierKey === 'low') { Q = Object.assign({}, Q, { scale: 0.72 }); applyRenderQuality(); autoDone = true; }
    else if (fps > 57 && tierKey === 'low' && !upgraded && !coarse) { upgraded = true; tierKey = 'med'; Q = tier('med'); rebuildSoon(); }
    else autoDone = true;
  }
}

// ---------- start ----------
let started = false;
$('enter').addEventListener('click', () => {
  started = true; $('start').hidden = true; audio.init();
  $('hint').classList.add('on'); setTimeout(() => $('hint').classList.remove('on'), 5500);
});
document.addEventListener('visibilitychange', () => audio.suspend(document.hidden));
if (!DEMO && location.protocol === 'https:' && 'serviceWorker' in navigator && /github\.io$/.test(location.hostname)) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* not allowed here */ } }
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('lost').hidden = false; });
canvas.addEventListener('webglcontextrestored', () => location.reload());
addEventListener('resize', () => applyRenderQuality());

// ---------- loop ----------
const dbs = new THREE.Vector2(); let hintT = 0;
let last = performance.now(), fpsS = 60, saveT = 0, lastMin = -1, lastWx = '';
// (0.0.67) the wind's phases run on a frame at a time at the speed the wind has now (see U.uPhA in shaders.js), so the
// wind slider and the weather change only how fast things swing from now on; they start again with the hourly wrap
// of uTime, as the swings did before
// (0.0.85) the ground fog in every material that has fog: the patched ones and the ShaderMaterials on U get its uniforms
// already; the plain three.js ones (and any ShaderMaterial with its own uniforms) get them here, checked once a second
// (0.0.92) a linear colour as the screen shows it: three's ACES filmic tone mapping (with the exposure), then sRGB
function screenColour(c, exposure, out) {
  const k = exposure / 0.6, r = c.r * k, g = c.g * k, b = c.b * k;
  const i = [0.59719 * r + 0.35458 * g + 0.04823 * b, 0.07600 * r + 0.90834 * g + 0.01566 * b, 0.02840 * r + 0.13383 * g + 0.83777 * b];
  const f = i.map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081));
  const o = [1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2], -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2], -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]];
  const e = (x) => { x = Math.min(1, Math.max(0, x)); return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055; };
  return out.set(e(o[0]), e(o[1]), e(o[2]));
}
let fogScan = 0; const NFTINT = new THREE.Color(), NFT2 = new THREE.Color();
function fogMats() {
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (!m.fog || m.userData.hf) continue;
      m.userData.hf = 1;
      if (m.isShaderMaterial) { if (m.uniforms && !m.uniforms.uHF) { m.uniforms.uHF = U.uHF; m.uniforms.uHFS = U.uHFS; m.uniforms.uHFW = U.uHFW; m.uniforms.uNFog = U.uNFog; m.uniforms.uNFogC = U.uNFogC; m.uniforms.uHFL = U.uHFL; } continue; }
      const prev = m.onBeforeCompile;
      if (prev && prev.toString().includes('uHFW')) continue; // patch() already adds them
      // (0.0.93) a material with its own program cache key would keep its old program (no rebuild, no uniforms): mark the key
      if (Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey')) { const ck = m.customProgramCacheKey; m.customProgramCacheKey = function () { return ck.call(this) + '|hf'; }; }
      m.onBeforeCompile = function (sh, r) { if (prev) prev.call(this, sh, r); sh.uniforms.uHF = U.uHF; sh.uniforms.uHFS = U.uHFS; sh.uniforms.uHFW = U.uHFW; sh.uniforms.uNFog = U.uNFog; sh.uniforms.uNFogC = U.uNFogC; sh.uniforms.uHFL = U.uHFL; };
      m.needsUpdate = true;
    }
  });
}
const DIFF_G = 0.8; // (0.0.68) how much of the direct sunlight taken off in fog / overcast is given back as sky light
function windPhases(dg, wrap) {
  const A = U.uPhA.value, B = U.uPhB.value, G = U.uPhG.value, C = U.uPhC.value, W = U.uWP.value, w = U.uWind.value, d = U.uWindDir.value;
  if (wrap) { A.set(0, 0, 0, 0); B.set(0, 0, 0, 0); G.set(0, 0, 0, 0); C.set(0, 0, 0, 0); }
  const gs = W[2].w * (0.3 + w) * dg;
  A.x += (0.6 + 0.8 * w) * dg; A.y += dg / Math.max(W[0].z, 0.5); A.z += (2 + 3.5 * w) * dg; A.w += (1.5 + 2 * w) * dg;
  B.x += W[2].x * dg; B.y += (0.035 + w * 0.03) * dg; B.z += (5 + 6 * w) * dg; B.w += (8 + 5 * w) * dg;
  G.x += d.x * gs; G.y += d.y * gs; G.z += d.x * 0.075 * dg; G.w += d.y * 0.075 * dg; C.x += d.x * 0.01 * dg; C.y += d.y * 0.01 * dg;
}
let capLast = 0;
function frame(now) {
  // the frame limit: skip the refreshes in between (a 4 ms allowance, so a frame due a little early is not pushed to
  // the third refresh); dt below is the real time since the last drawn frame, so every speed stays as it was
  if (S.cap && now - capLast < 1000 / S.cap - 4) { requestAnimationFrame(frame); return; }
  capLast = now;
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const dg = dt * (DEMO ? DEMO.timeScale : 1), t0 = U.uTime.value;
  gameTime += dg; U.uTime.value = (gameTime + (DEMO ? DEMO.tOff : 0)) % 3600;
  windPhases(dg, U.uTime.value < t0);
  if (!S.paused) {
    const prev = S.hour; S.hour += dt * 24 / (S.cycle * 60);
    if (S.hour >= 24) { S.hour -= 24; S.day++; }
    if (S.auto) { autoClock += (S.hour - prev + 24) % 24; if (autoClock > nextAuto) { autoClock = 0; nextAuto = 2 + Math.random() * 3.5; const opts = NEXT[S.weather]; let n = opts[Math.floor(Math.random() * opts.length)]; if (n === 'fog' && !(S.hour > 3 && S.hour < 9)) n = 'overcast'; S.weather = n; weatherRate = 1 / 40; if (!panel.hidden) syncUI(); } }
  }
  if (window.__island && window.__island.freeze) { /* debug camera */ }
  else if (started || S.mode === 'fly' || freeCam) updatePlayer(dt); else { P.yaw += dt * 0.03; camera.position.copy(P.pos); camera.rotation.set(0.03, P.yaw, 0, 'YXZ'); }
  updateEnv(dt); lightning(dt);
  if (DEMO) DEMO.tick(dt);
  if (veg) { veg.g.update(camera); veg.r.update(); }
  if (torch) {
    const can = started && S.mode === 'walk' && !freeCam && !photo;
    if (!can && torchOn) setTorch(false);
    const tb = document.getElementById('torch'); if (tb) tb.hidden = !can;
    torch.update(dt, camera, torchOn);
    // the frogs near where the beam falls fall silent for a few seconds
    if (torch.level > 0.5) { const h = torch.hand, d = torch.dir, ca = Math.cos(torch.spot.angle * 1.2); audio.hushFrogs((x, z) => { const dx = x - h.x, dy = -0.2 - h.y, dz = z - h.z, l = Math.hypot(dx, dy, dz); return l < 25 && (dx * d.x + dy * d.y + dz * d.z) / l > ca; }); }
  }
  U.uCam.value.copy(camera.position);
  world.group.children.forEach((o) => { if (o.material && o.material.side === THREE.BackSide) o.position.copy(camera.position); });
  fauna.update(dt, gameTime, Object.assign(env, fenv, { cam: camera.position, yaw: S.mode === 'walk' ? P.yaw + Math.PI / 2 : 0 }));
  // ducks, like the snakes, notice only the walking player
  // standing still for a moment or crouching lets the ducks come a little closer
  { const mv = Math.hypot(P.pos.x - duckLast.x, P.pos.z - duckLast.z); duckLast.copy(P.pos); duckStill = mv < dt * 0.25 ? duckStill + dt : 0; }
  const walkCam = S.mode === 'walk' && !freeCam ? camera.position : null;
  // birds on the water or at its edge, for the snakes to swim round (ducks ashore count too: the snake gives them room)
  const birdSpots = () => { const o = []; if (window.__island && window.__island.noDucks) return o; for (const k of ducks.list()) if (!k.fly) o.push({ x: k.p.x, z: k.p.z, r: 0.25 }); for (const g of gulls.list()) if (g.st === 'water' || g.st === 'ground') o.push({ x: g.x, z: g.z, r: 0.3 }); return o; };
  const snakePts = snakes.birdPts();
  if (!(window.__island && window.__island.noDucks)) gulls.update(dt, gameTime, Object.assign({}, env, { snakes: snakePts, view: camera, cam: walkCam, ducks: ducks.list(), rain: W.rain, storm: W.storm, fx: wfx }));
  if (!(window.__island && window.__island.noDucks)) ducks.update(dt, gameTime, Object.assign({}, env, { snakes: snakePts, view: camera, cam: walkCam, avoid: gulls.occupied(), rain: W.rain, storm: W.storm, fx: wfx, calm: P.crouch > 0.5 || duckStill > 1.5, quack: (x, z, n, k) => audio.quack(x, z, n, k) }));
  if (!(window.__island && window.__island.noFish)) fish.update(dt, gameTime, { cam: walkCam, view: camera, night: env.night, rain: W.rain, storm: W.storm, fx: wfx, splash: (p, v) => audio.splash(v * clamp(1 - p.distanceTo(camera.position) / 35, 0.1, 1)) });
  if (!(window.__island && window.__island.noDucks)) wfx.update(dt);
  // snakes notice only the walking player; the free camera and the auto flight are invisible to them
  // free camera, U: markers over the animals (11.12) — snakes red, one carp of the school light blue, the roach pink,
  // the drake orange, the gulls turquoise; over a fish under water the marker stands over the water at its place
  if (showMarks && freeCam) {
    const want = [];
    for (const sn of snakes.list()) want.push([0xff3020, sn.hd.x, Math.max(world.H(sn.hd.x, sn.hd.z), 0), sn.hd.z]);
    if (fish) {
      const c0 = fish.carp[0]; want.push([0x4fb4ff, c0.p.x, Math.max(c0.p.y, 0), c0.p.z]);
      for (const r of fish.roach) if (!r.hidden) want.push([0xff6fb5, r.p.x, Math.max(r.p.y, 0), r.p.z]);
    }
    if (ducks && ducks.birds[0]) { const p = ducks.birds[0].root.position; want.push([0xff8a1e, p.x, Math.max(p.y, world.H(p.x, p.z), 0) + 0.2, p.z]); }
    if (gulls) for (const g of gulls.birds) { const p = g.root.position; want.push([0x2fd6c6, p.x, Math.max(p.y, world.H(p.x, p.z), 0) + 0.25, p.z]); }
    if (!snakeMarks) snakeMarks = [];
    while (snakeMarks.length < want.length) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 12).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false })); m.renderOrder = 99; m.frustumCulled = false; scene.add(m); snakeMarks.push(m); }
    snakeMarks.forEach((m, i) => {
      const w = want[i]; m.visible = !!w; if (!w) return;
      m.material.color.setHex(w[0]);
      m.position.set(w[1], w[2] + 1.2 + 0.15 * Math.sin(gameTime * 4 + i), w[3]);
      m.scale.setScalar(Math.max(1, camera.position.distanceTo(m.position) / 25));
    });
  } else if (snakeMarks) snakeMarks.forEach((m) => { m.visible = false; });
  snakes.update(dt, gameTime, Object.assign({}, env, { birds: birdSpots(), cover: W.cover, rain: W.rain, cam: S.mode === 'walk' && !freeCam ? camera.position : null }));
  camp.update(dt, gameTime, { weather: S.weather, rain: W.rain, storm: W.storm, night: env.night });
  U.uCampOn.value = S.camp ? 1 : 0;
  if (audio.on) {
    const nd = fauna.nearest(camera.position); let pan = 0;
    if (nd.p) { const v = nd.p.clone().sub(camera.position); right.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw)); pan = clamp(v.dot(right) / (nd.d + 0.01), -1, 1); }
    const nearW = clamp(1.2 - (camera.position.y - Math.max(0, world.H(camera.position.x, camera.position.z)) - 1.2) * 0.2 - world.H(camera.position.x, camera.position.z) * 0.35, 0.3, 1);
    if (camp.state && S.camp) { const d = camera.position.distanceTo(camp.fireP); audio.fireSound(Math.max(camp.state.fire, camp.state.out ? 0.15 : 0) * clamp(1 - d / 22, 0, 1) ** 1.5, W.rain); } else audio.fireSound(0, 0);
    const tentD = S.camp ? Math.hypot(camera.position.x - camp.tentP.x, camera.position.z - camp.tentP.z) : 1e9;
    audio.update(dt, { volume: S.volume, wind: windS, gust: gustAt(camera.position.x, camera.position.z), trees: treeNear(),
      tent: clamp(1 - tentD / 14, 0, 1) ** 1.5 * clamp((windS * windS - 0.12) * 2.5, 0, 1), water: nearW, rain: W.rain,
      birds: (sm(4.5, 6, env.h) * (1 - sm(8.5, 10, env.h)) * 0.9 + 0.3 * env.day + 0.15 * sm(18.5, 19.5, env.h) * (1 - sm(20.5, 21.5, env.h))) * (1 - sm(0.2, 0.6, W.rain)),
      crickets: (0.2 * env.day + 0.85 * sm(-1, -6, env.el)) * env.dry, frogs: frogNight(env.h) * (1 - W.storm * 0.8) * (1 - sm(0.5, 1, W.rain) * 0.6), frogDay: (1 - frogNight(env.h)) * env.day * (0.6 * (1 - W.cover * 0.6) + 0.5 * U.uWet.value) * (1 - W.rain) * (1 - W.storm), lis: { x: camera.position.x, z: camera.position.z, yaw: P.yaw }, owl: sm(-6, -12, env.el) * env.dry,
      buzz: nd.p ? clamp(1 - nd.d / 2.8, 0, 1) : 0, buzzPan: pan });
  }
  autoQuality(dt);
  if (composer && Q.bloom) composer.render(); else renderer.render(scene, camera);
  if (snapReq) { snapReq = false; doSnap(); }
  // HUD
  fpsS += (1 / Math.max(dt, 1e-3) - fpsS) * 0.05;
  const mn = Math.floor(S.hour * 60);
  if (mn !== lastMin || S.weather !== lastWx) { lastMin = mn; lastWx = S.weather; $('clock').textContent = `${fmt(S.hour)} · ${WEATHER[S.weather].name}`; if (!panel.hidden) { $('hour').value = S.hour; $('hourval').textContent = fmt(S.hour); } }
  document.body.classList.toggle('touchui', touchUI());
  if (!joy && !rjoy && !look && performance.now() - ctlLast > 3000) for (const el of [stick, rstickEl, jumpEl, $('down'), $('crouch')]) el.classList.remove('vis');
  $('clock').hidden = !S.clock; $('fps').hidden = !S.fps;
  if (S.fps) { renderer.getDrawingBufferSize(dbs); $('fps').textContent = `${Math.round(fpsS)} к/с · ${Q.name.toLowerCase()} · ${dbs.x}×${dbs.y}`; }
  if ((hintT += dt) > 1) {
    hintT = 0;
    const warn = coarse && tierKey === 'high' && fpsS < 25;
    const t = S.quality === 'auto' ? `Сейчас: ${Q.name.toLowerCase()}` : warn ? 'Для этого устройства лучше «Среднее»' : '';
    if ($('qnote').textContent !== t) $('qnote').textContent = t;
  }
  if ((saveT += dt) > 5) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}

// boot after the loading message paints
requestAnimationFrame(() => setTimeout(() => {
  build(); syncUI(); $('loadmsg').hidden = true; $('enter').hidden = false;
  window.__island = { get renderer() { return renderer; }, get SH() { return SH; }, get ducks() { return ducks; }, get gulls() { return gulls; }, get wfx() { return wfx; }, get snakes() { return snakes; }, get fish() { return fish; }, testThunder, testCrackle, testFrogs, testMix, strike(a, k) { W.storm = 1; nextStrike = 0; dbgA = a; dbgK = k; }, get flash() { return flash; }, get camp() { return camp; }, get fauna() { return fauna; }, set(h, w, m) { if (h != null) S.hour = h; if (w) { S.weather = w; Object.assign(W, WEATHER[w]); } if (m) S.mode = m; }, pos: P, cam: camera, get world() { return world; }, U, get fps() { return fpsS; }, get tier() { return tierKey; }, get scene() { return scene; }, S, setQuality(v) { S.quality = v; save(); autoDone = true; if (v !== tierKey) { tierKey = v; Q = tier(v); rebuildSoon(); } } };
  requestAnimationFrame(frame);
}, 30));
