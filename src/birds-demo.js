// Birds demo: the island scene with the new rigged mallards and gull playing one action at a time, a panel of
// controls and a copyable build of the animation sliders.
import * as THREE from 'three';
import { createBird, actionState, footDrop, ACTIONS, ACTION_NAMES, DUR, BIRD_DEF } from './birds.js';

const VERSION = 1, KEY = 'birds-demo-params';
const SLIDERS = [
  ['size', 'Размер птицы', 0.6, 1.6, 0.01], ['flapK', 'Частота взмахов ×', 0.4, 2, 0.01], ['flapAmp', 'Размах взмахов ×', 0.3, 1.6, 0.01],
  ['glide', 'Чайка: доля парения', 0, 1, 0.01], ['walkK', 'Скорость шага ×', 0.4, 2, 0.01], ['sway', 'Раскачка тела при ходьбе ×', 0, 2, 0.01],
  ['headBob', 'Кивание головой ×', 0, 2, 0.01], ['waterLine', 'Посадка на воде, см (+ выше)', -3, 3, 0.1], ['takeoffK', 'Разгон при взлёте ×', 0.5, 2, 0.01],
  ['brakeK', 'Торможение при посадке ×', 0.5, 2, 0.01], ['foldTime', 'Складывание крыльев, с', 0.2, 2, 0.05],
];
const WATER = new Set(['swim', 'takeoff', 'takeoffWater', 'landWater', 'shake', 'fly']);
let P = Object.assign({}, BIRD_DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.params) Object.assign(P, s.params); } catch (e) { /* ignore */ }
const demo = { key: 'birds-demo-settings', timeScale: 1, tOff: 0, tick, onWorld };
globalThis.__WIND_DEMO = demo; // main.js reads the demo hook from here

