// Animations for the bird lab. Every action is a function of time that returns a full pose (as in poses.js)
// plus where the bird is: position in metres and heading, relative to an origin {x, y, z, yaw}.
// Feet that stand on the ground stay put: the body moves exactly as far as the stance foot slides back.
import { SPECIES } from './spec.js';
import { getPose, normalize, foldPose, blend } from './poses.js';
import { sm } from './rig.js';

// defaults = the user's build of 11.12
export const ANIM_DEF = {
  flapHz: 0.67, flapAmp: 1.5, upFold: 0.35, flyPitch: 6, neckExt: 0.7, stepLen: 0.79, sway: 1,
  waterLine: 0, jumpH: 1.2, speed: 1.1, glideShare: 0.5,
};
export const ANIM_SLIDERS = [
  ['flapHz', 'Частота взмахов ×', 0.3, 2, 0.01], ['flapAmp', 'Размах взмахов ×', 0.3, 1.6, 0.01],
  ['upFold', 'Складывание кисти на подъёме', 0, 0.8, 0.01], ['flyPitch', 'Наклон тела в полёте, °', -15, 15, 0.5],
  ['neckExt', 'Вытягивание шеи в полёте ×', 0.7, 1.3, 0.01], ['glideShare', 'Чайка: доля парения', 0, 0.9, 0.01],
  ['stepLen', 'Длина шага ×', 0.5, 1.6, 0.01], ['sway', 'Раскачка при ходьбе ×', 0, 2, 0.01],
  ['waterLine', 'Посадка на воде, см (+ выше)', -3, 3, 0.1], ['jumpH', 'Высота прыжка при взлёте ×', 0.4, 1.8, 0.01],
  ['speed', 'Скорость перемещения ×', 0.3, 2, 0.01],
];

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const frac = (x) => x - Math.floor(x);
const cache = {};
function base(kind, id) {
  const key = kind + ':' + id;
  if (!cache[key]) cache[key] = normalize(SPECIES[kind], getPose(kind, id));
  return JSON.parse(JSON.stringify(cache[key]));
}
const isDuck = (kind) => kind !== 'gull';
// world position from a local offset (forward f, up u, side s) of the origin
function at(o, f, u, s = 0) {
  const c = Math.cos(o.yaw), si = Math.sin(o.yaw);
  return [o.x + f * c + s * si, o.y + u, o.z - f * si + s * c];
}
function circle(o, R, ang, left = 1) {
  // starts at the origin heading along o.yaw, turns to the left (left=1) on a circle of radius R
  const a = ang * left;
  const f = R * Math.sin(ang), s = -left * R * (1 - Math.cos(ang));
  const p = at(o, f, 0, s);
  return { p, yaw: o.yaw + a };
}

// ---------------------------------------------------------------- pieces
function flap(kind, P, t, strength = 1) {
  const d = isDuck(kind);
  const hz = (d ? 5 : 2.8) * P.flapHz * (strength > 1 ? 1.15 : 1);
  const ph = frac(t * hz), c = Math.cos(ph * TAU), s = Math.sin(ph * TAU), cl = Math.cos(ph * TAU - 0.7);
  const A = (d ? 44 : 40) * P.flapAmp * strength;
  return {
    wing: { elev: (d ? -12 : -10) + A * c, fold: P.upFold * Math.pow(Math.max(0, s), 1.2), sweep: -8 * s, roll: 6 * s, glide: d ? 0 : 0.15, dip: (d ? 12 : 14) + 20 * cl },
    bob: 0.9 * c, pitch: 2 * s, ph,
  };
}
function gullGlideWeight(t, P) {
  // the gull alternates bursts of flapping with glides; glideShare of the 6 s cycle is gliding
  const ph = frac(t / 6), g = P.glideShare;
  if (g <= 0.01) return 1;
  const a = 1 - g;           // flapping part
  return ph < a ? sm(0, 0.08, ph) * (1 - sm(a - 0.08, a, ph)) : 0;
}
function flyPose(kind, P, t, strength = 1) {
  const sp = SPECIES[kind];
  const p = base(kind, 'flyDown');
  const g = base(kind, 'glide');
  const f = flap(kind, P, t, strength);
  let w = 1;
  if (!isDuck(kind) && strength <= 1) w = gullGlideWeight(t, P);
  p.wing = blend(g.wing, Object.assign({}, g.wing, f.wing), w);
  p.pitch += P.flyPitch + f.pitch * w;
  p.pos = [p.pos[0], p.pos[1] + f.bob * w];
  p.neckScale *= P.neckExt;
  p.tail = 2 * Math.sin(t * 1.3);
  void sp;
  return p;
}

