// Wind demo: the island scene with the new wind (wind v2) and a panel of sliders. The "build" box holds every
// value as text: copy it, send it, and the values become the wind settings of the game.
import { U } from './shaders.js';

const VERSION = 1;
// [key, label, min, max, step, default]
const GROUPS = [
  ['Ветер', [
    ['wind', 'Сила ветра', 0, 1, 0.01, 0.55],
    ['dir', 'Направление, °', 0, 360, 1, 32],
    ['gusty', 'Порывистость', 0, 1, 0.01, 0.6],
    ['gustSize', 'Размер пятна порыва, м', 5, 80, 1, 28],
    ['gustSpeed', 'Скорость бега порыва', 0, 15, 0.1, 6],
    ['wander', 'Гуляние направления, °', 0, 40, 1, 10],
  ]],
  ['Деревья: общее', [
    ['lean', 'Устойчивый наклон', 0, 1, 0.01, 0.32],
    ['sway', 'Размах качания', 0, 1, 0.01, 0.25],
    ['period', 'Период качания, с', 1, 8, 0.1, 3.2],
    ['gustResp', 'Отклик на порыв', 0, 2, 0.01, 0.9],
    ['stretch', 'Вытягивание кроны', 0, 1, 0.01, 0.35],
    ['branch', 'Качание ветвей', 0, 1, 0.01, 0.3],
    ['strands', 'Подъём и относ прядей', 0, 2, 0.01, 1.0],
    ['flutter', 'Трепет листьев', 0, 1, 0.01, 0.35],
    ['flutHz', 'Частота трепета, Гц', 0.5, 8, 0.1, 3],
    ['under', 'Светлая изнанка', 0, 1, 0.01, 0.3],
  ]],
  ['Породы: гибкость / наклон', [
    ['fBirch', 'Берёза: гибкость', 0, 2, 0.01, 1.0], ['lBirch', 'Берёза: наклон ×', 0, 2, 0.01, 1],
    ['fWillow', 'Ива: гибкость', 0, 2, 0.01, 0.85], ['lWillow', 'Ива: наклон ×', 0, 2, 0.01, 1],
    ['fOak', 'Дуб: гибкость', 0, 2, 0.01, 0.5], ['lOak', 'Дуб: наклон ×', 0, 2, 0.01, 1],
    ['fDead', 'Сухое: гибкость', 0, 2, 0.01, 0.2], ['lDead', 'Сухое: наклон ×', 0, 2, 0.01, 1],
    ['fSpruce', 'Лес на берегах: гибкость', 0, 2, 0.01, 0.7],
    ['fPoplar', 'Тополь: гибкость', 0, 2, 0.01, 0.8], ['lPoplar', 'Тополь: наклон ×', 0, 2, 0.01, 1],
    ['fBush', 'Куст на острове: гибкость', 0, 2, 0.01, 1.0],
  ]],
  ['Трава, камыш, кусты', [
    ['grassLean', 'Трава: наклон', 0, 1.5, 0.01, 0.55],
    ['grassGust', 'Трава: отклик на порыв', 0, 2, 0.01, 1.0],
    ['reedLean', 'Камыш: наклон', 0, 1.5, 0.01, 0.6],
    ['reedGust', 'Камыш: отклик на порыв', 0, 2, 0.01, 0.9],
    ['bushLean', 'Кусты на берегах и цветы: наклон', 0, 1.5, 0.01, 0.35],
    ['tips', 'Трепет кончиков', 0, 1, 0.01, 0.4],
    ['stripes', 'Полосы порывов на траве', 0, 2, 0.01, 1.0],
    ['forest', 'Лес на берегах: наклон ×', 0, 2, 0.01, 1.4],
  ]],
];
const DEF = {}; for (const [, items] of GROUPS) for (const [k, , , , , d] of items) DEF[k] = d;
const PRESETS = [['Штиль', 'clear', 0.02], ['Ясно', 'clear', 0.1], ['Переменная', 'partly', 0.25], ['Пасмурно', 'overcast', 0.4], ['Дождь', 'rain', 0.6], ['Гроза', 'storm', 0.95]];
const KEY = 'wind-demo-params';
let P = Object.assign({}, DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.params) Object.assign(P, s.params); } catch (e) { /* ignore */ }

const demo = { timeScale: 1, tOff: 0, t: 0, tick };
globalThis.__WIND_DEMO = demo;

