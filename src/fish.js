import * as THREE from 'three';
import { fishMesh, FISH_KINDS } from './fishmodel.js';
import { U } from './shaders.js';

// Fish in the river (11.12): a school of 8 carp round the island and 3 roach.
// Carp: one school, its modes change smoothly — deep (1-2 m, slow, hardly visible), rising, feeding at the surface,
// standing in the shallows by the reeds, going back down. Every fish has its own tail beat, pace, phase, kick-and-glide
// rhythm, lag in the turns and a little wander, so no two copy each other. Feeding: the fish nearly stops, tilts head
// up 25-40°, sips from the surface (a small ring, like a raindrop), levels off and moves on; each in its own time.
// Roach: alone, shallow; now and then one leaps clear of the water in an arc and goes back in head first.
// Nothing turns or speeds up sharply: turns ≤ ~25°/s, gentle acceleration.
const V = THREE.Vector3, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export function createFish(world, Q, scene) {
  const H = world.H, R = Math.random, depthAt = (x, z) => -H(x, z);
  const group = new THREE.Group(); scene.add(group);
  // (11.12) under the water like everything else (like the grass snake): drawn before the water, whose clearness
  // follows the depth of the bed; the fish itself takes on the colour of the water body with its depth (gentler than
  // the snake: ~15% at 10 cm, ~40% at 0.5 m, ~70% at 1 m; deeper the water hides it anyway)
  const fog = { value: new THREE.Color() };
  const tint = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFishFog = fog;
      // (0.0.93) the ground fog and the night fog (0.0.85 / 0.0.92) need their uniforms here: the fixed cache key below kept
      // the program from being rebuilt when main.js's fogMats() added them, so the fish took only the far fog: dark shapes
      for (const k of ['uHF', 'uHFS', 'uHFW', 'uNFog', 'uNFogC', 'uHFL']) sh.uniforms[k] = U[k];
      sh.vertexShader = 'varying float vFishY;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vFishY = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'varying float vFishY; uniform vec3 uFishFog;\n' + sh.fragmentShader.replace('#include <tonemapping_fragment>',
        `  { float d = max(-vFishY, 0.0), k = d < 0.1 ? d * 1.5 : (d < 0.5 ? 0.15 + (d - 0.1) * 0.625 : min(0.75, 0.4 + (d - 0.5) * 0.6));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, uFishFog, k); }
#include <tonemapping_fragment>`);
    };
    m.customProgramCacheKey = () => 'fishtint-hf';
    return m;
  };
  const NC = 8, NR = 4, LC = 0.5, LR = 0.25;   // roach: 3 living by the island + 1 that leaps near the player
  // the carp's upper outline (back and dorsal fin) as (u back from the snout, height above it), in body lengths: how
  // high the back stands over the mouth when the fish tilts its head up by p — the back must stay under the surface
  const CK = FISH_KINDS.carp, topPts = CK.prof.filter((r) => r[0] < 0.75).map((r) => [r[0], r[2] + r[1]]).concat(CK.trace ? CK.trace.dorsal.filter((q) => q[0] < 0.75) : []);
  const crest = (p) => { let m = 0; for (const [u, y] of topPts) m = Math.max(m, -u * Math.sin(p) + y * Math.cos(p)); return m; };
  const carpM = fishMesh('carp', NC, tint), roachM = fishMesh('roach', NR, tint);
  group.add(carpM, roachM);

  // ---- places in the water round the island ----
  const deepPts = [], feedPts = [], reedPts = [], roachPts = [], flatPts = [];
  for (let x = -45; x <= 80; x += 1.5) for (let z = world.zc0 - 36; z <= world.zc0 + 36; z += 1.5) {
    const d = depthAt(x, z), e = world.islandE(x, z); if (d <= 0) continue;
    if (d > 1.8 && e < 2.6) deepPts.push([x, z]);
    if (d > 0.6 && d < 1.1 && e < 2.0) feedPts.push([x, z]);   // (11.12) feeding at the surface only over 0.6-1.1 m: the water is clear enough there
    if (d > 0.5 && d < 1.6 && e < 1.7) roachPts.push([x, z]);
    if (d > 0.45 && d < 0.8 && e < 1.6) flatPts.push([x, z]);   // warm flats round the island
  }
  for (const [bx, bz, br] of world.reedBeds) {
    if (world.islandE(bx, bz) > 1.8) continue;
    for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, r = br + 1.5 + R() * 1.5, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r, d = depthAt(x, z); if (d > 0.45 && d < 0.95) reedPts.push([x, z]); }
  }
  if (!deepPts.length) deepPts.push(...feedPts);
  reedPts.push(...flatPts);   // (11.12) the shallows: by the reeds and on the flats
  if (!reedPts.length) reedPts.push(...feedPts);
  // a straight swim between two points stays in water at least 0.5 m deep
  const clearPath = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1.5); for (let i = 1; i <= n; i++) { const t = i / n; if (depthAt(lerp(x0, x1, t), lerp(z0, z1, t)) < 0.5) return false; } return true; };
  const pickFrom = (list, from, maxD = 40) => {
    let best = null;
    for (let k = 0; k < 40; k++) { const q = list[Math.floor(R() * list.length)], d = Math.hypot(q[0] - from.x, q[1] - from.z); if (d < 3 || d > maxD) continue; if (clearPath(from.x, from.z, q[0], q[1])) return new V(q[0], 0, q[1]); if (!best) best = q; }
    let nb = null, nd = 1e9; for (const q of list) { const d = Math.hypot(q[0] - from.x, q[1] - from.z); if (d < nd && clearPath(from.x, from.z, q[0], q[1])) { nd = d; nb = q; } }
    const q = nb || best || list[0]; return new V(q[0], 0, q[1]);
  };

  // ---- the carp school ----
  const start = deepPts[Math.floor(R() * deepPts.length)];
  const G = { p: new V(start[0], 0, start[1]), wp: null, mode: 'deep', modeT: 30 + R() * 40, y: -1.4, speed: 0.2 };
  G.wp = pickFrom(deepPts, G.p);
  const MODE = { deep: { y: -1.5, sp: 0.2, list: deepPts }, feed: { y: -0.3, sp: 0.07, list: feedPts }, reed: { y: -0.35, sp: 0.1, list: reedPts }, flee: { y: -1.6, sp: 0.45, list: deepPts } };
  const carp = Array.from({ length: NC }, () => {
    const p = new V(G.p.x + (R() - 0.5) * 3, -1.3 - R() * 0.3, G.p.z + (R() - 0.5) * 3);
    return {
      p, yaw: R() * 6.28, hdS: 0, pitch: 0, v: 0.18, vy: 0, turn: 0, ph: R() * 6.28, amp: 0.05,
      len: LC * (0.86 + R() * 0.28), fqK: 0.88 + R() * 0.24, vK: 0.92 + R() * 0.16, lag: 0.3 + R() * 0.7,
      wob: R() * 100, off: new V((R() - 0.5) * 2, (R() - 0.5) * 0.3, (R() - 0.5) * 2), offT: R() * 10,
      kick: 1, kgT: 1 + R() * 3, fd: { st: 'cruise', t: 0, next: 2 + R() * 8, P: 0.5 }, bend: 0,
    };
  });
  carp.forEach((f) => { f.hdS = f.yaw; });

  function schoolStep(dt, env) {
    const night = env.night > 0.5, wet = (env.rain || 0) > 0.25 || (env.storm || 0) > 0.3;
    // the player wading close or standing at the edge right over the school: it goes down and away
    const cam = env.cam;
    let cx = 0, cz = 0; for (const f of carp) { cx += f.p.x; cz += f.p.z; } cx /= NC; cz /= NC;
    if (cam && G.mode !== 'flee' && G.mode !== 'deep' && Math.hypot(cam.x - cx, cam.z - cz) < 3.5 && cam.y - Math.max(0, H(cam.x, cam.z)) < 2.5) {
      G.mode = 'flee'; G.modeT = 20 + R() * 15; G.wp = pickFrom(deepPts, G.p, 30);
      const ax = cx - cam.x, az = cz - cam.z, al = Math.hypot(ax, az) || 1; let best = null, bs = -1e9;
      for (let k = 0; k < 30; k++) { const q = deepPts[Math.floor(R() * deepPts.length)], dx = q[0] - cx, dz = q[1] - cz, d = Math.hypot(dx, dz); if (d < 6 || d > 35) continue; const sc = (dx * ax + dz * az) / (d * al) - d * 0.01; if (sc > bs && clearPath(cx, cz, q[0], q[1])) { bs = sc; best = q; } }
      if (best) G.wp = new V(best[0], 0, best[1]);
    }
    // (11.12) a place in the shallows is reached first (deep and at a travelling pace), only then its time runs
    const site = G.mode === 'feed' || G.mode === 'reed';
    if (!site || G.arrived) G.modeT -= dt;
    if (G.modeT <= 0) {
      // next mode: by day the school rises to feed or comes to the reeds now and then; at night, in rain or storm it stays deep
      const was = G.mode; let m = 'deep';
      // (11.12) by day the school is mostly to be seen: in the shallows or feeding at the surface (≥ ~60% of the time)
      if (!night && !wet && was === 'deep') { const r = R(); m = r < 0.45 ? 'feed' : r < 0.9 ? 'reed' : 'deep'; }
      else if (!night && !wet && was === 'feed') m = R() < 0.5 ? 'reed' : 'deep';
      else if (!night && was === 'reed') m = 'deep';
      else if (night && was === 'deep' && R() < 0.15) m = 'reed';
      G.mode = m; G.modeT = m === 'deep' ? (night || wet ? 40 + R() * 80 : 20 + R() * 25) : m === 'feed' ? 45 + R() * 75 : m === 'reed' ? 60 + R() * 90 : 30;
      G.wp = pickFrom(MODE[m].list, G.p, m === 'feed' || m === 'reed' ? 25 : 40); G.arrived = false; G.home = null;
    }
    if (wet && G.mode === 'feed') G.modeT = Math.min(G.modeT, 1);
    const M = MODE[G.mode];
    const dx = G.wp.x - G.p.x, dz = G.wp.z - G.p.z, d = Math.hypot(dx, dz);
    // on the way to the place: 0.35-0.45 m/s, deep; the last 4-6 m it slows and rises, and the place is reached
    const travelling = site && !G.arrived;
    G.travT = travelling ? (G.travT || 0) + dt : 0;
    if (travelling && (d < 5 || G.travT > 100)) { G.arrived = true; G.home = G.wp.clone(); for (const f of carp) f.offT = Math.min(f.offT, R() * 2); }
    const spT = travelling ? (d > 6 ? 0.4 : lerp(M.sp, 0.4, d / 6)) : M.sp;
    G.speed = lerp(G.speed, spT, Math.min(1, dt * 0.35));
    // up toward the surface only over shallow enough water (≤ ~1.25 m), quicker once the place is near (8-12 s)
    const dG = depthAt(G.p.x, G.p.z), yWant = site && (dG > 1.25 || (travelling && d > 6)) ? -Math.min(1.2, Math.max(0.5, dG - 0.4)) : M.y;
    G.y = lerp(G.y, yWant, Math.min(1, dt * (site && !travelling ? 0.28 : 0.08)));
    // the school's point moves toward its waypoint a little slower than the fish swim; a new one when there (on the
    // place: within ~6 m of it, so the school stays over the shallows)
    if (d < 1.5) G.wp = site && G.home ? (() => { for (let k = 0; k < 20; k++) { const q = M.list[Math.floor(R() * M.list.length)]; if (Math.hypot(q[0] - G.home.x, q[1] - G.home.z) < 6 && clearPath(G.p.x, G.p.z, q[0], q[1])) return new V(q[0], 0, q[1]); } return G.home.clone(); })() : pickFrom(M.list, G.p, 40);
    else { const s = Math.min(d, G.speed * 0.85 * dt); G.p.x += dx / d * s; G.p.z += dz / d * s; }
  }

  function carpStep(f, dt, t, env) {
    const L = f.len, feeding = G.mode === 'feed';
    // own place round the school's point; wider while feeding; now and then one strays and catches up
    f.offT -= dt;
    if (f.offT < 0) {
      f.offT = 8 + R() * 14; const s = feeding ? 3.2 : 2.0, onSite = (G.mode === 'feed' || G.mode === 'reed') && G.arrived;
      // on the feeding place every fish takes a spot with 0.6-1.2 m of water under it (0.45-1.0 by the reeds)
      for (let k = 0; k < 12; k++) {
        const stray = !onSite && R() < 0.12 ? 2.2 : 1; f.off.set((R() - 0.5) * s * stray, (R() - 0.5) * 0.3, (R() - 0.5) * s * stray);
        if (!onSite) break; const dd = depthAt(G.p.x + f.off.x, G.p.z + f.off.z);
        if (feeding ? dd > 0.6 && dd < 1.2 : dd > 0.45 && dd < 1.0) break;
        if (k === 11) f.off.multiplyScalar(0.2);
      }
    }
    const gx = G.p.x + f.off.x, gz = G.p.z + f.off.z;
    let dx = gx - f.p.x, dz = gz - f.p.z; const dist = Math.hypot(dx, dz);
    // neighbours: room (also in depth) and swimming the way the others swim
    let ax = 0, az = 0, sx = 0, sz = 0, cnt = 0;
    for (const g of carp) {
      if (g === f) continue;
      const ex = f.p.x - g.p.x, ez = f.p.z - g.p.z, dd = Math.hypot(ex, ez), d3 = Math.hypot(dd, (f.p.y - g.p.y) * 1.5), room = 1.7 * LC;
      if (d3 < room && dd > 1e-3) { const k = (room - d3) / room; sx += ex / dd * k * 2.5; sz += ez / dd * k * 2.5; }
      if (dd < 3) { const w = 1 - dd / 3; ax += Math.cos(g.yaw) * w; az -= Math.sin(g.yaw) * w; cnt += w; }
    }
    if (dist > 1e-3) { dx /= dist; dz /= dist; }
    const w = Math.min(1, dist / 1.5);
    let hx = dx * w * 0.8 + sx + (cnt ? ax / cnt * 1.1 : 0), hz = dz * w * 0.8 + sz + (cnt ? az / cnt * 1.1 : 0);
    if (Math.hypot(hx, hz) < 1e-3) { hx = Math.cos(f.yaw); hz = -Math.sin(f.yaw); }
    // shallows ahead: turn early toward deeper water
    const la = 1.2 + f.v * 3, need = 0.35 + L * 0.3;
    if (depthAt(f.p.x + Math.cos(f.yaw) * la, f.p.z - Math.sin(f.yaw) * la) < need) {
      const dl = depthAt(f.p.x + Math.cos(f.yaw + 0.8) * la, f.p.z - Math.sin(f.yaw + 0.8) * la), dr = depthAt(f.p.x + Math.cos(f.yaw - 0.8) * la, f.p.z - Math.sin(f.yaw - 0.8) * la);
      const a = f.yaw + (dl > dr ? 1.2 : -1.2); hx += Math.cos(a) * 1.6; hz -= Math.sin(a) * 1.6;
    }
    // own lag: the wanted heading is followed with a delay of 0.3-1 s (the school turns in a wave), plus a slight wander
    const want = Math.atan2(-hz, hx) + 0.12 * Math.sin(t * 0.13 + f.wob) + 0.06 * Math.sin(t * 0.37 + f.wob * 1.7);
    const fd = f.fd;
    const held = fd.st === 'up' || fd.st === 'bite';
    if (!held) f.hdS += wrap(want - f.hdS) * Math.min(1, dt / f.lag);
    const dy = wrap(f.hdS - f.yaw), tr = held ? 0 : Math.max(-0.42, Math.min(0.42, dy * 0.9));
    f.turn += (tr - f.turn) * Math.min(1, dt * 1.2);
    f.yaw += f.turn * dt;
    // kick and glide: a few beats, then a glide with the tail still, each fish in its own rhythm
    f.kgT -= dt;
    if (f.kgT <= 0) { f.kick = f.kick ? 0 : 1; f.kgT = f.kick ? 1.5 + R() * 2.5 : 0.5 + R() * 1.5; }
    // speed toward the school's pace (own pace ±8%), slower close to its place
    let vT = G.speed * f.vK * (0.75 + 0.5 * Math.min(1, dist / 2)) * (f.kick ? 1 : 0.85);
    let yT = G.y + f.off.y + 0.08 * Math.sin(t * 0.21 + f.wob * 0.7), pT = null, ampT = (f.kick ? 0.03 + f.v * 0.09 : 0.012) + Math.abs(f.turn) * 0.03, fq = (0.8 + f.v * 2.6) * f.fqK * (f.kick ? 1 : 0.5);
    // ---- feeding at the surface ----
    const dHere = depthAt(f.p.x, f.p.z);
    if (feeding && G.arrived && f.p.y > -0.7 && dHere > 0.5 && dHere < 1.25) {
      fd.t += dt;
      if (fd.st === 'cruise') { fd.next -= dt; yT = -0.28; if (fd.next <= 0) { fd.st = 'up'; fd.t = 0; fd.P = 0.52 + R() * 0.18; } }  // 30-40°
      if (fd.st === 'up' || fd.st === 'bite' || fd.st === 'down') {
        vT = fd.st === 'down' ? 0.05 : 0.012;
        ampT = 0.022; fq = 2.3 * f.fqK;                       // small quick beats hold the pose
        if (fd.st === 'up') {
          pT = fd.P * sm(0, 1.6, fd.t);
          const mY = -0.012 - crest(f.pitch) * L;            // the mouth as high as it can go with the back still under
          yT = mY - Math.sin(f.pitch) * L * 0.5;
          if ((fd.t > 1.6 && Math.abs(f.p.y + Math.sin(f.pitch) * L * 0.5 - mY) < 0.012) || fd.t > 3.2) { fd.st = 'bite'; fd.t = 0; fd.ring = false; }
        } else if (fd.st === 'bite') {
          pT = fd.P; const lift = Math.sin(Math.min(1, fd.t / 0.3) * Math.PI) * 0.008;
          yT = -0.012 - crest(f.pitch) * L + lift - Math.sin(f.pitch) * L * 0.5;
          if (!fd.ring && fd.t > 0.12) {
            fd.ring = true;
            const mx = f.p.x + Math.cos(f.yaw) * Math.cos(f.pitch) * L * 0.5, mz = f.p.z - Math.sin(f.yaw) * Math.cos(f.pitch) * L * 0.5;
            if (env.fx) { env.fx.ring(mx, mz, 0.03, 0.15 + R() * 0.1, 1.0 + R() * 0.5, 0.42); if (R() < 0.2) env.fx.spray(mx, 0, mz, 2, 0.15, 0.08); }
          }
          if (fd.t > 0.3) { fd.st = 'down'; fd.t = 0; }
        } else {
          pT = fd.P * (1 - sm(0.3, 1.4, fd.t)); yT = -0.3;   // first a little down, then level off
          if (fd.t > 1.4) { fd.st = 'cruise'; fd.t = 0; fd.next = 3 + R() * 7; }
        }
      }
    } else if (fd.st !== 'cruise') { fd.st = 'cruise'; fd.t = 0; fd.next = 2 + R() * 6; }
    f.v += Math.max(-0.06 * dt, Math.min(0.08 * dt, vT - f.v));
    // depth: never into the bed (the tail too, when tilted), never above the surface line
    const sp = Math.sin(Math.max(0, f.pitch)) * L * 0.5;
    yT = Math.max(yT, H(f.p.x, f.p.z) + 0.14 + L * 0.12 + sp);
    if (pT === null) yT = Math.min(yT, -0.06 - L * 0.12);
    const vyMax = (G.mode === 'feed' || G.mode === 'reed') && G.arrived ? 0.2 : 0.12;   // up to the surface a little quicker on the place
    const vyT = Math.max(-vyMax, Math.min(vyMax, (yT - f.p.y) * (pT === null ? 0.5 : 1.6)));
    f.vy += (vyT - f.vy) * Math.min(1, dt * (pT === null ? 0.8 : 3));
    const pitchT = pT === null ? Math.max(-0.3, Math.min(0.3, Math.atan2(f.vy, Math.max(0.05, f.v)) * 0.8)) : pT;  // swimming up or down: at most ~17°
    f.pitch += (pitchT - f.pitch) * Math.min(1, dt * (pT === null ? 1.5 : 2.2));
    f.p.x += Math.cos(f.yaw) * Math.cos(f.pitch) * f.v * dt; f.p.z -= Math.sin(f.yaw) * Math.cos(f.pitch) * f.v * dt; f.p.y += f.vy * dt;
    f.p.y = Math.max(f.p.y, H(f.p.x, f.p.z) + 0.1 + L * 0.1 + sp * 0.8);   // the belly never in the bed
    f.p.y = Math.min(f.p.y, -0.01 - Math.sin(f.pitch) * L * 0.5 - crest(f.pitch) * L);   // the back and the fin never out of the water
    f.amp += (ampT - f.amp) * Math.min(1, dt * 1.0);
    f.ph += dt * fq * 6.2832;
    f.bend = -f.turn * 0.35;
  }

  // ---- roach ----
  const roach = Array.from({ length: NR }, (_, ri) => {
    const q = roachPts.length ? roachPts[Math.floor(R() * roachPts.length)] : feedPts[0];
    return { p: new V(q[0], -0.4, q[1]), yaw: R() * 6.28, hdS: 0, pitch: 0, v: 0.2, vy: 0, turn: 0, ph: R() * 6, amp: 0.05, len: LR * (0.88 + R() * 0.24), fqK: 0.9 + R() * 0.2, wp: null, wob: R() * 100, jump: null, bend: 0, visitor: ri === NR - 1, hidden: ri === NR - 1 };
  });
  roach.forEach((f) => { f.hdS = f.yaw; f.wp = pickFrom(roachPts.length ? roachPts : feedPts, f.p, 20); });
  let jumpT = 8 + R() * 10;
  const G9 = 9.8;
  function roachStep(f, dt, t, env) {
    const L = f.len, J = f.jump;
    if (J) {
      J.t += dt;
      if (J.ph === 'run') {
        // (11.12) the approach, 1.5-2 s: up from below and fast just under the surface, a swirl on the water before it
        const u = Math.min(1, J.t / J.Tr);
        f.v += (lerp(0.6, 1.5, u) - f.v) * Math.min(1, dt * 3);
        const yT = lerp(J.y0, -0.06, Math.min(1, u * 1.4));
        f.p.y += (yT - f.p.y) * Math.min(1, dt * 4);
        f.pitch += ((u < 0.7 ? 0.12 : 0.45) - f.pitch) * Math.min(1, dt * 4);
        f.amp = 0.1; f.ph += dt * 4.2 * 6.2832; f.bend = 0;
        f.p.x += Math.cos(f.yaw) * f.v * dt; f.p.z -= Math.sin(f.yaw) * f.v * dt;
        if (u > 0.75 && !J.swirl && env.fx) { J.swirl = true; env.fx.ring(f.p.x, f.p.z, 0.04, 0.3, 2.0, 0.3); }
        if (u >= 1 && f.p.y > -0.1) {
          J.ph = 'air'; J.t = 0; J.x0 = f.p.x; J.z0 = f.p.z;
          const vy = Math.sqrt(2 * G9 * J.h); J.vy = vy; J.T = 2 * vy / G9; J.vx = 1.3 + R() * 0.5;
          if (env.fx) { env.fx.splash(f.p.x, f.p.z, 0.8, Math.cos(f.yaw) * 0.5, -Math.sin(f.yaw) * 0.5); env.fx.ring(f.p.x, f.p.z, 0.05, 0.7, 2.6, 0.45); }
          if (env.splash) env.splash(f.p, 0.35);
        }
      } else if (J.ph === 'air') {
        // the arc: up and over, the nose along the path, the body flexing; in head first
        const tt = Math.min(J.t, J.T), s = J.vx * tt;
        f.p.x = J.x0 + Math.cos(f.yaw) * s; f.p.z = J.z0 - Math.sin(f.yaw) * s; f.p.y = J.vy * tt - 0.5 * G9 * tt * tt;
        f.pitch = Math.atan2(J.vy - G9 * tt, J.vx) * 0.95;
        f.amp = 0.05; f.ph += dt * 3 * 6.2832; f.bend = 0.12 * Math.sin(tt / J.T * Math.PI * 2);
        if (J.t >= J.T) {
          J.ph = 'dive'; J.t = 0;
          if (env.fx) { env.fx.splash(f.p.x, f.p.z, 1.0, Math.cos(f.yaw) * 0.6, -Math.sin(f.yaw) * 0.6); env.fx.ring(f.p.x, f.p.z, 0.06, 0.95, 3.0, 0.5); env.fx.ring(f.p.x, f.p.z, 0.05, 0.45, 2.2, 0.5, 1); }
          if (env.splash) env.splash(f.p, 0.6);
        }
      } else {
        // the way out, 2-3 s: on and down, slowing, fading into the water with the depth (not vanishing at once)
        f.v += (0.3 - f.v) * Math.min(1, dt * 0.8);
        const yT = Math.max(-1.1, H(f.p.x, f.p.z) + 0.12); f.p.y += (yT - f.p.y) * Math.min(1, dt * 0.9);
        f.pitch += (Math.max(-0.5, Math.min(0.2, (yT - f.p.y) * 0.6)) - f.pitch) * Math.min(1, dt * 3);
        { const la = 1.2; if (depthAt(f.p.x + Math.cos(f.yaw) * la, f.p.z - Math.sin(f.yaw) * la) < 0.5) f.yaw += (depthAt(f.p.x + Math.cos(f.yaw + 0.8) * la, f.p.z - Math.sin(f.yaw + 0.8) * la) > depthAt(f.p.x + Math.cos(f.yaw - 0.8) * la, f.p.z - Math.sin(f.yaw - 0.8) * la) ? 1 : -1) * 0.45 * dt; }   // shallows ahead: a smooth turn away
        f.p.x += Math.cos(f.yaw) * f.v * dt; f.p.z -= Math.sin(f.yaw) * f.v * dt;
        f.amp += (0.06 - f.amp) * Math.min(1, dt); f.ph += dt * (0.8 + f.v * 3) * f.fqK * 6.2832; f.bend *= 1 - Math.min(1, dt * 3);
        // a visitor goes out of sight only where it cannot be seen any more: deep, or far off (in clear shallows it swims on)
        const vw = env.view ? env.view.position : null, far = vw ? Math.hypot(f.p.x - vw.x, f.p.z - vw.z) > 32 : true;
        const gone = f.visitor ? (f.p.y < -0.95 || (far && J.t > 4) || J.t > 14) : J.t > 3;
        if (gone && J.t > 2.5) { f.jump = null; f.hdS = f.yaw; if (f.visitor) f.hidden = true; else f.wp = pickFrom(roachPts.length ? roachPts : feedPts, f.p, 20); }
      }
      return;
    }
    if (f.hidden) return;
    // wandering alone between shallow places, smooth turns
    const dx = f.wp.x - f.p.x, dz = f.wp.z - f.p.z, d = Math.hypot(dx, dz);
    if (d < 1.2) f.wp = pickFrom(roachPts.length ? roachPts : feedPts, f.p, 20);
    let want = Math.atan2(-dz, dx) + 0.15 * Math.sin(t * 0.2 + f.wob);
    const la = 1 + f.v * 3;
    if (depthAt(f.p.x + Math.cos(f.yaw) * la, f.p.z - Math.sin(f.yaw) * la) < 0.4) want = f.yaw + 1.2 * (depthAt(f.p.x + Math.cos(f.yaw + 0.8) * la, f.p.z - Math.sin(f.yaw + 0.8) * la) > depthAt(f.p.x + Math.cos(f.yaw - 0.8) * la, f.p.z - Math.sin(f.yaw - 0.8) * la) ? 1 : -1);
    f.hdS += wrap(want - f.hdS) * Math.min(1, dt / 0.5);
    const tr = Math.max(-0.45, Math.min(0.45, wrap(f.hdS - f.yaw) * 0.9));
    f.turn += (tr - f.turn) * Math.min(1, dt * 1.3); f.yaw += f.turn * dt;
    f.v += Math.max(-0.08 * dt, Math.min(0.1 * dt, 0.22 * (1 + 0.1 * Math.sin(t * 0.4 + f.wob)) - f.v));
    const yT = Math.min(-0.25, Math.max(-0.55 + 0.1 * Math.sin(t * 0.15 + f.wob), H(f.p.x, f.p.z) + 0.12));
    const vyT = Math.max(-0.1, Math.min(0.1, (yT - f.p.y) * 0.5)); f.vy += (vyT - f.vy) * Math.min(1, dt);
    f.pitch += (Math.atan2(f.vy, Math.max(0.05, f.v)) * 0.8 - f.pitch) * Math.min(1, dt * 1.5);
    f.p.x += Math.cos(f.yaw) * f.v * dt; f.p.z -= Math.sin(f.yaw) * f.v * dt; f.p.y += f.vy * dt;
    f.amp += (0.03 + f.v * 0.1 - f.amp) * Math.min(1, dt); f.ph += dt * (0.8 + f.v * 3) * f.fqK * 6.2832; f.bend = -f.turn * 0.35;
  }

  // ---- drawing ----
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), sc = new V();
  function write(mesh, list, L0, slot0, view) {
    const wa = mesh.geometry.attributes.iWave;
    list.forEach((f, i) => {
      e.set(0, f.yaw, f.pitch); q.setFromEuler(e); sc.setScalar(f.hidden ? 0 : f.len / L0);
      m4.compose(f.p, q, sc); mesh.setMatrixAt(i, m4);
      wa.setXYZW(i, f.ph, f.amp, f.bend, 0);
    });
    mesh.instanceMatrix.needsUpdate = true; wa.needsUpdate = true;
  }

  function update(dt, t, env) {
    dt = Math.min(dt, 0.1);
    schoolStep(dt, env);
    for (const f of carp) carpStep(f, dt, t, env);
    // never inside one another: two that come closer than ~0.8 body lengths are eased apart (also while feeding)
    for (let i = 0; i < NC; i++) for (let j = i + 1; j < NC; j++) {
      const a = carp[i].p, b = carp[j].p, dx = a.x - b.x, dy = (a.y - b.y) * 1.5, dz = a.z - b.z, d = Math.hypot(dx, dy, dz), r = 0.8 * LC;
      if (d < r && d > 1e-4) { const k = Math.min(1, dt * 2) * (r - d) / d * 0.5; a.x += dx * k; a.z += dz * k; b.x -= dx * k; b.z -= dz * k; }
    }
    // a roach leaps now and then (not at night, not in a storm)
    if (!(env.night > 0.6) && !((env.storm || 0) > 0.5)) {
      jumpT -= dt;
      if (jumpT <= 0) {
        jumpT = 10 + R() * 20;
        // roach live all along the river: the leap is near the player, mostly where they look (8-30 m, ±60°); one of
        // the island's roach if it is there, otherwise a roach comes up from below at a fitting place
        const view = env.view;
        if (view) {
          const vp = view.position, dir = new V(); view.getWorldDirection(dir); const vyaw = Math.atan2(dir.z, dir.x);
          const okSpot = (x, z, yaw) => [-2.6, -1.3, 0, 1.2, 2.4].every((o) => depthAt(x + Math.cos(yaw) * o, z - Math.sin(yaw) * o) > (o < -1 ? 0.95 : 0.6));
          const inView = (x, z) => { const d = Math.hypot(x - vp.x, z - vp.z); return d > 8 && d < 30 && Math.abs(wrap(Math.atan2(z - vp.z, x - vp.x) - vyaw)) < 1.05; };
          let f = roach.find((r) => !r.visitor && !r.jump && inView(r.p.x, r.p.z) && okSpot(r.p.x, r.p.z, r.yaw));
          if (!f) {
            const vis = roach[NR - 1];
            if (!vis.jump) for (let k = 0; k < 40; k++) {
              const a = vyaw + (R() - 0.5) * 2.1, d = 8 + R() * 22, x = vp.x + Math.cos(a) * d, z = vp.z + Math.sin(a) * d, yaw = R() * 6.283;
              if (!okSpot(x, z, yaw)) continue;
              // it starts unseen a little back and down, then runs up to the surface
              vis.p.set(x - Math.cos(yaw) * 2.4, -0.9, z + Math.sin(yaw) * 2.4); vis.yaw = yaw; vis.hdS = yaw; vis.pitch = 0; vis.v = 0.5; vis.hidden = false; f = vis; break;
            }
          }
          if (f) f.jump = { ph: 'run', t: 0, h: 0.4 + R() * 0.3, Tr: 1.5 + R() * 0.5, y0: f.p.y };
        }
      }
    }
    for (const f of roach) roachStep(f, dt, t, env);
    // the colour of the water body (lit like the water) the fish take on with depth
    const a = U.uAmb.value, sc2 = U.uSunCol.value, sv = U.uSunVis.value * (U.uSunOcc ? U.uSunOcc.value : 1);
    fog.value.setRGB(0.045 * (a.r * 1.2 + sc2.r * sv * 0.35), 0.12 * (a.g * 1.2 + sc2.g * sv * 0.35), 0.1 * (a.b * 1.2 + sc2.b * sv * 0.35));
    const view = env.view ? env.view.position : null;
    write(carpM, carp, LC, 0, view); write(roachM, roach, LR, NC, view);
  }
  function dispose() {
    for (const m of [carpM, roachM]) { m.geometry.dispose(); m.material.dispose(); }
    scene.remove(group);
  }
  return { update, dispose, carp, roach, G, meshes: { carp: carpM, roach: roachM }, debug: { deepPts, feedPts, reedPts, roachPts, flatPts, crest } };
}