// stance/swing of one foot; ph 0..1, stance 0..st
function stepFoot(ph, S, lift, st = 0.6) {
  if (ph < st) return { x: S / 2 - S * (ph / st), y: 0, toe: 0, stance: true };
  const u = (ph - st) / (1 - st);
  return { x: -S / 2 + S * sm(0, 1, u), y: lift * Math.sin(Math.PI * u), toe: -38 * Math.sin(Math.PI * Math.min(1, u * 1.3)), stance: false };
}
function walkPose(kind, P, t) {
  const d = isDuck(kind), sp = SPECIES[kind];
  const p = base(kind, 'stand');
  const f = d ? 1.6 : 1.4, S = (d ? 9 : 12) * P.stepLen, st = 0.6;
  const ph = frac(t * f);
  const fx = d ? 0 : 1.5;
  const a = stepFoot(ph, S, d ? 2.0 : 3.0, st), b = stepFoot(frac(ph + 0.5), S, d ? 2.0 : 3.0, st);
  p.feet = [[fx + a.x, a.y], [fx + b.x, b.y]];
  p.toe = [a.toe, b.toe];
  p.fz = [sp.legZ * 0.85, -sp.legZ * 0.85];
  // waddle: the body rocks over the stance foot; ducks a lot, gulls a little
  p.roll = (d ? 7 : 2) * P.sway * Math.sin((ph + 0.15) * TAU);
  p.pos = [p.pos[0], p.pos[1] - (d ? 0.6 : 0.5) + 0.35 * Math.cos(ph * 2 * TAU)];
  p.pitch -= d ? 4 : 2;
  p.neck = p.neck.map((v, i) => v + (d ? 3 : 7) * Math.sin(ph * 2 * TAU + i * 0.6) * (d ? 1 : -1));
  p.neckYaw = (d ? 6 : 2) * Math.sin(ph * TAU);
  p.tail += (d ? 6 : 2) * Math.sin(ph * TAU);
  // speed of the body = how fast the stance foot slides back
  const v = S * f / st * 0.01 * sp.k;  // m/s
  return { p, v };
}

