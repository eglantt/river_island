// Poses for the bird lab (from the approved sheet 3) and blending between them. Sizes in cm, angles in degrees.
import { SPECIES } from './spec.js';
import { sm } from './rig.js';

const D2R = Math.PI / 180;
function W_(p, x, y) {
  const c = Math.cos(p.pitch * D2R), s = Math.sin(p.pitch * D2R);
  return [p.pos[0] + x * c - y * s, p.pos[1] + x * s + y * c];
}
const tuck = (sp) => ({ elev: sp.tuck.elev, fold: 1, sweep: 0, roll: 0, glide: 0 });
const isDuck = (sp) => sp.name === 'duck';

export const POSES = {
  stand: { name: 'Стоит', where: 'land', f(sp) {
    return isDuck(sp) ? { pos: [0, 14.0], pitch: 16, neck: [68, 100, 74], head: -6, tail: 0, neckScale: 1.08, feet: [[0.5, 0], [-1.5, 0]], toe: [2, -4], wing: tuck(sp) }
      : { pos: [0, 18.5], pitch: 14, neck: [55, 72, 45], head: -4, tail: 0, feet: [[2.5, 0], [0.5, 0]], toe: [0, -4], wing: tuck(sp) };
  } },
  walk1: { name: 'Идёт, фаза 1', where: 'land', f: (sp) => walk(sp, 0) },
  walk2: { name: 'Идёт, фаза 2', where: 'land', f: (sp) => walk(sp, 1) },
  sit: { name: 'Сидит на берегу', where: 'land', f(sp) {
    return isDuck(sp) ? { pos: [0, 8.4], pitch: 3, neck: [70, 95, 40], head: -4, tail: 6, feet: [null, null], toe: [0, 0], wing: tuck(sp) }
      : { pos: [0, 8.1], pitch: 5, neck: [60, 85, 45], head: -2, tail: 2, feet: [null, null], toe: [0, 0], wing: tuck(sp) };
  } },
  oneleg: { name: 'На одной ноге', where: 'land', f(sp) {
    // the standing foot goes under the middle of the body and the body leans over it a little
    return isDuck(sp) ? { pos: [0, 15.6], pitch: 10, neck: [75, 85, 50], head: -4, tail: 4, feet: [[1.5, 0], null], toe: [0, 0], fz: [0.3, -sp.legZ], roll: 2, wing: tuck(sp) }
      : { pos: [0, 22.0], pitch: 14, neck: [62, 82, 60], head: -2, tail: 0, feet: [[2.0, 0], null], toe: [0, 0], fz: [0.3, -sp.legZ], roll: 2, wing: tuck(sp) };
  } },
  swim: { name: 'Плывёт', where: 'water', f(sp) {
    return isDuck(sp) ? { pos: [0, 1.8], pitch: -2, neck: [72, 82, 50], head: -4, tail: 14, feet: [[1, -8.5], [-4, -8]], toe: [200, 160], wing: tuck(sp) }
      : { pos: [0, 3.6], pitch: -8, neck: [60, 82, 60], head: -4, tail: 14, feet: [[2, -9], [-3, -8.5]], toe: [200, 160], wing: tuck(sp) };
  } },
  flyUp: { name: 'Полёт: крыло вверху', where: 'air', f: (sp) => fly(sp, true) },
  flyDown: { name: 'Полёт: крыло внизу', where: 'air', f: (sp) => fly(sp, false) },
  glide: { name: 'Парение', where: 'air', f(sp) {
    const p = fly(sp, false); p.wing = isDuck(sp) ? { elev: -4, fold: 0.0, sweep: 0, roll: 0, glide: 0, dip: 3 } : { elev: -12, fold: 0.04, sweep: 0, roll: 0, glide: 0.6, dip: 24 }; return p;
  } },
  prelanding: { name: 'Перед посадкой', where: 'air', f(sp) {
    const d = isDuck(sp);
    const p = { pos: [0, 0], pitch: d ? 38 : 32, tail: -65, tailFan: 1, toe: [-25, -35], neck: d ? [52, 25, 0] : [55, 25, 5], head: -6 };
    p.feet = d ? [W_(p, 8, -17), W_(p, 6, -17.5)] : [W_(p, 10, -19), W_(p, 8, -19.5)];
    p.wing = { elev: -38, fold: 0.08, sweep: 22, roll: 18, glide: 0 };
    return p;
  } },
  takeoff: { name: 'Взлёт', where: 'water', f(sp) {
    if (isDuck(sp)) {
      const p = { pos: [0, 24], pitch: 48, tail: -10, tailFan: 0.5, toe: [-70, -80], neck: [70, 45, 20], head: 0 };
      p.feet = [W_(p, -2, -20), W_(p, -4, -20)];
      p.wing = { elev: -82, fold: 0.12, sweep: -18, roll: 0, glide: 0 };
      return p;
    }
    const p = { pos: [0, 17], pitch: 10, tail: -6, tailFan: 0.4, toe: [-10, 200], neck: [28, 12, 0], head: -8 };
    p.feet = [[4, -0.3], W_(p, -18, -7)];
    p.wing = { elev: -30, fold: 0.05, sweep: -4, roll: 0, glide: 0 };
    return p;
  } },
  spread: { name: 'Крылья раскрыты (силуэт)', where: 'air', f(sp) {
    const p = fly(sp, false); p.wing = { elev: 0, fold: 0, sweep: 0, roll: 0, glide: 0, dip: 0 }; return p;
  } },
  raised: { name: 'Крылья подняты над спиной', where: 'land', f(sp) {
    const p = POSES.stand.f(sp); p.wing = { elev: -90, fold: 0, sweep: 0, roll: 0, glide: 0 }; return p;
  } },
};

