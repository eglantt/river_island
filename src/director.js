// (0.0.66) the screensaver's camera director: the scene as a run of shots, 20–40 s each, with a short fade to black
// between them. Every round has the tent and the campfire (twice at dusk and at night); the same shot never twice
// in a row. Each shot is a slow, steady move; its start, middle and end are checked to be clear of trunks, crowns
// and bushes, with a clear view of what it looks at.
import * as THREE from 'three';

export function createDirector({ world, camp, ducks, gulls, seed = 1, fade }) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const R = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const rr = (a, b) => a + (b - a) * R();
  const V = THREE.Vector3;
  const gnd = (x, z) => Math.max(world.H(x, z), 0);
  const trees = world.trunks.filter((t) => t[4] && t[5]); // [x, z, r, kind, height, crownR, cx, cz]
  // is a point inside a trunk, a crown or a bush? (skip: the tree the shot looks at)
  const blocked = (p, skip) => {
    for (const t of world.trunks) {
      if (t === skip || t[3] === 'stone' || t[3] === 'log') continue;
      const h = t[4] || 3; if (p.y < gnd(t[0], t[1]) + h && (p.x - t[0]) ** 2 + (p.z - t[1]) ** 2 < (t[2] + 0.4) ** 2) return true;
    }
    for (const t of trees) {
      if (t === skip) continue;
      const g = gnd(t[0], t[1]), cx = t[6] ?? t[0], cz = t[7] ?? t[1];
      if (p.y > g + t[4] * 0.3 && p.y < g + t[4] + 1 && (p.x - cx) ** 2 + (p.z - cz) ** 2 < (t[5] + 0.3) ** 2) return true;
    }
    for (const [bx, bz, r] of world.bushList) if (p.y < gnd(bx, bz) + r * 1.6 && (p.x - bx) ** 2 + (p.z - bz) ** 2 < (r + 0.3) ** 2) return true;
    return false;
  };
  const clearView = (p, q, skip) => {
    const v = new V();
    for (let i = 0; i <= 14; i++) { const k = i / 14; if (k > 0.85) break; v.lerpVectors(p, q, k); if (v.y < gnd(v.x, v.z) + 0.2) return false; if (blocked(v, skip)) return false; }
    return true;
  };
  const camOk = (p, look, skip) => p.y >= gnd(p.x, p.z) + 0.9 && !blocked(p, skip) && clearView(p, look, skip);
  // a shot moving round a point: radius d, height above the ground y, starting angle a0, swept by da over the shot
  const arc = (c, d, y, a0, da, dd = 0, yRel = true) => (u) => {
    const a = a0 + da * u, dist = d + dd * u, x = c.x + Math.cos(a) * dist, z = c.z + Math.sin(a) * dist;
    return new V(x, Math.max((yRel ? gnd(x, z) : 0) + y, gnd(x, z) + 0.9), z);
  };
  // try a few random setups; keep the first whose start, middle and end all see the target
  const pick = (make, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      const sh = make(); if (!sh) return null;
      if ([0, 0.5, 1].every((u) => camOk(sh.pos(u), sh.look(u), sh.skip))) return sh;
    }
    return null;
  };
  const treeAt = (x, z) => trees.reduce((b, t) => (!b || (t[0] - x) ** 2 + (t[1] - z) ** 2 < (b[0] - x) ** 2 + (b[1] - z) ** 2 ? t : b), null);
  const SHOTS = {
    // the island from the air, slowly going round it
    orbit: () => pick(() => { const c = new V(0, 0, world.zc0), d = world.irx * rr(1.9, 2.5), a0 = R() * 6.283, da = rr(0.3, 0.45) * (R() < 0.5 ? -1 : 1), y = rr(7, 13);
      const L = new V(c.x, 1.5, c.z); return { pos: arc(c, d, y, a0, da, 0, false), look: () => L }; }),
    // the tent and the fire, at eye height from a few metres away
    camp: () => pick(() => { const T = camp.tentP, F = camp.fireP, M = new V().lerpVectors(T, F, 0.45); M.y = gnd(M.x, M.z) + 0.6;
      const d = rr(6, 9), da = rr(0.18, 0.3) * (R() < 0.5 ? -1 : 1), a0 = Math.atan2(F.z - T.z, F.x - T.x) + rr(-1.1, 1.1) - da / 2, y = rr(1.4, 2.3); return { pos: arc(M, d, y, a0, da), look: () => M }; }, 60), // from the fire's side: the fire in front, the tent behind it
    // a tree of the island: the willow or the oak, from under the neighbouring crowns
    willow: () => { const w = world.islandTrees && world.islandTrees.wil; if (!w) return null; const t = treeAt(w[0], w[1]);
      return pick(() => { const c = new V(w[0], 0, w[1]), L = new V(w[0], gnd(w[0], w[1]) + rr(1.8, 3), w[1]); const d = (t ? t[5] : 4) + rr(4, 8), a0 = R() * 6.283, da = rr(0.2, 0.32) * (R() < 0.5 ? -1 : 1);
        return { pos: arc(c, d, rr(1.8, 3.5), a0, da, -1.5), look: () => L, skip: t }; }); },
    oak: () => { const w = world.islandTrees && world.islandTrees.oak; if (!w) return null; const t = treeAt(w[0], w[1]);
      return pick(() => { const c = new V(w[0], 0, w[1]), L = new V(w[0], gnd(w[0], w[1]) + rr(2, 3.5), w[1]); const d = (t ? t[5] : 4) + rr(4, 8), a0 = R() * 6.283, da = rr(0.2, 0.32) * (R() < 0.5 ? -1 : 1);
        return { pos: arc(c, d, rr(1.8, 3.5), a0, da, -1.5), look: () => L, skip: t }; }); },
    // the ducks where they are now (on the water or ashore); the view follows the flock
    ducks: () => { const L = ducks ? ducks.list().filter((k) => !k.fly) : []; if (L.length < 2) return null;
      const c = L.reduce((a, k) => a.add(k.p), new V()).multiplyScalar(1 / L.length); c.y = Math.max(gnd(c.x, c.z), 0) + 0.25;
      const live = new V().copy(c), follow = () => { const M = ducks.list().filter((k) => !k.fly); if (M.length) { const m = M.reduce((a, k) => a.add(k.p), new V()).multiplyScalar(1 / M.length); live.x += (m.x - live.x) * 0.02; live.z += (m.z - live.z) * 0.02; } return live; };
      const sh = pick(() => { const d = rr(9, 13), a0 = R() * 6.283, da = rr(0.12, 0.22) * (R() < 0.5 ? -1 : 1); return { pos: arc(c, d, rr(1.1, 1.8), a0, da), look: () => c }; });
      return sh && { pos: sh.pos, look: follow }; },
    // a gull resting on the bank, the water or the snag
    gulls: () => { const G = gulls ? gulls.list().filter((g) => !['air', 'approach', 'final', 'takeoff', 'land'].includes(g.st) && g.y < gnd(g.x, g.z) + 2.5) : []; if (!G.length) return null;
      const g = G[Math.floor(R() * G.length)], c = new V(g.x, g.y + 0.2, g.z), live = c.clone();
      const follow = () => { if (!['air', 'takeoff'].includes(g.st)) { live.x += (g.x - live.x) * 0.03; live.z += (g.z - live.z) * 0.03; } return live; };
      const sh = pick(() => { const d = rr(7, 11), a0 = R() * 6.283, da = rr(0.12, 0.22) * (R() < 0.5 ? -1 : 1); return { pos: arc(c, d, rr(1.2, 2.2), a0, da), look: () => c }; });
      return sh && { pos: sh.pos, look: follow }; },
    // the river from far up or down the stream, drifting toward the island
    river: () => pick(() => { const side = R() < 0.5 ? -1 : 1, x0 = side * rr(70, 100), z0 = world.zc0 + rr(-12, 12), y = rr(10, 18), L = new V(0, 2, world.zc0);
      const pos = (u) => { const x = x0 - side * 14 * u, z = z0; return new V(x, Math.max(y, gnd(x, z) + 6), z); }; return { pos, look: () => L }; }),
  };
  const ORDER = Object.keys(SHOTS).filter((k) => k !== 'camp');
  let queue = [], last = '', cur = null, t = 0, dur = 0;
  const FADE = 0.9;
  const refill = (night) => {
    const q = ORDER.slice(); for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    q.splice(Math.floor(R() * (q.length + 1)), 0, 'camp');
    if (night) q.splice(Math.floor(R() * (q.length + 1)), 0, 'camp');
    for (let i = 1; i < q.length; i++) if (q[i] === q[i - 1]) { q.push(q.splice(i, 1)[0]); }
    queue = q;
  };
  const next = (night) => {
    for (let k = 0; k < 12; k++) {
      if (!queue.length) refill(night);
      const name = queue.shift(); if (name === last) { queue.push(name); continue; }
      const sh = SHOTS[name](); if (!sh) continue;
      cur = sh; cur.name = name; last = name; t = 0; dur = rr(20, 40); return;
    }
    cur = SHOTS.orbit(); cur.name = 'orbit'; last = 'orbit'; t = 0; dur = rr(20, 40);
  };
  const look = new V();
  function update(dt, camera, night) {
    if (!cur || t >= dur) next(night);
    t += dt; const u = Math.min(1, t / dur);
    const p = cur.pos(u); camera.position.copy(p); look.copy(cur.look(u)); camera.lookAt(look);
    if (fade) fade.style.opacity = String(Math.max(0, 1 - Math.min(t, dur - t) / FADE));
  }
  return { update, get shot() { return cur && cur.name; }, get t() { return t; }, get dur() { return dur; }, shots: SHOTS, camOk };
}
