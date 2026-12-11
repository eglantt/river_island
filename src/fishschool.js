import * as THREE from 'three';

// A school of carp: each fish steers smoothly toward the school's goal (cohesion), keeps its neighbours at a body
// length or so (separation) and swims the way they swim (alignment). Speed and heading change slowly: the turn rate is
// limited, the acceleration is gentle, the tail beat follows the speed. No darting, no sharp turns.
// env: { depthAt(x, z) -> water depth (m, >0 in water), clamp(x, z) -> keep inside the water }
export function createSchool(n, o = {}) {
  const R = o.rand || Math.random, V = THREE.Vector3;
  const L = o.L || 0.5;
  const fish = Array.from({ length: n }, (_, i) => ({
    p: new V((R() - 0.5) * 2, -(o.depth0 || 1.0) - R() * 0.3, (R() - 0.5) * 2), yaw: R() * 6.28, pitch: 0, v: 0.25, vy: 0,
    ph: R() * 6.28, amp: 0.05, turn: 0, off: new V((R() - 0.5) * 1.6, (R() - 0.5) * 0.3, (R() - 0.5) * 1.6), offT: 0,
    len: L * (0.85 + R() * 0.3), wob: R() * 10,
  }));
  const goal = new V(), tv = new V();
  // the school's goal point (x, y, z) and pace
  const G = { p: new V(), y: -1.0, speed: 0.3 };
  function step(dt, t, env) {
    for (const f of fish) {
      // own place in the school: an offset around the goal that drifts slowly
      f.offT -= dt; if (f.offT < 0) { f.offT = 12 + R() * 12; f.off.set((R() - 0.5) * 1.6, (R() - 0.5) * 0.25, (R() - 0.5) * 1.6); }
      goal.set(G.p.x + f.off.x, G.y + f.off.y, G.p.z + f.off.z);
      // desired horizontal direction: to the goal, away from close neighbours, along with the others
      let dx = goal.x - f.p.x, dz = goal.z - f.p.z;
      const dist = Math.hypot(dx, dz);
      let ax = 0, az = 0, sx = 0, sz = 0, cnt = 0;
      for (const g of fish) {
        if (g === f) continue;
        const ex = f.p.x - g.p.x, ez = f.p.z - g.p.z, d = Math.hypot(ex, ez), d3 = Math.hypot(d, (f.p.y - g.p.y) * 1.5);
        // a body length of room, also in depth (they pass over each other only well apart)
        const room = 1.7 * L;
        if (d3 < room && d > 1e-3) { const k = (room - d3) / room; sx += ex / d * k * 2.5; sz += ez / d * k * 2.5; }
        if (d < 3) { const wgt = 1 - d / 3; ax += Math.cos(g.yaw) * wgt; az += -Math.sin(g.yaw) * wgt; cnt += wgt; }
      }
      if (dist > 1e-3) { dx /= dist; dz /= dist; }
      const w = Math.min(1, dist / 1.5);
      let hx = dx * w * 0.8 + sx + (cnt ? ax / cnt * 1.3 : 0), hz = dz * w * 0.8 + sz + (cnt ? az / cnt * 1.3 : 0);
      if (Math.hypot(hx, hz) < 1e-3) { hx = Math.cos(f.yaw); hz = -Math.sin(f.yaw); }
      // keep in the water: look ahead, turn away from the shallows (env.depthAt)
      if (env && env.depthAt) {
        const la = 1.2 + f.v * 2, lx = f.p.x + Math.cos(f.yaw) * la, lz = f.p.z - Math.sin(f.yaw) * la;
        const dep = env.depthAt(lx, lz), need = (env.minDepth || 0.3);
        if (dep < need) {
          // steer toward deeper water: sample left and right
          const dl = env.depthAt(f.p.x + Math.cos(f.yaw + 0.8) * la, f.p.z - Math.sin(f.yaw + 0.8) * la), dr = env.depthAt(f.p.x + Math.cos(f.yaw - 0.8) * la, f.p.z - Math.sin(f.yaw - 0.8) * la);
          const a = f.yaw + (dl > dr ? 1.2 : -1.2); hx += Math.cos(a) * 1.5; hz += -Math.sin(a) * 1.5;
        }
      }
      // turn smoothly: the turn rate is eased, and limited (about 25 deg/s)
      const want = Math.atan2(-hz, hx);
      let dy = want - f.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const tr = Math.max(-0.45, Math.min(0.45, dy * 0.9));
      f.turn += (tr - f.turn) * Math.min(1, dt * 1.2);
      f.yaw += f.turn * dt;
      // speed: toward the school's pace, slower when near its place, gentle acceleration
      const vT = G.speed * (0.75 + 0.5 * Math.min(1, dist / 2)) * (1 + 0.08 * Math.sin(t * 0.3 + f.wob));
      f.v += Math.max(-0.08 * dt, Math.min(0.1 * dt, vT - f.v));
      // depth: eased toward the goal depth, never above the surface line, never into the bed
      let yT = goal.y;
      if (env && env.depthAt) { const dep = env.depthAt(f.p.x, f.p.z); yT = Math.max(yT, -dep + 0.12 + f.len * 0.15); }
      yT = Math.min(yT, -0.06 - f.len * 0.12);
      const vyT = Math.max(-0.12, Math.min(0.12, (yT - f.p.y) * 0.5));
      f.vy += (vyT - f.vy) * Math.min(1, dt * 0.8);
      f.pitch += (Math.atan2(f.vy, Math.max(0.05, f.v)) * 0.8 - f.pitch) * Math.min(1, dt * 1.5);
      f.p.x += Math.cos(f.yaw) * f.v * dt; f.p.z -= Math.sin(f.yaw) * f.v * dt; f.p.y += f.vy * dt;
      if (env && env.clamp) env.clamp(f.p);
      // tail beat: frequency and size follow the speed (and the turn), smoothly
      const fq = 0.8 + f.v * 2.6, ampT = 0.03 + f.v * 0.09 + Math.abs(f.turn) * 0.03;
      f.amp += (ampT - f.amp) * Math.min(1, dt * 1.0);
      f.ph += dt * fq * 6.2832;
    }
  }
  // write the instance matrices and the wave attribute of an InstancedMesh
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YZX'), sc = new V();
  function write(mesh) {
    const wa = mesh.geometry.attributes.iWave;
    fish.forEach((f, i) => {
      e.set(0, f.yaw, f.pitch); q.setFromEuler(e); sc.setScalar(f.len / L);
      m4.compose(f.p, q, sc); mesh.setMatrixAt(i, m4);
      wa.setXYZW(i, f.ph, f.amp, -f.turn * 0.35, 0);
    });
    mesh.instanceMatrix.needsUpdate = true; wa.needsUpdate = true;
  }
  return { fish, G, step, write };
}