let bird = null, kind = 'drake', act = 'swim', loop = true, tA = 0, stage = null, view = 'side', splash = null;
const orbit = { yaw: 0, pitch: 0.15, dist: 0.9, k: 1 };
function onWorld({ ducks, fauna }) {
  // the game's own ducks and gulls are hidden here
  if (ducks && ducks.meshes) for (const k in ducks.meshes) ducks.meshes[k].visible = false;
  if (fauna && fauna.gulls) for (const g of fauna.gulls) g.gm.root.visible = false;
  stage = null; if (bird) { bird.mesh.parent && bird.mesh.parent.remove(bird.mesh); bird = null; }
}
function findStage(w) {
  // a sandy stretch of the island shore: ground start on the sand, water start 3.5 m out, path along the shore
  let best = null;
  for (let k = 0; k < 72; k++) {
    const a = k / 72 * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    let gx = 0, gz = w.zc0, found = false;
    for (let r = 3; r < 60; r += 0.25) { const x = dx * r, z = w.zc0 + dz * r, h = w.H(x, z); if (h < 0.22) { gx = x - dx * 1.2; gz = z - dz * 1.2; found = true; break; } }
    if (!found) continue;
    const h = w.H(gx, gz), sl = Math.abs(w.H(gx + dx, gz + dz) - w.H(gx - dx, gz - dz));
    const clear = Math.min(...w.trunks.map((t) => Math.hypot(t[0] - gx, t[1] - gz)), ...w.rockList.map((r) => Math.hypot(r[0] - gx, r[1] - gz) - r[2]));
    const s = -sl * 4 + Math.min(clear, 5) - Math.abs(h - 0.35) * 2 + (w.bar && Math.abs(gx - w.bar.tx) < 8 ? -3 : 0);
    if (!best || s > best.s) best = { s, gx, gz, nx: dx, nz: dz };
  }
  const t = [-best.nz, best.nx];
  // water start: out from the shore until the water is ~0.4 m deep, then 1 m more (the swim circle stays in the water)
  let wd = 2; for (; wd < 40; wd += 0.25) if (w.H(best.gx + best.nx * wd, best.gz + best.nz * wd) < -0.4) break;
  wd += 1.5;
  return { g: [best.gx, best.gz], wt: [best.gx + best.nx * wd, best.gz + best.nz * wd], n: [best.nx, best.nz], t, head: Math.atan2(-t[1], t[0]) };
}
function setBird(k) {
  const I = window.__island; if (!I || !I.scene) return;
  if (bird) { I.scene.remove(bird.mesh); bird.dispose(); }
  kind = k; bird = createBird(k); I.scene.add(bird.mesh);
  if (!ACTIONS[kind].includes(act)) act = ACTIONS[kind][0];
  tA = 0; fillActions && fillActions();
}
// ---- splash particles ----
function makeSplash(scene) {
  const n = 90, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0xe8f0f2, size: 0.035, transparent: true, opacity: 0.85, depthWrite: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  let cur = 0;
  return {
    burst(x, z, s) { for (let i = 0; i < 30 * s; i++) { const j = cur++ % n, a = Math.random() * 6.283, r = 0.05 + Math.random() * 0.15 * s; pos.set([x + Math.cos(a) * r, 0.02, z + Math.sin(a) * r], j * 3); vel.set([Math.cos(a) * (0.4 + Math.random()) * s, (1 + Math.random() * 1.6) * s, Math.sin(a) * (0.4 + Math.random()) * s], j * 3); life[j] = 1; } },
    update(dt) { for (let i = 0; i < n; i++) { if (life[i] <= 0) { pos[i * 3 + 1] = -50; continue; } life[i] -= dt * 1.2; vel[i * 3 + 1] -= 9.8 * dt; for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt; if (pos[i * 3 + 1] < 0) life[i] = 0; } g.attributes.position.needsUpdate = true; },
  };
}
// ---- per frame ----
const tmpV = new THREE.Vector3();
function tick(dt) {
  const I = window.__island; if (!I || !I.world || !I.scene) return;
  if (!stage) { stage = findStage(I.world); splash = makeSplash(I.scene); setBird(kind); }
  if (!bird) return;
  const dts = dt * demo.timeScale; tA += dts;
  const D = DUR[act]; if (tA > D) tA = loop ? tA % D : D;
  const st = actionState(kind === 'gull' ? 'gull' : 'duck', act, tA + demo.tOff, P);
  bird.setPose(st.pose);
  const w = I.world, s = P.size, onWater = WATER.has(act) || (act === 'sleep' && kind !== 'gull');
  const o = onWater ? stage.wt : stage.g, [tx, tz] = stage.t, [nx, nz] = stage.n;
  const x = o[0] + tx * st.x * s + nx * st.z * s, z = o[1] + tz * st.x * s + nz * st.z * s;
  let y;
  if (st.ground) y = w.H(x, z) - footDrop(bird) * s + 0.003;
  else if (onWater || act === 'fly') y = st.y * (act === 'fly' ? 1 : s);
  else y = w.H(x, z) + st.y * s - (st.y < 0.4 ? footDrop(bird) * s * (1 - st.y / 0.4) : 0);
  bird.mesh.position.set(x, y, z); bird.mesh.rotation.set(0, stage.head + st.yaw, 0); bird.mesh.scale.setScalar(s);
  if (st.splash && splash && !demo._spl) { splash.burst(x, z, st.splash[2] * s); demo._spl = 0.3; }
  if (demo._spl) demo._spl = Math.max(0, demo._spl - dts);
  if (splash) splash.update(dts);
  // camera follows the bird
  if (I.freeze) {
    const L = (kind === 'gull' ? 0.6 : 0.58) * s, d = orbit.dist * L * 3, hd = stage.head + st.yaw;
    const base = { side: Math.PI / 2, front: 0, top: Math.PI / 2, low: Math.PI / 2, follow: Math.PI }[view];
    const pit = { side: 0.12, front: 0.1, top: 1.35, low: 0.02, follow: 0.25 }[view] + orbit.pitch - 0.15;
    const a = hd + base + orbit.yaw, cp = Math.cos(pit);
    tmpV.set(x, y + L * 0.15, z);
    I.cam.position.set(x + Math.cos(a) * cp * d, Math.max(w.H(x + Math.cos(a) * cp * d, z - Math.sin(a) * cp * d) + 0.08, y + L * 0.15 + Math.sin(pit) * d), z - Math.sin(a) * cp * d);
    I.cam.lookAt(tmpV);
  }
  if (fpsEl && (demo.fpsT = (demo.fpsT || 0) + dt) > 0.5) { demo.fpsT = 0; fpsEl.textContent = `${Math.round(I.fps)} к/с · ${ACTION_NAMES[act]} ${tA.toFixed(1)} / ${D} с`; }
}