function walk(sp, ph) {
  const a = ph === 0 ? [6, 0] : [-5, 2.2], b = ph === 0 ? [-5, 2.2] : [6, 0];
  const ta = ph === 0 ? 0 : -35, tb = ph === 0 ? -35 : 0;
  if (isDuck(sp)) return { pos: [0, 12.4], pitch: 8, neck: [62, 70, 45], head: -6, tail: 2, feet: [a, b], toe: [ta, tb], wing: tuck(sp) };
  return { pos: [0, 18.6], pitch: 12, neck: [50, 72, 50], head: -6, tail: 0, feet: [[a[0] + 1, a[1]], [b[0] + 1, b[1]]], toe: [ta, tb], wing: tuck(sp) };
}
function fly(sp, up) {
  const d = isDuck(sp);
  const p = { pos: [0, 0], pitch: d ? -4 : -2, tail: 0, tailFan: 0.1, toe: [195, 190], neck: d ? [6, 6, 4] : [0, -2, -6], head: d ? -8 : -10, neckLow: 1, sleek: 1, neckScale: d ? 1.2 : 0.95 };
  p.feet = d ? [W_(p, -15, -6.5), W_(p, -15.5, -6)] : [W_(p, -17, -7), W_(p, -17.5, -6.5)];
  p.wing = up ? { elev: -62, fold: 0.32, sweep: -8, roll: 0, glide: 0, dip: -10 } : { elev: d ? 26 : 20, fold: 0, sweep: 8, roll: 0, glide: d ? 0 : 0.25, dip: d ? 30 : 26 };
  return p;
}

// stage of the after-landing fold (sheet 2), s 0..1: raised wings fold into a Z, then the pack goes down to the side
export function foldPose(sp, s) {
  const p = POSES.stand.f(sp);
  p.wing = { elev: -90 + (90 + sp.tuck.elev) * sm(0.55, 1, s), fold: Math.min(1, s / 0.8), sweep: 0, roll: 0, glide: 0 };
  p.onGround = 1;
  return p;
}

export function getPose(kind, id) { const sp = SPECIES[kind]; const p = POSES[id].f(sp); p.onGround = POSES[id].where === 'land' ? 1 : 0; return p; }

// fill hidden feet with a tucked position so that every pose has the same shape (needed for blending)
export function normalize(sp, p) {
  const q = JSON.parse(JSON.stringify(p));
  q.tailFan = q.tailFan == null ? 0.15 : q.tailFan;
  q.bill = q.bill || 0;
  for (const k of ['elev', 'fold', 'sweep', 'roll', 'glide', 'dip']) if (q.wing[k] == null) q.wing[k] = 0;
  q.roll = q.roll || 0;
  q.onGround = q.onGround || 0; q.neckLow = q.neckLow || 0; q.sleek = q.sleek || 0; q.neckScale = q.neckScale || 1; q.neckYaw = q.neckYaw || 0; q.preen = q.preen || 0; q.groundY = q.groundY || 0; q.web = q.web || [1, 1]; q.preenSide = q.preenSide || 1; q.nib = q.nib || 0;
  q.wingL = q.wingL || Object.assign({}, q.wing); q.wingSep = q.wingSep || 0;
  if (q.fluff == null) q.fluff = q.sleek ? 0 : (sp.name === 'duck' ? 1 : 0.4);
  q.fz = q.fz || [sp.legZ, -sp.legZ];
  for (let i = 0; i < 2; i++) if (!q.feet[i]) { q.feet[i] = W_(q, sp.knee[0] - 3, sp.knee[1] - 1); q.toe[i] = q.pitch - 170; q.hid = q.hid || []; q.hid[i] = 1; }
  q.hid = q.hid || [0, 0]; q.hid[0] = q.hid[0] || 0; q.hid[1] = q.hid[1] || 0;
  delete q.far; delete q.where;
  return q;
}
export function blend(a, b, t) {
  if (typeof a === 'number') return a + (b - a) * t;
  if (Array.isArray(a)) return a.map((x, i) => blend(x, b[i], t));
  const o = {};
  for (const k in a) o[k] = (k in b) ? blend(a[k], b[k], t) : a[k];
  return o;
}
