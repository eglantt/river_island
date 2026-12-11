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
  // the pose shown last (to blend from when an activity changes)
  const cap = (b) => (b.cur ? normalize(b.sp, b.cur) : null);
  // level of detail: the feathers are posed on the CPU, so a far or off-screen bird is re-posed only every few frames
  // (its position and heading still move every frame)
  const LOD = { frame: 0, view: null, fr: new THREE.Frustum(), m: new THREE.Matrix4(), sph: new THREE.Sphere(new V(), 0.7) };
  function show(b, pose, x, y, z, yaw) {
    b.root.position.set(x, y, z); b.root.rotation.y = yaw; b.cur = pose;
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
  // near the island: within ~30-40 m of its shore, or by its tail bar
  const isleNear = (x, z) => { if (world.islandE(x, z) < 2.6) return true; const f = world.bar.frame(x, z); return f[0] > -0.1 && f[0] < 1.5 && Math.abs(f[1]) < 14; };
  // grass on the ground (the same rule that colours the terrain; the tail bar is bare sand)
  const grassK = (x, z) => {
    const h = H(x, z), nz = N.n2(x * 0.09, z * 0.09), n2 = N.n2(x * 0.31, z * 0.31 + 4.1), f = world.bar.frame(x, z), tq = world.bar.q(x, z);
    const barK = sm(0.15, 0.33, f[0] + 0.07 * n2) * sm(2.8, 1.9, tq + 0.25 * n2);
    return sm(0.27 + nz * 0.12, 0.4 + nz * 0.12 + 0.05 * n2, h) * (1 - barK);
  };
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
      } else if (r < 0.55) { kind = 'isle'; c = isleWater(); if (!c) continue; }
      else if (r < 0.75) { kind = 'reed'; const rp = reedAll[Math.floor(R() * reedAll.length)]; if (!rp || Math.abs(rp.x) > 95) continue; c = offReed(rp); if (!c) continue; }
      else {
        kind = r < 0.9 ? 'bank' : 'open';
        const dir = Math.abs(from.x) > 45 && R() < 0.75 ? -Math.sign(from.x) : (R() < 0.5 ? -1 : 1), x = Math.max(-90, Math.min(90, from.x + dir * (20 + R() * 55)));
        const sd = R() < 0.3 ? -side0 : side0, hw = world.hwAt(x);
        const z = world.mz(x) + sd * (kind === 'bank' ? hw - 3 - R() * 7 : R() * hw * 0.75);
        if (!wet(x, z, -0.3, kind === 'bank' ? -1.4 : -9)) continue;
        c = new V(x, 0, z);
      }
      if (Math.abs(c.x) > 170) continue;
      // the flock keeps mostly to the island: places far from it are taken less often
      if (!o.night && kind !== 'isle' && !isleNear(c.x, c.z) && R() < 0.6) continue;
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
  // up from the shore: every duck on land takes off where it stands, away from the player (a heading clear of trees),
  // the ones on the water as in any flight; they come down on the water somewhere else
  // (11.12) the flock bolts: a loud alarm series at once, then 2-3 more while it runs, swims or flies off, called by
  // different birds from where they are (k 1.4: louder, carries further)
  function startPanic(x, z, env) {
    const L = leader; if (L.panic || (L.panicEnd !== undefined && L.panicClock - L.panicEnd < 12)) return;   // not again and again while chased
    L.panic = { t: 0, next: 1.5 + R() * 1.5, left: 2 + (R() < 0.5 ? 1 : 0) };
    if (env.quack) env.quack(x, z, 5 + Math.floor(R() * 3), 1.4);
  }
  function panicStep(dt, env) {
    leader.panicClock = (leader.panicClock || 0) + dt;
    const P = leader.panic; if (!P) return;
    P.t += dt;
    if (P.left > 0 && P.t >= P.next) {
      P.left--; P.next = P.t + 1.5 + R() * 1.5;
      const k = ducks[Math.floor(R() * n)];
      if (env.quack) env.quack(k.p.x, k.p.z, 3 + Math.floor(R() * 3), 1.4);
    }
    if (P.left <= 0 && P.t > P.next) { leader.panic = null; leader.panicEnd = leader.panicClock; }
  }
  function flushFromLand(cam, env) {
    const L = leader;
    const f = pickSpot(L.p, { cam, away: new V(L.p.x - cam.x, 0, L.p.z - cam.z) });
    if (!f) return;
    startFlight(f); L.wary = 30 + R() * 20; L.fleeFrom = new V(cam.x, 0, cam.z); startPanic(L.p.x, L.p.z, env);
    let delay = 0;
    for (const k of ducks) {
      if (!k.sh || k.sh.ph === 'go') { k.sh = null; continue; }
      const x = k.p.x, z = k.p.z, a0 = Math.atan2(-(z - cam.z), x - cam.x);
      let yaw = a0;
      for (const da of DIRS) {
        const a = a0 + da, dx = Math.cos(a), dz = -Math.sin(a);
        if (!world.trunks.some((tr) => { const rx = tr[0] - x, rz = tr[1] - z, al = rx * dx + rz * dz; return al > -1 && al < 16 && Math.abs(rx * dz - rz * dx) < 3; })) { yaw = a; break; }
      }
      k.sh = null; k.yaw = yaw;
      k.fly.ph = 'takeoff'; k.fly.t = -delay; k.fly.ground = true; k.fly.o = { x, y: Math.max(0, H(x, z)), z, yaw };
      delay += 0.15 + R() * 0.45;
    }
  }
  // landing run from the current speed down to the slide speed in TN() s
  const landDist = (v0) => integ((s2) => lerpN(v0, LW.vT, sm(0, TN(), s2)), TN());
  function flyStep(k, i, dt, t, env) {
    const F = k.fly, b = birds[i], kind = b.kind;
    F.t += dt;
    if (F.ph === 'takeoff') {
      if (F.t < 0) { const p0 = basePose(kind, 'stand'); p0.onGround = 1; p0.neck = p0.neck.map((v2, j) => v2 + (j === 0 ? 12 : 0)); show(b, p0, F.o.x, F.o.y, F.o.z, F.o.yaw); return; }   // waiting its turn, head up
      const r = duckTakeoff(kind, GP, F.t, F.o, !F.ground);
      const K = GP.duckT / 4, fx = F.ground ? null : env.fx, cy = Math.cos(F.o.yaw), sy = -Math.sin(F.o.yaw);
      // the push off the water: a burst from under the body, a wide ring and foam
      if (!F.rip && F.t > 0.42 * K && !F.ground) {
        F.rip = 1; env.ripple(F.o.x, F.o.z, 0.5); if (env.splash) env.splash(new V(F.o.x, 0, F.o.z), 0.9);
        if (fx) { fx.splash(F.o.x, F.o.z, 2.2); fx.spray(F.o.x, 0, F.o.z, 14, 1.8, 0.5); fx.ring(F.o.x, F.o.z, 0.12, 1.1, 2.4, 0.6); fx.ring(F.o.x, F.o.z, 0.08, 0.38, 1.3, 0.55, 1); }
      }
      if (fx && F.rip) {
        // the first wing beats strike the water: spray at both wing tips at the bottom of each stroke while low
        const el = r.p.wing.elev, h = r.pos[1];
        if (F.pe !== undefined && el > F.pe && F.dn && h < 0.45) for (const sd of [-1, 1]) { const wx = r.pos[0] + sy * sd * 0.38, wz = r.pos[2] - cy * sd * 0.38; fx.splash(wx, wz, 0.8, cy * 0.3, sy * 0.3); fx.ring(wx, wz, 0.03, 0.3, 1.1, 0.4); }
        F.dn = F.pe !== undefined && el < F.pe; F.pe = el;
        // water dripping off the feet and the tail while it climbs, little rings where the drops fall
        F.drip = (F.drip || 0) - dt;
        if (h < 2.6 && F.t < 2.4 * K && F.drip < 0) { F.drip = 0.07; fx.spray(r.pos[0] - cy * 0.08, h - 0.05, r.pos[2] - sy * 0.08, 1, 0.05, 0.05); if (R() < 0.35) fx.ring(r.pos[0], r.pos[2], 0.02, 0.14, 0.8, 0.3); }
      }
      show(b, r.p, r.pos[0], r.pos[1], r.pos[2], F.o.yaw);
      k.p.set(r.pos[0], 0, r.pos[2]);
      if (F.t >= GP.duckT) {
        // speed at the end of the run: the last step of the takeoff path
        const r2 = duckTakeoff(kind, GP, F.t - 0.05, F.o, !F.ground);
        F.ph = 'cruise'; F.t = 0; F.x = r.pos[0]; F.y = r.pos[1]; F.z = r.pos[2]; F.yaw = F.o.yaw;
        F.v = Math.hypot(r.pos[0] - r2.pos[0], r.pos[2] - r2.pos[2]) / 0.05; F.ft = 0;
      }
      return;
    }
    if (F.ph === 'cruise') {
      F.ft += dt;
      // (11.12) the approach: first to a gate ~30 m out on the line into the spot, then the final straight in along it.
      // A gate behind the bird means a wide U-turn; too high or off the line on the final — round again to a new gate.
      if (!F.gate) { let ax = F.spot.x - F.x, az = F.spot.z - F.z; const al = Math.hypot(ax, az) || 1; F.gdx = ax / al; F.gdz = az / al; F.gate = new V(F.spot.x - F.gdx * 30, 0, F.spot.z - F.gdz * 30); F.fin = false; }
      if (!F.fin) {
        const gx = F.x - F.gate.x, gz = F.z - F.gate.z, along = gx * F.gdx + gz * F.gdz, lat = Math.abs(gx * F.gdz - gz * F.gdx);
        if (Math.hypot(gx, gz) < 7 || (along > 0 && along < 18 && lat < 6)) F.fin = true;
      }
      const tgx = F.fin ? F.spot.x : F.gate.x, tgz = F.fin ? F.spot.z : F.gate.z;
      const dx = F.spot.x - F.x, dz = F.spot.z - F.z, dist = Math.hypot(dx, dz);
      let dy = Math.atan2(-(tgz - F.z), tgx - F.x) - F.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (F.fin && dist < landDist(F.v) * 0.8) { const nx2 = Math.cos(F.yaw), nz2 = -Math.sin(F.yaw); F.gdx = nx2; F.gdz = nz2; F.gate = new V(F.spot.x - nx2 * 34, 0, F.spot.z - nz2 * 34); F.fin = false; }
      const turn = Math.max(-0.7 * dt, Math.min(0.7 * dt, dy)); F.yaw += turn;
      F.v = Math.min(9, F.v + 1.6 * dt);
      // (11.12) a real approach: the height comes down along a shallow glide path (~10°) to ~1.5 m where the landing
      // run starts; short hops fly low (3-4 m), long flights higher
      let want = Math.max(2.2, Math.min(10, 2.2 + (dist - 20) * 0.2));
      if (dist < 45) want = Math.min(want, 3.6);
      const glide = F.fin ? 1.4 + 0.18 * Math.max(0, dist - F.v * 1.0 - landDist(F.v)) : 3.0; // (the path a second ahead: no lag)
      want = Math.min(want, glide);
      // never low over land: clear the ground and the trees on the way ahead (up to the spot), not the ones off to the side
      const cy = Math.cos(F.yaw), sy = -Math.sin(F.yaw), look = Math.min(30, dist + 4);
      for (let a2 = 0; a2 <= look; a2 += 3) want = Math.max(want, H(F.x + cy * a2, F.z + sy * a2) + 2.2);
      for (const tr of world.trunks) {
        const rx = tr[0] - F.x, rz = tr[1] - F.z, al = rx * cy + rz * sy;
        if (al > -4 && al < look && Math.abs(rx * sy - rz * cy) < 5) want = Math.max(want, H(tr[0], tr[1]) + (tr[4] || 1.2) + 2.5);
      }
      if (dist > 25) want += (i % 3) * 0.6;
      // the hop after a short takeoff: up to cruising speed before the approach (ducks fly fast)
      if (F.v < 6.5) F.v = Math.min(6.5, F.v + 1.2 * dt);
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
      const vy = Math.max(-1.2, Math.min(1.5, (want - F.y) * 0.8));
      F.y += vy * dt;
      F.x += Math.cos(F.yaw) * F.v * dt; F.z -= Math.sin(F.yaw) * F.v * dt;
      const p = flyPose(kind, GP, F.ft);
      p.roll = Math.max(-25, Math.min(25, -turn / dt / D2R * 0.6)); p.pitch -= vy * 4;
      show(b, p, F.x, F.y, F.z, F.yaw);
      k.p.set(F.x, 0, F.z);
      // the landing run starts when the touch-down spot is just its length ahead and the bird flies towards it
      if (F.fin && dist <= landDist(F.v) * 1.05 && Math.abs(dy) < 0.3 && F.y < (F.ft > 60 ? 3 : 2.2)) { // (after a minute of going round: a little higher is allowed)
        F.ph = 'land'; F.t = 0; F.x0 = F.x; F.z0 = F.z; F.y0 = F.y; F.v0 = F.v;
        F.yaw = Math.atan2(-dz, dx); F.D = dist; F.S = landDist(F.v);
      }
      return;
    }
    if (F.ph === 'land') {
      const tN = TN(), tt = F.t;
      const r = waterLanding(kind, GP, duckWarp(GP, tt, LW.tTouch, 1.3), ORIGIN, tt);
      let s2, y;
      // the height follows the distance flown, not the time: the run levels out just above the water (no drop at the end)
      if (tt < tN) { s2 = F.D * integ((q2) => lerpN(F.v0, LW.vT, sm(0, tN, q2)), tt) / F.S; y = F.y0 * Math.pow(Math.max(0, 1 - s2 / F.D), 1.5); }
      else { const u = Math.min(1, (tt - tN) / LW.slide); s2 = F.D + LW.vT * LW.slide * (1 - Math.pow(1 - u, 3)) / 3; y = 0; }
      const x = F.x0 + Math.cos(F.yaw) * s2, z = F.z0 - Math.sin(F.yaw) * s2, cy = Math.cos(F.yaw), sy = -Math.sin(F.yaw), fx = env.fx;
      if (tt >= tN && !F.touch) {
        // touch-down: spray forward and to the sides, a ring and foam
        F.touch = 1; env.ripple(x, z, 0.6); if (env.splash) env.splash(new V(x, 0, z), 0.7);
        if (fx) { fx.splash(x, z, 1.8, cy * 0.7, sy * 0.7); fx.ring(x, z, 0.1, 0.9, 2.2, 0.55); fx.ring(x, z, 0.08, 0.32, 1.2, 0.5, 1); }
      }
      if (fx) {
        F.sp = (F.sp || 0) - dt;
        // braking beats just above the water flick up a few drops; the slide throws a little bow spray
        if (tt < tN && y < 0.35 && tt > tN - 0.8 && F.sp < 0) { F.sp = 0.16; for (const sd of [-1, 1]) fx.spray(x + sy * sd * 0.35, 0, z - cy * sd * 0.35, 2, 0.8, 0.3); }
        if (tt >= tN && tt < tN + LW.slide * 0.8 && F.sp < 0) { F.sp = 0.1; fx.splash(x + cy * 0.15, z + sy * 0.15, 0.45, cy * 0.5, sy * 0.5); fx.ring(x, z, 0.06, 0.4, 1.4, 0.35); }
      }
      show(b, r.p, x, y, z, F.yaw);
      k.p.set(x, 0, z);
      if (tt >= tN + 2.4) { k.fly = null; k.v.set(0, 0, 0); k.yaw = F.yaw; k.act = 'swim'; k.actT = 4 + R() * 6; k.landP = new V(x + Math.cos(F.yaw) * 0.6, 0, z - Math.sin(F.yaw) * 0.6); }
    }
  }
  // ---------- going ashore ----------
  // The flock swims up to a gentle open shore (the island and its tail bar first), most of the ducks walk out of
  // the water on their feet through the shallows (floating -> wading -> walking), spend a while on land and walk back.
  // By day about a fifth of the daylight is spent so; at night the flock sleeps on land (on the island near the
  // grass when it can), sitting or standing on one leg with the bill under the wing.
  const near = (list, x, z, pad) => list.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + pad);
  const SWIM = -0.12;                                   // deeper than this the duck floats
  // from a point on land down to swimming depth along a direction: no bumps on the way; null if no way
  function traceToWater(x, z, h, ang, maxD) {
    const ex = Math.cos(ang), ez = Math.sin(ang); let minH = h, wl = -1;
    for (let d = 0.25; d <= maxD; d += 0.25) {
      const hh = H(x + ex * d, z + ez * d);
      if (hh > minH + 0.05) return null;
      minH = Math.min(minH, hh);
      if (wl < 0 && hh < 0) wl = d;
      if (hh < SWIM - 0.01) return { d, wl: wl < 0 ? d : wl, ex, ez };
    }
    return null;
  }
  const reedIn = (list, x0, z0, x1, z1, pad) => {
    const L2 = Math.hypot(x1 - x0, z1 - z0), nS = Math.max(1, Math.ceil(L2 / 0.8));
    for (let k = 0; k <= nS; k++) { const x = x0 + (x1 - x0) * k / nS, z = z0 + (z1 - z0) * k / nS; for (const p of list) if (Math.abs(p.x - x) < pad && Math.abs(p.z - z) < pad) return true; }
    return false;
  };
  // a place on land near `home` with a way in from the water; o.night: a little further from the water,
  // o.grass: within 1-3 m of the grass edge but not in the grass; o.avoid: other birds' places to keep clear of
  function shoreSpot(home, cam, r0 = 2, o = {}) {
    const RR = o.rr || 16, reedsNear = reedAll.filter((p) => Math.abs(p.x - home.x) < RR + 16 && Math.abs(p.z - home.z) < RR + 16);
    const ca = U.uCampA.value, wl0 = o.night ? 1.5 : 1.0, wl1 = o.night ? 6 : 4.5;
    for (let tr = 0, nt = r0 ? 400 : 2; tr < nt; tr++) {
      const a = R() * 6.283, r = r0 + R() * (r0 ? RR : 1.5), x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r, h = H(x, z);
      if (h < 0.02 || h > (o.night ? 0.5 : 0.45)) continue;
      if (Math.abs(H(x + 0.6, z) - H(x - 0.6, z)) > 0.16 || Math.abs(H(x, z + 0.6) - H(x, z - 0.6)) > 0.16) continue;
      if (near(world.trunks, x, z, 1.2) || near(world.rockList, x, z, 0.6) || near(world.bushList, x, z, 1.0)) continue;
      if (Math.hypot(ca.x - x, ca.y - z) < 5 || Math.hypot(ca.z - x, ca.w - z) < 5) continue;
      if (cam && Math.hypot(cam.x - x, cam.z - z) < 12) continue;
      if (o.avoid && o.avoid.some((q2) => Math.hypot(q2.x - x, q2.z - z) < 3)) continue;
      if (o.grass) {
        if (grassK(x, z) > 0.35) continue;
        let g = false; for (let j = 0; j < 8 && !g; j++) { const b2 = j * 0.785; for (const rr of [1.5, 2.5]) if (grassK(x + Math.cos(b2) * rr, z + Math.sin(b2) * rr) > 0.6) g = true; }
        if (!g) continue;
      }
      // the way in from the water: first towards the home water, then any side
      const tow = o.toward || home, h0 = Math.atan2(tow.z - z, tow.x - x);
      let tw = null;
      for (let j = 0; j < 16 && !tw; j++) {
        const t2 = traceToWater(x, z, h, h0 + (j & 1 ? 1 : -1) * Math.ceil(j / 2) * 0.4, 14);
        if (t2 && t2.wl >= wl0 && t2.wl <= wl1) tw = t2;
      }
      if (!tw) continue;
      let ed = tw.d + 0.6; if (H(x + tw.ex * ed, z + tw.ez * ed) > SWIM) ed = tw.d;
      const entry = new V(x + tw.ex * ed, 0, z + tw.ez * ed);
      // the flock must be able to swim to it straight from where it is
      if (o.toward && (Math.hypot(entry.x - tow.x, entry.z - tow.z) > 9 || !clear(tow.x, tow.z, (entry.x - tow.x) / Math.max(0.1, Math.hypot(entry.x - tow.x, entry.z - tow.z)), (entry.z - tow.z) / Math.max(0.1, Math.hypot(entry.x - tow.x, entry.z - tow.z)), Math.max(0, Math.hypot(entry.x - tow.x, entry.z - tow.z) - 1.5)))) continue;
      if (reedIn(reedsNear, x, z, entry.x, entry.z, 0.7)) continue;
      return { spot: new V(x, h, z), entry, dir: new V(-tw.ex, 0, -tw.ez) };
    }
    return null;
  }
  // gentle shores over the whole river, found once: water points to swim to (the island's first), and places
  // to sleep on land at night (on the island near the grass, on the tail bar, then any other shore)
  const beaches = [], roosts = [];
  {
    const tryAt = (x, z, night, grass) => {
      const s0 = shoreSpot(new V(x, 0, z), null, 0, { night, grass }); if (!s0) return null;
      const w = s0.entry.clone(); for (let d = 0; d < 8 && H(w.x, w.z) > -0.32; d++) w.addScaledVector(s0.dir, -0.5);
      return H(w.x, w.z) > -0.32 ? null : { w, c: s0.spot.clone(), isle: isleNear(x, z), s0 };
    };
    for (let i = 0; i < 40000 && beaches.length < 70; i++) {
      const isl = i % 3 === 0, x = isl ? (R() - 0.5) * 120 : (R() - 0.5) * 320, z = isl ? world.zc0 + (R() - 0.5) * 80 : (R() - 0.5) * 320, h = H(x, z);
      if (h < 0.02 || h > 0.45) continue;
      const b2 = tryAt(x, z, false, false); if (!b2 || beaches.some((q2) => q2.w.distanceTo(b2.w) < 10)) continue;
      beaches.push(b2);
    }
    for (let i = 0; i < 30000 && roosts.length < 24; i++) {
      const x = (R() - 0.5) * 120, z = world.zc0 + (R() - 0.5) * 80, h = H(x, z);
      if (h < 0.02 || h > 0.5 || !isleNear(x, z)) continue;
      const onBar = world.bar.q(x, z) < 1.2 && world.bar.frame(x, z)[0] > 0.25;
      const b2 = tryAt(x, z, true, !onBar); if (!b2 || roosts.some((q2) => q2.c.distanceTo(b2.c) < 6)) continue;
      b2.bar = onBar; roosts.push(b2);
    }
    for (const b2 of beaches) if (!b2.isle && roosts.length < 40) roosts.push(b2);
  }
  const SHORE_ACTS = [['idle', 0.3], ['preen', 0.3], ['sit', 0.2], ['oneleg', 0.1], ['shuffle', 0.1]];
  const SLEEP_ACTS = [['sleepSit', 0.75], ['sleepLeg', 0.25]];
  const pickFrom = (L2) => { let r = R(); for (const [a, w] of L2) { if ((r -= w) < 0) return a; } return L2[0][0]; };
  const pickAct = () => pickFrom(SHORE_ACTS);
  const okGround = (p, avoid) => {
    const h = H(p.x, p.z); if (h < 0.015 || h > 0.55) return false;
    if (Math.abs(H(p.x + 0.4, p.z) - H(p.x - 0.4, p.z)) > 0.14 || Math.abs(H(p.x, p.z + 0.4) - H(p.x, p.z - 0.4)) > 0.14) return false;
    if (near(world.trunks, p.x, p.z, 0.8) || near(world.rockList, p.x, p.z, 0.4) || near(world.bushList, p.x, p.z, 0.7)) return false;
    if (avoid && avoid.some((q2) => Math.hypot(q2.x - p.x, q2.z - p.z) < 2.5)) return false;
    return true;
  };
  // the flock goes ashore at s0: by day most of it (one or two may stay on the water), at night all of it;
  // places side by side along the shore, a little apart (closer at night)
  // (11.12) a walk on land must not go through a trunk, a log, a stone, a stump or a bush: a straight leg is clear
  // when every point of it keeps 0.3 m from them (circles of the world lists)
  const legClear = (a, b, others) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z), nS = Math.max(1, Math.ceil(d / 0.15));
    for (let j = 0; j <= nS; j++) {
      const x = lerpN(a.x, b.x, j / nS), z = lerpN(a.z, b.z, j / nS);
      if (near(world.trunks, x, z, 0.3) || near(world.rockList, x, z, 0.3) || near(world.bushList, x, z, 0.3)) return false;
      if (others && j < nS && others.some((q2) => Math.hypot(q2.x - x, q2.z - z) < 0.45)) return false;   // the others' places on the way
    }
    return true;
  };
  // the way from the water to a place: straight, or round an obstacle through one point to the side; null: no way
  const landWay = (en, sp, others) => {
    if (legClear(en, sp, others)) return [en, sp];
    const dx = sp.x - en.x, dz = sp.z - en.z, d = Math.hypot(dx, dz) || 1, sx = -dz / d, sz = dx / d;
    for (const off of [1, -1, 1.6, -1.6, 2.3, -2.3, 3, -3]) for (const t of [0.5, 0.35, 0.65]) {
      const via = new V(en.x + dx * t + sx * off, 0, en.z + dz * t + sz * off);
      if (H(via.x, via.z) > 0.6) continue;
      if (legClear(en, via, others) && legClear(via, sp, others)) return [en, via, sp];
    }
    return null;
  };
  function startVisit(s0, nightV, avoid) {
    const side = new V(-s0.dir.z, 0, s0.dir.x), inl = s0.dir;
    // (11.12) the whole flock goes ashore (by day now and then one stays on the water, well out from the edge)
    const m = nightV ? n : (R() < 0.2 ? Math.max(1, n - 1) : n);
    const pick = ducks.map((k, i) => i).filter((i) => !ducks[i].fly && !ducks[i].sh).sort(() => R() - 0.5).slice(0, m);
    const sp = nightV ? 0.62 : 0.8;
    const SL = [[0, 0], [1, 0], [-1, 0], [0.5, 0.9], [-0.5, 0.9], [1.5, 0.9], [-1.5, 0.9], [2, 0], [-2, 0], [0, 1.8], [1, 1.8], [-1, 1.8], [2.5, 0.9], [-2.5, 0.9], [3, 0], [-3, 0], [2, 1.8], [-2, 1.8], [0.5, 2.7], [-0.5, 2.7], [3.5, 0.9], [-3.5, 0.9], [4, 0], [-4, 0]];
    let used = 0, sent = 0, wait = 0; const entries = [], takenSp = [];
    const yawIn = Math.atan2(-inl.z, inl.x);
    for (const i of pick) {
      let slot = null, lat = 0, way = null, en = null;
      for (; used < SL.length && !slot; used++) {
        const [a, b2] = SL[used], p = s0.spot.clone().addScaledVector(side, a * sp).addScaledVector(inl, b2 * sp);
        if (!okGround(p, avoid) || (nightV && grassK(p.x, p.z) > 0.6)) continue;
        // its own way in: an entry beside the others' (not in file), and a walk clear of the logs and stones
        const e2 = s0.entry.clone().addScaledVector(side, a * sp * 0.9);
        if (H(e2.x, e2.z) > SWIM) e2.copy(s0.entry);
        // entries at least 0.6 m apart (side by side, never in one spot)
        for (let tr = 0; tr < 8 && entries.some((q2) => Math.hypot(q2.x - e2.x, q2.z - e2.z) < 0.6); tr++) { const sh2 = (tr % 2 ? -1 : 1) * (0.35 + 0.3 * Math.floor(tr / 2)); const e3 = e2.clone().addScaledVector(side, sh2); if (H(e3.x, e3.z) < SWIM) e2.copy(e3); }
        const w2 = landWay(e2, p, takenSp); if (!w2) continue;
        p.y = H(p.x, p.z); slot = p; lat = a * sp; way = w2; en = e2; entries.push(e2); takenSp.push(p);
      }
      if (!slot) break;
      wait += sent ? 1 + R() * 3 : 0;   // one after another, 1-4 s apart
      ducks[i].sh = {
        ph: 'go', t: 0, spot: slot, entry: en, way, wait, night: nightV, act: nightV ? pickFrom(SLEEP_ACTS) : pickAct(), actT: 0,
        actDur: nightV ? 120 + R() * 280 : 8 + R() * 10, prev: null, bl: 1,
        // at night each bird settles facing its own way; by day they face the water now and then
        yaw0: nightV ? yawIn + (R() - 0.5) * 3 : yawIn + Math.PI + (R() - 0.5) * 1.6,
      };
      sent++;
    }
    // the ones that stay on the water wait well out from the edge, not in the shallows
    if (sent > 0) { let out = s0.entry.clone().addScaledVector(inl, -3.5); for (let k2 = 0; k2 < 8 && H(out.x, out.z) > -0.45; k2++) out.addScaledVector(inl, -1); for (const k of ducks) if (!k.sh && !k.fly) k.stayOut = out.clone().addScaledVector(side, (R() - 0.5) * 2); }
    return sent > 0;
  }
  const walkSpeed = (kind) => { const r = walkPose(kind, GP, 0); return r.v; };
  const dlog = [];
  const recall = (fast) => { if (dlog.length < 50) dlog.push('recall ' + leader.st); for (const k of ducks) if (k.sh) { if (k.sh.ph === 'go') k.sh = null; else if (k.sh.ph !== 'back' && k.sh.ph !== 'turn') { k.sh.prev = cap(birds[ducks.indexOf(k)]); k.sh.ph = 'turn'; k.sh.t = 0; k.sh.fast = fast ? 1 : 0; } else if (fast) k.sh.fast = 1; } };
  // tuck: the head laid back with the bill under the wing (sleep), u 0..1
  const tuckPose = (p, u, side) => { if (u <= 0.01) return p; p.preen = Math.max(p.preen || 0, u * 0.85); p.preenSide = side; p.nib = 0; p.neckScale = lerpN(p.neckScale || 1, 0.8, u); p.neckYaw = (p.neckYaw || 0) * (1 - u); return p; };
  function shoreStep(k, i, dt, t, env, alarm) {
    const S = k.sh, b = birds[i], kind = b.kind;
    S.t += dt;
    if (!alarm && env.snakes && (S.ph === 'stay' || S.ph === 'move') && env.snakes.some((pts) => pts.some((q) => Math.hypot(q.x - k.p.x, q.z - k.p.z) < 0.8))) { S.prev = cap(b); S.ph = 'turn'; S.t = 0; S.fast = 0; }
    if (alarm && S.ph !== 'back' && S.ph !== 'turn') { if (dlog.length < 50) dlog.push('alarm ' + leader.st + ' ' + leader.alert.toFixed(2)); S.prev = cap(b); S.ph = 'turn'; S.t = 0; S.fast = 1; }
    if (S.ph === 'out' || S.ph === 'back' || S.ph === 'move') {
      // walking: out of the water (floating -> wading -> walking), back into it, or a few steps on land
      // out / back follow the way (straight, or round an obstacle through one point), leg by leg
      const W = S.way || [S.entry, S.spot], path = S.ph === 'out' ? W : S.ph === 'back' ? W.slice().reverse() : [S.from, S.to];
      S.leg = S.leg || 0; if (S.leg > path.length - 2) S.leg = path.length - 2;
      const A = path[S.leg], B2 = path[S.leg + 1];
      // alarmed: a quick run back to the water (~1.1 m/s, quick short steps), not the usual walk
      const D = Math.max(0.05, Math.hypot(B2.x - A.x, B2.z - A.z)), vw = S.fast ? 1.1 : walkSpeed(kind);
      // (11.12) another duck right ahead on the way (within 0.5 m): wait, stepping on the spot, up to 3 s
      {
        const cu = Math.min(1, (S.s || 0) / D), cx = lerpN(A.x, B2.x, cu), cz = lerpN(A.z, B2.z, cu), fx2 = (B2.x - A.x) / D, fz2 = (B2.z - A.z) / D;
        const blocked = ducks.some((o) => { if (o === k || (o.fly && o.fly.ph !== 'spread')) return false; const ox = o.p.x - cx, oz = o.p.z - cz, ah = ox * fx2 + oz * fz2; return ah > 0.05 && ah < 0.65 && Math.abs(ox * fz2 - oz * fx2) < 0.42; });
        S.hold = blocked && !S.fast ? (S.hold || 0) + dt : 0;
      }
      if (!(S.hold > 0 && S.hold < 6)) S.s = (S.s || 0) + vw * dt;
      // a long wait means the two are in each other's way: the later of the two stays put, the other may pass
      if (S.hold > 1.5) { const o = ducks.find((o2) => o2 !== k && o2.sh && (o2.sh.ph === 'out' || o2.sh.ph === 'back' || o2.sh.ph === 'move') && (o2.sh.hold || 0) > 1.5 && Math.hypot(o2.p.x - k.p.x, o2.p.z - k.p.z) < 0.8); if (o && (o.sh.wait || 0) > (S.wait || 0)) S.hold = 6; }
      const u = Math.min(1, S.s / D);
      const x = lerpN(A.x, B2.x, u), z = lerpN(A.z, B2.z, u), yawT = Math.atan2(-(B2.z - A.z), B2.x - A.x);
      // the heading turns into the way first (no sideways sliding)
      let dy = yawT - (S.yaw === undefined ? yawT : S.yaw); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const tR = S.fast ? 3 : 1.2;   // (11.12) turning while walking: ≤ 1.2 rad/s (a run: quicker)
      S.yaw = (S.yaw === undefined ? yawT : S.yaw) + Math.max(-tR * dt, Math.min(tR * dt, dy));
      const wp = walkPose(kind, GP, S.s / walkSpeed(kind) * (S.fast ? 0.75 : 1)).p; wp.onGround = 1;
      if (S.fast) { wp.pitch += 10; wp.tail += 6; wp.neck = wp.neck.map((v2, j) => v2 + (j === 0 ? 8 : 0)); }
      const hh = H(x, z), wet2 = sm(-0.015, SWIM + 0.02, hh);   // 1: afloat
      const sw = basePose(kind, 'swim'); paddleFeet(sw, S.s * 2, 1);
      let pose = wet2 > 0.01 ? blend(normalize(b.sp, wp), normalize(b.sp, sw), wet2) : wp;
      if (S.prev && S.t < 0.5) pose = blend(S.prev, normalize(b.sp, pose), sm(0, 0.5, S.t));
      show(b, pose, x, lerpN(Math.max(hh, -0.2), 0, wet2), z, S.yaw);
      k.p.set(x, 0, z); k.yaw = S.yaw;
      // little rings round the legs while wading
      if (hh < 0 && wet2 < 0.9) { S.rip = (S.rip || 0) - dt; if (S.rip < 0) { S.rip = 0.7 + R() * 0.5; env.ripple(x, z, 0.15); } }
      if (u >= 1 && S.leg < path.length - 2) { S.leg++; S.s = 0; return; }
      if (u >= 1) {
        S.leg = 0;
        if (S.ph === 'out') { S.ph = 'stay'; S.t = 0; S.s = 0; S.actT = 0; S.prev = cap(b); S.bl = 0; }
        else if (S.ph === 'move') { S.spot.copy(S.to); S.way = landWay(S.entry, S.spot, null) || [S.entry, S.spot]; S.ph = 'stay'; S.s = 0; S.actT = 0; S.act = S.night ? 'sleepSit' : 'idle'; S.prev = cap(b); S.bl = 0; S.yaw0 = S.yaw; }
        else { k.sh = null; k.v.set(0, 0, 0); k.act = 'swim'; k.actT = 3 + R() * 6; }
      }
      return;
    }
    if (S.ph === 'turn') {
      // turn round on the spot towards the water before walking back
      const yaw0 = S.yawT0 === undefined ? (S.yawT0 = S.yaw === undefined ? S.yaw0 : S.yaw) : S.yawT0;
      let d2 = Math.atan2(-(S.entry.z - S.spot.z), S.entry.x - S.spot.x) - yaw0; d2 = Math.atan2(Math.sin(d2), Math.cos(d2));
      const dur = S.fast ? 0.4 * (0.4 + Math.abs(d2) / Math.PI) : 0.5 + Math.abs(d2) * 1.5 / 1.2, u = sm(0, dur, S.t), yaw = yaw0 + d2 * u;   // (11.12) calm: ≤ ~1.2 rad/s, 180° in ~3 s
      const a = Math.sin(S.t * 1.6 * 6.28) * 3;   // little steps while turning
      const p = basePose(kind, 'stand'); p.onGround = 1; p.feet = [[p.feet[0][0] + a, Math.max(0, a)], [p.feet[1][0] - a, Math.max(0, -a)]];
      const pose = S.prev ? blend(S.prev, normalize(b.sp, p), sm(0, Math.min(0.6, dur), S.t)) : p;
      show(b, pose, S.spot.x, S.spot.y, S.spot.z, yaw); S.yaw = yaw;
      if (u >= 1) { S.ph = 'back'; S.t = 0; S.s = 0; S.prev = cap(b); S.yawT0 = undefined; }
      return;
    }
    // stay: a chain of short activities on land (by day), or sleep (at night), blended into each other
    S.actT += dt;
    if (S.actT > S.actDur) {
      S.prev = cap(b); S.actT = 0; S.bl = 0;
      if (S.night) { S.act = R() < 0.7 ? S.act : (S.act === 'sleepSit' ? 'sleepLeg' : 'sleepSit'); S.actDur = 120 + R() * 280; if (R() < 0.15) S.act = 'shuffle'; }
      else { S.act = pickAct(); S.actDur = 8 + R() * 10; }
      if (S.act === 'shuffle') {
        // a few steps to a new place close by, clear of the others
        let to = null;
        for (let tr = 0; tr < 12 && !to; tr++) {
          const a2 = R() * 6.283, r2 = 0.4 + R() * 0.7, q2 = new V(S.spot.x + Math.cos(a2) * r2, 0, S.spot.z + Math.sin(a2) * r2);
          if (okGround(q2, env.avoid) && legClear(S.spot, q2) && ducks.every((o) => o === k || !o.sh || Math.hypot(o.sh.spot.x - q2.x, o.sh.spot.z - q2.z) > 0.55)) { q2.y = H(q2.x, q2.z); to = q2; }
        }
        if (to) { S.ph = 'move'; S.from = S.spot.clone(); S.to = to; S.s = 0; S.t = 0; S.yaw = S.yaw === undefined ? S.yaw0 : S.yaw; return; }
        S.act = S.night ? 'sleepSit' : 'idle';
      }
    }
    const sway = S.night ? 0 : 0.6 * Math.sin(S.t * 0.05 + k.ph);
    // (11.12) no snapping round on arrival: the heading turns at ≤ ~1.2 rad/s, stepping while it turns
    let dY = S.yaw0 + sway - (S.yaw === undefined ? S.yaw0 : S.yaw); dY = Math.atan2(Math.sin(dY), Math.cos(dY));
    const stepT = Math.max(-1.2 * dt, Math.min(1.2 * dt, dY)), yaw = (S.yaw === undefined ? S.yaw0 : S.yaw) + stepT; S.yaw = yaw;
    const turning = Math.abs(dY) > 0.15;
    const id = S.act === 'sleepSit' ? 'sit' : S.act === 'sleepLeg' ? 'oneleg' : ACTIONS[S.act] ? S.act : 'idle';
    const r = ACTIONS[id].f(kind, GP, S.actT + k.ph * 3, ORIGIN);
    let pose = r.p; pose.onGround = 1;
    if (turning) { const tp = basePose(kind, 'stand'), a3 = Math.sin(S.t * 1.6 * 6.28) * 3; tp.onGround = 1; tp.feet = [[tp.feet[0][0] + a3, Math.max(0, a3)], [tp.feet[1][0] - a3, Math.max(0, -a3)]]; pose = tp; }
    if (S.night) tuckPose(pose, sm(0.5, 3.5, S.actT) * (k.wakeA === undefined ? 1 : k.wakeA), k.tuckSide);
    if (S.prev && S.bl < 1) { S.bl = Math.min(1, S.bl + dt / 0.8); pose = blend(S.prev, normalize(b.sp, pose), sm(0, 1, S.bl)); }
    show(b, pose, S.spot.x, S.spot.y, S.spot.z, yaw);
  }
  // in the rain: into the reeds — a place among the stems (not the thickest) in water deep enough to float,
  // the island's reeds first
  function shelterSpot(from, cam) {
    let best = null, bs = 1e9;
    const beds = world.reedBeds || [];
    for (let tr = 0; tr < 300 && beds.length; tr++) {
      const bd = beds[Math.floor(R() * beds.length)], a = R() * 6.283, r = bd[2] * (0.2 + R() * 0.5);
      const x = bd[0] + Math.cos(a) * r, z = bd[1] + Math.sin(a) * r, h = H(x, z);
      if (h > -0.16 || h < -0.65) continue;
      const d = Math.hypot(x - from.x, z - from.z); if (d > 130) continue;
      if (cam && Math.hypot(x - cam.x, z - cam.z) < 10) continue;
      const sc = d - (isleNear(x, z) ? 30 : 0) + R() * 8;
      if (sc < bs) { bs = sc; best = new V(x, 0, z); best.kind = 'reedIn'; }
    }
    return best;
  }
  // at the night place on land: the flock walks out and settles side by side
  function landNight(cam, avoid) {
    const lr = leader.landRoost; if (!lr || leader.rainMode) return false;
    const tw = leader.p;
    const s0 = shoreSpot(lr.c, cam, 0.5, { night: true, grass: lr.isle && !lr.bar, rr: 5, avoid, toward: tw }) || shoreSpot(leader.p, cam, 2, { night: true, rr: 14, avoid, toward: tw }) || shoreSpot(leader.p, cam, 2, { rr: 14, avoid, toward: tw });
    if (!s0) return false;
    return startVisit(s0, true, avoid);
  }
  function goRoost(cam, rainy, avoid) {
    const L = leader; L.landRoost = null;
    if (rainy) { const s = shelterSpot(L.p, cam); if (s) { go(s, 'roost'); return; } }
    const ca = U.uCampA.value, ok = (r) => (!cam || Math.hypot(r.c.x - cam.x, r.c.z - cam.z) > 14) && Math.hypot(ca.x - r.c.x, ca.y - r.c.z) > 12 && Math.hypot(ca.z - r.c.x, ca.w - r.c.z) > 12 && (!avoid || avoid.every((q2) => Math.hypot(q2.x - r.c.x, q2.z - r.c.z) > 4));
    let best = null, bs = 1e9;
    for (const r of roosts) {
      if (!ok(r)) continue; // the island near the grass first, its bar next
      const sc = r.w.distanceTo(L.p) - (r.isle ? (r.bar ? 40 : 70) : 0) + R() * 25; if (sc < bs) { bs = sc; best = r; }
    }
    if (best && best.w.distanceTo(L.p) < 220) {
      const w = best.w.clone(); w.kind = 'land'; w.land = best; L.landRoost = best;
      if (w.distanceTo(L.p) > 35 && !anyAshore() && !rainy) { startFlight(w); L.afterFly = w; return; }
      go(w, 'roost'); return;
    }
    go(pickSpot(L.p, { night: true, cam, near: true }), 'roost');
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
    const avoid = env.avoid || null;
    const rainy = (env.rain || 0) > 0.35 || (env.storm || 0) > 0.3, dryNow = (env.rain || 0) < 0.15 && (env.storm || 0) < 0.15;
    if (wantNight && !night) {
      night = true; L.napped = false;
      // the day's walk on the shore ends; the flock goes to its night place
      if (L.st === 'shore') { recall(false); L.st = 'linger'; L.stT = 1e9; }
      if (L.st !== 'flee' && L.st !== 'fly') goRoost(cam, L.rainMode, avoid);
    }
    if (!wantNight && night) {
      night = false; L.dayT = 400; L.shoreAcc = 60; L.shoreCd = 60 + R() * 120; L.needLand = false;
      // morning: off the land and back into the water, each bird in its own time
      for (const k of ducks) if (k.sh && k.sh.night) k.sh.wakeAt = 5 + R() * 40;
      if (L.st === 'sleep' || L.st === 'roost') { L.st = 'wake'; L.stT = 45 + R() * 40; }
    }
    for (const k of ducks) if (k.sh && k.sh.wakeAt !== undefined && (k.sh.wakeAt -= dt) < 0 && k.sh.ph === 'stay') { k.sh.wakeAt = undefined; k.sh.prev = cap(birds[ducks.indexOf(k)]); k.sh.ph = 'turn'; k.sh.t = 0; }
    // rain and thunderstorms: into the reeds (from the shore too); when it is over, back to the usual day
    if (rainy && !L.rainMode) {
      L.rainMode = true;
      if (anyAshore()) recall(false);
      if (L.st !== 'flee' && L.st !== 'fly') {
        if (night) goRoost(cam, true, avoid);
        else { const sh = shelterSpot(L.p, cam); if (sh) go(sh, 'shelter'); }
      }
    }
    if (dryNow && L.rainMode) { L.rainMode = false; if (!night && (L.st === 'hide' || L.st === 'shelter')) { L.st = 'linger'; L.stT = 20 + R() * 40; L.home.copy(L.p); L.tgt.copy(L.p); } }
    // the day's share on the shore
    if (L.dayT === undefined) { L.dayT = 400; L.shoreAcc = 60; }
    if (!night) { L.dayT += dt; if (ducks.some((k) => k.sh && !k.sh.night && k.sh.ph !== 'go')) L.shoreAcc += dt; }
    L.wary = Math.max(0, L.wary - dt);
    // alarm: swim off when the player comes closer than 4-5 m (3 m if he crouches or stands still); wakes a sleeping flock
    const fleeR = env.calm ? 3 : 4 + (N.n2(t * 0.02, 5.5) * 0.5 + 0.5);
    // the player right next to the flock by day: up into the air, off to another place
    if (cam && dmin < 2.6 && !night && L.st !== 'fly' && !anyAshore()) {
      const f = pickSpot(L.p, { cam, away: tv.set(L.p.x - cam.x, 0, L.p.z - cam.z).clone() });
      if (f && f.distanceTo(L.p) > 20) { startFlight(f); L.wary = 30 + R() * 20; L.fleeFrom = new V(cam.x, 0, cam.z); startPanic(L.p.x, L.p.z, env); }
    }
    if (cam && dmin < fleeR && L.st !== 'flee' && L.st !== 'fly') {
      const f = fleeSpot(L.p, cam); if (f) {
        go(f, 'flee'); L.stT = 15; L.wary = 20 + R() * 20; L.fleeFrom = new V(cam.x, 0, cam.z);
        startPanic(L.p.x, L.p.z, env);   // (11.12) always, not 65%
        for (const k of ducks) { k.act = 'swim'; k.actT = 6 + R() * 6; k.tuck = Math.min(k.tuck, 0.3); }
      }
    }
    const alertNow = cam && dmin < 10 + 2 * (N.n2(t * 0.03, 8.1) * 0.5 + 0.5) + (L.wary > 0 ? 3 : 0);
    // ducks on land with the player coming: the alarm calls start on the shore already
    L.alarmQ = Math.max(0, (L.alarmQ || 0) - dt);
    const onLand = ducks.filter((k) => k.sh && k.sh.ph !== 'go');
    if (alertNow && onLand.length && L.alarmQ <= 0 && env.quack) { L.alarmQ = 25; env.quack(onLand[0].p.x, onLand[0].p.z, 4 + Math.floor(R() * 4), 1); }
    // the birds on land bolt for the water (the moment the alarm sends them off): the loud series and the calls on the run
    const bolting = onLand.length && (L.st === 'flee' || L.alert > 0.6);
    if (bolting && !L.boltLand) startPanic(onLand[0].p.x, onLand[0].p.z, env);
    L.boltLand = !!bolting;
    panicStep(dt, env);
    // by day a player right next to them sends the ducks on land straight up into the air (at night they run to the water)
    if (cam && !night && L.st !== 'fly' && onLand.some((k) => Math.hypot(k.p.x - cam.x, k.p.z - cam.z) < 5)) flushFromLand(cam, env);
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
        // flown to the night place: the last metres on the water, then out onto the land
        if (L.afterFly) { const w = L.afterFly; L.afterFly = null; if (night && L.landRoost) { go(w, 'roost'); L.landRoost = w.land; } }
      }
    } else if (L.st === 'flee') {
      moving = d > 1; lsp = 0.95;
      if (!moving || L.stT < 0) {
        // keep going if the player is still close, else settle down warily
        if (cam && dmin < 7) { const f = fleeSpot(L.p, cam); if (f && f.distanceTo(L.p) > 2) { go(f, 'flee'); L.stT = 12; } else { L.st = 'linger'; L.stT = 20; L.home.copy(L.p); L.tgt.copy(L.p); } }
        // settle down warily where they are (at night: wait 1-2 min, then go back to sleep)
        else { L.st = 'linger'; L.stT = night ? 60 + R() * 60 : 30 + R() * 40; L.home.copy(L.p); L.tgt.copy(L.p); }
      }
    } else if (L.st === 'shore') {
      // part of the flock is on land; the rest potters about at the water's edge
      moving = d > 0.8; lsp = 0.15;
      if ((L.stT < 0 || alertNow || L.rainMode) && !L.recalled) { L.recalled = true; recall(alertNow); }
      if (!anyAshore()) { L.recalled = false; L.st = 'linger'; L.stT = 30 + R() * 60; L.home.copy(L.p); L.tgt.copy(L.p); L.shoreCd = 60 + R() * 90; }
    } else if (L.st === 'sleep') {
      if (L.needLand && !anyAshore()) { L.needLand = false; landNight(cam, avoid); }
    } else if (L.st === 'hide') {
      // sitting out the rain among the reeds
      moving = false;
    } else if (L.st === 'travel' || L.st === 'roost' || L.st === 'shelter') {
      moving = d > 1.2; lsp = (L.st === 'travel' ? 0.32 : 0.45) * (0.8 + 0.4 * (N.n2(t * 0.05 + L.ph, 3.1) * 0.5 + 0.5));
      if (alertNow) lsp *= 0.6;
      if (!moving) {
        if (L.st === 'roost') {
          L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.tgt.clone(); L.roostP.kind = L.tgtKind; L.roostP.side = L.tgtSide; L.roostP.land = L.landRoost;
          L.needLand = true;   // walks out once everyone is back from the day's walk
        } else if (L.st === 'shelter') { L.st = 'hide'; L.home.copy(L.p); }
        else { L.st = 'linger'; L.stT = 80 + R() * 160; L.home.copy(L.p); if (L.toBeach) { L.toBeach = false; L.shoreCd = 3 + R() * 5; } }
        L.visits.push([t, L.p.x, L.p.z]);
      }
      // full dark and still far from the roost: settle at the nearest shore instead
      if (L.st === 'roost' && env.night > 0.9 && d > 25 && !L.napped && !L.landRoost) { L.napped = true; const c = shoreNear(L.p, 25); if (c) { go(c, 'roost'); L.landRoost = null; } }
      // no progress for a long time (blocked) -> another place; going to roost: close enough is good enough
      L.prog += dt; L.roostT = L.st === 'roost' ? (L.roostT || 0) + dt : 0;
      if (L.st === 'roost' && (L.roostT > (L.landRoost ? 400 : 150) || (!L.landRoost && env.night > 0.95 && L.roostT > 40 && d > 15)) && !L.napped) { L.napped = true; L.landRoost = null; const c = shoreNear(L.p, 20); if (c) go(c, 'roost'); else { L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.p.clone(); } }
      if (L.prog > (L.st === 'roost' ? 20 : 40)) {
        if (L.p.distanceTo(L.progP) < 4) {
          if (L.st === 'roost' && (d < (L.landRoost ? 14 : 8) || L.napped)) { L.st = 'sleep'; L.home.copy(L.p); L.roostP = L.tgt.clone(); L.roostP.kind = L.tgtKind; L.roostP.land = L.landRoost; L.needLand = true; }
          else if (L.st === 'shelter') { L.st = 'hide'; L.home.copy(L.p); }
          else { go(pickSpot(L.p, { night, cam }), L.st); L.landRoost = null; }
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
        if (L.rainMode || !rp) goRoost(cam, L.rainMode, avoid);
        else if (rp.land && far(rp.land.c) && far(rp)) { go(rp, 'roost'); L.landRoost = rp.land; }
        else if (rp.land) goRoost(cam, false, avoid);
        else {
          let nt = far(rp) ? rp : null;
          if (!nt && rp.kind === 'bar') { const alt = barRoost(-rp.side); if (alt && far(alt)) nt = alt; }
          go(nt || pickSpot(L.p, { night: true, cam }), 'roost'); L.landRoost = null;
        }
      } else if (L.stT < 0 && !alertNow && L.rainMode) {
        const sh = shelterSpot(L.p, cam); if (sh) go(sh, 'shelter'); else L.stT = 20;
      } else if (L.stT < 0 && !alertNow) {
        if (anyAshore()) { for (const k of ducks) if (k.sh && k.sh.ph === 'stay') { k.sh.ph = 'turn'; k.sh.t = 0; } L.stT = 5; }
        else {
          const f = pickSpot(L.p, { cam, away: L.wary > 0 && L.fleeFrom ? tv.set(L.p.x - L.fleeFrom.x, 0, L.p.z - L.fleeFrom.z) : null });
          if (!night && f.distanceTo(L.p) > 35 && R() < 0.75) startFlight(f); else go(f, 'travel');
        }
      }
      // going ashore by day: about a fifth of the daylight, mostly the island's shores; when there is no gentle
      // shore at hand, the flock first swims over to one
      L.shoreCd = (L.shoreCd === undefined ? 40 + R() * 60 : L.shoreCd) - dt;
      if (L.shoreCd < 0 && !night && !L.rainMode && !alertNow && !anyAshore() && L.shoreAcc + 40 < 0.2 * L.dayT) {
        L.shoreCd = 25 + R() * 20;
        const s0 = shoreSpot(L.home, cam, 2, { avoid, toward: L.p });
        if (s0 && (isleNear(s0.spot.x, s0.spot.z) || R() < 0.6) && startVisit(s0, false, avoid)) {
          L.st = 'shore'; L.stT = 60 + R() * 120; L.recalled = false;
          const w = s0.entry.clone().addScaledVector(s0.dir, -1.2); if (H(w.x, w.z) < -0.2) L.tgt.copy(w); else L.tgt.copy(L.p);
        } else {
          let best = null, bs = 1e9;
          for (const b2 of beaches) {
            const dd = b2.w.distanceTo(L.p); if (dd > 110 || (cam && Math.hypot(b2.w.x - cam.x, b2.w.z - cam.z) < 14)) continue;
            const sc = dd - (b2.isle ? 40 : 0); if (sc < bs) { bs = sc; best = b2; }
          }
          if (best) { go(best.w, 'travel'); L.toBeach = true; }
        }
      }
    } else if (L.st === 'wake') {
      if (L.stT < 0 && !anyAshore()) go(pickSpot(L.p, { cam }), 'travel');
    }
    // the player walking up to where the flock is heading: pick another place
    if (cam && (L.st === 'travel' || L.st === 'roost' || L.st === 'shelter') && Math.hypot(L.tgt.x - cam.x, L.tgt.z - cam.z) < (L.st === 'travel' ? 6 : 9)) {
      if (L.st === 'roost') goRoost(cam, L.rainMode, avoid); else if (L.st === 'shelter') { const sh = shelterSpot(L.p, cam); if (sh) go(sh, 'shelter'); } else go(pickSpot(L.p, { cam }), 'travel');
    }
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
    const sleeping = L.st === 'sleep', fleeing = L.st === 'flee', alert = L.alert, rest = sleeping || L.st === 'hide';
    const side = new V(-leader.dir.z, 0, leader.dir.x);
    // look direction toward the player (alert heads turn to him now and then)
    // (11.12) never through one another on the water: two closer than 0.45 m are eased apart (only into water)
    {
      const onW = (k) => !(k.fly && k.fly.ph !== 'spread') && (!k.sh || k.sh.ph === 'go');
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = ducks[i], c = ducks[j], wa = onW(a), wc = onW(c);
        if ((a.fly && a.fly.ph !== 'spread') || (c.fly && c.fly.ph !== 'spread') || (!wa && !wc)) continue;
        const dx = a.p.x - c.p.x, dz = a.p.z - c.p.z, d = Math.hypot(dx, dz), r = 0.45;
        if (d < r) {
          // two swimmers share the step; a swimmer next to one walking or standing ashore makes all the room itself
          const ux = d > 1e-4 ? dx / d : Math.cos(i * 2.4), uz = d > 1e-4 ? dz / d : Math.sin(i * 2.4), m0 = Math.min(r - d, 0.6 * dt + (r - d) * 0.5);
          const ka = wa && wc ? 0.5 : wa ? 1 : 0, kc = wa && wc ? 0.5 : wc ? 1 : 0;
          if (ka && H(a.p.x + ux * m0 * ka, a.p.z + uz * m0 * ka) < -0.08) { a.p.x += ux * m0 * ka; a.p.z += uz * m0 * ka; }
          if (kc && H(c.p.x - ux * m0 * kc, c.p.z - uz * m0 * kc) < -0.08) { c.p.x -= ux * m0 * kc; c.p.z -= uz * m0 * kc; }
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const k = ducks[i];
      // in the air, or on the shore: own motion, not the flock's swimming
      if (i < 6) U.uBirdW.value[i].set(0, 0, 0, 0);
      if (k.fly && k.fly.ph !== 'spread') { flyStep(k, i, dt, t, env); if (i < 6) U.uDuck.value[i].set(0, 0, 0, 0); continue; }
      if (k.sh && k.sh.ph !== 'go') { shoreStep(k, i, dt, t, env, fleeing || alert > 0.6); if (i < 6) U.uDuck.value[i].set(0, 0, 0, 0); continue; }
      // personal place in the group: a slowly wandering offset around the leader, sometimes a straggler drifts off;
      // alert or fleeing birds bunch up, sleeping ones lie close together
      k.offTime -= dt;
      if (k.offTime <= 0) {
        if (rest) { const a = R() * 6.28, r = 0.35 + R() * 0.25 * n; k.stray = 0; k.offT.set(Math.cos(a) * r, 0, Math.sin(a) * r); k.offTime = 40 + R() * 60; }
        else if (alert > 0.5 || fleeing) { k.stray = 0; k.offT.set((R() - 0.5) * 1.4, 0, -0.3 - R() * (0.4 + i * 0.25)); k.offTime = 4 + R() * 5; }
        else if (!night && R() < 0.22) { k.stray = 1; k.offT.set((R() < 0.5 ? -1 : 1) * (2.2 + R() * 2), 0, -(R() * 2.5)); k.offTime = 10 + R() * 12; }
        else { k.stray = 0; k.offT.set((R() - 0.5) * 2.2, 0, -0.4 - R() * (0.6 + i * 0.35)); k.offTime = 6 + R() * 10; }
      }
      if ((alert > 0.5 || fleeing) && k.stray) { k.stray = 0; k.offTime = 0; }
      k.off.lerp(k.offT, Math.min(1, dt * (fleeing ? 0.6 : 0.15)));
      let goal = rest ? leader.home.clone().add(k.off) : leader.p.clone().addScaledVector(side, k.off.x).addScaledVector(leader.dir, k.off.z);
      if (i === 0 && n > 1 && !rest) goal.lerp(leader.p, 0.6);
      if (k.fly) goal = k.fly.spreadP.clone(); else if (k.sh) goal = k.sh.entry.clone(); else if (leader.st === 'fly' && k.landP) goal = k.landP.clone();
      // (11.12) the flock is ashore and this one stayed on the water: it keeps well out from the edge, near its place
      if (k.stayOut && !k.sh && !k.fly) { if (!anyAshore()) k.stayOut = null; else goal = k.stayOut.clone().add(new V(Math.sin(t * 0.07 + k.ph) * 1.2, 0, Math.cos(t * 0.05 + k.ph) * 1.2)); }
      // cut off from the goal by land: head for the furthest point of the leader's trail that is in plain sight
      k.viaT -= dt;
      if (k.viaT <= 0) {
        k.viaT = 0.5 + R() * 0.3; k.via = null;
        const gx = goal.x - k.p.x, gz = goal.z - k.p.z, gd = Math.hypot(gx, gz);
        if (gd > 2.5 && !k.sh && !clear(k.p.x, k.p.z, gx / gd, gz / gd, gd)) {
          field(rest ? leader.home : leader.p, t); k.via = wayOut(k.p);
        }
      }
      if (k.via) goal = k.via.clone();
      // desired velocity: steer to the goal, keep personal pace, avoid crowding
      const des = tv.subVectors(goal, k.p);
      const dist = des.length();
      const catchUp = dist > 1.5 ? (fleeing ? 2.2 : 1.6) : 1;
      k.sp = 0.85 + 0.3 * N.n2(t * 0.08 + k.ph, 7.7);
      const kr = rest && !k.sh;                       // a duck on its way ashore does not dawdle
      const vmax = fleeing ? 1.25 : kr ? 0.08 : 0.55;
      let want = Math.min(vmax, dist * (kr ? 0.15 : 0.35)) * k.sp * catchUp;
      if (k.act === 'upend' || k.act === 'dabble') want *= 0.1;
      if (dist > 1e-3) des.multiplyScalar(want / dist); else des.set(0, 0, 0);
      des.addScaledVector(leader.v, dist < 1.5 ? 0.6 : 0.2);
      // a duck the player has walked right up to shies away at once, without waiting for the flock
      if (env.cam) { const ex = k.p.x - env.cam.x, ez = k.p.z - env.cam.z, ed = Math.hypot(ex, ez); if (ed < 4.5 && ed > 1e-3) { const f = (4.5 - ed) / 4.5 * 1.4; des.x += ex / ed * f; des.z += ez / ed * f; } }
      // a snake swimming at the surface: the duck moves off to the side (no takeoff: it is not a danger, just a nuisance);
      // one heading straight at it makes it paddle off quickly, with a quack now and then
      if (env.snakes) for (const pts of env.snakes) for (const q of pts) {
        const ex = k.p.x - q.x, ez = k.p.z - q.z, ed = Math.hypot(ex, ez); if (ed > 1.2 || ed < 1e-3) continue;
        let f = (1.2 - ed) / 1.2 * 1.3;
        if (q.head) { const hx = Math.cos(q.th), hz = Math.sin(q.th); if ((-ex * hx - ez * hz) / ed < -0.7 && ed < 0.9) { f *= 1.8; k.snakeQ = (k.snakeQ || 0) - dt; if (k.snakeQ <= 0 && env.quack) { k.snakeQ = 20; if (R() < 0.5) env.quack(k.p.x, k.p.z, 2, 0.7); } } }
        // sideways off the snake's way rather than straight ahead of it
        des.x += ex / ed * f; des.z += ez / ed * f; k.snakeNear = 1.5;
      }
      // (11.12) not on its way ashore: no paddling about in the very shallows — water under 0.25 m pushes it out
      // gently toward deeper water (instead of sliding along the edge)
      if (!k.sh) {
        const h0 = H(k.p.x, k.p.z);
        if (h0 > -0.3) { const gx = H(k.p.x + 0.5, k.p.z) - H(k.p.x - 0.5, k.p.z), gz = H(k.p.x, k.p.z + 0.5) - H(k.p.x, k.p.z - 0.5), gl = Math.hypot(gx, gz); if (gl > 1e-4) { const f = Math.min(1, (h0 + 0.3) / 0.25) * 0.35; des.x -= gx / gl * f; des.z -= gz / gl * f; } }
      }
      const sep = rest ? 0.38 : 0.55;
      for (let j = 0; j < n; j++) {
        if (j === i) continue; const o = ducks[j], dx = k.p.x - o.p.x, dz = k.p.z - o.p.z, dd = Math.hypot(dx, dz);
        if (dd < sep && dd > 1e-4) { const f = (sep - dd) / sep * 0.5; des.x += dx / dd * f; des.z += dz / dd * f; }
      }
      // accelerate toward the desired velocity (hard paddling when fleeing)
      if (k.snakeNear > 0) k.snakeNear -= dt;
      const acc = (fleeing || k.snakeNear > 0 || (env.cam && Math.hypot(k.p.x - env.cam.x, k.p.z - env.cam.z) < 4.5) ? 1.4 : 0.35) * dt; tv.set(des.x - k.v.x, 0, des.z - k.v.z); const al = tv.length(); if (al > acc) tv.multiplyScalar(acc / al);
      k.v.add(tv);
      const spd = k.v.length();
      // strokes: speed pulses slightly with each paddle
      k.stroke += dt * (4.5 + spd * 9);
      const pulse = 1 + 0.12 * Math.sin(k.stroke) * Math.min(1, spd / 0.15);
      const nx = k.p.x + k.v.x * pulse * dt, nz = k.p.z + k.v.z * pulse * dt;
      const hn = H(nx, nz), h0 = H(k.p.x, k.p.z);
      // never paddle into a snake: a step that brings the duck within 0.4 m of one (and closer) is not taken
      const snk = (x, z) => { let m = 9; if (env.snakes) for (const pts of env.snakes) for (const q of pts) m = Math.min(m, Math.hypot(q.x - x, q.z - z)); return m; };
      const sBlock = env.snakes && env.snakes.length && snk(nx, nz) < 0.4 && snk(nx, nz) < snk(k.p.x, k.p.z);
      if (sBlock) k.v.multiplyScalar(0.6);
      else if (hn < -0.08 || hn < h0 - 1e-4) { k.p.x = nx; k.p.z = nz; }
      else { // slide along the shore: the nearest turn of the heading that is open water
        let moved = false;
        for (const da of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
          const c = Math.cos(da), sn = Math.sin(da), vx = (k.v.x * c - k.v.z * sn) * pulse * dt, vz = (k.v.x * sn + k.v.z * c) * pulse * dt;
          if (H(k.p.x + vx, k.p.z + vz) < -0.08) { k.p.x += vx; k.p.z += vz; k.v.set(vx / (pulse * dt), 0, vz / (pulse * dt)); moved = true; break; }
        }
        if (!moved) k.v.multiplyScalar(0.5);
      }
      // heading turns smoothly toward the motion (a sleeping bird turns very slowly)
      if (spd > (kr ? 0.02 : 0.04)) {
        const ty = Math.atan2(-k.v.z, k.v.x); let dy = ty - k.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const tr = (fleeing ? 2.2 : kr ? 0.15 : 1.1) * dt;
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
        if (Math.hypot(k.sh.entry.x - k.p.x, k.sh.entry.z - k.p.z) < 0.4 && k.sh.t >= (k.sh.wait || 0)) { k.sh.ph = 'out'; k.sh.t = 0; k.sh.s = 0; k.sh.leg = 0; }
        else if (k.sh.t > 40 + (k.sh.wait || 0) || fleeing) { if (dlog.length < 50) dlog.push('go timeout ' + leader.st); k.sh = null; }
      }
      // activities: look around, preen, dabble, tail-up feeding (not when alert, fleeing or asleep)
      k.actT -= dt;
      const busy = alert > 0.4 || fleeing || rest || night;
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
        U.uBirdW.value[i].set(k.p.x, k.p.z, k.yaw, k.upAmt > 0.5 ? 0 : 1);
      }
    }
    for (let i = n; i < 6; i++) { U.uDuck.value[i].set(0, 0, 0, 0); U.uBirdW.value[i].set(0, 0, 0, 0); }
  }
  function dispose() {
    for (const b of birds) { b.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); scene.remove(b.root); }
    for (const v of U.uDuck.value) v.set(0, 0, 0, 0);
    for (let i = 0; i < 6; i++) U.uBirdW.value[i].set(0, 0, 0, 0);
  }
  return { meshes, birds, debug: { dlog, fly: (x, z) => startFlight(new V(x, 0, z)), landNight, beaches, roosts, shoreSpot, startVisit, goRoost, shelterSpot, isleNear } , update, dispose, pos: () => leader.p, dir: () => leader.dir, list: () => ducks, leader, get state() { return leader.st; } };
}
