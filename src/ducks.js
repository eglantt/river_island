import * as THREE from 'three';
import { rng } from './noise.js';
import { Acc } from './world.js';
import { patch, U } from './shaders.js';
import { createBird, cardify } from './birdlab/rig.js';
import { normalize, blend } from './birdlab/poses.js';
import { SPECIES } from './birdlab/spec.js';
import { ANIM_DEF, ACTIONS, basePose, flyPose, walkPose, duckTakeoff, waterLanding, duckWarp, LW, paddleFeet, integ } from './birdlab/actions.js';

// A small loose group of mallards. Boat-shaped body, separately animated head (gentle stroke bob,
// looking around, preening, dabbling), tail-up feeding, free group movement with stragglers.
export function createDucks(world, Q, scene) {
  const R = rng(9191), { H, N } = world, n = Q.ducks;
  const C = (h) => new THREE.Color(h), tmp = new THREE.Color();
  const V = THREE.Vector3;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // ---------- birds: the models and animations of the bird lab (birds-demo.html) ----------
  // the user's build of 11.12; speeds natural (GP.speed scales the takeoff run to ~4.5 m/s)
  const GP = Object.assign({}, ANIM_DEF, { speed: 2.4 });
  const D2R = Math.PI / 180;
  const MAT = (p) => patch(new THREE.MeshLambertMaterial({ vertexColors: !!p.vertexColors, color: p.color != null ? p.color : 0xffffff, side: p.side || THREE.FrontSide }), 'duck', 0);
  const CARD = () => cardify(patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'duck', 0));
  const birds = Array.from({ length: n }, (_, i) => {
    const b = createBird(i === 0 ? 'drake' : 'hen', { mat: MAT, card: CARD, shadow: false });
    b.root.traverse((o) => { if (o.isMesh) { o.renderOrder = 3; o.frustumCulled = false; } });
    b.showSkeleton(false); scene.add(b.root); b.lodK = i; return b;
  });
  const meshes = Object.fromEntries(birds.map((b, i) => ['b' + i, b.root]));
  const ORIGIN = { x: 0, y: 0, z: 0, yaw: 0 };
  // level of detail: the feathers are posed on the CPU, so a far or off-screen bird is re-posed only every few frames
  // (its position and heading still move every frame)
  const LOD = { frame: 0, view: null, fr: new THREE.Frustum(), m: new THREE.Matrix4(), sph: new THREE.Sphere(new V(), 0.7) };
  function show(b, pose, x, y, z, yaw) {
    b.root.position.set(x, y, z); b.root.rotation.y = yaw;
    let every = 1;
    if (LOD.view) {
      const d = LOD.view.position.distanceTo(b.root.position);
      LOD.sph.center.set(x, y + 0.2, z);
      const vis = LOD.fr.intersectsSphere(LOD.sph); b.root.visible = vis;
      every = !vis ? 10 : d < 14 ? 1 : d < 30 ? 2 : d < 60 ? 3 : 5;
    } else b.root.visible = true;
    if (b.posed && (LOD.frame + b.lodK) % every) return;
    b.posed = 1; b.setPose(normalize(b.sp, pose));
  }

  // ---------- behaviour ----------
  // The flock roams the whole reach (~150 m both ways): banks, backwaters at the reeds, open water, now and then
  // across the river. It lingers 1-4 min at a place, then moves on. The island is just one of the places.
  // Only the walking player scares it: alert at 12-15 m, swims off to 20-25 m at 8-10 m, then stays wary.
  // At night it gathers in a quiet backwater by the reeds and sleeps on the water.
  const wet = (x, z, d0 = -0.3, d1 = -1.4) => { const h = H(x, z); return h < d0 && h > d1; };
  const reedW = world.reedPts.filter((p) => world.islandE(p.x, p.z) > 1.6 && H(p.x, p.z) < 0.25);
  const reedAll = world.reedPts.filter((p) => H(p.x, p.z) < 0.25);
  // a water point next to a reed bed: step from the reeds toward the river middle until the water is 0.3-1.2 m deep
  const offReed = (p) => {
    const toMid = Math.sign(world.mz(p.x) - p.z) || 1;
    for (let k = 0; k < 14; k++) { const z = p.z + toMid * (1 + k * 0.8), x = p.x + (R() - 0.5) * 2; if (wet(x, z, -0.3, -1.2)) return new V(x, 0, z); }
    return null;
  };
  const sideOf = (p) => (p.z >= world.mz(p.x) ? 1 : -1);
  // the island is the flock's favourite place: shallows round its shore, the backwaters at its reeds, the calm
  // water by the tail bar; then the reeds and banks of the river, now and then open water
  const B = world.bar;
  const atBar = (s0, side, qq) => { const ax = B.ox + B.dx * s0 * B.len, az = B.oz + B.dz * s0 * B.len, off = side * qq * B.halfW(s0) + B.curl * s0 * s0; return new V(ax - B.dz * off, 0, az + B.dx * off); };
  // a resting place right at the sand of the bar (shallow water on its calm sides)
  const barRoost = (side) => {
    for (let t = 0; t < 200; t++) { const sd = side || (R() < 0.5 ? -1 : 1), c = atBar(0.3 + R() * 0.62, sd, 1.4 + R() * 1.2); if (wet(c.x, c.z, -0.2, -0.55)) { c.kind = 'bar'; c.side = sd; return c; } }
    return null;
  };
  const isleWater = () => {
    for (let t = 0; t < 60; t++) {
      if (R() < 0.25) { const c = atBar(0.2 + R() * 0.8, R() < 0.5 ? -1 : 1, 1.6 + R() * 1.4); if (wet(c.x, c.z, -0.2, -1.3)) return c; continue; }
      const an = R() * 6.283, dx = Math.cos(an), dz = Math.sin(an); let d = 4;
      while (d < 70 && H(dx * d, world.zc0 + dz * d) > -0.25) d += 0.5;
      d += 0.5 + R() * 5; const c = new V(dx * d, 0, world.zc0 + dz * d);
      if (wet(c.x, c.z, -0.25, -1.3)) return c;
    }
    return null;
  };
  // shallow water next to the nearest shore: somewhere to sleep without a long trip
  function shoreNear(p, maxR = 25) {
    for (let r = 3; r <= maxR; r += 2) for (let k = 0; k < 16; k++) {
      const a = k / 16 * 6.283 + r, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (!wet(x, z, -0.2, -0.7)) continue;
      let land = false; for (let j = 0; j < 8 && !land; j++) { const b = j * 0.785; if (H(x + Math.cos(b) * 2.5, z + Math.sin(b) * 2.5) > 0.05) land = true; }
      if (land) { const c = new V(x, 0, z); c.kind = 'shore'; return c; }
    }
    return null;
  }
  function pickSpot(from, o = {}) {
    const cam = o.cam, side0 = sideOf(from);
    for (let t = 0; t < 500; t++) {
      const r = R(); let c = null, kind;
      if (o.night) { // the tail bar when it is within reach (most nights), else a backwater at reeds nearby, else the shore
        if (r < 0.65 && t < 250) { c = barRoost(); kind = 'bar'; if (!c) continue; }
        else if (t < 400) { kind = 'reed'; const L = reedAll; if (!L.length) continue; c = offReed(L[Math.floor(R() * L.length)]); if (!c) continue; }
        else { kind = 'shore'; c = shoreNear(from, 60); if (!c) continue; }
      } else if (r < 0.37) { kind = 'isle'; c = isleWater(); if (!c) continue; }
      else if (r < 0.62) { kind = 'reed'; const rp = reedAll[Math.floor(R() * reedAll.length)]; if (!rp || Math.abs(rp.x) > 95) continue; c = offReed(rp); if (!c) continue; }
      else {
        kind = r < 0.9 ? 'bank' : 'open';
        const dir = Math.abs(from.x) > 45 && R() < 0.75 ? -Math.sign(from.x) : (R() < 0.5 ? -1 : 1), x = Math.max(-90, Math.min(90, from.x + dir * (20 + R() * 55)));
        const sd = R() < 0.3 ? -side0 : side0, hw = world.hwAt(x);
        const z = world.mz(x) + sd * (kind === 'bank' ? hw - 3 - R() * 7 : R() * hw * 0.75);
        if (!wet(x, z, -0.3, kind === 'bank' ? -1.4 : -9)) continue;
        c = new V(x, 0, z);
      }
      if (Math.abs(c.x) > 170) continue;
      const dFrom = c.distanceTo(from);
      if (dFrom < (o.near || o.night ? 6 : 18)) continue;
      if (dFrom > (o.night ? (c.kind === 'bar' ? 90 : 60) : 75)) continue;
      // never straight at the player
      if (cam && Math.hypot(c.x - cam.x, c.z - cam.z) < (o.night ? 9 : 6)) continue;
      if (o.away && (c.x - from.x) * o.away.x + (c.z - from.z) * o.away.z < 0) continue;
      c.kind = c.kind || kind; return c;
    }
    const sb = world.sandbar; const c = new V(sb[0] + 12, 0, sb[1]); c.kind = 'bank'; return c;
  }
  // straight-line water check (ducks never cut across land)
  const clear = (x, z, dx, dz, len) => { for (let s = 1; s <= len; s += 1) if (H(x + dx * s, z + dz * s) > -0.09) return false; return true; };
  // flee target: water 22-28 m from the player, roughly away from him, reachable in a straight line
  function fleeSpot(p, cam) {
    // water 10-12 m from the player, roughly away from him, reachable in a straight line, a few metres off any shore
    const ax = p.x - cam.x, az = p.z - cam.z, a0 = Math.atan2(az, ax), want = 10.5 + R() * 1.5;
    let best = null, bs = -1e9;
    for (let t = 0; t < 48; t++) {
      const a = a0 + (R() * 2 - 1) * 1.4, dx = Math.cos(a), dz = Math.sin(a);
      let len = 0; while (len < 16 && H(p.x + dx * (len + 0.5), p.z + dz * (len + 0.5)) < -0.09 && Math.hypot(p.x + dx * len - cam.x, p.z + dz * len - cam.z) < want) len += 0.5;
      const q = new V(p.x + dx * len, 0, p.z + dz * len), dc = Math.hypot(q.x - cam.x, q.z - cam.z);
      let open = 6; for (let j = 0; j < 8; j++) { const b2 = j * 0.785, ex = Math.cos(b2), ez = Math.sin(b2); let r = 0.5; while (r < 6 && H(q.x + ex * r, q.z + ez * r) < 0) r += 0.5; open = Math.min(open, r); }
      const sc = -Math.abs(dc - want) * 1.2 - Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))) * 1.0 + open * 0.7;
      if (sc > bs) { bs = sc; best = q; }
    }
    // cornered (a cove, the shallows by the bar): water further off, reached round the obstacle by the steering
    if (!best || Math.hypot(best.x - cam.x, best.z - cam.z) < want - 2.5) {
      let b2 = null, s2 = -1e9;
      for (let t = 0; t < 120; t++) {
        const a = R() * 6.283, r = 6 + R() * 16, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        if (!wet(x, z, -0.25, -9)) continue;
        const dc = Math.hypot(x - cam.x, z - cam.z); if (dc < 10) continue;
        const sc = -Math.abs(dc - 13) - r * 0.25 + ((x - p.x) * ax + (z - p.z) * az) / Math.max(1e-3, Math.hypot(ax, az) * r) * 2;
        if (sc > s2) { s2 = sc; b2 = new V(x, 0, z); }
      }
      if (b2) best = b2;
    }
    return best;
  }
  // coarse water map (2 m cells, columns along x, rows across the river relative to its axis) and a distance field
  // from the leader: a duck cut off by land walks down the field round the island, the bar or a spit
  const GC = 2, GX0 = -184, GNX = 185, GNR = 71, GR0 = 35;
  const gWater = new Uint8Array(GNX * GNR);
  for (let i = 0; i < GNX; i++) { const x = GX0 + i * GC, m = world.mz(x); for (let r = 0; r < GNR; r++) gWater[i * GNR + r] = H(x, m + (r - GR0) * GC) < -0.1 ? 1 : 0; }
  const cellOf = (x, z) => { const i = Math.round((x - GX0) / GC); if (i < 0 || i >= GNX) return -1; const r = Math.round((z - world.mz(GX0 + i * GC)) / GC) + GR0; return r < 0 || r >= GNR ? -1 : i * GNR + r; };
  const cellPos = (c) => { const i = Math.floor(c / GNR), r = c % GNR, x = GX0 + i * GC; return new V(x, 0, world.mz(x) + (r - GR0) * GC); };
  const gDist = new Float32Array(GNX * GNR), gQ = new Int32Array(GNX * GNR); let gSrc = null, gT = -1e9;
  function field(src, t) {
    if (gSrc && gSrc.distanceTo(src) < 3 && t - gT < 4) return;
    gSrc = src.clone(); gT = t; gDist.fill(1e9);
    let c0 = cellOf(src.x, src.z); if (c0 < 0) return;
    if (!gWater[c0]) { // the source sits in the shallows: start from the nearest water cell
      let best = -1, bd = 1e9; const i0 = Math.floor(c0 / GNR), r0 = c0 % GNR;
      for (let di = -3; di <= 3; di++) for (let dr = -3; dr <= 3; dr++) { const i = i0 + di, r = r0 + dr; if (i < 0 || i >= GNX || r < 0 || r >= GNR) continue; const c = i * GNR + r; if (gWater[c] && di * di + dr * dr < bd) { bd = di * di + dr * dr; best = c; } }
      if (best < 0) return; c0 = best;
    }
    let h = 0, tl = 0; gQ[tl++] = c0; gDist[c0] = 0;
    while (h < tl) {
      const c = gQ[h++], i = Math.floor(c / GNR), r = c % GNR, x = GX0 + i * GC, z = world.mz(x) + (r - GR0) * GC;
      for (let di = -1; di <= 1; di++) {
        const ii = i + di; if (ii < 0 || ii >= GNX) continue;
        const rr0 = Math.round((z - world.mz(GX0 + ii * GC)) / GC) + GR0;
        for (let dr = -1; dr <= 1; dr++) {
          if (!di && !dr) continue; const rr = rr0 + dr; if (rr < 0 || rr >= GNR) continue;
          const n2 = ii * GNR + rr; if (!gWater[n2]) continue;
          const nd = gDist[c] + (di && dr ? 1.414 : 1); if (nd < gDist[n2]) { gDist[n2] = nd; gQ[tl++] = n2; }
        }
      }
    }
  }
  // a few cells down the field from p: the way round the obstacle
  function wayOut(p) {
    let c = cellOf(p.x, p.z); if (c < 0) return null;
    if (!gWater[c] || gDist[c] >= 1e9) { // standing in the shallows: the best water cell around
      let best = -1, bd = 1e9; const i0 = Math.floor(c / GNR), r0 = c % GNR;
      for (let di = -2; di <= 2; di++) for (let dr = -2; dr <= 2; dr++) { const i = i0 + di, r = r0 + dr; if (i < 0 || i >= GNX || r < 0 || r >= GNR) continue; const q2 = i * GNR + r; if (gWater[q2] && gDist[q2] < bd) { bd = gDist[q2]; best = q2; } }
      if (best < 0) return null; return cellPos(best);
    }
    for (let step = 0; step < 3; step++) {
      const i = Math.floor(c / GNR), r = c % GNR, x = GX0 + i * GC, z = world.mz(x) + (r - GR0) * GC; let best = c;
      for (let di = -1; di <= 1; di++) { const ii = i + di; if (ii < 0 || ii >= GNX) continue; const rr0 = Math.round((z - world.mz(GX0 + ii * GC)) / GC) + GR0;
        for (let dr = -1; dr <= 1; dr++) { const rr = rr0 + dr; if (rr < 0 || rr >= GNR) continue; const n2 = ii * GNR + rr; if (gWater[n2] && gDist[n2] < gDist[best]) best = n2; } }
      if (best === c) break; c = best;
    }
    return cellPos(c);
  }
  const start = pickSpot(new V((R() * 2 - 1) * 120, 0, 0), { near: true });
  const leader = {
    p: start.clone(), tgt: start.clone(), home: start.clone(), dir: new V(1, 0, 0), v: new V(), ph: R() * 10,
    st: 'linger', stT: 30 + R() * 120, sub: 0, pause: 0, nextPause: 20 + R() * 30, prog: 0, progP: start.clone(),
    wary: 0, alert: 0, quackT: 60 + R() * 120, turnS: 1, visits: [], trail: [],
  };
  const ducks = Array.from({ length: n }, (_, i) => {
    const a = R() * 6.28;
    return {
      p: leader.p.clone().add(new V(Math.cos(a) * (0.5 + i * 0.4), 0, Math.sin(a) * (0.5 + i * 0.4))), v: new V(), yaw: R() * 6.28,
      off: new V((R() - 0.5) * 2, 0, (R() - 0.5) * 2), offT: new V(), offTime: 0, ph: R() * 100, stroke: R() * 6, sp: 1,
      act: 'swim', actT: 3 + R() * 10, actDur: 0, hYaw: 0, hYawT: 0, hPitch: 0, look: 2 + R() * 4,
      pitch: 0, s: 1, upAmt: 0, stray: 0, roll: 0, viaT: 0, via: null, tuck: 0, tuckDelay: R() * 40, tuckSide: R() < 0.5 ? -1 : 1,
    };
  });
  let night = false, prevEl = null;
  const mb = new THREE.Matrix4(), mh = new THREE.Matrix4(), mloc = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new V(), tv = new V(), fw = new V();
  const approach = (a, b, r) => a + (b - a) * Math.min(1, r);
  const lerpN = (a, b, t2) => a + (b - a) * t2;
  const DIRS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.45, -1.45, 1.9, -1.9, 2.4, -2.4, 3.0];
  const go = (tgt, st) => { leader.tgtKind = tgt.kind; leader.tgtSide = tgt.side; leader.tgt.copy(tgt); leader.home.copy(tgt); leader.st = st; leader.prog = 0; leader.progP.copy(leader.p); };

  // ---------- flights ----------
  // Far moves by day and a real scare go by air. Every duck first paddles a little apart (a free circle of ~1.3 m,
  // so wings never touch), turns to the target and takes off on its own, 0.5-2 s after the one before; the
  // landing spots are spread 1.6 m apart and the birds come in one after another.
  const TN = () => 0.5 + 0.75 * GP.duckT;                // touch-down time of the landing
  const anyAshore = () => ducks.some((k) => k.sh);
  function startFlight(tgt) {
    const L = leader;
    L.st = 'fly'; L.flyTgt = tgt.clone(); L.flyTgt.kind = tgt.kind; L.flyT = 0;
    const c = new V(); for (const k of ducks) c.add(k.p); c.multiplyScalar(1 / n);
    const spots = [];
    // landing spots in a row across the way in (lanes side by side, never crossing), 1.8 m apart
    let ax = tgt.x - c.x, az = tgt.z - c.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
    const SLOTS = [0, 1, -1, 2, -2, 3, -3, 4, -4];
    let delay = 0.4 + R() * 0.6;
    ducks.forEach((k, i) => {
      let spot = null;
      for (const sl of SLOTS) {
        const x = tgt.x - az * sl * 1.8 + ax * (R() - 0.5) * 0.6, z = tgt.z + ax * sl * 1.8 + az * (R() - 0.5) * 0.6;
        if (wet(x, z, -0.25, -9) && spots.every((q2) => Math.hypot(q2.x - x, q2.z - z) > 1.6)) { spot = new V(x, 0, z); break; }
      }
      for (let tr = 0; tr < 60 && !spot; tr++) {
        const a = R() * 6.283, r = 1.6 + R() * 3;
        const x = tgt.x + Math.cos(a) * r, z = tgt.z + Math.sin(a) * r;
        if (wet(x, z, -0.25, -9) && spots.every((q2) => Math.hypot(q2.x - x, q2.z - z) > 1.6)) spot = new V(x, 0, z);
      }
      spot = spot || tgt.clone(); spots.push(spot);
      let dx = k.p.x - c.x, dz = k.p.z - c.z; const dl = Math.hypot(dx, dz);
      if (dl < 0.1) { const a = R() * 6.283; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= dl; dz /= dl; }
      const sp = new V(k.p.x + dx * 1.1, 0, k.p.z + dz * 1.1);
      if (!wet(sp.x, sp.z, -0.12, -9)) sp.copy(k.p);
      k.fly = { ph: 'spread', t: 0, delay, spot, spreadP: sp, rip: 0 };
      k.act = 'swim'; k.tuck = 0; k.upAmt = 0;
    });
    const order = ducks.map((k, i) => i).sort((a, b) => (ducks[b].p.x * ax + ducks[b].p.z * az) - (ducks[a].p.x * ax + ducks[a].p.z * az));
    for (const i of order) { ducks[i].fly.delay = delay; delay += 0.5 + R() * 1.5; }
  }
  // landing run from the current speed down to the slide speed in TN() s
  const landDist = (v0) => integ((s2) => lerpN(v0, LW.vT, sm(0, TN(), s2)), TN());
  function flyStep(k, i, dt, t, env) {
    const F = k.fly, b = birds[i], kind = b.kind;
    F.t += dt;
    if (F.ph === 'takeoff') {
      const r = duckTakeoff(kind, GP, F.t, F.o, true);
      if (!F.rip && F.t > 0.4 * GP.duckT / 4) { F.rip = 1; env.ripple(F.o.x, F.o.z, 0.5); if (env.splash) env.splash(new V(F.o.x, 0, F.o.z), 0.6); }
      show(b, r.p, r.pos[0], r.pos[1], r.pos[2], F.o.yaw);
      k.p.set(r.pos[0], 0, r.pos[2]);
      if (F.t >= GP.duckT) {
        // speed at the end of the run: the last step of the takeoff path
        const r2 = duckTakeoff(kind, GP, F.t - 0.05, F.o, true);
        F.ph = 'cruise'; F.t = 0; F.x = r.pos[0]; F.y = r.pos[1]; F.z = r.pos[2]; F.yaw = F.o.yaw;
        F.v = Math.hypot(r.pos[0] - r2.pos[0], r.pos[2] - r2.pos[2]) / 0.05; F.ft = 0;
      }
      return;
    }
    if (F.ph === 'cruise') {
      F.ft += dt;
      const dx = F.spot.x - F.x, dz = F.spot.z - F.z, dist = Math.hypot(dx, dz);
      let dy = Math.atan2(-dz, dx) - F.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const turn = Math.max(-0.7 * dt, Math.min(0.7 * dt, dy)); F.yaw += turn;
      F.v = Math.min(9, F.v + 1.6 * dt);
      let want = Math.max(2.2, Math.min(10, 2.2 + (dist - 20) * 0.2));
      // never low over land: clear the ground and the trees on the way ahead (up to the spot), not the ones off to the side
      const cy = Math.cos(F.yaw), sy = -Math.sin(F.yaw), look = Math.min(30, dist + 4);
      for (let a2 = 0; a2 <= look; a2 += 3) want = Math.max(want, H(F.x + cy * a2, F.z + sy * a2) + 2.2);
      for (const tr of world.trunks) {
        const rx = tr[0] - F.x, rz = tr[1] - F.z, al = rx * cy + rz * sy;
        if (al > -4 && al < look && Math.abs(rx * sy - rz * cy) < 5) want = Math.max(want, H(tr[0], tr[1]) + (tr[4] || 1.2) + 2.5);
      }
      if (dist > 25) want += (i % 3) * 0.6;
      // keep clear of the others in the air: slow down behind one, drift sideways from one alongside
      let push = 0;
      for (let j = 0; j < n; j++) {
        const o = ducks[j].fly; if (j === i || !o || o.x === undefined || (o.ph !== 'cruise' && o.ph !== 'land')) continue;
        const ox = (o.ph === 'land' ? birds[j].root.position.x : o.x) - F.x, oz = (o.ph === 'land' ? birds[j].root.position.z : o.z) - F.z, od = Math.hypot(ox, oz);
        if (od > 4) continue;
        const ahead = ox * cy + oz * sy, lat = ox * sy - oz * cy;
        if (ahead > 0) F.v = Math.max(5, F.v - (4 - od) * 1.2 * dt);
        push += (lat > 0 ? -1 : 1) * (4 - od) * 0.12;
      }
      F.yaw += Math.max(-0.3, Math.min(0.3, push)) * dt;
      const vy = Math.max(-1.5, Math.min(1.5, (want - F.y) * 0.8));
      F.y += vy * dt;
      F.x += Math.cos(F.yaw) * F.v * dt; F.z -= Math.sin(F.yaw) * F.v * dt;
      const p = flyPose(kind, GP, F.ft);
      p.roll = Math.max(-25, Math.min(25, -turn / dt / D2R * 0.6)); p.pitch -= vy * 4;
      show(b, p, F.x, F.y, F.z, F.yaw);
      k.p.set(F.x, 0, F.z);
      // the landing run starts when the touch-down spot is just its length ahead and the bird flies towards it
      if (dist <= landDist(F.v) && Math.abs(dy) < 0.35 && F.y < 4.2) {
        F.ph = 'land'; F.t = 0; F.x0 = F.x; F.z0 = F.z; F.y0 = F.y; F.v0 = F.v;
        F.yaw = Math.atan2(-dz, dx); F.D = dist; F.S = landDist(F.v);
      }
      return;
    }
    if (F.ph === 'land') {
      const tN = TN(), tt = F.t;
      const r = waterLanding(kind, GP, duckWarp(GP, tt, LW.tTouch, 1.3), ORIGIN, tt);
      let s2, y;
      if (tt < tN) { s2 = F.D * integ((q2) => lerpN(F.v0, LW.vT, sm(0, tN, q2)), tt) / F.S; y = F.y0 * (1 - sm(0, tN, tt)); }
      else { const u = Math.min(1, (tt - tN) / LW.slide); s2 = F.D + LW.vT * LW.slide * (1 - Math.pow(1 - u, 3)) / 3; y = 0; if (!F.touch) { F.touch = 1; env.ripple(F.spot.x, F.spot.z, 0.6); if (env.splash) env.splash(F.spot, 0.7); } }
      const x = F.x0 + Math.cos(F.yaw) * s2, z = F.z0 - Math.sin(F.yaw) * s2;
      show(b, r.p, x, y, z, F.yaw);
      k.p.set(x, 0, z);
      if (tt >= tN + 2.4) { k.fly = null; k.v.set(0, 0, 0); k.yaw = F.yaw; k.act = 'swim'; k.actT = 4 + R() * 6; k.landP = new V(x + Math.cos(F.yaw) * 0.6, 0, z - Math.sin(F.yaw) * 0.6); }
    }
  }
  // ---------- going ashore ----------
  // By day, while the flock lingers near a gentle open shore (no reeds, trees, bushes, stones, not by the camp),
  // a few ducks walk out of the water, stand, preen, sit or stand on one leg, and come back after a while.
  const near = (list, x, z, pad) => list.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + pad);
  function shoreSpot(home, cam, r0 = 2) {
    const reedsNear = reedAll.filter((p) => Math.abs(p.x - home.x) < 14 && Math.abs(p.z - home.z) < 14);
    const ca = U.uCampA.value;
    for (let tr = 0, nt = r0 ? 500 : 12; tr < nt; tr++) {
      const a = R() * 6.283, r = r0 + R() * (r0 ? 14 : 1.5), x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r, h = H(x, z);
      if (h < 0.03 || h > 0.4) continue;
      if (Math.abs(H(x + 0.6, z) - H(x - 0.6, z)) > 0.16 || Math.abs(H(x, z + 0.6) - H(x, z - 0.6)) > 0.16) continue;
      // the way in from the water: first towards the home water, then any side; water within 3 m, no bumps on the way
      const h0 = Math.atan2(home.z - z, home.x - x);
      let entry = null, ex = 0, ez = 0;
      for (let j = 0; j < 12 && !entry; j++) {
        const aj = h0 + (j & 1 ? 1 : -1) * Math.ceil(j / 2) * 0.52; ex = Math.cos(aj); ez = Math.sin(aj);
        let prev = h;
        for (let d = 0.2; d < 3.1; d += 0.2) { const hh = H(x + ex * d, z + ez * d); if (hh > prev + 0.03) break; prev = hh; if (hh < -0.14) { entry = new V(x + ex * d, 0, z + ez * d); break; } }
      }
      if (!entry) continue;
      if (reedsNear.some((p) => Math.hypot(p.x - x, p.z - z) < 1.4)) continue;
      if (near(world.trunks, x, z, 1.2) || near(world.rockList, x, z, 0.6) || near(world.bushList, x, z, 1.0)) continue;
      if (Math.hypot(ca.x - x, ca.y - z) < 5 || Math.hypot(ca.z - x, ca.w - z) < 5) continue;
      if (cam && Math.hypot(cam.x - x, cam.z - z) < 12) continue;
      return { spot: new V(x, h, z), entry, dir: new V(-ex, 0, -ez) };
    }
    return null;
  }
  // gentle beaches over the whole river, found once: when there is none next to the flock, it swims to one now and then
  const beaches = [];
  for (let i = 0; i < 60000 && beaches.length < 60; i++) {
    const x = (R() - 0.5) * 320, z = (R() - 0.5) * 320, h = H(x, z); if (h < 0.03 || h > 0.4) continue;
    const s0 = shoreSpot(new V(x, 0, z), null, 0); if (!s0) continue;
    const w = s0.entry.clone(); for (let d = 0; d < 6 && H(w.x, w.z) > -0.32; d++) w.addScaledVector(s0.dir, -0.5);
    if (H(w.x, w.z) > -0.32 || beaches.some((b) => b.distanceTo(w) < 12)) continue;
    beaches.push(w);
  }
  const SHORE_ACTS = [['idle', 0.35], ['preen', 0.3], ['sit', 0.2], ['oneleg', 0.15]];
  const pickAct = () => { let r = R(); for (const [a, w] of SHORE_ACTS) { if ((r -= w) < 0) return a; } return 'idle'; };
  function sendAshore(cam) {
    const s0 = shoreSpot(leader.home, cam); if (!s0) return false;
    const side = new V(-s0.dir.z, 0, s0.dir.x), m = 1 + Math.floor(R() * Math.min(n, 3));
    const pick = ducks.map((k, i) => i).sort(() => R() - 0.5).slice(0, m);
    pick.forEach((i, j) => {
      const off = (j - (m - 1) / 2) * 0.7, sp = s0.spot.clone().addScaledVector(side, off), en = s0.entry.clone().addScaledVector(side, off * 0.8);
      sp.y = H(sp.x, sp.z);
      if (sp.y < 0.02 || sp.y > 0.35 || H(en.x, en.z) > -0.1) return;
      ducks[i].sh = { ph: 'go', t: 0, spot: sp, entry: en, stay: 25 + R() * 50, act: pickAct(), actT: 0, actDur: 8 + R() * 10, prev: null, bl: 1 };
    });
    return true;
  }
  const walkSpeed = (kind) => { const r = walkPose(kind, GP, 0); return r.v; };
  function shoreStep(k, i, dt, t, env, alarm) {
    const S = k.sh, b = birds[i], kind = b.kind;
    S.t += dt;
    if (alarm && (S.ph === 'stay' || S.ph === 'out')) { S.ph = 'turn'; S.t = 0; S.fast = 1; }
    const fromTo = (A, B2, s2) => [lerpN(A.x, B2.x, s2), lerpN(A.z, B2.z, s2)];
    if (S.ph === 'out' || S.ph === 'back') {
      const A = S.ph === 'out' ? S.entry : S.spot, B2 = S.ph === 'out' ? S.spot : S.entry;
      const D = Math.hypot(B2.x - A.x, B2.z - A.z), vw = walkSpeed(kind) * (S.fast ? 1.8 : 1);
      S.s = (S.s || 0) + vw * dt; const u = Math.min(1, S.s / D);
      const [x, z] = fromTo(A, B2, u), yaw = Math.atan2(-(B2.z - A.z), B2.x - A.x);
      const wp = walkPose(kind, GP, S.s / walkSpeed(kind)).p; wp.onGround = 1;
      // in the water at the edge the bird swims; out of it, it walks
      const hh = H(x, z), wet2 = sm(0.0, -0.08, hh);
      const sw = basePose(kind, 'swim'); paddleFeet(sw, S.s * 2, 1);
      const pose = wet2 > 0.01 ? blend(normalize(b.sp, wp), normalize(b.sp, sw), wet2) : wp;
      show(b, pose, x, Math.max(hh, 0) * (1 - wet2), z, yaw);
      k.p.set(x, 0, z); k.yaw = yaw;
      if (u >= 1) {
        if (S.ph === 'out') { S.ph = 'stay'; S.t = 0; S.s = 0; S.actT = 0; }
        else { k.sh = null; k.v.set(0, 0, 0); k.act = 'swim'; k.actT = 3 + R() * 6; }
      }
      return;
    }
    if (S.ph === 'turn') {
      // turn round on the spot towards the water before walking back
      const yaw0 = Math.atan2(-(S.spot.z - S.entry.z), S.spot.x - S.entry.x), yaw1 = yaw0 + Math.PI;
      const u = sm(0, S.fast ? 0.5 : 1.0, S.t), yaw = yaw0 + (yaw1 - yaw0) * u;
      const ph = S.t * 2, a = Math.sin(ph * 6.28) * 2;
      const p = basePose(kind, 'stand'); p.onGround = 1; p.feet = [[p.feet[0][0] + a, Math.max(0, a)], [p.feet[1][0] - a, Math.max(0, -a)]];
      const pose = S.prev ? blend(S.prev, normalize(b.sp, p), sm(0, 0.3, S.t)) : p;
      show(b, pose, S.spot.x, S.spot.y, S.spot.z, yaw);
      if (u >= 1) { S.ph = 'back'; S.t = 0; S.s = 0; }
      return;
    }
    // stay: a chain of short activities on the sand, blended into each other
    S.actT += dt;
    if (S.actT > S.actDur) { S.prev = b.cur || null; S.act = pickAct(); S.actT = 0; S.actDur = 8 + R() * 10; S.bl = 0; }
    if (S.t > S.stay) { S.prev = b.cur || null; S.ph = 'turn'; S.t = 0; return; }
    const yaw = Math.atan2(-(S.spot.z - S.entry.z), S.spot.x - S.entry.x) + 0.6 * Math.sin(S.t * 0.05 + k.ph);
    const r = ACTIONS[S.act].f(kind, GP, S.actT + k.ph * 3, ORIGIN);
    let pose = r.p; pose.onGround = 1;
    if (S.prev && S.bl < 1) { S.bl = Math.min(1, S.bl + dt / 0.8); pose = blend(S.prev, normalize(b.sp, pose), sm(0, 1, S.bl)); }
    show(b, pose, S.spot.x, S.spot.y, S.spot.z, yaw);
    S.prev2 = b.cur;
  }

  function update(dt, t, env) {
    LOD.frame++; LOD.view = env.view || null;
    if (LOD.view) { LOD.view.updateMatrixWorld(); LOD.m.multiplyMatrices(LOD.view.projectionMatrix, LOD.view.matrixWorldInverse); LOD.fr.setFromProjectionMatrix(LOD.m); }
    dt = Math.min(dt, 0.1);
    const L = leader, cam = env.cam || null;
    // ---- the player (walking only): nearest duck distance
    let dmin = 1e9;
    if (cam) for (const k of ducks) dmin = Math.min(dmin, Math.hypot(k.p.x - cam.x, k.p.z - cam.z));
    // bedtime starts at sunset (the flock is at its roost by full dark) and ends at dawn twilight
    // (evening: the sun sinking below +3 deg; morning: the sun rising above -5 deg)
    let wantNight;
    if (env.el === undefined) wantNight = env.night > 0.6;
    else { const el = env.el, rising = prevEl !== null && el > prevEl; prevEl = el; wantNight = night ? !(rising && el > -5) : (!rising && el < 3); }
    if (wantNight && !night) { night = true; L.napped = false; for (const k of ducks) if (k.sh && k.sh.ph === 'stay') { k.sh.ph = 'turn'; k.sh.t = 0; } if (L.st !== 'flee' && L.st !== 'fly') go(pickSpot(L.p, { night: true, cam, near: true }), 'roost'); }
    if (!wantNight && night) { night = false; if (L.st === 'sleep' || L.st === 'roost') { L.st = 'wake'; L.stT = 25 + R() * 40; } }
    L.wary = Math.max(0, L.wary - dt);
    // alarm: swim off when the player comes closer than 4-5 m (3 m if he crouches or stands still); wakes a sleeping flock
    const fleeR = env.calm ? 3 : 4 + (N.n2(t * 0.02, 5.5) * 0.5 + 0.5);
    // the player right next to the flock by day: up into the air, off to another place
    if (cam && dmin < 2.6 && !night && L.st !== 'fly' && !anyAshore()) {
      const f = pickSpot(L.p, { cam, away: tv.set(L.p.x - cam.x, 0, L.p.z - cam.z).clone() });
      if (f && f.distanceTo(L.p) > 20) { startFlight(f); L.wary = 30 + R() * 20; L.fleeFrom = new V(cam.x, 0, cam.z); if (env.quack) env.quack(L.p.x, L.p.z, 4 + Math.floor(R() * 4), 1); }
    }
    if (cam && dmin < fleeR && L.st !== 'flee' && L.st !== 'fly') {
      const f = fleeSpot(L.p, cam); if (f) {
        go(f, 'flee'); L.stT = 15; L.wary = 20 + R() * 20; L.fleeFrom = new V(cam.x, 0, cam.z);
        if (R() < 0.65 && env.quack) env.quack(L.p.x, L.p.z, 3 + Math.floor(R() * 4), 1);
        for (const k of ducks) { k.act = 'swim'; k.actT = 6 + R() * 6; k.tuck = Math.min(k.tuck, 0.3); }
      }
    }
    const alertNow = cam && dmin < 10 + 2 * (N.n2(t * 0.03, 8.1) * 0.5 + 0.5) + (L.wary > 0 ? 3 : 0);
    L.alert = approach(L.alert, alertNow || L.st === 'flee' ? 1 : 0, dt * (alertNow ? 2 : 0.3));
    // ---- states
    L.stT -= dt;
    let lsp = 0, moving = false;
    tv.subVectors(L.tgt, L.p); const d = tv.length();
    if (L.st === 'fly') {
      // the leader waits for the flock to arrive, then takes its place at the target
      L.flyT += dt;
      if (ducks.every((k) => !k.fly) || L.flyT > 90) {
        for (const k of ducks) if (k.fly) { k.fly = null; k.p.copy(L.flyTgt); }
        const c = new V(); for (const k of ducks) c.add(k.p); c.multiplyScalar(1 / n);
        L.p.copy(c); L.tgt.copy(c); L.home.copy(c); L.trail.length = 0; L.st = 'linger'; L.stT = 80 + R() * 160; L.visits.push([t, c.x, c.z]);
      }
    } else if (L.st === 'flee') {
      moving = d > 1; lsp = 0.95;
      if (!moving || L.stT < 0) {
        // keep going if the player is still close, else settle down warily
        if (cam && dmin < 7) { const f = fleeSpot(L.p, cam); if (f && f.distanceTo(L.p) > 2) { go(f, 'flee'); L.stT = 12; } else { L.st = 'linger'; L.stT = 20; L.home.copy(L.p); L.tgt.copy(L.p); } }
        // settle down warily where they are (at night: wait 1-2 min, then go back to sleep)
        else { L.st = 'linger'; L.stT = night ? 60 + R() * 60 : 30 + R() * 40; L.home.copy(L.p); L.tgt.copy(L.p); }
      }
    } else if (L.st === 'travel' || L.st === 'roost') {
      moving = d > 1.2; lsp = (L.st === 'roost' ? 0.45 : 0.32) * (0.8 + 0.4 * (N.n2(t * 0.05 + L.ph, 3.1) * 0.5 + 0.5));
      if (alertNow) lsp *= 0.6;
      if (!moving) { if (L.st === 'roost') { L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.tgt.clone(); L.roostP.kind = L.tgtKind; L.roostP.side = L.tgtSide; } else { L.st = 'linger'; L.stT = 80 + R() * 160; L.home.copy(L.p); if (L.toBeach) { L.toBeach = false; L.shoreT = 4 + R() * 6; } } L.visits.push([t, L.p.x, L.p.z]); }
      // full dark and still far from the roost: settle at the nearest shore instead
      if (L.st === 'roost' && env.night > 0.9 && d > 25 && !L.napped) { L.napped = true; const c = shoreNear(L.p, 25); if (c) go(c, 'roost'); }
      // no progress for a long time (blocked) -> another place; going to roost: close enough is good enough
      L.prog += dt; L.roostT = L.st === 'roost' ? (L.roostT || 0) + dt : 0;
      if (L.st === 'roost' && (L.roostT > 150 || (env.night > 0.95 && L.roostT > 40 && d > 15)) && !L.napped) { L.napped = true; const c = shoreNear(L.p, 20); if (c) go(c, 'roost'); else { L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.p.clone(); } }
      if (L.prog > (L.st === 'roost' ? 20 : 40)) {
        if (L.p.distanceTo(L.progP) < 4) {
          if (L.st === 'roost' && (d < 8 || L.napped)) { L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.p.clone(); L.roostP.kind = L.tgtKind; }
          else go(pickSpot(L.p, { night, cam }), L.st);
        }
        L.prog = 0; L.progP.copy(L.p);
      }
    } else if (L.st === 'linger') {
      // potter about the place: short hops around it with feeding pauses
      L.nextPause -= dt;
      if (!alertNow && L.nextPause < 0 && L.pause <= 0) { L.pause = 8 + R() * 16; L.nextPause = 18 + R() * 30; }
      if (L.pause > 0) L.pause -= dt;
      else if (d < 0.6) { for (let k = 0; k < 20; k++) { const a = R() * 6.28, r = 1 + R() * 4, x = L.home.x + Math.cos(a) * r, z = L.home.z + Math.sin(a) * r; if (wet(x, z, -0.25, -9) && (!cam || Math.hypot(x - cam.x, z - cam.z) > 7)) { L.tgt.set(x, 0, z); break; } } }
      else { moving = true; lsp = 0.12; }
      if (L.stT < 0 && !alertNow && night) {
        // back to sleep: the same place if the player has gone, else the other side of the bar or another backwater
        const rp = L.roostP, far = (q) => !cam || Math.hypot(q.x - cam.x, q.z - cam.z) > 12;
        let nt = rp && far(rp) ? rp : null;
        if (!nt && rp && rp.kind === 'bar') { const alt = barRoost(-rp.side); if (alt && far(alt)) nt = alt; }
        go(nt || pickSpot(L.p, { night: true, cam }), 'roost');
      } else if (L.stT < 0 && !alertNow) {
        if (anyAshore()) { for (const k of ducks) if (k.sh && k.sh.ph === 'stay') { k.sh.ph = 'turn'; k.sh.t = 0; } L.stT = 5; }
        else {
          const f = pickSpot(L.p, { cam, away: L.wary > 0 && L.fleeFrom ? tv.set(L.p.x - L.fleeFrom.x, 0, L.p.z - L.fleeFrom.z) : null });
          if (!night && f.distanceTo(L.p) > 35 && R() < 0.75) startFlight(f); else go(f, 'travel');
        }
      }
      // going ashore now and then while lingering by day
      L.shoreT = (L.shoreT === undefined ? 30 + R() * 60 : L.shoreT) - dt;
      if (L.shoreT < 0 && !night && !alertNow && L.stT > 40 && !anyAshore()) {
        L.shoreT = 90 + R() * 150;
        if (R() < 0.7 && !sendAshore(cam)) {
          // no gentle bank here: now and then swim over to the nearest beach and go ashore there
          let best = null, bd = 70;
          for (const b of beaches) { const dd = b.distanceTo(L.p); if (dd < bd && (!cam || Math.hypot(b.x - cam.x, b.z - cam.z) > 14)) { bd = dd; best = b; } }
          if (best && R() < 0.6) { go(best, 'travel'); L.toBeach = true; }
        }
      }
    } else if (L.st === 'wake') {
      if (L.stT < 0) go(pickSpot(L.p, { cam }), 'travel');
    }
    // the player walking up to where the flock is heading: pick another place
    if (cam && (L.st === 'travel' || L.st === 'roost') && Math.hypot(L.tgt.x - cam.x, L.tgt.z - cam.z) < (L.st === 'roost' ? 9 : 6)) go(pickSpot(L.p, { night: L.st === 'roost', cam }), L.st);
    // ---- steering around land: probe ahead and turn to the first free direction
    if (moving && d > 1e-3) {
      tv.normalize(); const a0 = Math.atan2(tv.z, tv.x); let ok = null;
      const look = Math.min(6, d);
      for (const da0 of DIRS) {
        const da = da0 * (da0 ? L.turnS : 1), a = a0 + da, dx = Math.cos(a), dz = Math.sin(a);
        if (clear(L.p.x, L.p.z, dx, dz, look)) { ok = [dx, dz]; if (da0) L.turnS = Math.sign(da); break; }
      }
      if (!ok) { L.turnS = -L.turnS; ok = [-L.dir.x, -L.dir.z]; }
      tv.set(ok[0], 0, ok[1]); L.dir.lerp(tv, Math.min(1, dt * (L.st === 'flee' ? 2.5 : 0.8))).normalize();
      const nx = L.p.x + L.dir.x * lsp * dt, nz = L.p.z + L.dir.z * lsp * dt;
      if (H(nx, nz) < -0.08 || H(nx, nz) < H(L.p.x, L.p.z) - 1e-4) { L.p.x = nx; L.p.z = nz; } else { lsp = 0; L.turnS = -L.turnS; }
    } else lsp = 0;
    L.v.copy(L.dir).multiplyScalar(lsp);
    // breadcrumbs of the leader's way: a duck cut off by land follows them round the obstacle
    { const tr = L.trail, lt = tr[tr.length - 1]; if (!lt || Math.hypot(lt.x - L.p.x, lt.z - L.p.z) > 1.5) { tr.push(L.p.clone()); if (tr.length > 220) tr.shift(); } }
    // rare quiet quacks by day
    L.quackT -= dt;
    if (L.quackT < 0) { L.quackT = 90 + R() * 240; if (!night && L.st !== 'sleep' && env.quack) env.quack(L.p.x, L.p.z, 2 + Math.floor(R() * 3), 0.6); }
    const sleeping = L.st === 'sleep', fleeing = L.st === 'flee', alert = L.alert;
    const side = new V(-leader.dir.z, 0, leader.dir.x);
    // look direction toward the player (alert heads turn to him now and then)
    for (let i = 0; i < n; i++) {
      const k = ducks[i];
      // in the air, or on the shore: own motion, not the flock's swimming
      if (k.fly && k.fly.ph !== 'spread') { flyStep(k, i, dt, t, env); if (i < 6) U.uDuck.value[i].set(0, 0, 0, 0); continue; }
      if (k.sh && k.sh.ph !== 'go') { shoreStep(k, i, dt, t, env, fleeing || alert > 0.6 || night); if (i < 6) U.uDuck.value[i].set(0, 0, 0, 0); continue; }
      // personal place in the group: a slowly wandering offset around the leader, sometimes a straggler drifts off;
      // alert or fleeing birds bunch up, sleeping ones lie close together
      k.offTime -= dt;
      if (k.offTime <= 0) {
        if (sleeping) { const a = R() * 6.28, r = 0.35 + R() * 0.25 * n; k.stray = 0; k.offT.set(Math.cos(a) * r, 0, Math.sin(a) * r); k.offTime = 40 + R() * 60; }
        else if (alert > 0.5 || fleeing) { k.stray = 0; k.offT.set((R() - 0.5) * 1.4, 0, -0.3 - R() * (0.4 + i * 0.25)); k.offTime = 4 + R() * 5; }
        else if (!night && R() < 0.22) { k.stray = 1; k.offT.set((R() < 0.5 ? -1 : 1) * (2.2 + R() * 2), 0, -(R() * 2.5)); k.offTime = 10 + R() * 12; }
        else { k.stray = 0; k.offT.set((R() - 0.5) * 2.2, 0, -0.4 - R() * (0.6 + i * 0.35)); k.offTime = 6 + R() * 10; }
      }
      if ((alert > 0.5 || fleeing) && k.stray) { k.stray = 0; k.offTime = 0; }
      k.off.lerp(k.offT, Math.min(1, dt * (fleeing ? 0.6 : 0.15)));
      let goal = sleeping ? leader.home.clone().add(k.off) : leader.p.clone().addScaledVector(side, k.off.x).addScaledVector(leader.dir, k.off.z);
      if (i === 0 && n > 1 && !sleeping) goal.lerp(leader.p, 0.6);
      if (k.fly) goal = k.fly.spreadP.clone(); else if (k.sh) goal = k.sh.entry.clone(); else if (leader.st === 'fly' && k.landP) goal = k.landP.clone();
      // cut off from the goal by land: head for the furthest point of the leader's trail that is in plain sight
      k.viaT -= dt;
      if (k.viaT <= 0) {
        k.viaT = 0.5 + R() * 0.3; k.via = null;
        const gx = goal.x - k.p.x, gz = goal.z - k.p.z, gd = Math.hypot(gx, gz);
        if (gd > 2.5 && !k.sh && !clear(k.p.x, k.p.z, gx / gd, gz / gd, gd)) {
          field(sleeping ? leader.home : leader.p, t); k.via = wayOut(k.p);
        }
      }
      if (k.via) goal = k.via.clone();
      // desired velocity: steer to the goal, keep personal pace, avoid crowding
      const des = tv.subVectors(goal, k.p);
      const dist = des.length();
      const catchUp = dist > 1.5 ? (fleeing ? 2.2 : 1.6) : 1;
      k.sp = 0.85 + 0.3 * N.n2(t * 0.08 + k.ph, 7.7);
      const vmax = fleeing ? 1.25 : sleeping ? 0.08 : 0.55;
      let want = Math.min(vmax, dist * (sleeping ? 0.15 : 0.35)) * k.sp * catchUp;
      if (k.act === 'upend' || k.act === 'dabble') want *= 0.1;
      if (dist > 1e-3) des.multiplyScalar(want / dist); else des.set(0, 0, 0);
      des.addScaledVector(leader.v, dist < 1.5 ? 0.6 : 0.2);
      // a duck the player has walked right up to shies away at once, without waiting for the flock
      if (env.cam) { const ex = k.p.x - env.cam.x, ez = k.p.z - env.cam.z, ed = Math.hypot(ex, ez); if (ed < 4.5 && ed > 1e-3) { const f = (4.5 - ed) / 4.5 * 1.4; des.x += ex / ed * f; des.z += ez / ed * f; } }
      const sep = sleeping ? 0.38 : 0.55;
      for (let j = 0; j < n; j++) {
        if (j === i) continue; const o = ducks[j], dx = k.p.x - o.p.x, dz = k.p.z - o.p.z, dd = Math.hypot(dx, dz);
        if (dd < sep && dd > 1e-4) { const f = (sep - dd) / sep * 0.5; des.x += dx / dd * f; des.z += dz / dd * f; }
      }
      // accelerate toward the desired velocity (hard paddling when fleeing)
      const acc = (fleeing || (env.cam && Math.hypot(k.p.x - env.cam.x, k.p.z - env.cam.z) < 4.5) ? 1.4 : 0.35) * dt; tv.set(des.x - k.v.x, 0, des.z - k.v.z); const al = tv.length(); if (al > acc) tv.multiplyScalar(acc / al);
      k.v.add(tv);
      const spd = k.v.length();
      // strokes: speed pulses slightly with each paddle
      k.stroke += dt * (4.5 + spd * 9);
      const pulse = 1 + 0.12 * Math.sin(k.stroke) * Math.min(1, spd / 0.15);
      const nx = k.p.x + k.v.x * pulse * dt, nz = k.p.z + k.v.z * pulse * dt;
      const hn = H(nx, nz), h0 = H(k.p.x, k.p.z);
      if (hn < -0.08 || hn < h0 - 1e-4) { k.p.x = nx; k.p.z = nz; }
      else { // slide along the shore: the nearest turn of the heading that is open water
        let moved = false;
        for (const da of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
          const c = Math.cos(da), sn = Math.sin(da), vx = (k.v.x * c - k.v.z * sn) * pulse * dt, vz = (k.v.x * sn + k.v.z * c) * pulse * dt;
          if (H(k.p.x + vx, k.p.z + vz) < -0.08) { k.p.x += vx; k.p.z += vz; k.v.set(vx / (pulse * dt), 0, vz / (pulse * dt)); moved = true; break; }
        }
        if (!moved) k.v.multiplyScalar(0.5);
      }
      // heading turns smoothly toward the motion (a sleeping bird turns very slowly)
      if (spd > (sleeping ? 0.02 : 0.04)) {
        const ty = Math.atan2(-k.v.z, k.v.x); let dy = ty - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const tr = (fleeing ? 2.2 : sleeping ? 0.15 : 1.1) * dt;
        k.yaw += Math.max(-tr, Math.min(tr, dy));
      }
      if (k.fly) {
        // spread out, turn to the target, wait for a free circle and for one's turn, then take off
        const F = k.fly; F.t += dt;
        if (F.hd === undefined) {
          const h0 = Math.atan2(-(F.spot.z - k.p.z), F.spot.x - k.p.x); F.hd = h0;
          for (const da of DIRS) { const a2 = h0 + da, dx = Math.cos(a2), dz = -Math.sin(a2); if (clear(k.p.x, k.p.z, dx, dz, 12)) { F.hd = a2; break; } }
        }
        const hd = F.hd;
        if (Math.hypot(F.spreadP.x - k.p.x, F.spreadP.z - k.p.z) < 0.35 || F.t > 4) {
          let dy = hd - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); k.yaw += Math.max(-1.3 * dt, Math.min(1.3 * dt, dy));
          // a free circle around, and nobody still on the water in the run-up lane ahead
          const fx = Math.cos(hd), fz = -Math.sin(hd);
          const free = ducks.every((o) => {
            if (o === k) return true;
            const ox = o.p.x - k.p.x, oz = o.p.z - k.p.z, od = Math.hypot(ox, oz);
            const onWater = !o.fly || o.fly.ph === 'spread' || (o.fly.ph === 'takeoff' && o.fly.t < 1.5);
            if (!onWater) return true;
            const ah = ox * fx + oz * fz, lat = Math.abs(ox * fz - oz * fx);
            return od > 1.3 && !(ah > 0 && ah < 6 && lat < 1.4);
          });
          if (Math.abs(dy) < 0.2 && F.t > F.delay && (free || F.t > F.delay + 8)) { F.ph = 'takeoff'; F.t = 0; F.o = { x: k.p.x, y: 0, z: k.p.z, yaw: k.yaw }; }
        }
      }
      if (k.sh && k.sh.ph === 'go') {
        k.sh.t += dt;
        if (Math.hypot(k.sh.entry.x - k.p.x, k.sh.entry.z - k.p.z) < 0.4) { k.sh.ph = 'out'; k.sh.t = 0; k.sh.s = 0; }
        else if (k.sh.t > 40 || fleeing) k.sh = null;
      }
      // activities: look around, preen, dabble, tail-up feeding (not when alert, fleeing or asleep)
      k.actT -= dt;
      const busy = alert > 0.4 || fleeing || sleeping || night;
      if (k.act === 'swim' && k.actT <= 0 && !busy) {
        const r = R(), calm = spd < 0.26;
        if (r < 0.3 && calm) { k.act = 'upend'; k.actDur = 2 + R() * 2; env.ripple(k.p.x + Math.cos(k.yaw) * 0.15, k.p.z - Math.sin(k.yaw) * 0.15, 0.25); }
        else if (r < 0.6) { k.act = 'dabble'; k.actDur = 1.5 + R() * 2; }
        else if (r < 0.8 && calm) { k.act = 'preen'; k.actDur = 2 + R() * 2.5; k.hYawT = (R() < 0.5 ? -1 : 1) * 2.5; }
        else { k.actT = 2 + R() * 4; }
        if (k.act !== 'swim') k.actT = k.actDur;
      } else if (k.act !== 'swim' && (k.actT <= 0 || (busy && k.act !== 'preen') || fleeing)) {
        if (k.act === 'upend') env.ripple(k.p.x + Math.cos(k.yaw) * 0.15, k.p.z - Math.sin(k.yaw) * 0.15, 0.2);
        k.act = 'swim'; k.actT = (k.stray ? 3 : 6) + R() * 12; k.hYawT = 0;
      }
      // waking up in the morning: a short preen now and then
      if (leader.st === 'wake' && k.act === 'swim' && k.tuck < 0.1 && R() < dt * 0.08) { k.act = 'preen'; k.actDur = 2 + R() * 3; k.actT = k.actDur; k.hYawT = (R() < 0.5 ? -1 : 1) * 2.5; }
      k.look -= dt;
      if (k.act === 'swim' && k.look <= 0) {
        if (alert > 0.5 && env.cam && R() < 0.5) { // glance at the player
          const ay = Math.atan2(-(env.cam.z - k.p.z), env.cam.x - k.p.x); let dy = ay - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          k.hYawT = Math.max(-1.3, Math.min(1.3, dy));
        } else k.hYawT = R() < 0.4 ? 0 : (R() - 0.5) * 1.3;
        k.look = alert > 0.5 ? 0.6 + R() * 1.2 : 1 + R() * 3;
      }
      // sleep: head turned back and laid on the back, bill under the wing (each bird tucks in at its own moment)
      if (sleeping) k.tuckDelay -= dt;
      const tuckT = sleeping && k.tuckDelay < 0 && alert < 0.5 ? 1 : 0;
      if (!sleeping) k.tuckDelay = 5 + R() * 40;
      k.tuck = approach(k.tuck, tuckT, dt * (tuckT ? 0.5 : 0.35));
      // targets for body pitch / head pose
      const up = k.act === 'upend' ? 1 : 0;
      k.upAmt = approach(k.upAmt, up, dt * 3.5);
      const hp = k.act === 'dabble' ? 1.1 : k.act === 'preen' ? 0.35 : -0.22 * alert; // alert: head held high
      k.hPitch = approach(k.hPitch, hp, dt * 4);
      k.hYaw = approach(k.hYaw, k.hYawT, dt * (k.act === 'preen' ? 3 : alert > 0.5 ? 4 : 2.2));
      k.roll = 0.025 * Math.sin(k.stroke) * Math.min(1, spd / 0.2);
      // ---- the bird on the water: swim pose, paddling, head turns, dabbling, tail-up feeding, preening, sleep
      const tk = k.tuck * k.tuck * (3 - 2 * k.tuck);
      const b = birds[i], pz = basePose(b.kind, 'swim');
      paddleFeet(pz, k.stroke / (Math.PI * 2) * 0.55, 0.12 + 0.88 * Math.min(1, spd / 0.25));
      pz.pos = [pz.pos[0], pz.pos[1] + GP.waterLine + 0.5 * Math.sin(t * (sleeping ? 1.1 : 2) + k.ph)];
      pz.neckYaw = k.hYaw / D2R * (1 - tk);
      pz.neck = pz.neck.map((v, j) => v + 10 * alert * (j === 0 ? 1 : 0.5));
      // dabbling: bill in the water in front
      const dab = Math.max(0, Math.min(1, k.hPitch / 1.1));
      pz.neck = pz.neck.map((v, j) => lerpN(v, [35, -5, -45][j], dab)); pz.head = lerpN(pz.head, -55, dab);
      // tail-up feeding: the body tips forward round its middle, head and neck under water
      if (k.upAmt > 0.01) {
        const u = k.upAmt;
        pz.pitch = lerpN(pz.pitch, -78, u); pz.tail = lerpN(pz.tail, 40, u);
        pz.neck = pz.neck.map((v, j) => lerpN(v, [-10, -20, -30][j], u)); pz.head = lerpN(pz.head, -80, u);
        pz.pos = [pz.pos[0], pz.pos[1] - 5 * u];
        pz.feet = pz.feet.map((f) => [f[0] - 4 * u, f[1] + 4 * u]);
      }
      // preening on the water and sleeping with the head laid back
      k.prn = approach(k.prn || 0, k.act === 'preen' ? 1 : 0, dt * 3);
      if (k.prn > 0.01) { pz.preen = k.prn; pz.preenSide = k.hYawT >= 0 ? 1 : -1; pz.nib = t + k.ph; }
      if (tk > 0.01) { pz.preen = Math.max(pz.preen || 0, tk * 0.85); pz.preenSide = k.tuckSide; pz.nib = 0; pz.neckScale = lerpN(1, 0.8, tk); }
      pz.roll = k.roll / D2R;
      show(b, pz, k.p.x, 0, k.p.z, k.yaw);
      // wake data for the water shader
      if (i < 6) {
        fw.set(Math.cos(k.yaw), 0, -Math.sin(k.yaw));
        U.uDuck.value[i].set(k.p.x, k.p.z, fw.x * spd, fw.z * spd);
      }
    }
    for (let i = n; i < 6; i++) U.uDuck.value[i].set(0, 0, 0, 0);
  }
  function dispose() {
    for (const b of birds) { b.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); scene.remove(b.root); }
    for (const v of U.uDuck.value) v.set(0, 0, 0, 0);
  }
  return { meshes, birds, debug: { fly: (x, z) => startFlight(new V(x, 0, z)), ashore: (x, z) => { if (x !== undefined) leader.home.set(x, 0, z); return sendAshore(null); }, beaches } , update, dispose, pos: () => leader.p, dir: () => leader.dir, list: () => ducks, leader, get state() { return leader.st; } };
}
