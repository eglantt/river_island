import * as THREE from 'three';
import { rng } from './noise.js';
import { patch, U } from './shaders.js';
import { createBird, cardify } from './birdlab/rig.js';
import { normalize, blend } from './birdlab/poses.js';
import { ANIM_DEF, ACTIONS, basePose, flyPose, walkPose, paddleFeet } from './birdlab/actions.js';

// Three herring gulls, each on its own (no flock): soaring over the river, low flights along the water, rests on
// the sand bars and gentle shores, on the water now and then. They come down to the shore from the air (they do
// not walk out of the water like the ducks). At night they sleep on the sand bar at the bank (sometimes on the
// island's tail bar), mostly sitting with the bill under the wing; standing on one leg is a short rest.
export function createGulls(world, Q, scene) {
  const R = rng(7272), { H } = world, V = THREE.Vector3, D2R = Math.PI / 180, NG = 3;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const GP = Object.assign({}, ANIM_DEF, { speed: 2.4 });
  // the run on the water: longer (about 1.8 m of pattering) and a gentler pick-up than the game speed would give
  const GPW = Object.assign({}, ANIM_DEF, { speed: 1.2, gullRunT: 2.5 });
  const RUN_W = 2.5 + 2.0;                   // run + climb until level flight takes over
  const ORIGIN = { x: 0, y: 0, z: 0, yaw: 0 };
  const MAT = (p) => patch(new THREE.MeshLambertMaterial({ vertexColors: !!p.vertexColors, color: p.color != null ? p.color : 0xffffff, side: p.side || THREE.FrontSide }), 'duck', 0);
  const CARD = () => cardify(patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'duck', 0));
  const birds = Array.from({ length: NG }, (_, i) => {
    const b = createBird('gull', { mat: MAT, card: CARD, shadow: false });
    b.root.traverse((o) => { if (o.isMesh) { o.renderOrder = 3; o.frustumCulled = false; } });
    b.showSkeleton(false); scene.add(b.root); b.lodK = i; return b;
  });
  // level of detail as for the ducks: a far or off-screen bird is re-posed only every few frames
  const LOD = { frame: 0, view: null, fr: new THREE.Frustum(), m: new THREE.Matrix4(), sph: new THREE.Sphere(new V(), 1.0) };
  function show(b, pose, x, y, z, yaw) {
    b.root.position.set(x, y, z); b.root.rotation.y = yaw; b.cur = pose;
    let every = 1;
    if (LOD.view) {
      const d = LOD.view.position.distanceTo(b.root.position);
      LOD.sph.center.set(x, y + 0.2, z);
      const vis = LOD.fr.intersectsSphere(LOD.sph); b.root.visible = vis;
      every = !vis ? 10 : d < 18 ? 1 : d < 40 ? 2 : d < 80 ? 3 : 5;
    } else b.root.visible = true;
    if (b.posed && (LOD.frame + b.lodK) % every) return;
    b.posed = 1; b.setPose(normalize(b.sp, pose));
  }
  const cap = (b) => (b.cur ? normalize(b.sp, b.cur) : null);

  // ---------- places ----------
  const near = (list, x, z, pad) => list.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + pad);
  // reeds in 2 m cells for quick lookups
  const RC = new Map(), rk = (x, z) => Math.floor(x / 2) + ',' + Math.floor(z / 2);
  for (const p of world.reedPts) { if (H(p.x, p.z) > 0.35) continue; const k = rk(p.x, p.z); if (!RC.has(k)) RC.set(k, []); RC.get(k).push(p); }
  const reedNear = (x, z, r) => {
    for (let i = Math.floor((x - r) / 2); i <= Math.floor((x + r) / 2); i++) for (let j = Math.floor((z - r) / 2); j <= Math.floor((z + r) / 2); j++) {
      const c = RC.get(i + ',' + j); if (c) for (const p of c) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) return true;
    }
    return false;
  };
  // open, gentle ground: no trees, bushes, stones or reeds close by
  const openLand = (x, z, pad = 1) => {
    const h = H(x, z); if (h < 0.03 || h > 0.45) return false;
    if (Math.abs(H(x + 0.6, z) - H(x - 0.6, z)) > 0.16 || Math.abs(H(x, z + 0.6) - H(x, z - 0.6)) > 0.16) return false;
    if (near(world.trunks, x, z, 2.5 * pad) || near(world.bushList, x, z, 1.5 * pad) || near(world.rockList, x, z, 0.8)) return false;
    return !reedNear(x, z, 1.2);
  };
  const B = world.bar;
  const atBar = (s0, side, qq) => { const ax = B.ox + B.dx * s0 * B.len, az = B.oz + B.dz * s0 * B.len, off = side * qq * B.halfW(s0) + B.curl * s0 * s0; return new V(ax - B.dz * off, 0, az + B.dx * off); };
  const sites = { bank: [], tail: [], shore: [], water: [] };
  {
    const sb = world.sandbar;
    for (let t = 0; t < 4000 && sites.bank.length < 40; t++) { const a = R() * 6.283, r = Math.sqrt(R()) * 24, x = sb[0] + Math.cos(a) * r, z = sb[1] + Math.sin(a) * r * 0.7; if (openLand(x, z)) sites.bank.push(new V(x, 0, z)); }
    for (let t = 0; t < 3000 && sites.tail.length < 30; t++) { const c = atBar(0.3 + R() * 0.65, R() < 0.5 ? -1 : 1, R() * 0.7); if (openLand(c.x, c.z)) sites.tail.push(c); }
    for (let t = 0; t < 40000 && sites.shore.length < 40; t++) {
      const x = (R() - 0.5) * 300, z = world.mz(x) + (R() - 0.5) * 110; if (!openLand(x, z)) continue;
      let w = false; for (let j = 0; j < 8 && !w; j++) { const b2 = j * 0.785; if (H(x + Math.cos(b2) * 4, z + Math.sin(b2) * 4) < -0.25) w = true; }
      if (w) sites.shore.push(new V(x, 0, z));
    }
    for (let t = 0; t < 6000 && sites.water.length < 40; t++) {
      const x = (R() - 0.5) * 280, z = world.mz(x) + (R() - 0.5) * 70; if (H(x, z) > -0.8) continue;
      let land = false; for (let j = 0; j < 8 && !land; j++) { const b2 = j * 0.785; if (H(x + Math.cos(b2) * 8, z + Math.sin(b2) * 8) > -0.1) land = true; }
      if (!land) sites.water.push(new V(x, 0, z));
    }
  }
  // a clear way in from the air: the last 40 m before the spot free of trees and over low ground
  function approachYaw(P, ground) {
    const a0 = R() * 6.283;
    for (let j = 0; j < 12; j++) {
      const a = a0 + j * 0.5236, dx = Math.cos(a), dz = -Math.sin(a);
      let ok = true;
      for (let s2 = 3; s2 <= 40 && ok; s2 += 3) if (H(P.x - dx * s2, P.z - dz * s2) > 1.2) ok = false;
      for (const tr of world.trunks) {
        if (!ok) break;
        const rx = tr[0] - P.x, rz = tr[1] - P.z, al = -(rx * dx + rz * dz), lat = Math.abs(rx * dz - rz * dx);
        if (al > -3 && al < 42 && lat < 6) ok = false;
      }
      if (ok && ground) for (const bu of world.bushList) { const rx = bu[0] - P.x, rz = bu[1] - P.z, al = -(rx * dx + rz * dz); if (al > -1 && al < 5 && Math.abs(rx * dz - rz * dx) < bu[2] + 1) { ok = false; break; } }
      if (ok) return a;
    }
    return null;
  }
  // a clear way out: the run and the climb ahead free of trees, away from the player if he is near
  function takeoffYaw(x, z, cam) {
    const a0 = cam ? Math.atan2(-(z - cam.z), x - cam.x) : R() * 6.283;
    for (const da of [0, 0.5, -0.5, 1.0, -1.0, 1.5, -1.5, 2.1, -2.1, 2.7, -2.7, 3.14]) {
      const a = a0 + da, dx = Math.cos(a), dz = -Math.sin(a);
      let ok = true;
      for (let s2 = 1; s2 <= 3 && ok; s2 += 1) if (H(x + dx * s2, z + dz * s2) > H(x, z) + 0.35) ok = false;
      for (let s2 = 4; s2 <= 30 && ok; s2 += 3) if (H(x + dx * s2, z + dz * s2) > 2 + s2 * 0.15) ok = false;
      for (const tr of world.trunks) { if (!ok) break; const rx = tr[0] - x, rz = tr[1] - z, al = rx * dx + rz * dz; if (al > -2 && al < 32 && Math.abs(rx * dz - rz * dx) < 5) ok = false; }
      if (ok) return a;
    }
    return a0;
  }

  // ---------- birds ----------
  const gulls = birds.map((b, i) => ({
    i, b, st: 'air', t: 0, x: (R() - 0.5) * 160, y: 10 + R() * 8, z: 0, yaw: R() * 6.283, v: 8, ft: R() * 10, vy: 0,
    mode: 'soar', modeT: 10 + R() * 20, wp: new V(), wpY: 12, airT: R() * 40, airDur: 40 + R() * 80, cw: R() < 0.5 ? -1 : 1,
    act: 'idle', actT: 0, actDur: 6, stay: 60, prev: null, bl: 1, ph: R() * 50, tuckSide: R() < 0.5 ? -1 : 1, night: false, nightT: 0,
  }));
  for (const g of gulls) { g.z = world.mz(g.x) + (R() - 0.5) * 20; newWaypoint(g); }
  const taken = (g, P, pad) => gulls.some((o) => o !== g && ((o.plan && Math.hypot(o.plan.P.x - P.x, o.plan.P.z - P.z) < pad) || (o.st !== 'air' && Math.hypot(o.x - P.x, o.z - P.z) < pad)));
  function newWaypoint(g) {
    for (let t = 0; t < 40; t++) {
      let x, z, y;
      if (g.mode === 'patrol') {
        // low along the water, a long reach up or down the river
        const dir = Math.cos(g.yaw) >= 0 ? 1 : -1;
        x = g.x + dir * (50 + R() * 50); if (Math.abs(x) > 150) x = g.x - dir * (50 + R() * 50);
        z = world.mz(x) + (R() - 0.5) * world.hwAt(x) * 0.8; y = 2.5 + R() * 1.5;
        if (H(x, z) > -0.3) continue;
      } else {
        x = R() < 0.7 ? (R() - 0.5) * 180 : (R() - 0.5) * 300; z = world.mz(x) + (R() - 0.5) * world.hwAt(x) * 1.4; y = 9 + R() * 11;
      }
      g.wp.set(x, 0, z); g.wpY = y; return;
    }
    g.wp.set(0, 0, world.zc0); g.wpY = 12;
  }
  // landing: a free place (other gulls 2.5 m, ducks 3 m, the player 12 m) with a clear way in
  function planLanding(g, kind, env) {
    const cam = env.cam, ducks = env.ducks || [];
    for (let t = 0; t < 30; t++) {
      let list, siteKind;
      if (g.night) { siteKind = R() < 0.8 ? 'bank' : 'tail'; }
      else if (kind === 'water') siteKind = 'water';
      else { const r = R(); siteKind = r < 0.35 ? 'bank' : r < 0.7 ? 'tail' : 'shore'; }
      // (11.12) by day now and then (about one landing in five) onto the snag by the bank: its trunk or its branch
      if (!g.night && kind !== 'water' && t === 0 && R() < 0.2) {
        const free = (world.perches || []).filter((pc) => !gulls.some((o) => o !== g && ((o.perch === pc) || (o.plan && o.plan.perch === pc))));
        if (free.length && !(cam && free.some((pc) => Math.hypot(cam.x - pc.x, cam.z - pc.z) < 12))) {
          const pc = free[Math.floor(R() * free.length)], yaw = pc.yaw + (R() < 0.5 ? 0 : Math.PI), dx = Math.cos(yaw), dz = -Math.sin(yaw);
          const P = new V(pc.x, 0, pc.z), S = new V(P.x - dx * 2.6, pc.y + 0.75, P.z - dz * 2.6);
          g.plan = { kind: 'ground', site: 'perch', perch: pc, P, o: { x: P.x, y: pc.y, z: P.z, yaw }, S, G: new V(S.x - dx * 26, 0, S.z - dz * 26), dx, dz, yaw };
          g.st = 'approach'; g.t = 0; return true;
        }
      }
      list = sites[siteKind]; if (!list.length) continue;
      const c = list[Math.floor(R() * list.length)], P = new V(c.x + (R() - 0.5) * 1.5, 0, c.z + (R() - 0.5) * 1.5);
      const ground = siteKind !== 'water';
      if (ground ? !openLand(P.x, P.z) : H(P.x, P.z) > -0.6) continue;
      if (taken(g, P, g.night ? 3 : 2.5)) continue;
      if (ducks.some((k) => Math.hypot(k.p.x - P.x, k.p.z - P.z) < (g.night ? 5 : 3))) continue;
      if (cam && Math.hypot(cam.x - P.x, cam.z - P.z) < 12) continue;
      const yaw = approachYaw(P, ground); if (yaw === null) continue;
      const dx = Math.cos(yaw), dz = -Math.sin(yaw), y0 = ground ? H(P.x, P.z) : 0;
      const lead = ground ? 2.6 : 3.0, u0 = ground ? 0.75 : 0.8;
      const S = new V(P.x - dx * lead, y0 + u0, P.z - dz * lead);
      g.plan = { kind: ground ? 'ground' : 'water', site: siteKind, P, o: { x: P.x, y: y0, z: P.z, yaw }, S, G: new V(S.x - dx * 26, 0, S.z - dz * 26), dx, dz, yaw };
      g.st = 'approach'; g.t = 0; return true;
    }
    return false;
  }
  const flight = (g, dt, turn, vy) => {
    g.yaw += turn * dt; g.y += vy * dt;
    g.x += Math.cos(g.yaw) * g.v * dt; g.z -= Math.sin(g.yaw) * g.v * dt;
  };
  // safe height over the ground and the trees ahead
  const clearAlt = (g, look) => {
    const cy = Math.cos(g.yaw), sy = -Math.sin(g.yaw); let a = 0;
    for (let s2 = 0; s2 <= look; s2 += 4) a = Math.max(a, H(g.x + cy * s2, g.z + sy * s2) + 3);
    for (const tr of world.trunks) { const rx = tr[0] - g.x, rz = tr[1] - g.z, al = rx * cy + rz * sy; if (al > -4 && al < look && Math.abs(rx * sy - rz * cy) < 6) a = Math.max(a, H(tr[0], tr[1]) + (tr[4] || 1.5) + 3); }
    return a;
  };
  function airPose(g, turn, vy) {
    const p = flyPose('gull', GP, g.ft);
    p.roll = Math.max(-28, Math.min(28, -turn / D2R * 0.6)); p.pitch -= vy * 4;
    return p;
  }
  function stepAir(g, dt, env) {
    g.ft += dt; g.airT += dt; g.modeT -= dt;
    let turn;
    if (g.mode === 'circle') turn = g.cw * 0.42;
    else {
      const dy = wrap(Math.atan2(-(g.wp.z - g.z), g.wp.x - g.x) - g.yaw);
      turn = Math.max(-0.5, Math.min(0.5, dy * 1.2));
      if (Math.hypot(g.wp.x - g.x, g.wp.z - g.z) < 15) newWaypoint(g);
    }
    // never far off the river
    if (Math.abs(g.x) > 170 || Math.abs(g.z - world.mz(g.x)) > 90) { g.mode = 'soar'; g.wp.set(0, 0, world.zc0); }
    if (g.modeT < 0) {
      const r = R(); g.mode = r < 0.25 ? 'circle' : r < 0.7 ? 'soar' : 'patrol'; g.modeT = g.mode === 'circle' ? 15 + R() * 20 : 20 + R() * 40; g.cw = R() < 0.5 ? -1 : 1;
      newWaypoint(g);
    }
    const vT = g.mode === 'patrol' ? 7 : 8.5; g.v += Math.max(-1.5 * dt, Math.min(1.5 * dt, vT - g.v));
    const want = Math.max(g.mode === 'circle' ? Math.max(g.wpY, 9) : g.wpY, clearAlt(g, 30));
    const vy = Math.max(-1.2, Math.min(1.2, (want - g.y) * 0.5));
    flight(g, dt, turn, vy);
    show(g.b, airPose(g, turn, vy), g.x, g.y, g.z, g.yaw);
    // time to come down: the shore (or the water), and at night the roost
    const rainy = (env.rain || 0) > 0.5;
    if (g.night || g.airT > g.airDur || (rainy && g.airT > 10)) {
      if (planLanding(g, g.night || rainy || R() < 0.62 ? 'ground' : 'water', env)) return;
      g.airT = g.airDur - 10;
    }
  }
  function stepApproach(g, dt, env) {
    const P = g.plan; g.ft += dt; g.t += dt;
    if (g.st === 'approach') {
      const dx = P.G.x - g.x, dz = P.G.z - g.z, dist = Math.hypot(dx, dz);
      const dy = wrap(Math.atan2(-dz, dx) - g.yaw), turn = Math.max(-0.6, Math.min(0.6, dy * 1.2));
      g.v += Math.max(-1.5 * dt, Math.min(1.5 * dt, 6 - g.v));
      const want = Math.max(P.S.y + 4, Math.min(g.y, clearAlt(g, Math.min(30, dist + 4))));
      const vy = Math.max(-1.2, Math.min(1.2, (want - g.y) * 0.5));
      flight(g, dt, turn, vy);
      show(g.b, airPose(g, turn, vy), g.x, g.y, g.z, g.yaw);
      // at the gate (or past it, close to the line): the final glide straight to the start of the landing
      const al = (g.x - P.G.x) * P.dx + (g.z - P.G.z) * P.dz, lat = Math.abs((g.x - P.G.x) * P.dz - (g.z - P.G.z) * P.dx);
      if (dist < 6 || (al > 0 && al < 20 && lat < 5)) {
        // (11.12) only on a shallow glide (≤ ~11°): too high this close — the gate moves back and the gull comes round
        const Lf = Math.hypot(P.S.x - g.x, P.S.z - g.z);
        if (g.y - P.S.y > 0.14 * Lf) { const back = Math.max(26, (g.y - P.S.y) / 0.12 + 6); P.G.set(P.S.x - P.dx * back, 0, P.S.z - P.dz * back); g.t = Math.min(g.t, 30); return; }
        g.st = 'final'; g.f = { x0: g.x, z0: g.z, y0: g.y, yaw0: g.yaw, L: Math.hypot(P.S.x - g.x, P.S.z - g.z), s: 0, v0: g.v };
      } else if (g.t > 45 || (env.cam && Math.hypot(env.cam.x - P.P.x, env.cam.z - P.P.z) < 10)) { g.plan = null; g.st = 'air'; g.airT = g.airDur - 15; newWaypoint(g); }
      return;
    }
    // final: speed falls to the landing's 1.5 m/s, height down to the flare, heading onto the line
    const F = g.f, rem = Math.max(0, F.L - F.s);
    g.v = lerp(1.47, F.v0, Math.min(1, rem / Math.max(1, F.L)));
    F.s += g.v * dt; const u = Math.min(1, F.s / F.L);
    const x = lerp(F.x0, P.S.x, u), z = lerp(F.z0, P.S.z, u), y = lerp(F.y0, P.S.y, sm(0, 1, u));
    const lineYaw = Math.atan2(-(P.S.z - F.z0), P.S.x - F.x0), yaw = F.yaw0 + wrap(lineYaw - F.yaw0) * sm(0, 0.3, u);
    const vy = (y - g.y) / Math.max(dt, 1e-3);
    g.x = x; g.z = z; g.y = y; g.yaw = yaw;
    const p = flyPose('gull', GP, g.ft); p.pitch -= Math.max(-6, Math.min(6, vy * 4));
    show(g.b, p, x, y, z, yaw);
    if (u >= 1) { g.st = 'land'; g.t = 0; g.yaw = P.yaw; }
  }
  function stepLand(g, dt, env) {
    const P = g.plan; g.t += dt;
    const water = P.kind === 'water';
    const r = ACTIONS[water ? 'landWater' : 'landGround'].f('gull', GP, g.t, P.o);
    g.x = r.pos[0]; g.y = r.pos[1]; g.z = r.pos[2]; g.yaw = r.yaw;
    show(g.b, r.p, g.x, g.y, g.z, g.yaw);
    const fx = env.fx, cy = Math.cos(g.yaw), sy = -Math.sin(g.yaw);
    if (water && !g.touch && g.t > 2.3) {
      g.touch = 1; env.ripple(g.x, g.z, 0.6); if (env.splash) env.splash(new V(g.x, 0, g.z), 0.6);
      if (fx) { fx.splash(g.x, g.z, 1.7, cy * 0.7, sy * 0.7); fx.ring(g.x, g.z, 0.12, 1.0, 2.3, 0.55); fx.ring(g.x, g.z, 0.1, 0.38, 1.2, 0.5, 1); }
    }
    if (water && fx) {
      g.sp = (g.sp || 0) - dt;
      if (g.t > 2.3 && g.t < 3.5 && g.sp < 0) { g.sp = 0.11; fx.splash(g.x + cy * 0.18, g.z + sy * 0.18, 0.45, cy * 0.5, sy * 0.5); fx.ring(g.x, g.z, 0.07, 0.45, 1.4, 0.35); }
      else if (g.t > 1.7 && g.t < 2.3 && g.sp < 0) { g.sp = 0.15; for (const sd of [-1, 1]) fx.spray(g.x + sy * sd * 0.5, 0, g.z - cy * sd * 0.5, 2, 0.8, 0.3); }
    }
    if (g.t >= (water ? 4.6 : 4.2)) {
      g.touch = 0; g.site = P.site; g.plan = null; g.prev = cap(g.b); g.bl = 0; g.t = 0;
      g.perch = P.perch || null; if (g.perch) { g.x = g.perch.x; g.z = g.perch.z; }   // feet on the perch itself
      g.st = water ? 'water' : 'ground'; g.y = water ? 0 : g.perch ? g.perch.y : H(g.x, g.z);
      g.stay = g.night ? 1e9 : water ? 20 + R() * 50 : g.perch ? 60 + R() * 120 : 40 + R() * 110;
      pickAct(g, env); g.actT = 0;
    }
  }
  // what to do on the ground: stand, look about, a few steps, preen, sit; on one leg only now and then;
  // at night (and mostly in the rain) sitting, the bill under the wing
  // one leg of a walk: 1-4 m, roughly onward (within ±60° of the last), on open sand, clear of logs, stones and
  // bushes (0.3 m), 1.5 m from other gulls and ducks
  const legOk = (x0, z0, x, z) => { const d = Math.hypot(x - x0, z - z0), n = Math.max(1, Math.ceil(d / 0.2)); for (let j = 1; j <= n; j++) { const px = lerp(x0, x, j / n), pz = lerp(z0, z, j / n); if (!openLand(px, pz, 0.3)) return false; if ([world.trunks, world.rockList, world.bushList].some((L) => L.some((o) => Math.hypot(o[0] - px, o[1] - pz) < o[2] + 0.3))) return false; } return true; };
  function nextLeg(g, env, prevYaw) {
    for (let t = 0; t < 16; t++) {
      const a = prevYaw === null ? R() * 6.283 : prevYaw + (R() - 0.5) * 2.1, r2 = 1 + R() * 3, x = g.x + Math.cos(a) * r2, z = g.z - Math.sin(a) * r2;
      if (!legOk(g.x, g.z, x, z) || taken(g, new V(x, 0, z), 1.5) || (env.ducks || []).some((k) => Math.hypot(k.p.x - x, k.p.z - z) < 1.5)) continue;
      return { x0: g.x, z0: g.z, x, z, s: 0, yaw: a, peck: R() < 0.45 ? 0.3 + R() * 0.5 : -1 };
    }
    return null;
  }
  function pickAct(g, env) {
    const rainy = (env.rain || 0) > 0.5;
    if (g.night) { g.act = R() < 0.88 ? 'sleep' : 'restLeg'; g.actDur = g.act === 'sleep' ? 150 + R() * 300 : 20 + R() * 40; return; }
    const r = R();
    if (rainy) { g.act = r < 0.6 ? 'sit' : r < 0.8 ? 'idle' : 'preen'; g.actDur = 15 + R() * 25; return; }
    // on the snag: stand, look about, preen, now and then turn round on the spot; no walking
    if (g.perch) { g.act = r < 0.55 ? 'idle' : r < 0.85 ? 'preen' : 'turn'; g.actDur = g.act === 'turn' ? 3 : 8 + R() * 14; if (g.act === 'turn') { g.turnTo = g.yaw + Math.PI * (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.5); g.act = 'idle'; g.actDur = 4; } return; }
    // (11.12) about a third of the day on the move: a forage walk of 2-5 legs of 1-4 m along the beach, pecking at the
    // sand now and then; a wing stretch once in a while
    g.act = r < 0.4 ? 'walk' : r < 0.62 ? 'idle' : r < 0.78 ? 'preen' : r < 0.9 ? 'sit' : r < 0.96 ? 'oneleg' : 'fold';
    g.actDur = g.act === 'walk' ? 60 : g.act === 'oneleg' ? 8 + R() * 10 : g.act === 'fold' ? 2.6 : 8 + R() * 14;
    if (g.act === 'walk') { g.legs = 2 + Math.floor(R() * 4); g.wk = nextLeg(g, env, null); if (!g.wk) { g.act = 'idle'; g.actDur = 6 + R() * 6; } }
  }
  function stepGround(g, dt, env) {
    g.t += dt; g.actT += dt;
    const cam = env.cam, scared = cam && Math.hypot(cam.x - g.x, cam.z - g.z) < 9;
    if (scared || (!g.night && g.t > g.stay)) { startTakeoff(g, env); return; }
    if (g.act === 'walk' && g.wk && g.wk.s >= 1) {
      g.legs = (g.legs || 1) - 1; const nl = g.legs > 0 ? nextLeg(g, env, g.wk.yaw) : null;
      if (nl) g.wk = nl; else { g.prev = cap(g.b); g.bl = 0; g.act = 'idle'; g.actDur = 3 + R() * 6; g.actT = 0; }
    }
    if (g.actT > g.actDur) { g.prev = cap(g.b); g.bl = 0; g.actT = 0; pickAct(g, env); }
    let pose;
    if (g.turnTo !== undefined) { const dY = wrap(g.turnTo - g.yaw); g.yaw += Math.max(-1.2 * dt, Math.min(1.2 * dt, dY)); if (Math.abs(dY) < 0.02) g.turnTo = undefined; }
    if (g.act === 'walk') {
      const W = g.wk, D = Math.max(0.1, Math.hypot(W.x - W.x0, W.z - W.z0));
      const yT = Math.atan2(-(W.z - W.z0), W.x - W.x0), dY = wrap(yT - g.yaw);
      g.yaw += Math.max(-1.2 * dt, Math.min(1.2 * dt, dY));
      W.pk = W.pk || 0;
      if (Math.abs(dY) > 0.5) {
        // a turn on the spot first (stepping), no sideways sliding
        const p = ACTIONS.idle.f('gull', GP, g.actT + g.ph, ORIGIN).p, a = Math.sin(g.actT * 1.6 * 6.28) * 3; p.feet = [[p.feet[0][0] + a, Math.max(0, a)], [p.feet[1][0] - a, Math.max(0, -a)]]; pose = p;
      } else if (W.peck >= 0 && W.s >= W.peck && W.pk < 0.9) {
        // a peck at the sand: stops, the head goes down and comes up
        W.pk += dt; const u = Math.sin(Math.min(1, W.pk / 0.9) * Math.PI);
        const p = ACTIONS.idle.f('gull', GP, g.ph, ORIGIN).p; p.pitch = (p.pitch || 0) - 28 * u; p.neck = p.neck.map((v, j) => v + [-14, -22, -28][j] * u); p.head = (p.head || 0) - 45 * u; pose = p;
      } else {
        const wp = walkPose('gull', GP, g.actT);
        W.s = Math.min(1, W.s + wp.v * dt / D);
        g.x = lerp(W.x0, W.x, W.s); g.z = lerp(W.z0, W.z, W.s);
        pose = wp.p;
      }
    } else {
      const id = g.act === 'sleep' ? 'sit' : g.act === 'restLeg' ? 'oneleg' : g.act;
      pose = ACTIONS[id].f('gull', GP, g.actT + g.ph, ORIGIN).p;
      if (g.night) {
        const u = sm(1, 4, g.actT) * (g.act === 'sleep' ? 1 : 0.7);
        pose.preen = Math.max(pose.preen || 0, u * 0.85); pose.preenSide = g.tuckSide; pose.nib = 0; pose.neckScale = lerp(pose.neckScale || 1, 0.8, u); pose.neckYaw = (pose.neckYaw || 0) * (1 - u);
      }
    }
    pose.onGround = 1;
    if (g.prev && g.bl < 1) { g.bl = Math.min(1, g.bl + dt / 0.8); pose = blend(g.prev, normalize(g.b.sp, pose), sm(0, 1, g.bl)); }
    g.y = g.perch ? g.perch.y : H(g.x, g.z);
    show(g.b, pose, g.x, g.y, g.z, g.yaw);
  }
  function stepWater(g, dt, env) {
    g.t += dt; g.actT += dt;
    const cam = env.cam;
    if ((cam && Math.hypot(cam.x - g.x, cam.z - g.z) < 9) || g.t > g.stay || g.night || (env.storm || 0) > 0.5) { startTakeoff(g, env); return; }
    // rocking on the water, drifting slowly, a lazy stroke now and then, a short preen
    if (g.actT > g.actDur) { g.actT = 0; g.actDur = 5 + R() * 10; g.act = R() < 0.25 ? 'preen' : 'float'; g.turnT = (R() - 0.5) * 1.2; }
    g.yaw += (g.turnT || 0) * 0.15 * dt;
    // a swimming snake close by: the gull turns away and paddles off
    let v = 0.06;
    if (env.snakes) for (const pts of env.snakes) for (const q of pts) {
      const ex = g.x - q.x, ez = g.z - q.z, ed = Math.hypot(ex, ez); if (ed > 1.4) continue;
      const away = Math.atan2(-ez, ex); let dy = away - g.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      g.yaw += Math.sign(dy) * Math.min(Math.abs(dy), 1.2 * dt); v = Math.max(v, 0.06 + (1.4 - ed) * 0.35);
    }
    const nx = g.x + Math.cos(g.yaw) * v * dt, nz = g.z - Math.sin(g.yaw) * v * dt;
    if (H(nx, nz) < -0.4) { g.x = nx; g.z = nz; } else g.yaw += 1.5 * dt;
    const p = basePose('gull', 'swim'); paddleFeet(p, g.t * 0.4, 0.3);
    p.pos = [p.pos[0], p.pos[1] + GP.waterLine + 0.6 * Math.sin(g.t * 1.6 + g.ph)];
    g.prn = lerp(g.prn || 0, g.act === 'preen' ? 1 : 0, Math.min(1, dt * 3));
    if (g.prn > 0.01) { p.preen = g.prn; p.preenSide = g.tuckSide; p.nib = g.t; }
    let pose = p;
    if (g.prev && g.bl < 1) { g.bl = Math.min(1, g.bl + dt / 0.8); pose = blend(g.prev, normalize(g.b.sp, pose), sm(0, 1, g.bl)); }
    g.y = 0; show(g.b, pose, g.x, 0, g.z, g.yaw);
    g.rip = (g.rip || 0) - dt; if (g.rip < 0) { g.rip = 2.5 + R() * 3; env.ripple(g.x, g.z, 0.12); }
  }
  function startTakeoff(g, env) {
    const water = g.st === 'water';
    const yaw = takeoffYaw(g.x, g.z, env.cam);
    g.tk = { water, o: { x: g.x, y: water ? 0 : g.perch ? g.perch.y : H(g.x, g.z), z: g.z, yaw }, yaw0: g.yaw }; g.perch = null;
    // on the water it first turns calmly to the heading (paddling round), then lifts the wings and runs
    g.tk.prep = water ? 0.6 + Math.abs(wrap(yaw - g.yaw)) / Math.PI * 0.9 : 0;
    g.prev = cap(g.b); g.st = 'takeoff'; g.t = 0; g.splT = 0; g.lastSpl = 0;
  }
  function stepTakeoff(g, dt, env) {
    g.t += dt;
    const K = g.tk, fx = env.fx;
    if (g.t < K.prep) {
      const u = sm(0, K.prep, g.t), yaw = K.yaw0 + wrap(K.o.yaw - K.yaw0) * u;
      const p = basePose('gull', 'swim'); paddleFeet(p, g.t * 1.2, 0.8); p.pos = [p.pos[0], p.pos[1] + GP.waterLine];
      const pose = g.prev ? blend(g.prev, normalize(g.b.sp, p), sm(0, 0.4, g.t)) : p;
      show(g.b, pose, K.o.x, 0, K.o.z, yaw); g.yaw = yaw;
      if (g.t > K.prep - dt) g.prev = cap(g.b);
      return;
    }
    const tt = g.t - K.prep, P = K.water ? GPW : GP, A = ACTIONS[K.water ? 'takeoffWater' : 'takeoffGround'];
    const r = A.f('gull', P, tt, K.o);
    let pose = r.p; if (g.prev && tt < 0.35) pose = blend(g.prev, normalize(g.b.sp, pose), sm(0, 0.35, tt));
    show(g.b, pose, r.pos[0], r.pos[1], r.pos[2], r.yaw);
    if (K.water) {
      // every foot slap on the run: spray thrown back, a small ring; the first push and the wing tips touching the water
      const cy = Math.cos(r.yaw), sy = -Math.sin(r.yaw), sp = r.splash || 0;
      if (sp > 0.9 && g.lastSpl <= 0.9 && r.pos[1] < 0.35) {
        const fx0 = r.pos[0] - cy * 0.05, fz0 = r.pos[2] - sy * 0.05;
        if (fx) { fx.splash(fx0, fz0, 0.7, -cy * 0.45, -sy * 0.45); fx.ring(fx0, fz0, 0.03, 0.28, 1.1, 0.42); }
        g.splT -= 1; if (g.splT < 0) { g.splT = 2; env.ripple(fx0, fz0, 0.25); if (env.splash) env.splash(new V(fx0, 0, fz0), 0.3); }
      }
      g.lastSpl = sp;
      if (fx && tt < 0.1 && !K.push) { K.push = 1; fx.ring(K.o.x, K.o.z, 0.1, 0.8, 2.0, 0.5); fx.ring(K.o.x, K.o.z, 0.08, 0.3, 1.0, 0.45, 1); }
      if (fx && tt < P.gullRunT && R() < dt * 2.5) for (const sd of [-1, 1]) fx.spray(r.pos[0] + sy * sd * 0.6, 0, r.pos[2] - cy * sd * 0.6, 2, 0.7, 0.25);
    }
    if (tt >= (K.water ? RUN_W : 3.6)) {
      const r2 = A.f('gull', P, tt - 0.05, K.o);
      g.x = r.pos[0]; g.y = r.pos[1]; g.z = r.pos[2]; g.yaw = r.yaw; g.v = Math.max(4, Math.hypot(r.pos[0] - r2.pos[0], r.pos[2] - r2.pos[2]) / 0.05);
      g.st = 'air'; g.ft = 0; g.airT = 0; g.airDur = 40 + R() * 80; g.mode = 'soar'; g.modeT = 20 + R() * 30; newWaypoint(g); g.wpY = Math.max(g.wpY, 9);
    }
  }

  let night = false, prevEl = null;
  function update(dt, t, env) {
    LOD.frame++; LOD.view = env.view || null;
    if (LOD.view) { LOD.view.updateMatrixWorld(); LOD.m.multiplyMatrices(LOD.view.projectionMatrix, LOD.view.matrixWorldInverse); LOD.fr.setFromProjectionMatrix(LOD.m); }
    dt = Math.min(dt, 0.1);
    // night as for the ducks: from sunset to dawn twilight
    let wantNight;
    if (env.el === undefined) wantNight = env.night > 0.6;
    else { const el = env.el, rising = prevEl !== null && el > prevEl; prevEl = el; wantNight = night ? !(rising && el > -5) : (!rising && el < 3); }
    if (wantNight !== night) { night = wantNight; for (const g of gulls) g.nightT = night ? R() * 90 : R() * 300; }
    for (const g of gulls) {
      // the water over a swimming gull's feet (slots 6-8)
      const wOn = g.st === 'water' || (g.st === 'takeoff' && g.tk && g.tk.water && g.t < g.tk.prep + 1.2) || (g.st === 'land' && g.plan && g.plan.kind === 'water' && g.t > 2.6);
      U.uBirdW.value[6 + g.i].set(g.b.root.position.x, g.b.root.position.z, g.b.root.rotation.y, wOn ? 1.25 : 0);
      // each bird turns in (or wakes up) in its own time
      if (g.night !== night && (g.nightT -= dt) < 0) {
        g.night = night;
        if (night) {
          if (g.st === 'ground' && (g.site === 'bank' || g.site === 'tail')) { g.prev = cap(g.b); g.bl = 0; g.actT = 0; pickAct(g, env); g.stay = 1e9; }
          else if (g.st === 'ground' || g.st === 'water') startTakeoff(g, env);
          else if (g.st === 'approach' || g.st === 'final') { /* lands where it is going, then flies to the roost */ }
        } else if (g.st === 'ground') { g.prev = cap(g.b); g.bl = 0; g.actT = 0; g.act = 'preen'; g.actDur = 20 + R() * 30; g.t = 0; g.stay = 60 + R() * 200; }
      }
      // landed somewhere else for the night: up again and to the roost
      if (g.night && g.st === 'ground' && g.site !== 'bank' && g.site !== 'tail' && g.t > 3) startTakeoff(g, env);   // (a perch too: not for the night)
      if (g.st === 'air') stepAir(g, dt, env);
      else if (g.st === 'approach' || g.st === 'final') stepApproach(g, dt, env);
      else if (g.st === 'land') stepLand(g, dt, env);
      else if (g.st === 'ground') stepGround(g, dt, env);
      else if (g.st === 'water') stepWater(g, dt, env);
      else if (g.st === 'takeoff') stepTakeoff(g, dt, env);
    }
  }
  // places the ducks should keep clear of: gulls on the ground or the water, and where they are about to land
  function occupied() {
    const o = [];
    for (const g of gulls) { if (g.st === 'ground' || g.st === 'water') o.push({ x: g.x, z: g.z }); if (g.plan) o.push({ x: g.plan.P.x, z: g.plan.P.z }); }
    return o;
  }
  function dispose() { for (let i = 6; i < 9; i++) U.uBirdW.value[i].set(0, 0, 0, 0); for (const b of birds) { b.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); scene.remove(b.root); } }
  return { update, dispose, list: () => gulls, birds, occupied, sites, debug: { planLanding, startTakeoff } };
}