// ---------------------------------------------------------------- actions
const A = {};
A.idle = { name: 'Стоит', where: 'land', dur: 9, loop: true, f(kind, P, t, o) {
  const p = base(kind, 'stand');
  const br = Math.sin(t * TAU / 3.2);
  p.pitch += 0.8 * br; p.pos = [p.pos[0], p.pos[1] + 0.15 * br];
  // looks around now and then
  const look = Math.sin(t * 0.7) * sm(0.2, 0.8, Math.abs(Math.sin(t * 0.35)));
  p.neckYaw = 40 * look; p.head += 6 * Math.sin(t * 1.1);
  // shake at 6.0–6.8 s: wings lifted a little, quick shiver of body and tail
  const sh = sm(6.0, 6.15, t) * (1 - sm(6.65, 6.8, t));
  if (sh > 0) {
    p.wing.elev = lerp(p.wing.elev, 64, sh); p.wing.fold = lerp(1, 0.86, sh);
    p.roll = 5 * sh * Math.sin(t * 60); p.tail += 8 * sh * Math.sin(t * 50); p.neckYaw += 12 * sh * Math.sin(t * 40);
  }
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };
A.walk = { name: 'Идёт', where: 'land', dur: 12, loop: true, f(kind, P, t, o) {
  // P.speed speeds up the whole step cycle, so the stance foot never slides
  const ts = t * P.speed, { p, v } = walkPose(kind, P, ts);
  if (o.straight) return { p, pos: at(o, v * ts, 0), yaw: o.yaw };
  const R = 0.45, c = circle(o, R, (v * ts) / R);
  return { p, pos: [c.p[0], o.y, c.p[2]], yaw: c.yaw };
} };
A.swim = { name: 'Плывёт', where: 'water', dur: 14, loop: true, f(kind, P, t, o) {
  const d = isDuck(kind);
  const p = base(kind, 'swim');
  // paddling like a step under water: the foot reaches forward with the toes still trailing back and the web
  // a little closed, at the front the toes go down-forward and the web opens, the power stroke sweeps it back,
  // the toes follow back at the end. No turning of the foot about its own axis.
  // toe angle: 0 forward, 270 down, 180 back. Recovery: toes trail back, then swing down and forward;
  // at the front the toes point forward-down and the web opens; the power stroke sweeps them down and back.
  const per = 1.1, ph = t / per, PW = 0.5;
  const paddle = (q) => {
    q = frac(q);
    if (q < PW) { const u = q / PW, e = 0.5 - 0.5 * Math.cos(Math.PI * u);
      return { dx: 6 - 12 * e, dy: -1.4 * Math.sin(Math.PI * u), toe: lerp(325, 205, e), web: 1 }; }
    const u = (q - PW) / (1 - PW), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    return { dx: -6 + 12 * e, dy: 1.0 * Math.sin(Math.PI * u), toe: lerp(205, 325, sm(0.3, 0.95, u)), web: lerp(1, 0.6, sm(0, 0.25, u)) + 0.4 * sm(0.65, 0.95, u) };
  };
  const a = paddle(ph), b = paddle(ph + 0.5);
  p.feet = [[p.feet[0][0] + a.dx, p.feet[0][1] + a.dy], [p.feet[1][0] + b.dx, p.feet[1][1] + b.dy]];
  p.toe = [a.toe, b.toe]; p.web = [a.web, b.web];
  p.pos = [p.pos[0], p.pos[1] + P.waterLine + 0.25 * Math.sin(t * 2.6)];
  p.pitch += 0.8 * Math.sin(t * 2.6 + 1);
  p.neckYaw = 15 * Math.sin(t * 0.5);
  p.tail += 3 * Math.sin(t * 1.3);
  const R = 0.55, v = (d ? 0.16 : 0.14) * P.speed, c = circle(o, R, v * t / R);
  return { p, pos: [c.p[0], o.y, c.p[2]], yaw: c.yaw };
} };
A.fly = { name: 'Летит', where: 'air', dur: 10, loop: true, f(kind, P, t, o) {
  const p = flyPose(kind, P, t);
  const R = 1.5, v = (isDuck(kind) ? 1.2 : 1.0) * P.speed, c = circle(o, R, v * t / R);
  p.roll = 12;  // banked into the turn
  return { p, pos: [c.p[0], o.y, c.p[2]], yaw: c.yaw };
} };

// one-shot actions ------------------------------------------------
A.takeoffWater = { name: 'Взлёт с воды', where: 'water', dur: 4.2, loop: false, f(kind, P, t, o) {
  const d = isDuck(kind);
  const swim = base(kind, 'swim'), tk = base(kind, 'takeoff');
  let p, f = 0, u = 0, splash = 0;
  if (d) {
    // a short crouch, then a jump almost straight up off the water, then a climbing flight
    const c = sm(0, 0.35, t), j = sm(0.35, 0.85, t), cl = sm(0.85, 2.2, t);
    p = blend(swim, tk, c);
    p.wing = blend(swim.wing, { elev: -85, fold: 0.15, sweep: -15, roll: 0, glide: 0, dip: 0 }, c);
    if (t > 0.35) { const fl = flyPose(kind, P, t, 1.25); p.wing = blend(p.wing, fl.wing, sm(0.35, 0.5, t)); }
    p = blend(p, Object.assign(flyPose(kind, P, t, 1.1), { pitch: lerp(48, 22, cl) + P.flyPitch }), cl);
    u = 0.42 * P.jumpH * j + 0.6 * cl * cl;
    f = 0.25 * j + 0.35 * (t > 0.85 ? (t - 0.85) ** 2 : 0) * P.speed;
    splash = sm(0.3, 0.4, t) * (1 - sm(0.45, 0.8, t));
  } else {
    // the gull runs along the surface, slapping it with its feet, then lifts off and climbs
    const run = 1 - sm(1.2, 1.8, t), cl = sm(1.4, 3.5, t);
    p = flyPose(kind, P, t, 1.2);
    const fp = sm(0, 0.3, t);
    p.pitch = lerp(swim.pitch, 12, fp) * run + p.pitch * (1 - run);
    const ph = frac(t * 3.2);
    const a = stepFoot(ph, 12, 4, 0.35), b = stepFoot(frac(ph + 0.5), 12, 4, 0.35);
    const stand = base(kind, 'stand');
    if (run > 0.01) {
      p.feet = blend(p.feet, [[2 + a.x, a.y], [2 + b.x, b.y]], run);
      p.toe = blend(p.toe, [a.toe, b.toe], run);
      p.pos = [0, lerp(swim.pos[1], stand.pos[1] - 3, sm(0, 0.5, t)) * run + p.pos[1] * (1 - run)];
      splash = run * sm(0.2, 0.4, t) * (Math.max(0, 1 - frac(ph) / 0.12) + Math.max(0, 1 - frac(ph + 0.5) / 0.12)) * 1.6;
    }
    f = 0.22 * t * t * P.speed;
    u = 0.9 * cl * cl;
    p.wing.elev = Math.min(p.wing.elev, lerp(5, 60, sm(1.4, 2.4, t)));   // shallow strokes while running on the water
    p.wing.dip = Math.min(p.wing.dip, lerp(4, 40, sm(1.4, 2.4, t)));
  }
  return { p, pos: at(o, f, u), yaw: o.yaw, splash };
} };
A.takeoffGround = { name: 'Взлёт с земли', where: 'land', dur: 4, loop: false, f(kind, P, t, o) {
  const d = isDuck(kind);
  const st = base(kind, 'stand');
  if (!d) {
    // gull: two or three running steps with beating wings, a push-off and a jump into the air
    const run = 1 - sm(0.95, 1.25, t), cl = sm(1.0, 3.0, t);
    let p = flyPose(kind, P, t, 1.15);
    const ph = frac(t * 2.6);
    const a = stepFoot(ph, 16, 4, 0.45), b = stepFoot(frac(ph + 0.5), 16, 4, 0.45);
    const runP = Object.assign(base(kind, 'stand'), { pitch: 18, pos: [0, st.pos[1] - 1.5] });
    runP.feet = [[2 + a.x, a.y], [2 + b.x, b.y]]; runP.toe = [a.toe, b.toe]; runP.onGround = 1;
    runP.wing = p.wing; runP.neck = runP.neck.map((v) => v - 18); runP.head -= 6;
    p = blend(p, runP, run);
    p.wing = Object.assign({}, p.wing, { elev: Math.min(p.wing.elev, lerp(5, 60, sm(1.3, 2.2, t))), dip: Math.min(p.wing.dip, lerp(6, 40, sm(1.3, 2.2, t))) });
    const f = 0.35 * t * t * P.speed, u = (0.3 * P.jumpH) * sm(0.95, 1.4, t) + 0.6 * cl * cl;
    return { p, pos: at(o, f, u), yaw: o.yaw };
  }
  const c = sm(0, 0.3, t), j = sm(0.3, 0.7, t), cl = sm(0.7, 2.4, t);
  let p = blend(st, Object.assign(base(kind, 'stand'), { pitch: st.pitch + 12, pos: [0, st.pos[1] - 2.5] }), c * (1 - j));
  p.wing = blend(st.wing, { elev: -85, fold: 0.15, sweep: -15, roll: 0, glide: 0, dip: 0 }, c);
  if (t > 0.3) {
    const fl = flyPose(kind, P, t, 1.2);
    p = blend(p, fl, sm(0.3, 0.75, t));
    p.pitch = lerp(p.pitch, 35 + P.flyPitch, sm(0.3, 0.5, t) * (1 - cl)) + cl * 10;
    p.feet = blend(p.feet, base(kind, 'takeoff').feet, sm(0.35, 0.8, t));
  }
  const u = (0.28 * P.jumpH) * j + 0.7 * cl * cl;
  p.wing.elev = Math.min(p.wing.elev, lerp(25, 60, sm(0.5, 1.6, t)));     // no wing strokes into the ground
  const f = 0.1 * j + 0.35 * (t > 0.7 ? (t - 0.7) ** 2 : 0) * P.speed;
  return { p, pos: at(o, f, u), yaw: o.yaw };
} };
function landing(kind, P, t, o, water) {
  const d = isDuck(kind);
  const pre = base(kind, 'prelanding'), sw = base(kind, water ? 'swim' : 'stand');
  // the flare is flown so that the feet arrive just at the surface
  pre.pos = [pre.pos[0], sw.pos[1] + (water ? 4 : 2)];
  const tTouch = 2.3, tStop = 2.9;
  let p, f, u, splash = 0;
  if (t < tTouch) {
    // glide down, then flare: body up, tail spread down, feet forward
    const gl = flyPose(kind, P, t * 0.6), fl = sm(1.3, 2.1, t);
    p = blend(gl, pre, fl);
    p.wing = blend(Object.assign({}, base(kind, 'glide').wing), pre.wing, fl);
    if (fl > 0.2) { const fp = flap(kind, P, t, 0.7); p.wing.elev += fp.wing.elev * 0.35 * fl; }
    const k = t / tTouch;
    f = -2.6 * (1 - k) * (1 - k * 0.3);
    u = 0.75 * (1 - sm(0, 1, k)) ** 1.3;
  } else {
    const k = sm(tTouch, tStop + 0.5, t);
    p = blend(pre, sw, k);
    const sett = sm(tStop - 0.2, tStop + 0.6, t);
    // braking: a few full wing beats swept forward while the feet hit the surface,
    // then the wings fold straight away (sheet 2), while the bird is still sliding / stepping
    const bEnd = tTouch + (water ? 0.85 : 0.45), fEnd = bEnd + 0.9;
    const fb = flap(kind, Object.assign({}, P, { flapHz: P.flapHz * (d ? 1.1 : 1.3), upFold: 0.15 }), t - tTouch, 1.25);
    const brake = Object.assign({}, fb.wing, { elev: Math.min(fb.wing.elev, 8), dip: Math.min(fb.wing.dip, 8), sweep: 18 + 6 * Math.sin((t - tTouch) * 20), roll: 14 });   // beats forward, above the surface
    const fs = sm(bEnd - 0.1, fEnd, t);
    const fp = foldPose(SPECIES[kind], fs);
    p.wing = t < bEnd ? blend(pre.wing, brake, sm(tTouch, tTouch + 0.12, t)) : blend(brake, fp.wing, sm(bEnd - 0.1, bEnd + 0.2, t));
    if (t > bEnd + 0.2) p.wing = fp.wing;
    p.wing.dip = p.wing.dip || 0;
    f = 0.55 * sm(tTouch, tStop + 0.4, t);
    u = 0;
    if (water) { p.pos = [p.pos[0], lerp(pre.pos[1] - 4, sw.pos[1] + P.waterLine, sett)]; splash = (1 - sm(tTouch + 0.1, tStop + 0.3, t)) * 1.3; }
    else if (t < tStop + 0.3) {
      // two short running steps to stop
      const ph = frac((t - tTouch) * 3);
      const a = stepFoot(ph, 8, 2.5, 0.5), b = stepFoot(frac(ph + 0.5), 8, 2.5, 0.5);
      p.feet = blend([[a.x + 1, a.y], [b.x + 1, b.y]], sw.feet, sett);
      p.toe = blend([a.toe, b.toe], sw.toe, sett);
    }
    if (t > fEnd && t < fEnd + 0.6) p.tail += 6 * Math.sin((t - fEnd) * 30) * (1 - sm(fEnd + 0.2, fEnd + 0.6, t));
  }
  void d;
  return { p, pos: at(o, f, u), yaw: o.yaw, splash };
}
A.landWater = { name: 'Посадка на воду', where: 'water', dur: 5.5, loop: false, f(kind, P, t, o) { return landing(kind, P, t, o, true); } };
A.landGround = { name: 'Посадка на землю', where: 'land', dur: 5.0, loop: false, f(kind, P, t, o) { return landing(kind, P, t, o, false); } };
A.fold = { name: 'Складывание крыльев', where: 'land', dur: 4, loop: true, f(kind, P, t, o) {
  const s = sm(0.3, 3.2, t);
  const p = normalize(SPECIES[kind], Object.assign(foldPose(SPECIES[kind], s), { onGround: 1 }));
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };
A.sit = { name: 'Сидит', where: 'land', dur: 8, loop: true, f(kind, P, t, o) {
  const p = base(kind, 'sit');
  const br = Math.sin(t * TAU / 3.6);
  p.pos = [p.pos[0], p.pos[1] + 0.12 * br]; p.neckYaw = 25 * Math.sin(t * 0.4); p.head += 4 * Math.sin(t * 0.9);
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };
A.oneleg = { name: 'На одной ноге', where: 'land', dur: 8, loop: true, f(kind, P, t, o) {
  const p = base(kind, 'oneleg');
  const br = Math.sin(t * TAU / 3.4);
  p.pos = [p.pos[0], p.pos[1] + 0.12 * br]; p.roll += 0.6 * Math.sin(t * 0.8); p.neckYaw = 20 * Math.sin(t * 0.5);
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };
A.preen = { name: 'Чистит перья', where: 'land', dur: 8, loop: true, f(kind, P, t, o) {
  const p = base(kind, 'stand');
  // right side, a pause, then the left side: the neck goes back over the shoulder on the outside,
  // the wing on that side is lifted a little and the bill works along it in short nibbles
  const k1 = sm(0.4, 1.1, t) * (1 - sm(3.0, 3.7, t)), k2 = sm(4.3, 5.0, t) * (1 - sm(6.9, 7.6, t));
  p.preen = Math.max(k1, k2); p.preenSide = k2 > k1 ? -1 : 1; p.nib = t;
  const lift = { elev: 70, fold: 0.9, sweep: 0, roll: 0, glide: 0, dip: 0 };
  if (k1 > 0) p.wing = blend(p.wing, lift, k1);
  if (k2 > 0) { p.wingL = blend(p.wing, lift, k2); p.wingSep = 1; }
  p.pitch += 3 * p.preen; p.tail += 4 * p.preen;
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };

export const ACTIONS = A;
export const ACTION_ORDER = ['idle', 'walk', 'swim', 'fly', 'takeoffWater', 'takeoffGround', 'landWater', 'landGround', 'fold', 'sit', 'oneleg', 'preen'];

// full scenario: on the shore, walk, take off, a lap in the air, land on the water, swim, take off, a lap, land on the shore
export const SCENARIO = [
  { id: 'idle', dur: 3 }, { id: 'walk', dur: 3.5, straight: true }, { id: 'takeoffGround' }, { id: 'fly', dur: 7.8 },
  { id: 'landWater' }, { id: 'swim', dur: 6 }, { id: 'takeoffWater' }, { id: 'fly', dur: 7.8 }, { id: 'landWater' }, { id: 'swim', dur: 3 },
];