// ---- uniforms from the sliders ----
function apply(dt) {
  demo.t += dt * demo.timeScale;
  U.uWind.value = P.wind;
  const a = (P.dir + P.wander * Math.sin(demo.t * 0.043) * Math.sin(demo.t * 0.017 + 1.3) * (0.3 + P.wind)) * Math.PI / 180;
  U.uWindDir.value.set(Math.cos(a), Math.sin(a));
  const W = U.uWP.value;
  W[0].set(P.lean, P.sway, P.period, P.gustResp);
  W[1].set(P.stretch, P.branch, P.strands, P.flutter);
  W[2].set(P.flutHz, P.under, P.gustSize, P.gustSpeed);
  W[3].set(P.grassLean, P.grassGust, P.reedLean, P.reedGust);
  W[4].set(P.bushLean, P.tips, P.stripes, P.gusty);
  W[5].set(P.forest, 0, 0, 0);
  const F = U.uSpF.value, L = U.uSpL.value;
  F[0] = P.fBirch; F[1] = P.fWillow; F[2] = P.fOak; F[3] = P.fDead; F[4] = P.fSpruce; F[5] = P.fPoplar; F[6] = P.fBush; F[7] = 0.6;
  L[0] = P.lBirch; L[1] = P.lWillow; L[2] = P.lOak; L[3] = P.lDead; L[4] = 1; L[5] = P.lPoplar; L[6] = 1; L[7] = 1;
}

// ---- camera: presets and orbit (drag to turn, wheel / pinch to zoom) ----
const orbit = { on: false, tx: 0, ty: 2, tz: 0, yaw: 0, pitch: 0.15, dist: 20 };
function views() {
  const I = window.__island; if (!I || !I.world) return [];
  const w = I.world, t = (k) => w.trunks.find((q) => q[3] === k && w.islandE(q[0], q[1]) < 1.1);
  // the camera looks from outside: from the island centre outward for the island trees, from the river for the banks
  const yawFrom = (x, z, cx, cz) => Math.atan2(x - cx, z - cz);
  const v = [['Общий план', 2, 3, w.zc0, 0.9, 0.32, 48]];
  for (const [k, name] of [['willow', 'Ива'], ['birch', 'Берёза'], ['oak', 'Дуб'], ['dead', 'Сухое']]) { const q = t(k); if (q) v.push([name, q[0], w.H(q[0], q[1]) + (q[4] || 8) * 0.5, q[1], yawFrom(q[0], q[1], 0, w.zc0), 0.06, (q[4] || 8) * 1.8]); }
  const pp = w.demoPts.filter((q) => q[2] === 'poplar');
  if (pp.length) { const x = (pp[0][0] + pp[pp.length - 1][0]) / 2, z = (pp[0][1] + pp[pp.length - 1][1]) / 2; v.push(['Тополя', x, w.H(x, z) + 8, z, yawFrom(x, w.mz(x), x, z), 0.05, 36]); }
  { const b = w.bushList[0]; if (b) v.push(['Куст', b[0], w.H(b[0], b[1]) + 0.7, b[1], 0.4, 0.25, 6]); }
  { const q = t('birch'); if (q) v.push(['Крона снизу', q[0], w.H(q[0], q[1]) + 7, q[1], 1.0, -0.95, 4.5]); }
  { const fp = w.flowerPts && w.flowerPts[0]; const x = fp ? fp.x : 0, z = fp ? fp.z : w.zc0; v.push(['Трава у земли', x, w.H(x, z) + 0.25, z, 0.2, 0.12, 3.2]); }
  { const rp = w.reedPts.slice().sort((a, b) => Math.hypot(a.x, a.z - w.zc0) - Math.hypot(b.x, b.z - w.zc0))[0]; if (rp) v.push(['Камыш', rp.x, rp.y + 0.6, rp.z, 0.7, 0.1, 6]); }
  { const x = -20, z = w.mz(x) + w.cliff.side * -1 * (w.hwAt(x) + 22); v.push(['Лес на берегу', x, w.H(x, z) + 6, z, yawFrom(x, w.mz(x), x, z), 0.1, 50]); }
  return v;
}
function setView(vw) {
  const [, x, y, z, yaw, pitch, dist] = vw; Object.assign(orbit, { on: true, tx: x, ty: y, tz: z, yaw, pitch, dist });
  const I = window.__island; if (I) { I.freeze = true; I.set(null, null, 'fly'); }
}
function updateCam() {
  const I = window.__island; if (!orbit.on || !I || !I.freeze) return;
  const c = I.cam, cp = Math.cos(orbit.pitch);
  c.position.set(orbit.tx + Math.sin(orbit.yaw) * cp * orbit.dist, orbit.ty + Math.sin(orbit.pitch) * orbit.dist, orbit.tz + Math.cos(orbit.yaw) * cp * orbit.dist);
  c.lookAt(orbit.tx, orbit.ty, orbit.tz);
}
function tick(dt) { apply(dt); updateCam(); if (fpsEl && (demo.fpsT = (demo.fpsT || 0) + dt) > 0.5) { demo.fpsT = 0; const I = window.__island; fpsEl.textContent = I ? `${Math.round(I.fps)} к/с · ${({ low: 'низкое', med: 'среднее', high: 'высокое' })[I.tier] || I.tier}` : ''; } }