// ---- panel ----
let fpsEl = null, box = null, fillActions = null;
const inputs = {}, fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
const buildText = () => JSON.stringify({ birdsDemo: VERSION, params: P });
function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, params: P })); } catch (e) { /* ignore */ } if (box) box.value = buildText(); }
function el(tag, attrs = {}, kids = []) { const e = document.createElement(tag); Object.assign(e, attrs); for (const k of kids) e.append(k); return e; }
function build() {
  document.head.append(el('style', { textContent: `
  #bd{position:fixed;left:0;top:0;bottom:0;width:min(330px,88vw);background:rgba(18,22,20,.88);color:#e8ece4;font:13px/1.35 system-ui,sans-serif;z-index:50;display:flex;flex-direction:column;transition:transform .2s}
  #bd.hid{transform:translateX(-100%)} #bdTog{position:fixed;left:min(330px,88vw);top:8px;z-index:51;background:rgba(18,22,20,.88);color:#e8ece4;border:0;border-radius:0 8px 8px 0;padding:8px 10px;font-size:15px}
  #bd.hid + #bdTog{left:0} #bd .sc{overflow:auto;padding:8px 10px 14px;flex:1} #bd h3{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#a9c79a;margin:12px 0 4px}
  #bd .row{display:grid;grid-template-columns:1fr 44px;gap:2px 6px;align-items:center;margin:3px 0} #bd .row label{grid-column:1/3;font-size:12px;color:#cfd6c8}
  #bd input[type=range]{width:100%;accent-color:#8fbf6a} #bd .val{text-align:right;font-variant-numeric:tabular-nums}
  #bd .btns{display:flex;flex-wrap:wrap;gap:4px} #bd button{background:#2d3a2c;color:#e8ece4;border:1px solid #4d6448;border-radius:6px;padding:5px 8px;font-size:12px}
  #bd button.on{background:#5f8a43;border-color:#8fbf6a} #bd textarea{width:100%;height:80px;font:11px monospace;background:#0e110f;color:#cfe8c0;border:1px solid #4d6448;border-radius:6px;box-sizing:border-box}
  #bd .fps{font-size:12px;color:#a9c79a}` }));
  const sc = el('div', { className: 'sc' }), panel = el('div', { id: 'bd', className: 'hid' }, [sc]), tog = el('button', { id: 'bdTog', textContent: '☰ Птицы' });
  tog.onclick = () => panel.classList.toggle('hid');
  const en = document.getElementById('enter');
  if (en) en.addEventListener('click', () => { if (innerWidth > 700) setTimeout(() => panel.classList.remove('hid'), 800); setTimeout(() => { const I = window.__island; if (I) { I.freeze = true; I.set(13, null, 'fly'); } }, 600); });
  fpsEl = el('div', { className: 'fps' });
  sc.append(el('b', { textContent: 'Демо птиц' }), fpsEl);
  const group = (title, items, cur, onPick) => {
    sc.append(el('h3', { textContent: title })); const b = el('div', { className: 'btns' }), bs = [];
    for (const [name, v] of items) { const x = el('button', { textContent: name, className: v === cur ? 'on' : '' }); x.onclick = () => { bs.forEach((q) => q.classList.toggle('on', q === x)); onPick(v); }; bs.push(x); b.append(x); }
    sc.append(b); return b;
  };
  group('Птица', [['Селезень', 'drake'], ['Утка', 'duck'], ['Чайка', 'gull']], kind, (v) => setBird(v));
  sc.append(el('h3', { textContent: 'Действие' }));
  const ab = el('div', { className: 'btns' }); sc.append(ab);
  fillActions = () => { ab.innerHTML = ''; const bs = []; for (const a of ACTIONS[kind]) { const x = el('button', { textContent: ACTION_NAMES[a], className: a === act ? 'on' : '' }); x.onclick = () => { act = a; tA = 0; bs.forEach((q) => q.classList.toggle('on', q === x)); }; bs.push(x); ab.append(x); } };
  fillActions();
  const lb = el('button', { textContent: 'По кругу', className: 'on' }); lb.onclick = () => { loop = !loop; lb.classList.toggle('on', loop); };
  const rb = el('button', { textContent: 'С начала' }); rb.onclick = () => { tA = 0; };
  sc.append(el('div', { className: 'btns', style: 'margin-top:4px' }, [lb, rb]));
  group('Время', [['Пауза', 0], ['0,1×', 0.1], ['0,25×', 0.25], ['0,5×', 0.5], ['1×', 1]], 1, (v) => { demo.timeScale = v; });
  group('Вид (тянуть — вращать, колесо или два пальца — ближе/дальше)', [['Сбоку', 'side'], ['Спереди', 'front'], ['Сверху', 'top'], ['У воды', 'low'], ['Сзади, следом', 'follow'], ['Игровая камера', 'free']], view, (v) => {
    const I = window.__island; if (v === 'free') { if (I) I.freeze = false; return; } view = v; Object.assign(orbit, { yaw: 0, pitch: 0.15, dist: v === 'top' ? 1.3 : 0.9 }); if (I) I.freeze = true;
  });
  sc.append(el('h3', { textContent: 'Анимация' }));
  for (const [k, label, min, max, step] of SLIDERS) {
    const inp = el('input', { type: 'range', min, max, step, value: P[k] }), val = el('span', { className: 'val', textContent: fmt(P[k]) });
    inp.oninput = () => { P[k] = parseFloat(inp.value); val.textContent = fmt(P[k]); save(); };
    inputs[k] = [inp, val]; sc.append(el('div', { className: 'row' }, [el('label', { textContent: label }), inp, val]));
  }
  sc.append(el('h3', { textContent: 'Сборка (все значения текстом)' }));
  box = el('textarea', { value: buildText(), spellcheck: false });
  const msg = el('span', { style: 'font-size:12px;color:#a9c79a' }), flash = (t) => { msg.textContent = t; setTimeout(() => { msg.textContent = ''; }, 2500); };
  const sync = () => { for (const k in inputs) { inputs[k][0].value = P[k]; inputs[k][1].textContent = fmt(P[k]); } };
  sc.append(box, el('div', { className: 'btns', style: 'margin-top:4px;align-items:center' }, [
    el('button', { textContent: 'Копировать', onclick: async () => { box.value = buildText(); try { await navigator.clipboard.writeText(box.value); flash('Скопировано'); } catch (e) { box.select(); try { document.execCommand('copy'); flash('Скопировано'); } catch (e2) { flash('Выделено — скопируйте вручную'); } } } }),
    el('button', { textContent: 'Применить', onclick: () => { try { const o = JSON.parse(box.value), p = o.params || o; let n = 0; for (const k in BIRD_DEF) if (typeof p[k] === 'number') { P[k] = p[k]; n++; } sync(); save(); flash(`Применено значений: ${n}`); } catch (e) { flash('Не похоже на сборку'); } } }),
    el('button', { textContent: 'Сбросить', onclick: () => { P = Object.assign({}, BIRD_DEF); sync(); save(); flash('Значения по умолчанию'); } }), msg]));
  document.body.append(panel, tog);
  let drag = null, pinch = 0; const cv = () => document.querySelector('canvas');
  addEventListener('pointerdown', (e) => { if (e.target === cv()) drag = [e.clientX, e.clientY]; });
  addEventListener('pointermove', (e) => { if (!drag) return; orbit.yaw -= (e.clientX - drag[0]) * 0.006; orbit.pitch = Math.max(-1.3, Math.min(1.5, orbit.pitch + (e.clientY - drag[1]) * 0.005)); drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('wheel', (e) => { orbit.dist = Math.max(0.5, Math.min(40, orbit.dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: true });
  addEventListener('touchmove', (e) => { if (e.touches.length !== 2) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) orbit.dist = Math.max(0.5, Math.min(40, orbit.dist * pinch / d)); pinch = d; drag = null; }, { passive: true });
  addEventListener('touchend', () => { pinch = 0; });
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', build); else build();
// test hooks
demo.set = (k, a, v) => { if (k && k !== kind) setBird(k); if (a) { act = a; tA = 0; } if (v) view = v; const I = window.__island; if (I) I.freeze = true; };
demo.at = (t) => { tA = t; };
demo.bird = () => bird;
demo.orbit = orbit;
