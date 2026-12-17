// Grass demo a4 (17.12; a2 + cattail instead of the reeds: cards at any distance and a share in 3D): the island with the new grass (grass2.js): clumps of blades over a carpet of cards painted by
// code, crosses and cups (petals leaning outward) mixed, the undercoat with its bump; against the old grass, with sliders, views, time of day, wind, the torch and the numbers.
// The "build" box holds every value as text: copy it, send it, and the values become the grass of the game.
import { U, WOPT } from './shaders.js';
import { applyWindParams, WIND_BUILD } from './windparams.js';
import { createGrass2, GRASS2 } from './grass2.js';
import { createReeds2, REEDS2 } from './reeds2.js';
import { createFlashlight } from './flashlight.js';

const VERSION = 1;
export const DEMO_TAG = 'a5'; // demo versions: a new letter for a new approach, a digit for changes within it
// [key, label, min, max, step]; live: shader values (no rebuild)
const GROUPS = [
  ['Травинки (пересборка)', [
    ['blades', 'Травинок на м²', 5, 160, 1], ['clump', 'Травинок в куртине', 1, 16, 1], ['clumpR', 'Радиус куртины, м', 0.04, 0.6, 0.01], ['low', 'Доля низких', 0, 0.8, 0.01],
  ]],
  ['Карточки (пересборка)', [
    ['cards', 'Карточек на м²', 0, 40, 0.5], ['cardSize', 'Размер карточки ×', 0.4, 2, 0.05],
    ['cupShare', 'Доля чаш', 0, 1, 0.05], ['cupTilt', 'Наклон лепестков, °', 0, 40, 1], ['cupSpread', 'Разнос по кругу, см', 0, 10, 0.5], ['cupPetals', 'Число лепестков', 3, 5, 1],
  ]],
  ['Луг (пересборка)', [
    ['height', 'Высота ×', 0.4, 1.8, 0.05], ['dry', 'Сухость ×', 0, 2, 0.05], ['field', 'Размер пятен ×', 0.3, 3, 0.05], ['bare', 'Проплешины', 0, 1, 0.05],
  ]],
  ['Свет, земля и движение (сразу)', [
    ['bump', 'Рельеф подшёрстка', 0, 1.5, 0.01], ['root', 'Тёмный низ', 0, 0.9, 0.01], ['back', 'Просвет против света', 0, 2, 0.01], ['jitter', 'Дрожь травинок', 0, 3, 0.05],
  ]],
  ['Рогоз (пересборка)', [
    ['reedDens', 'Густота карточек', 0.05, 1, 0.01], ['reed3D', 'Доля 3D-вееров', 0, 1, 0.01], ['reedSpike', 'Початков', 0, 0.5, 0.01], ['reedW', 'Ширина карточки ×', 0.5, 2, 0.05], ['reedH', 'Высота ×', 0.7, 1.4, 0.05],
  ]],
  ['Даль (сразу)', [
    ['lodNear', 'Травинки: редеют с, м', 3, 60, 1], ['lodFar', 'Травинки: до, м', 10, 120, 1], ['lodMin', 'Травинки: остаток вдали', 0, 1, 0.01],
    ['cardNear', 'Карточки: редеют с, м', 5, 100, 1], ['cardFar', 'Карточки: до, м', 20, 200, 1], ['cardMin', 'Карточки: остаток вдали', 0, 1, 0.01],
  ]],
];
const LIVE = new Set(['reedOn', 'uc', 'a2c', 'bump', 'root', 'back', 'jitter', 'lodNear', 'lodFar', 'lodMin', 'cardNear', 'cardFar', 'cardMin']);
const DEF = Object.assign({}, GRASS2, REEDS2); // the build of 18.12 (the game's «Реализм»)
const KEY = 'grass-demo-params-a5';
let P = Object.assign({}, DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.params) Object.assign(P, s.params); } catch (e) { /* ignore */ }

const demo = { key: 'grass-demo-settings', timeScale: 1, tOff: 0, tick, onWorld };
globalThis.__WIND_DEMO = demo;