// ---- panel ----
let fpsEl = null, box = null;
const inputs = {};
function save() { try { localStorage.setItem(KEY, JSON.stringify({ v: VERSION, params: P })); } catch (e) { /* ignore */ } if (box) box.value = buildText(); }
function buildText() { return JSON.stringify({ windDemo: VERSION, params: P }); }
function syncInputs() { for (const k in inputs) { inputs[k][0].value = P[k]; inputs[k][1].textContent = fmt(P[k]); } }
const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
function el(tag, attrs = {}, kids = []) { const e = document.createElement(tag); Object.assign(e, attrs); for (const k of kids) e.append(k); return e; }
function build() {
  const css = el('style', { textContent: `
  #wd{position:fixed;left:0;top:0;bottom:0;width:min(330px,88vw);background:rgba(18,22,20,.88);color:#e8ece4;font:13px/1.35 system-ui,sans-serif;z-index:50;display:flex;flex-direction:column;transition:transform .2s}
  #wd.hid{transform:translateX(-100%)} #wdTog{position:fixed;left:min(330px,88vw);top:8px;z-index:51;background:rgba(18,22,20,.88);color:#e8ece4;border:0;border-radius:0 8px 8px 0;padding:8px 10px;font-size:15px}
  #wd.hid + #wdTog{left:0} #wd .sc{overflow:auto;padding:8px 10px 14px;flex:1}
  #wd h3{font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#a9c79a;margin:12px 0 4px}
  #wd .row{display:grid;grid-template-columns:1fr 44px;gap:2px 6px;align-items:center;margin:3px 0} #wd .row label{grid-column:1/3;font-size:12px;color:#cfd6c8}
  #wd input[type=range]{width:100%;accent-color:#8fbf6a} #wd .val{text-align:right;font-variant-numeric:tabular-nums;color:#fff}
  #wd .btns{display:flex;flex-wrap:wrap;gap:4px} #wd button{background:#2d3a2c;color:#e8ece4;border:1px solid #4d6448;border-radius:6px;padding:5px 8px;font-size:12px}
  #wd button.on{background:#5f8a43;border-color:#8fbf6a} #wd textarea{width:100%;height:92px;font:11px monospace;background:#0e110f;color:#cfe8c0;border:1px solid #4d6448;border-radius:6px;box-sizing:border-box}
  #wd .fps{font-size:12px;color:#a9c79a;margin-left:auto}` });
  document.head.append(css);
  const sc = el('div', { className: 'sc' });
  const panel = el('div', { id: 'wd', className: 'hid' }, [sc]); // hidden until the scene is entered (it would cover the start button)
  const en = document.getElementById('enter');
  if (en) en.addEventListener('click', () => { if (innerWidth > 700) setTimeout(() => panel.classList.remove('hid'), 800); });
  const tog = el('button', { id: 'wdTog', textContent: '☰ Ветер' });
  tog.onclick = () => panel.classList.toggle('hid');
  fpsEl = el('span', { className: 'fps' });
  sc.append(el('div', { style: 'display:flex;align-items:center;gap:6px' }, [el('b', { textContent: 'Демо ветра' }), fpsEl]));
  // weather presets
  sc.append(el('h3', { textContent: 'Погода' }));
  const pr = el('div', { className: 'btns' });
  for (const [name, wx, wv] of PRESETS) pr.append(el('button', { textContent: name, onclick: () => { P.wind = wv; const I = window.__island; if (I) I.set(null, wx); syncInputs(); save(); } }));
  sc.append(pr);
  // time
  sc.append(el('h3', { textContent: 'Время' }));
  const tb = el('div', { className: 'btns' }), tBtns = [];
  for (const [name, k] of [['Пауза', 0], ['0,25×', 0.25], ['0,5×', 0.5], ['1×', 1]]) { const b = el('button', { textContent: name, className: k === 1 ? 'on' : '', onclick: () => { demo.timeScale = k; tBtns.forEach((q) => q.classList.toggle('on', q === b)); } }); tBtns.push(b); tb.append(b); }
  sc.append(tb);
  // views
  sc.append(el('h3', { textContent: 'Вид (тянуть — вращать, колесо или два пальца — ближе/дальше)' }));
  const vb = el('div', { className: 'btns' });
  const fillViews = () => { vb.innerHTML = ''; for (const vw of views()) vb.append(el('button', { textContent: vw[0], onclick: () => setView(vw) })); vb.append(el('button', { textContent: 'Игровая камера', onclick: () => { orbit.on = false; const I = window.__island; if (I) I.freeze = false; } })); };
  sc.append(vb); demo.fillViews = fillViews;
  // quality
  sc.append(el('h3', { textContent: 'Качество графики' }));
  const qb = el('div', { className: 'btns' });
  for (const [name, k] of [['Низкое', 'low'], ['Среднее', 'med'], ['Высокое', 'high']]) qb.append(el('button', { textContent: name, onclick: () => { const I = window.__island; if (I) { I.setQuality(k); setTimeout(fillViews, 4000); } } }));
  sc.append(qb);
  // show / hide
  sc.append(el('h3', { textContent: 'Показ' }));
  const sb = el('div', { className: 'btns' });
  const vis = (name, test) => { const b = el('button', { textContent: name, className: 'on' }); b.onclick = () => { const I = window.__island; if (!I || !I.world) return; const on = !b.classList.contains('on'); b.classList.toggle('on', on); I.world.group.traverse((o) => { if (o.isMesh && o.material && test(o)) o.visible = on; }); }; return b; };
  const key = (o) => (o.material.customProgramCacheKey ? o.material.customProgramCacheKey() : '');
  sb.append(vis('Трава', (o) => key(o) === 'grass'), vis('Цветы', (o) => key(o) === 'flower'), vis('Камыш', (o) => key(o) === 'reed'), vis('Лес на берегах', (o) => key(o) === 'forest' || key(o).startsWith('imp')), vis('Кусты на берегах', (o) => key(o) === 'bankbush'));
  sc.append(sb);
  // sliders
  for (const [title, items] of GROUPS) {
    sc.append(el('h3', { textContent: title }));
    for (const [k, label, min, max, step] of items) {
      const inp = el('input', { type: 'range', min, max, step, value: P[k] }), val = el('span', { className: 'val', textContent: fmt(P[k]) });
      inp.oninput = () => { P[k] = parseFloat(inp.value); val.textContent = fmt(P[k]); save(); };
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
    try { const o = JSON.parse(box.value); const p = o.params || o; let n = 0; for (const k in DEF) if (typeof p[k] === 'number') { P[k] = p[k]; n++; } syncInputs(); save(); flash(`Применено значений: ${n}`); } catch (e) { flash('Не похоже на сборку'); }
  } });
  const reset = el('button', { textContent: 'Сбросить', onclick: () => { P = Object.assign({}, DEF); syncInputs(); save(); flash('Значения по умолчанию'); } });
  sc.append(box, el('div', { className: 'btns', style: 'margin-top:4px;align-items:center' }, [copy, applyB, reset, msg]));
  document.body.append(panel, tog);
  // orbit input on the canvas
  let drag = null, pinch = 0;
  const canvas = () => document.querySelector('canvas');
  addEventListener('pointerdown', (e) => { if (!orbit.on || e.target !== canvas()) return; drag = [e.clientX, e.clientY]; });
  addEventListener('pointermove', (e) => { if (!drag) return; orbit.yaw -= (e.clientX - drag[0]) * 0.006; orbit.pitch = Math.max(-1.45, Math.min(1.45, orbit.pitch + (e.clientY - drag[1]) * 0.005)); drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('wheel', (e) => { if (!orbit.on) return; orbit.dist = Math.max(1.5, Math.min(250, orbit.dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: true });
  addEventListener('touchmove', (e) => { if (!orbit.on || e.touches.length !== 2) return; const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) orbit.dist = Math.max(1.5, Math.min(250, orbit.dist * pinch / d)); pinch = d; drag = null; }, { passive: true });
  addEventListener('touchend', () => { pinch = 0; });
  // views need the world: fill them once it exists
  const wait = setInterval(() => { const I = window.__island; if (I && I.world) { clearInterval(wait); fillViews(); } }, 500);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', build); else build();
demo.P = () => P;
demo.setView = (i) => { const v = views()[i]; if (v) setView(v); };
demo.views = () => views().map((v) => v[0]);
