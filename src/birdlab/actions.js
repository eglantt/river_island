// Animations for the bird lab. Every action is a function of time that returns a full pose (as in poses.js)
// plus where the bird is: position in metres and heading, relative to an origin {x, y, z, yaw}.
// Feet that stand on the ground stay put: the body moves exactly as far as the stance foot slides back.
import { SPECIES } from './spec.js';
import { getPose, normalize, foldPose, blend } from './poses.js';
import { sm } from './rig.js';

// defaults = the user's build of 11.12
export const ANIM_DEF = {
  flapHz: 0.67, flapAmp: 1.5, upFold: 0.35, flyPitch: 6, neckExtDuck: 0.85, neckExtGull: 0.5, duckT: 4, stepLen: 1.35, sway: 1,
  waterLine: 0, jumpH: 1.8, speed: 0.6, glideShare: 0.5,
};
export const ANIM_SLIDERS = [
  ['flapHz', 'Частота взмахов ×', 0.3, 2, 0.01], ['flapAmp', 'Размах взмахов ×', 0.3, 1.6, 0.01],
  ['upFold', 'Складывание кисти на подъёме', 0, 0.8, 0.01], ['flyPitch', 'Наклон тела в полёте, °', -15, 15, 0.5],
  ['neckExtDuck', 'Шея в полёте: утка ×', 0.7, 1.3, 0.01], ['neckExtGull', 'Шея в полёте: чайка ×', 0.5, 1.3, 0.01],
  ['duckT', 'Утка: взлёт / посадка, с', 3, 5, 0.1], ['glideShare', 'Чайка: доля парения', 0, 0.9, 0.01],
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
  p.neckScale *= isDuck(kind) ? P.neckExtDuck : P.neckExtGull;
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
      return { dx: 6 - 12 * e, dy: -1.4 * Math.sin(Math.PI * u), toe: lerp(342, 205, sm(0.15, 1, u)), web: 1 }; }
    const u = (q - PW) / (1 - PW), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    return { dx: -6 + 12 * e, dy: 1.0 * Math.sin(Math.PI * u), toe: lerp(205, 342, sm(0.15, 0.85, u)), web: lerp(1, 0.6, sm(0, 0.25, u)) + 0.4 * sm(0.65, 0.95, u) };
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
// the gull runs before it lifts off: steps get quicker, the distance is what the feet push back (no sliding)
function gullRun(kind, P, t, o, water) {
  const sp = SPECIES[kind], st = base(kind, 'stand'), sw = base(kind, 'swim');
  const T = P.gullRunT || 1.6, S = 12, STC = 0.45;   // run time (the game uses a longer run on the water), step length (cm), stance share
  const tr = Math.min(t, T), phase = 2.2 * tr + 0.3 * tr * tr, fq = 2.2 + 0.6 * tr;
  const k = 0.01 * sp.k, vRun = S / STC * k * fq;
  let f = S / STC * k * phase;
  if (t > T) f += vRun * (t - T) + 0.35 * (t - T) ** 2 * P.speed;
  const run = 1 - sm(T - 0.1, T + 0.25, t), cl = sm(T, T + 2, t);
  let p = flyPose(kind, P, t, 1.15);
  const a = stepFoot(phase, S, 4, STC), b = stepFoot(phase + 0.5, S, 4, STC);
  const runP = Object.assign(base(kind, 'stand'), { pitch: 20, pos: [0, (water ? lerp(sw.pos[1], st.pos[1] - 2, sm(0, 0.7, t)) : st.pos[1] - 2)] });
  runP.feet = [[2 + a.x, a.y], [2 + b.x, b.y]]; runP.toe = [a.toe, b.toe]; runP.onGround = water ? 0 : 1;
  runP.wing = p.wing; runP.neck = runP.neck.map((v) => v - 22); runP.head -= 6; runP.tail = -4;
  p = blend(p, runP, run);
  // wing beats from the very start, shallow while near the ground / water, full after lift-off
  const full = sm(T + 0.35, T + 1.2, t);
  p.wing = Object.assign({}, p.wing, { elev: Math.min(p.wing.elev, lerp(6, 60, full)), dip: Math.min(p.wing.dip, lerp(5, 40, full)) });
  const u = (0.3 * P.jumpH) * sm(T - 0.05, T + 0.35, t) + 0.9 * sm(T, T + 1.6, t);
  p.groundY = -u * 100 / sp.k;
  let splash = 0;
  if (water && run > 0.05) {
    const s1 = Math.max(0, 1 - ((phase % 1) + 1) % 1 / 0.1), s2 = Math.max(0, 1 - (((phase + 0.5) % 1) + 1) % 1 / 0.1);
    splash = run * (s1 + s2) * 1.6 + 0.3 * run * sm(0.1, 0.4, t);
  }
  return { p, pos: at(o, f, u), yaw: o.yaw, splash };
}
// mallard takeoff, spread over P.duckT seconds (4 s by default) until level flight:
// crouch — push-off with the wings flung up — slow climb on the first beats — climb with speed, levelling off
function integ(fn, t, n = 40) { let s = 0; const h = t / n; for (let i = 0; i < n; i++) s += fn((i + 0.5) * h) * h; return s; }
function duckTakeoff(kind, P, t, o, water) {
  const K = P.duckT / 4, tt = t / K;          // the profile below is written for 4 s
  const st = base(kind, water ? 'swim' : 'stand'), tk = base(kind, 'takeoff');
  const crouch = Object.assign(JSON.parse(JSON.stringify(st)), { pitch: st.pitch + 10, pos: [0, st.pos[1] - 1.5], neckScale: 0.85, head: st.head - 6 });
  crouch.neck = st.neck.map((v) => v - 16);
  crouch.wing = { elev: 72, fold: 0.92, sweep: 0, roll: 0, glide: 0, dip: 0 };
  const c = sm(0, 0.4, tt), push = sm(0.4, 0.62, tt), beats = sm(0.55, 0.8, tt), lvl = sm(2.0, 3.8, tt);
  let p = blend(st, crouch, c);
  if (tt > 0.4) {
    const up = Object.assign(JSON.parse(JSON.stringify(st)), { pitch: 30, tail: 20, neck: [55, 35, 15], head: -4, neckScale: 1 });
    up.wing = { elev: -88, fold: 0.1, sweep: -12, roll: 0, glide: 0, dip: -6 };
    up.toe = [-20, -30];
    p = blend(p, up, push);
  }
  if (tt > 0.55) {
    // the neck stays stretched forward from the push-off on
    const climb = flyPose(kind, P, t - 0.55 * K, 1.25);
    climb.pitch = lerp(30, 42, sm(0.6, 1.6, tt)); climb.feet = tk.feet.map((q) => [q[0] + 2, q[1]]); climb.toe = tk.toe; climb.tail = lerp(32, -10, sm(0.9, 1.9, tt)); climb.tailFan = 0.7;
    climb.wing.elev = Math.min(climb.wing.elev, lerp(-5, 70, sm(0.75, 1.9, tt))); climb.wing.dip = Math.min(climb.wing.dip, lerp(0, 40, sm(0.75, 1.9, tt)));   // first strokes close to the ground / water
    p = blend(p, climb, beats);
    p = blend(p, flyPose(kind, P, t - 0.55 * K, 1.05), lvl);
  }
  // smooth climb: a little hop, slow rise on the first beats, then a shallow climb with growing speed
  const u = 0.05 * push + 0.42 * P.jumpH * sm(0.5, 2.2, tt) + 0.75 * sm(1.6, 4.0, tt);
  const f = K * integ((s) => 0.12 * sm(0.4, 1.0, s) + 1.0 * sm(1.2, 4.0, s), Math.max(0, tt)) * (P.speed / 0.6);
  let splash = 0;
  if (water) splash = 1.4 * sm(0.38, 0.45, tt) * (1 - sm(0.6, 1.1, tt)) + 0.5 * sm(0.6, 0.7, tt) * (1 - sm(1.1, 1.5, tt));
  return { p, pos: at(o, f, u), yaw: o.yaw, splash };
}
A.takeoffWater = { name: 'Взлёт с воды', where: 'water', dur: 6, loop: false, f(kind, P, t, o) {
  if (!isDuck(kind)) return gullRun(kind, P, t, o, true);
  return duckTakeoff(kind, P, t, o, true);
  // (old duck version below is no longer used)
  // the duck: a short crouch, then a jump almost straight up off the water, then a climbing flight
  const swim = base(kind, 'swim'), tk = base(kind, 'takeoff');
  const c = sm(0, 0.35, t), j = sm(0.35, 0.85, t), cl = sm(0.85, 2.2, t);
  let p = blend(swim, tk, c);
  p.wing = blend(swim.wing, { elev: -85, fold: 0.15, sweep: -15, roll: 0, glide: 0, dip: 0 }, c);
  if (t > 0.35) { const fl = flyPose(kind, P, t, 1.25); p.wing = blend(p.wing, fl.wing, sm(0.35, 0.5, t)); }
  p = blend(p, Object.assign(flyPose(kind, P, t, 1.1), { pitch: lerp(48, 22, cl) + P.flyPitch }), cl);
  const u = 0.42 * P.jumpH * j + 0.6 * cl * cl;
  const f = 0.25 * j + 0.35 * (t > 0.85 ? (t - 0.85) ** 2 : 0) * P.speed;
  const splash = sm(0.3, 0.4, t) * (1 - sm(0.45, 0.8, t));
  return { p, pos: at(o, f, u), yaw: o.yaw, splash };
} };
A.takeoffGround = { name: 'Взлёт с земли', where: 'land', dur: 6, loop: false, f(kind, P, t, o) {
  if (!isDuck(kind)) return gullRun(kind, P, t, o, false);
  return duckTakeoff(kind, P, t, o, false);
  // mallard: crouch — push-off with the wings flung up — near-vertical climb on full beats — level off
  const st = base(kind, 'stand'), tk = base(kind, 'takeoff');
  const crouch = Object.assign(base(kind, 'stand'), { pitch: st.pitch + 10, pos: [0, st.pos[1] - 1.5], neck: st.neck.map((v) => v - 18), neckScale: 0.85, head: st.head - 6 });
  crouch.wing = { elev: 72, fold: 0.92, sweep: 0, roll: 0, glide: 0, dip: 0 };
  const c = sm(0, 0.3, t), push = sm(0.3, 0.45, t), beats = sm(0.45, 0.6, t), lvl = sm(1.25, 2.3, t);
  let p = blend(st, crouch, c);
  if (t > 0.3) {
    const up = Object.assign(base(kind, 'stand'), { pitch: 45, pos: [0, st.pos[1] + 1.5], neck: [80, 70, 40], head: 0 });
    up.wing = { elev: -88, fold: 0.1, sweep: -12, roll: 0, glide: 0, dip: -6 };
    up.feet = st.feet; up.toe = [-20, -30];
    p = blend(p, up, push);
  }
  if (t > 0.45) {
    const climb = flyPose(kind, P, t - 0.45, 1.3);
    climb.wing.elev = Math.min(climb.wing.elev, lerp(-20, 70, sm(0.55, 0.85, t)));   // first downstroke while still low: not into the ground
    climb.pitch = 55; climb.feet = tk.feet.map((q) => [q[0] + 2, q[1]]); climb.toe = tk.toe; climb.tail = -20; climb.tailFan = 0.8;
    climb.neck = [70, 50, 25]; climb.head = -4; climb.neckLow = 0.5;
    p = blend(p, climb, beats);
    p = blend(p, Object.assign(flyPose(kind, P, t - 0.45, 1.1)), lvl);
  }
  const u = 0.1 * push + (0.9 * P.jumpH) * sm(0.4, 1.1, t) + 0.35 * lvl * lvl;
  const f = 0.15 * sm(0.45, 1.3, t) + 0.5 * (t > 1.25 ? (t - 1.25) ** 2 : 0) * P.speed;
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
    if (!water) { p.onGround = 1; p.groundY = -u * 100 / SPECIES[kind].k; }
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
function duckLandGround(kind, P, t, o, tr) {
  const st = base(kind, 'stand'), pre = base(kind, 'prelanding');
  pre.neck = [40, 25, 10]; pre.neckLow = 0.6;
  const tTouch = 2.5;
  let p, f, u;
  if (t < tTouch) {
    const fl = sm(0.9, 1.5, t);
    p = blend(flyPose(kind, P, t * 0.6), pre, fl);
    // flare: body almost upright, tail fanned down, feet forward; 2-3 full beats swept forward brake in the air
    p.pitch = lerp(lerp(p.pitch, 64, fl), 48, sm(1.9, tTouch, t)); p.tail = lerp(lerp(p.tail, -60, fl), 18, sm(1.9, tTouch, t)); p.tailFan = lerp(p.tailFan, 1, fl);
    const fb = flap(kind, Object.assign({}, P, { upFold: 0.25 }), t - 1.2, 1.2);
    const brake = Object.assign({}, fb.wing, { sweep: 22, roll: 10 });
    p.wing = blend(base(kind, 'glide').wing, brake, sm(1.0, 1.4, t));
    p.wing = blend(p.wing, { elev: -80, fold: 0.1, sweep: 0, roll: 0, glide: 0, dip: 0 }, sm(tTouch - 0.65, tTouch - 0.3, t));
    // height and distance on real time: level approach at 1.4 m/s, the speed falls during the braking, smooth descent
    const tN = 0.5 + 0.75 * P.duckT, D = 0.375 * P.duckT;
    const vel = (s) => lerp(1.4, 0.3, sm(tN - D, tN, s));
    f = -integ(vel, tN) + integ(vel, Math.max(0, tr));
    u = 0.7 * (1 - sm(0, tN, tr));
    // the body is carried high: with the body upright the feet hang down to the ground at touch-down
    p.pos = [0, lerp(p.pos[1], st.pos[1] + 11, fl)];
    p.feet = blend(p.feet, [[st.feet[0][0] + 6, 0], [st.feet[1][0] + 4, 0.5]].map((q) => [q[0], q[1] - (u * 100 / SPECIES[kind].k)]), sm(1.8, tTouch, t));
  } else {
    const k = sm(tTouch, tTouch + 0.5, t);
    p = blend(Object.assign(base(kind, 'stand'), { pitch: 44, pos: [0, st.pos[1] + 8] }), st, k);
    // one or two steps by inertia while the raised wings fold straight away
    if (t < tTouch + 0.45) {
      const ph = (t - tTouch) * 2.6, a = stepFoot(ph, 9, 2.5, 0.5), b = stepFoot(ph + 0.5, 9, 2.5, 0.5);
      p.feet = blend([[a.x + 1, a.y], [b.x + 1, b.y]], st.feet, sm(tTouch + 0.2, tTouch + 0.45, t)); p.toe = [a.toe, b.toe];
    }
    p.onGround = 1;
    const fs = sm(tTouch + 0.05, tTouch + 0.95, t);
    p.wing = blend({ elev: -80, fold: 0.1, sweep: 0, roll: 0, glide: 0, dip: 0 }, foldPose(SPECIES[kind], fs).wing, sm(tTouch, tTouch + 0.15, t));
    p.wing = Object.assign({}, foldPose(SPECIES[kind], fs).wing, fs > 0.02 ? {} : p.wing);
    if (t > tTouch + 1.0 && t < tTouch + 1.5) p.tail += 6 * Math.sin((t - tTouch) * 30) * (1 - sm(tTouch + 1.2, tTouch + 1.5, t));
    { const x = Math.min(1, (t - tTouch) / 0.5); f = 0.075 * (1 - (1 - x) * (1 - x)); } u = 0;
  }
  return { p, pos: at(o, f, u), yaw: o.yaw };
}
// landing on the water: the speed is lost in the air (flare, a few beats forward), at touch-down the wings are
// already up and fold at once, the bird slides on by inertia and stops smoothly
const LW = { tTouch: 2.3, v0: 1.5, vT: 0.75, slide: 1.4 };
function lwSpeed(t) {
  const { tTouch, v0, vT, slide } = LW;
  if (t < 1.1) return v0;
  if (t < tTouch) return lerp(v0, vT, sm(1.1, tTouch, t));
  const u = Math.min(1, (t - tTouch) / slide);
  return vT * (1 - u) * (1 - u);   // inertia on the water
}
function lwDist(t) {   // distance from the touch-down point (negative before it)
  const n = 60, a = Math.min(t, LW.tTouch), b = Math.max(t, LW.tTouch), h = (b - a) / n;
  let s = 0; for (let i = 0; i < n; i++) s += lwSpeed(a + (i + 0.5) * h) * h;
  return t < LW.tTouch ? -s : s;
}
function waterLanding(kind, P, t, o, tr) {
  const pre = base(kind, 'prelanding'), sw = base(kind, 'swim'), tT = LW.tTouch;
  if (isDuck(kind)) { pre.neck = [40, 25, 10]; pre.neckLow = 0.6; pre.tail = 5; pre.pitch = 26; }
  pre.pos = [pre.pos[0], sw.pos[1] + 4];
  let p, u, splash = 0;
  const raised = { elev: -80, fold: 0.1, sweep: 0, roll: 0, glide: 0, dip: 0 };
  if (t < tT) {
    const fl = sm(1.0, 1.7, t);
    p = blend(flyPose(kind, P, t * 0.6), pre, fl);
    // braking beats swept forward while the speed drops, then the wings go up over the back
    const fb = flap(kind, Object.assign({}, P, { upFold: 0.25 }), t - 1.1, 1.15);
    p.wing = blend(base(kind, 'glide').wing, Object.assign({}, fb.wing, { sweep: 20, roll: 10 }), sm(1.0, 1.3, t));
    p.wing = blend(p.wing, raised, sm(tT - 0.45, tT - 0.1, t));
    if (tr != null) { p.wing.elev = Math.min(p.wing.elev, lerp(70, 0, sm(tT - 0.9, tT - 0.5, t))); p.wing.dip = Math.min(p.wing.dip, lerp(40, 0, sm(tT - 0.9, tT - 0.5, t))); }
    u = 0.8 * Math.pow(Math.max(0, 1 - t / tT), 0.75);   // stays in the air until touch-down
    if (tr != null) u = 0.8 * (1 - sm(0, 0.5 + 0.75 * P.duckT, tr));   // duck: a smooth descent, no drop at the end
  } else {
    const k = sm(tT, tT + 0.6, t);
    p = blend(pre, sw, k);
    // the body settles into the water with a small dip while it slides
    const dip = Math.sin(Math.PI * Math.min(1, (t - tT) / 0.7)) * 1.5;
    p.pos = [p.pos[0], lerp(pre.pos[1] - 4, sw.pos[1] + P.waterLine, sm(tT, tT + 0.4, t)) - dip];
    p.pitch = lerp(p.pitch, sw.pitch, sm(tT, tT + 0.8, t));
    const fs = sm(tT + 0.05, tT + 0.95, t);
    p.wing = fs < 0.01 ? raised : foldPose(SPECIES[kind], fs).wing;
    const v = lwSpeed(t);
    splash = 1.6 * v / LW.vT * (1 - sm(tT + 0.5, tT + 1.2, t));
    u = 0;
    if (t > tT + 1.1 && t < tT + 1.7) p.tail += 6 * Math.sin((t - tT) * 30) * (1 - sm(tT + 1.3, tT + 1.7, t));
  }
  return { p, pos: at(o, lwDist(t), u), yaw: o.yaw, splash };
}
function duckWarp(P, t, oldTouch, oldBrake) {
  const tN = 0.5 + 0.75 * P.duckT, D = 0.375 * P.duckT;   // touch-down at ~3.5 s, braking ~1.5 s (for 4 s)
  return t < tN ? oldTouch - (tN - t) * (oldBrake / D) : t - tN + oldTouch;
}
A.landWater = { name: 'Посадка на воду', where: 'water', dur: 7, loop: false, f(kind, P, t, o) {
  return isDuck(kind) ? waterLanding(kind, P, duckWarp(P, t, LW.tTouch, 1.3), o, t) : waterLanding(kind, P, t, o);
} };
A.landGround = { name: 'Посадка на землю', where: 'land', dur: 6.5, loop: false, f(kind, P, t, o) { return isDuck(kind) ? duckLandGround(kind, P, duckWarp(P, t, 2.5, 1.6), o, t) : landing(kind, P, t, o, false); } };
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
// preening: bouts in random order (right side, left side, breast); the same side can come several times in a row;
// the order and lengths are fixed per bout number, so pause and frame stepping replay exactly
const hsh = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function preenBout(t) {
  let t0 = 0;
  for (let k = 0; k < 400; k++) {
    const dur = 1.5 + 1.5 * hsh(k * 3 + 1), gap = 0.3 + 1.2 * hsh(k * 3 + 2), r = hsh(k * 3 + 3);
    if (t < t0 + dur + gap) return { k, side: r < 0.45 ? 1 : (r < 0.9 ? -1 : 0), u: t - t0, dur };
    t0 += dur + gap;
  }
  return { k: 0, side: 1, u: 0, dur: 1 };
}
A.preen = { name: 'Чистит перья', where: 'land', dur: 600, loop: true, f(kind, P, t, o) {
  const p = base(kind, 'stand');
  const b = preenBout(t + 0.4);
  const k = sm(0, 0.35, b.u) * (1 - sm(b.dur - 0.35, b.dur, b.u));
  p.nib = t;
  if (b.side === 0) {
    // the breast: the head goes down in front, the bill works in the breast feathers
    p.neck = p.neck.map((v, i) => lerp(v, [55, -10, -70][i], k));
    p.head = lerp(p.head, -95, k) + 8 * k * Math.sin(t * 9);
    p.neckScale = lerp(p.neckScale, 0.9, k);
  } else {
    p.preen = k; p.preenSide = b.side;
    const lift = { elev: 70, fold: 0.9, sweep: 0, roll: 0, glide: 0, dip: 0 };
    if (b.side > 0) p.wing = blend(p.wing, lift, k);
    else { p.wingL = blend(p.wing, lift, k); p.wingSep = 1; }
    p.pitch += 3 * k; p.tail += 4 * k;
  }
  return { p, pos: at(o, 0, 0), yaw: o.yaw };
} };

export const ACTIONS = A;
export const ACTION_ORDER = ['idle', 'walk', 'swim', 'fly', 'takeoffWater', 'takeoffGround', 'landWater', 'landGround', 'fold', 'sit', 'oneleg', 'preen'];

// full scenario: on the shore, walk, take off, a lap in the air, land on the water, swim, take off, a lap, land on the shore
export const SCENARIO = [
  { id: 'idle', dur: 3 }, { id: 'walk', dur: 3.5, straight: true }, { id: 'takeoffGround' }, { id: 'fly', dur: 7.8 },
  { id: 'landWater' }, { id: 'swim', dur: 6 }, { id: 'takeoffWater' }, { id: 'fly', dur: 7.8 }, { id: 'landWater' }, { id: 'swim', dur: 3 },
];

// ---------------------------------------------------------------- for the game
// paddling feet on a swim pose; ph = stroke phase in cycles, amp 0..1 (0: feet hang still)
export function paddleFeet(p, ph, amp = 1) {
  const PW = 0.5;
  const paddle = (q) => {
    q = frac(q);
    if (q < PW) { const u = q / PW, e = 0.5 - 0.5 * Math.cos(Math.PI * u);
      return { dx: 6 - 12 * e, dy: -1.4 * Math.sin(Math.PI * u), toe: lerp(342, 205, sm(0.15, 1, u)), web: 1 }; }
    const u = (q - PW) / (1 - PW), e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    return { dx: -6 + 12 * e, dy: 1.0 * Math.sin(Math.PI * u), toe: lerp(205, 342, sm(0.15, 0.85, u)), web: lerp(1, 0.6, sm(0, 0.25, u)) + 0.4 * sm(0.65, 0.95, u) };
  };
  const a = paddle(ph), b = paddle(ph + 0.5);
  p.feet = [[p.feet[0][0] + a.dx * amp, p.feet[0][1] + a.dy * amp], [p.feet[1][0] + b.dx * amp, p.feet[1][1] + b.dy * amp]];
  p.toe = [lerp(205, a.toe, amp), lerp(205, b.toe, amp)]; p.web = [lerp(0.8, a.web, amp), lerp(0.8, b.web, amp)];
  return p;
}
export { base as basePose, flyPose, flap, walkPose, stepFoot, duckTakeoff, waterLanding, duckWarp, LW, preenBout, integ };