let G = null, ctx = null, torch = null, torchOn = false, showNew = true;
function onWorld(c) {
  ctx = c;
  applyWindParams(U, WIND_BUILD); // the game's wind (the demo flag keeps main.js from doing it)
  const I = window.__island; if (I) { I.S.paused = true; I.S.auto = false; }
  if (!torch) torch = createFlashlight(c.scene, { shadows: true });
  rebuild();
}
function rebuild() {
  if (!ctx) return;
  if (G) { G.dispose(); G = null; }
  const I = window.__island, Q = { atlas: 512, bloom: !!(I && I.tier === 'high'), shadows: 1 };
  G = createGrass2(ctx.world, Q, ctx.scene, P);
  { const mats = []; ctx.world.group.traverse((o) => { if (o.isMesh && o.material && o.material.customProgramCacheKey && /^terrain/.test(o.material.customProgramCacheKey())) mats.push(o.material); }); G.applyUndercoat(mats); }
  for (const k of ['b', 'c']) G.layers[k] = layerOn[k];
  applyShow();
  rebuildReeds();
  if (atlasImg) atlasImg.replaceChildren(G.atlas.canvas, RD ? RD.atlas.canvas : '');
}
let RD = null;
function rebuildReeds() {
  if (!ctx) return;
  if (RD) { RD.dispose(); RD = null; }
  const I = window.__island;
  RD = createReeds2(ctx.world, { atlas: 512, bloom: !!(I && I.tier === 'high'), shadows: 1 }, ctx.scene, P);
}
const layerOn = { b: true, c: true };
function applyShow() {
  const w = ctx && ctx.world; if (!w) return;
  for (const k of ['grass']) if (w.meshes[k]) w.meshes[k].visible = !showNew;
  if (G) G.group.visible = showNew;
}

// ---- camera: views and orbit (drag to turn, wheel / pinch to zoom) ----
const orbit = { on: false, tx: 0, ty: 2, tz: 0, yaw: 0, pitch: 0.15, dist: 20 };
let meadow = null;
function findMeadow(w) {
  // a grassy clearing: far from trunks and stones, on raised ground
  let best = null, bs = -1, sd = 12345; const rnd = () => ((sd = (sd * 1103515245 + 12345) >>> 0) / 4294967296); // the same clearing every time
  for (let i = 0; i < 3000; i++) {
    const x = -40 + rnd() * 120, z = w.zc0 + (rnd() - 0.5) * 60;
    if (w.islandE(x, z) > 0.6) continue; const h = w.H(x, z); if (h < 0.8) continue;
    if (w.reedPts.some((r) => Math.hypot(r.x - x, r.z - z) < 7)) continue; // not among the reeds by the water
    const ca = U.uCampA.value; if (Math.hypot(ca.x - x, ca.y - z) < 9 || Math.hypot(ca.z - x, ca.w - z) < 9) continue; // not the camp's trampled clearing
    let d = 99; for (const t of w.trunks) d = Math.min(d, Math.hypot(t[0] - x, t[1] - z) - t[2]); for (const r of w.rockList) d = Math.min(d, Math.hypot(r[0] - x, r[1] - z) - r[2]);
    if (d > bs) { bs = d; best = [x, z]; }
  }
  return best;
}
function views() {
  const I = window.__island; if (!I || !I.world) return [];
  const w = I.world; if (!meadow) meadow = findMeadow(w); const [x, z] = meadow, h = w.H(x, z);
  const toC = Math.atan2(x - 0, z - w.zc0);
  return [
    ['Вплотную', x, h + 0.18, z, 0.6, 0.12, 1.3],
    ['С роста человека', x, h + 0.35, z, toC, 0.22, 6],
    ['Сверху над поляной', x, h, z, 0.3, 0.95, 14],
    ['Издалека с воды', 10, 1, w.zc0, Math.atan2(0, w.mz(10) - w.zc0) || 0, 0.12, 55],
  ];
}
function setView(vw) {
  const [, x, y, z, yaw, pitch, dist] = vw; Object.assign(orbit, { on: true, tx: x, ty: y, tz: z, yaw, pitch, dist });
  const I = window.__island; if (I) { I.freeze = true; I.set(null, null, 'fly'); }
}
function walk() { const I = window.__island; if (!I) return; orbit.on = false; I.freeze = false; I.set(null, null, 'walk'); }
function updateCam() {
  const I = window.__island; if (!orbit.on || !I || !I.freeze) return;
  const c = I.cam, cp = Math.cos(orbit.pitch);
  c.position.set(orbit.tx + Math.sin(orbit.yaw) * cp * orbit.dist, orbit.ty + Math.sin(orbit.pitch) * orbit.dist, orbit.tz + Math.cos(orbit.yaw) * cp * orbit.dist);
  c.lookAt(orbit.tx, orbit.ty, orbit.tz);
}
function tick(dt) {
  updateCam();
  const I = window.__island;
  if (I && G) G.update(I.cam);
  if (RD) { RD.P.reedOn = showNew ? P.reedOn : 0; RD.update(); }
  if (I && torch) torch.update(dt, I.cam, torchOn);
  if (fpsEl && (demo.fpsT = (demo.fpsT || 0) + dt) > 0.5 && I) {
    demo.fpsT = 0;
    const s = G ? G.stats : null;
    fpsEl.textContent = `${Math.round(I.fps)} к/с · ${(1000 / Math.max(1, I.fps)).toFixed(1)} мс`;
    if (statEl) statEl.textContent = s ? `Луг ${Math.round(s.area)} м² · травинок ${s.blades} · карточек ${s.cards} (из них чаш ${s.cups})\nВ кадре: ${s.drawn} шт., ~${Math.round(s.verts / 1000)} тыс. вершин` + (RD ? `\nРогоз: карточек ${RD.stats.cards}, 3D-вееров ${RD.stats.fans}, початков ${RD.stats.spikes}, ~${Math.round(RD.stats.verts / 1000)} тыс. вершин (камыш был ~${Math.round(RD.stats.oldVerts / 1000)} тыс.)` : '') + (showNew ? '' : '\n(показана старая трава)') : '';
  }
}

// ---- panel ----
let fpsEl = null, statEl = null, box = null, atlasImg = null, rebuildT = 0;
const inputs = {};
function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, params: P })); } catch (e) { /* ignore */ } if (box) box.value = buildText(); }
function buildText() { return JSON.stringify({ grassDemo: VERSION, params: P }); }
function syncInputs() { for (const k in inputs) { inputs[k][0].value = P[k]; inputs[k][1].textContent = fmt(P[k]); } }
const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
function el(tag, attrs = {}, kids = []) { const e = document.createElement(tag); Object.assign(e, attrs); for (const k of kids) e.append(k); return e; }
function changed(k) {
  if (G) Object.assign(G.P, P);
  if (!LIVE.has(k)) { clearTimeout(rebuildT); rebuildT = setTimeout(/^reed/.test(k) ? () => { rebuildReeds(); if (atlasImg && G) atlasImg.replaceChildren(G.atlas.canvas, RD.atlas.canvas); } : rebuild, 700); }
  save();
}
function build() {
  document.head.append(el('style', { textContent: `
  #wd{position:fixed;left:0;top:0;bottom:0;width:min(330px,88vw);background:rgba(18,22,20,.88);color:#e8ece4;font:13px/1.35 system-ui,sans-serif;z-index:50;display:flex;flex-direction:column;transition:transform .2s}
  #wd.hid{transform:translateX(-100%)} #wdTog{position:fixed;left:min(330px,88vw);top:8px;z-index:51;background:rgba(18,22,20,.88);color:#e8ece4;border:0;border-radius:0 8px 8px 0;padding:8px 10px;font-size:15px}
  #wd.hid + #wdTog{left:0} #wd .sc{overflow:auto;padding:8px 10px 14px;flex:1}
  #wd h3{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#a9c79a;margin:12px 0 4px}
  #wd .row{display:grid;grid-template-columns:1fr 44px;gap:2px 6px;align-items:center;margin:3px 0} #wd .row label{grid-column:1/3;font-size:12px;color:#cfd6c8}
  #wd input[type=range]{width:100%;accent-color:#8fbf6a} #wd .val{text-align:right;font-variant-numeric:tabular-nums;color:#fff}
  #wd .btns{display:flex;flex-wrap:wrap;gap:4px} #wd button{background:#2d3a2c;color:#e8ece4;border:1px solid #4d6448;border-radius:6px;padding:5px 8px;font-size:12px}
  #wd button.on{background:#5f8a43;border-color:#8fbf6a} #wd textarea{width:100%;height:92px;font:11px monospace;background:#0e110f;color:#cfe8c0;border:1px solid #4d6448;border-radius:6px;box-sizing:border-box}
  #wd .fps{font-size:12px;color:#a9c79a;margin-left:auto} #wd .st{white-space:pre-line;font-size:11px;color:#cfd6c8;margin-top:4px}
  #gAt{position:fixed;inset:0;background:#fff;z-index:60;display:none;align-items:center;justify-content:center;flex-direction:column;font:14px system-ui,sans-serif;color:#333}
  #gAt canvas{max-width:60vw;max-height:80vh;background:#fff;border:1px solid #ddd;margin:4px} #gAt > div:last-child{display:flex;align-items:center;gap:8px} #gAt.on{display:flex}` }));
  const sc = el('div', { className: 'sc' });
  const panel = el('div', { id: 'wd', className: 'hid' }, [sc]);
  const en = document.getElementById('enter');
  if (en) en.addEventListener('click', () => { if (innerWidth > 700) setTimeout(() => panel.classList.remove('hid'), 800); });
  const tog = el('button', { id: 'wdTog', textContent: '☰ Трава' }); tog.onclick = () => panel.classList.toggle('hid');
  fpsEl = el('span', { className: 'fps' }); statEl = el('div', { className: 'st' });
  sc.append(el('div', { style: 'display:flex;align-items:center;gap:6px' }, [el('b', { textContent: 'Демо травы ' + DEMO_TAG }), fpsEl]), statEl);
  const btnRow = (title, items) => { sc.append(el('h3', { textContent: title })); const b = el('div', { className: 'btns' }); for (const it of items) b.append(it); sc.append(b); return b; };
  const choice = (list, init) => { const bs = list.map(([name, fn]) => { const b = el('button', { textContent: name }); b.onclick = () => { bs.forEach((q) => q.classList.remove('on')); b.classList.add('on'); fn(); }; return b; }); if (init !== undefined) bs[init].classList.add('on'); return bs; };
  // old / new
  btnRow('Трава', choice([['Новая', () => { showNew = true; applyShow(); }], ['Старая', () => { showNew = false; applyShow(); }]], 0));
  // layers, the undercoat, the price
  const lay = (name, k) => { const b = el('button', { textContent: name, className: 'on' }); b.onclick = () => { layerOn[k] = !layerOn[k]; b.classList.toggle('on', layerOn[k]); if (G) G.layers[k] = layerOn[k]; }; return b; };
  const tgl = (name, k, fn) => { const b = el('button', { textContent: name, className: P[k] > 0.5 ? 'on' : '' }); b.onclick = () => { P[k] = P[k] > 0.5 ? 0 : 1; b.classList.toggle('on', P[k] > 0.5); fn(); save(); }; return b; };
  btnRow('У воды', choice([['Рогоз (новый)', () => { P.reedOn = 1; save(); }], ['Камыш (старый)', () => { P.reedOn = 0; save(); }]], P.reedOn > 0.5 ? 0 : 1));
  btnRow('Слои и земля', [lay('Травинки', 'b'), lay('Карточки', 'c'), tgl('Подшёрсток', 'uc', () => { if (G) G.P.uc = P.uc; }),
    el('button', { textContent: 'Атлас пучков', onclick: () => document.getElementById('gAt').classList.add('on') })]);
  btnRow('Форма карточек и цена', [tgl('Чаши: по месту', 'cupPlace', () => rebuild()), tgl('Обрезка пустых мест', 'trim', () => rebuild()),
    tgl('Сглаживание краёв', 'a2c', () => { if (G) G.a2c(P.a2c > 0.5); }),
    ...choice([['Крест: 3 плоскости', () => { P.planes = 3; save(); rebuild(); }], ['2 плоскости', () => { P.planes = 2; save(); rebuild(); }]], P.planes >= 3 ? 0 : 1)]);
  // time
  const hour = (h, t) => () => { const I = window.__island; if (I) { I.set(h); I.S.paused = true; } torchOn = !!t; };
  btnRow('Время', choice([['День', hour(13)], ['Утро', hour(7.2)], ['Закат', hour(19.6)], ['Ночь', hour(23)], ['Ночь + фонарь', hour(23, true)]]));
  // wind
  const wind = (v) => () => { const I = window.__island; if (I) { I.set(null, 'clear'); I.S.wind = v; } };
  btnRow('Ветер', choice([['Штиль', wind(0.05)], ['Обычный', wind(0.4)], ['Сильный', wind(0.85)]]));
  // views
  const vb = btnRow('Вид', []);
  const fillViews = () => { vb.replaceChildren(...views().map((v) => el('button', { textContent: v[0], onclick: () => setView(v) })), el('button', { textContent: 'Прогулка', onclick: walk })); };
  // quality
  btnRow('Качество графики', [['Низкое', 'low'], ['Среднее', 'med'], ['Высокое', 'high']].map(([n, k]) => el('button', { textContent: n, onclick: () => { const I = window.__island; if (I) I.setQuality(k); } })));
  // sliders
  for (const [title, items] of GROUPS) {
    sc.append(el('h3', { textContent: title }));
    for (const [k, label, min, max, step] of items) {
      const inp = el('input', { type: 'range', min, max, step, value: P[k] }), val = el('span', { className: 'val', textContent: fmt(P[k]) });
      inp.oninput = () => { P[k] = parseFloat(inp.value); val.textContent = fmt(P[k]); changed(k); };
      inputs[k] = [inp, val];
      sc.append(el('div', { className: 'row' }, [el('label', { textContent: label }), inp, val]));
    }
  }
  // the build box
  sc.append(el('h3', { textContent: 'Сборка (все значения текстом)' }));
  box = el('textarea', { value: buildText(), spellcheck: false });
  const msg = el('span', { style: 'font-size:12px;color:#a9c79a' });
  const flash = (t) => { msg.textContent = t; setTimeout(() => { msg.textContent = ''; }, 2500); };
  const copy = el('button', { textContent: 'Копировать', onclick: async () => {
    box.value = buildText();
    try { await navigator.clipboard.writeText(box.value); flash('Скопировано'); } catch (e) { box.select(); try { document.execCommand('copy'); flash('Скопировано'); } catch (e2) { flash('Выделено — скопируйте вручную'); } }
  } });
  const applyB = el('button', { textContent: 'Применить', onclick: () => {
    try { const o = JSON.parse(box.value); const p = o.params || o; let n = 0; for (const k in DEF) if (typeof p[k] === 'number') { P[k] = p[k]; n++; } syncInputs(); save(); rebuild(); flash(`Применено значений: ${n}`); } catch (e) { flash('Не похоже на сборку'); }
  } });
  const reset = el('button', { textContent: 'Сбросить', onclick: () => { P = Object.assign({}, DEF); syncInputs(); save(); rebuild(); flash('Значения по умолчанию'); } });
  sc.append(box, el('div', { className: 'btns', style: 'margin-top:4px;align-items:center' }, [copy, applyB, reset, msg]));
  // the atlas on white
  atlasImg = el('div');
  const at = el('div', { id: 'gAt' }, [el('div', { textContent: 'Атласы (рисует код). Трава — верхний ряд: сухая, клевер и сорняки, (пусто), (пусто); нижний: густая зелёная, высокая с колосками, веер для чаш сочный, веер сухой. Рогоз (справа): веера листьев (два варианта; початки — только 3D), молодая поросль, прошлогодние сухие стебли. Нажмите, чтобы закрыть.', style: 'margin:8px;max-width:80vw;text-align:center' }), atlasImg]);
  at.onclick = () => at.classList.remove('on');
  document.body.append(panel, tog, at);
  // orbit input on the canvas
  let drag = null, pinch = 0;
  const canvas = () => document.querySelector('canvas');
  addEventListener('pointerdown', (e) => { if (!orbit.on || e.target !== canvas()) return; drag = [e.clientX, e.clientY]; });
  addEventListener('pointermove', (e) => { if (!drag) return; orbit.yaw -= (e.clientX - drag[0]) * 0.006; orbit.pitch = Math.max(-1.45, Math.min(1.45, orbit.pitch + (e.clientY - drag[1]) * 0.005)); drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('wheel', (e) => { if (!orbit.on) return; orbit.dist = Math.max(0.4, Math.min(250, orbit.dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: true });
  addEventListener('touchmove', (e) => { if (!orbit.on || e.touches.length !== 2) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) orbit.dist = Math.max(0.4, Math.min(250, orbit.dist * pinch / d)); pinch = d; }, { passive: true });
  addEventListener('touchend', () => { pinch = 0; });
  const wait = setInterval(() => { const I = window.__island; if (I && I.world) { clearInterval(wait); fillViews();  } }, 500);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', build); else build();
demo.P = () => P;
demo.G = () => G;
demo.setView = (i) => { const v = views()[i]; if (v) setView(v); };

demo.show = (v) => { showNew = v; applyShow(); };
demo.uc = (v) => { P.uc = v ? 1 : 0; if (G) G.P.uc = P.uc; };
demo.RD = () => RD;
demo.layers = (b, c) => { Object.assign(layerOn, { b: !!b, c: !!c }); if (G) Object.assign(G.layers, layerOn); };
demo.set = (o) => { Object.assign(P, o); if (G) Object.assign(G.P, o); };
demo.torch = (v) => { torchOn = v; };
demo.rebuild = rebuild;
void WOPT;
demo.orbit = orbit;
