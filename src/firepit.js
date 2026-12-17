import * as THREE from 'three';
import { rng, makeNoise } from './noise.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The fire pit after the reference (17.12): a ring of 13 stones of different size and shape (rounded, flat, angular,
// elongated; grey, brown-grey, dark), touching, sunk into the earth, sooty on the inner side; a ragged patch of dark
// earth and ash with charcoal, ash flakes and a heap of glowing coals in the middle; split and round firewood stood
// as a teepee with two pieces lying across, bark with long cracks, pale ends, charred where the fire is.
// Local frame: centre at the origin, y up; gy(x, z) gives the ground height (0 on a flat demo floor).
// Returns { geo: BufferGeometry (position, normal, color, glow), coals: [[x, y, z, r]...] } — glow 0..1 marks what
// may smoulder (the coals and the charred undersides), for the game's fire light; the demo ignores it.
export const PIT = { R_IN: 0.42, R_OUT: 0.68 };
export function firePitGeometry(o = {}) {
  const R = rng(o.seed || 777), N = makeNoise(o.seed || 777), gy = o.gy || (() => 0), V3 = THREE.Vector3, C = (h) => new THREE.Color(h);
  const n3 = (x, y, z) => (N.n2(x, y) + N.n2(y + 31.7, z) + N.n2(z + 17.3, x + 5.1)) / 3;
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const P = [], NR = [], CL = [], GL = [];
  // add a geometry with a colour/glow function of (world position, local data) per vertex
  const add = (g, cf) => {
    let ig = g; if (!ig.index) { ig.deleteAttribute('normal'); ig.deleteAttribute('uv'); ig = mergeVertices(ig, 1e-5); } ig.computeVertexNormals(); const ng = ig.toNonIndexed();
    const p = ng.attributes.position, n = ng.attributes.normal, v = new V3(), nv = new V3(), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); nv.fromBufferAttribute(n, i);
      const gl = cf(v, nv, c, i) || 0;
      P.push(v.x, v.y, v.z); NR.push(nv.x, nv.y, nv.z); CL.push(c.r, c.g, c.b); GL.push(gl);
    }
  };

  // ---- stones ----
  const stoneGeo = (len, wid, hgt, seed) => {
    const g = new THREE.IcosahedronGeometry(1, 3), pa = g.attributes.position, v = new V3();
    // a few flat cuts make some of them angular
    const cuts = []; const nc = R() < 0.75 ? 2 + Math.floor(R() * 4) : 0;
    for (let k = 0; k < nc; k++) { const d = new V3(R() * 2 - 1, R() * 1.2 - 0.2, R() * 2 - 1).normalize(); cuts.push([d, 0.62 + R() * 0.25]); }
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i);
      for (const [d, t] of cuts) { const q = v.dot(d); if (q > t) v.addScaledVector(d, -(q - t) * 0.92); }
      v.multiplyScalar(1 + 0.16 * n3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6) + 0.05 * n3(v.x * 5 + seed, v.y * 5, v.z * 5) + 0.015 * n3(v.x * 14 + seed, v.y * 14, v.z * 14));
      if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.4; // a flatter bed
      pa.setXYZ(i, v.x * len, v.y * hgt, v.z * wid);
    }
    return g;
  };
  let ringR = 0.55; const ringA = []; // (0.0.87) the ring's radius and its stones' angles
  const STONES = [C('#77746e'), C('#6a625a'), C('#57524d'), C('#837a6e'), C('#4a4643'), C('#8a857c')];
  {
    let a = R() * 6.28; const ring = [];
    // sizes first, then lay them round so they touch
    const list = []; let total = 0;
    for (let k = 0; k < 13; k++) {
      const big = R(), len = 0.1 + 0.06 * big * big + R() * 0.03, wid = len * (0.5 + R() * 0.45), hgt = len * (0.35 + R() * 0.55);
      list.push({ len, wid, hgt }); total += len * 2 * 0.95;
    }
    const rr = Math.max(0.5, total / (Math.PI * 2));
    ringR = rr;
    for (const s of list) {
      a += (s.len * 0.95) / rr;
      const r = rr + (R() - 0.5) * 0.05, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      const g = stoneGeo(s.len, s.wid, s.hgt, R() * 50);
      g.rotateZ((R() - 0.5) * 0.35); g.rotateX((R() - 0.5) * 0.3);
      g.rotateY(-a + Math.PI / 2 + (R() - 0.5) * 0.5); // its length along the ring
      const sink = s.hgt * (0.25 + R() * 0.2);
      const y0 = Math.min(gy(cx - 0.06, cz), gy(cx + 0.06, cz), gy(cx, cz - 0.06), gy(cx, cz + 0.06));
      g.translate(cx, y0 + s.hgt * 0.62 - sink, cz);
      const base = STONES[Math.floor(R() * STONES.length)], seed = R() * 40;
      a += (s.len * 0.95) / rr;
      ring.push([cx, cz]); ringA.push(Math.atan2(cz, cx));
      add(g, (v, n, c) => {
        const toC = -(n.x * v.x + n.z * v.z) / Math.max(0.01, Math.hypot(v.x, v.z)); // facing the fire
        c.copy(base).multiplyScalar(0.82 + 0.3 * n3(v.x * 18 + seed, v.y * 18, v.z * 18) + 0.12 * Math.max(0, n.y));
        c.lerp(C('#a09a8f'), 0.18 * sm(0.3, 0.8, N.n2(v.x * 40 + seed, v.z * 40 + v.y * 30))); // lichen-pale specks
        c.multiplyScalar(1 - 0.55 * sm(0.0, 0.7, toC) * sm(0.62, 0.45, Math.hypot(v.x, v.z))); // soot on the inner side
        c.multiplyScalar(1 - 0.25 * sm(0.03, -0.01, v.y - gy(v.x, v.z))); // earthy foot
        return 0.22 * sm(0.0, 0.7, toC) * sm(0.66, 0.42, Math.hypot(v.x, v.z)); // (0.0.74) the inner sides catch the fire's glow
      });
    }
  }

  // ---- the earth patch: dark, ragged edge, ash in the middle ----
  // (0.0.87) built after the stones: its edge runs under the ring (ring radius +-3-5 cm, a little ragged), so no dark
  // band shows outside the stones (it reached ~0.74 m, ~20 cm past them); a few crumbs of ash and charcoal lie in the
  // gaps just outside
  {
    const g = new THREE.CircleGeometry(1, 72, 0, Math.PI * 2); g.rotateX(-Math.PI / 2);
    // more rings so the patch bends with the ground
    const rg = new THREE.RingGeometry(0.001, 1, 72, 8); rg.rotateX(-Math.PI / 2);
    const pa = rg.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z);
      const edge = ringR + 0.02 + 0.03 * N.n2(Math.cos(a) * 1.3 + 3, Math.sin(a) * 1.3) + 0.015 * N.n2(Math.cos(a) * 3.5, Math.sin(a) * 3.5 + 9);
      const X = Math.cos(a) * r * edge, Z = Math.sin(a) * r * edge; pa.setXYZ(i, X, gy(X, Z) + 0.02 + 0.012 * (1 - r) * (1 - r), Z); // (0.0.74) 2-3 cm up, else it vanished from afar
    }
    const cEarth = C('#4a4038'), cEarth2 = C('#352d26'), cAsh = C('#55524d'), cAsh2 = C('#2a2827'), cSoot = C('#151312');
    add(rg, (v, n, c) => {
      const r = Math.hypot(v.x, v.z), k = 0.5 + 0.5 * N.fbm(v.x * 9, v.z * 9, 3);
      c.copy(cEarth).lerp(cEarth2, k);
      c.lerp(cSoot, sm(0.55, 0.3, r) * 0.7);
      c.lerp(cAsh2.clone().lerp(cAsh, sm(0.1, 0.6, N.n2(v.x * 14, v.z * 14) * 0.5 + 0.5)), sm(0.4, 0.15, r) * 0.9);
      return 0;
    });
  }

  { // crumbs in the gaps outside the ring (own hash: the random stream of the rest stays as it was)
    const hh = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    const cC = C('#3a3633'), cA = C('#6e6a64');
    for (let k = 0; k < ringA.length; k++) {
      const a0 = ringA[k], a1 = ringA[(k + 1) % ringA.length], am = a0 + ((((a1 - a0) % 6.2832) + 6.2832) % 6.2832) / 2, n = 2 + Math.floor(hh(k) * 2);
      for (let j = 0; j < n; j++) {
        // (0.0.88) small grey lumps, 0.5-1 cm (were flat dark discs up to ~2 cm: they read as black holes)
        const a = am + (hh(k * 7 + j) - 0.5) * 0.12, r = ringR + 0.07 + hh(k * 13 + j) * 0.08, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.0025 + hh(k * 3 + j) * 0.0025;
        const g = new THREE.IcosahedronGeometry(1, 0); g.scale(s * (1 + hh(k + j * 3)), s * 0.6, s * (0.8 + hh(j + k * 9) * 0.6)); g.rotateY(hh(k + j) * 6); g.translate(x, gy(x, z) + 0.008 + s * 0.3, z);
        const ash = hh(k * 5 + j * 11) < 0.6; add(g, (v, nn, cc) => { cc.copy(ash ? cA : cC).multiplyScalar(0.85 + 0.3 * Math.max(0, nn.y)); return 0; });
      }
    }
  }

  // ---- charcoal, ash flakes, glowing coals ----
  const coals = [];
  {
    const cChar = C('#232120'), cChar2 = C('#3b3836'), cHot = C('#c2410f'), cHot2 = C('#ff7a1e'), cFlake = C('#6d6964');
    for (let k = 0; k < 46; k++) {
      const r = Math.sqrt(R()) * 0.36, a = R() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.012 + R() * 0.022;
      const g = new THREE.IcosahedronGeometry(1, 0); g.scale(s * (1 + R()), s * (0.5 + R() * 0.5), s * (0.8 + R() * 0.6)); g.rotateY(R() * 6); g.rotateX(R() - 0.5);
      g.translate(x, gy(x, z) + 0.025 + s * 0.4, z);
      const hot = r < 0.17 && R() < 0.65;
      if (hot) coals.push([x, gy(x, z) + 0.025 + s * 0.4, z, s]);
      add(g, (v, n, c) => { if (hot) { c.copy(cHot).lerp(cHot2, 0.5 + 0.5 * N.n2(v.x * 90, v.z * 90)); c.lerp(cChar, 0.35 * Math.max(0, n.y)); return 1; } c.copy(cChar).lerp(cChar2, 0.5 + 0.5 * n.y); return 0; });
    }
    for (let k = 0; k < 18; k++) {
      const r = 0.1 + R() * 0.28, a = R() * 6.28, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.008 + R() * 0.01;
      const g = new THREE.CircleGeometry(s, 5); g.rotateX(-Math.PI / 2 + (R() - 0.5) * 0.5); g.rotateY(R() * 6); g.translate(x, gy(x, z) + 0.036, z);
      add(g, (v, n, c) => { c.copy(cFlake).multiplyScalar(0.85 + 0.2 * R()); return 0; });
    }
  }

  // ---- firewood ----
  // a log from a to b, radius r; kind 'round' (bark all round) or 'split' (a half or a third: a flat pale face)
  const cBark = C('#4a3524'), cBark2 = C('#2e2117'), cCrack = C('#1d150f'), cWood = C('#7d5e40'), cWood2 = C('#5a412b'), cEnd = C('#b08c62'), cChar = C('#141110'), cChar2 = C('#2b2522'), cEmber = C('#b8360c');
  const log = (a, b, r, kind, seed) => {
    const ax = b.clone().sub(a), L = ax.length(); ax.normalize();
    const up = Math.abs(ax.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0), u = new V3().crossVectors(ax, up).normalize(), w = new V3().crossVectors(u, ax).normalize();
    const NA = 26, NL = 30, spin = R() * 6.28, arc = kind === 'split' ? (R() < 0.5 ? Math.PI : Math.PI * 1.3) : Math.PI * 2;
    // section: points [ang, rad, face] (face 1 = split face)
    const sec = [];
    for (let i = 0; i <= NA; i++) sec.push([spin + arc * i / NA - arc / 2, 1, 0]);
    if (kind === 'split') { const s0 = sec[0][0], s1 = sec[NA][0]; for (let i = 1; i < 6; i++) { const t = i / 6, pa = [Math.cos(s1), Math.sin(s1)], pb = [Math.cos(s0), Math.sin(s0)]; const x = pa[0] + (pb[0] - pa[0]) * t, y = pa[1] + (pb[1] - pa[1]) * t; sec.push([Math.atan2(y, x), Math.hypot(x, y), 1]); } }
    const S = sec.length, pos = [], idx = [], meta = [];
    for (let j = 0; j <= NL; j++) {
      const t = j / NL, c = a.clone().addScaledVector(ax, L * t), bend = 0.012 * Math.sin(Math.PI * t) * L;
      for (const [an, rad, face] of sec) {
        const bark = face ? 0 : 0.06 * N.n2(an * 3 + seed, t * L * 6) + 0.05 * Math.abs(N.n2(an * 9 + seed, t * L * 1.5));
        const rr = r * rad * (1 + bark) * (1 - 0.06 * t);
        const q = c.clone().addScaledVector(u, Math.cos(an) * rr).addScaledVector(w, Math.sin(an) * rr + bend);
        pos.push(q.x, q.y, q.z); meta.push([t, an, face]);
      }
    }
    const closed = kind !== 'split' ? S - 1 : S; // round: the last point is the first
    for (let j = 0; j < NL; j++) for (let i = 0; i < (kind === 'split' ? S : S - 1); i++) { const i1 = (i + 1) % S, p0 = j * S + i, p1 = j * S + i1; idx.push(p0, p1, p0 + S, p1, p1 + S, p0 + S); }
    // end caps (the cut ends)
    const capStart = pos.length / 3;
    for (const j of [0, NL]) {
      const cc = pos.length / 3, c = a.clone().addScaledVector(ax, L * j / NL); pos.push(c.x, c.y, c.z); meta.push([j / NL, 0, 2]);
      for (let i = 0; i < closed; i++) { const p0 = j * S + i, p1 = j * S + (i + 1) % S; if (j === 0) idx.push(cc, p1, p0); else idx.push(cc, p0, p1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    // winding check: normals out from the axis
    g.computeVertexNormals(); { const nn = g.attributes.normal; let d = 0; for (let i = 0; i < capStart; i += 5) { const t = meta[i][0], c = a.clone().addScaledVector(ax, L * t); d += (pos[i * 3] - c.x) * nn.getX(i) + (pos[i * 3 + 1] - c.y) * nn.getY(i) + (pos[i * 3 + 2] - c.z) * nn.getZ(i); } if (d < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = q; } } }
    // colour by the indexed meta, then expand
    g.computeVertexNormals(); const ix = g.index.array, ng = g.toNonIndexed();
    const pa = ng.attributes.position, na = ng.attributes.normal, v = new V3(), nv = new V3(), cc = new THREE.Color();
    for (let i = 0; i < pa.count; i++) {
      v.fromBufferAttribute(pa, i); nv.fromBufferAttribute(na, i); const [t, an, face] = meta[ix[i]];
      const hr = Math.hypot(v.x, v.z), lo = v.y - gy(v.x, v.z);
      // charring: near the fire's axis, low inside the teepee, and on the side facing the fire
      const facing = -(nv.x * v.x + nv.z * v.z) / Math.max(0.01, hr);
      let ch = Math.max(sm(0.24, 0.07, hr), sm(0.32, 0.12, hr) * sm(0.3, 0.05, lo) * 0.9, sm(0.3, 0.12, hr) * sm(0.1, 0.7, facing) * 0.85);
      ch = Math.min(1, ch + 0.15 * N.n2(v.x * 30 + seed, v.y * 30 + v.z * 20));
      if (face === 2) { const rr = Math.hypot(v.clone().sub(a.clone().addScaledVector(ax, L * t)).length(), 0) / r; cc.copy(cEnd).multiplyScalar(0.85 + 0.15 * Math.sin(rr * 22 + seed)); cc.lerp(cBark2, sm(0.82, 0.98, rr)); }
      else if (face === 1) cc.copy(cWood).lerp(cWood2, 0.5 + 0.5 * N.n2(t * L * 2 + seed, an * 30));
      else { const crack = sm(0.45, 0.75, 1 - Math.abs(N.n2(an * 6 + seed, t * L * 1.1))) * 0.9 + 0.3 * sm(0.6, 0.9, 1 - Math.abs(N.n2(an * 14 + seed, t * L * 3))); cc.copy(cBark).lerp(cBark2, 0.5 + 0.5 * N.n2(an * 4 + seed, t * L * 8)).lerp(cCrack, crack * 0.8); }
      // charred wood: black with a grey sheen and a fine crackle
      const cr = cChar.clone().lerp(cChar2, 0.5 + 0.5 * N.n2(v.x * 120, v.y * 120 + v.z * 90));
      cc.lerp(cr, sm(0.2, 0.75, ch));
      const glow = sm(0.75, 1.0, ch) * sm(0.25, 0.0, lo) * (nv.y < 0.2 ? 1 : 0.4);
      if (glow > 0.05) cc.lerp(cEmber, glow * 0.6);
      P.push(v.x, v.y, v.z); NR.push(nv.x, nv.y, nv.z); CL.push(cc.r, cc.g, cc.b); GL.push(glow);
    }
  };
  {
    // the teepee: 8 pieces, feet round the inside of the ring, tops leaning in over the centre and crossing
    const n = 8, a0 = R() * 6.28;
    for (let k = 0; k < n; k++) {
      const a = a0 + k / n * 6.28 + (R() - 0.5) * 0.35, rf = 0.28 + R() * 0.09, fx = Math.cos(a) * rf, fz = Math.sin(a) * rf;
      // (a wide teepee as in the reference: the pieces lean at ~50 deg and rest on each other ~0.4-0.5 m up)
      const r = 0.045 + R() * 0.03, foot = new V3(fx, gy(fx, fz) + r * 0.7, fz);
      const top = new V3(-Math.cos(a) * (0.03 + R() * 0.08) + (R() - 0.5) * 0.08, foot.y + 0.32 + R() * 0.14, -Math.sin(a) * (0.03 + R() * 0.08) + (R() - 0.5) * 0.08);
      const d = top.clone().sub(foot), L = d.length() + 0.02 + R() * 0.07;
      log(foot, foot.clone().addScaledVector(d.normalize(), L), r, R() < 0.4 ? 'split' : 'round', R() * 40);
    }
    // two lying across the inside, one resting on the other
    const b = R() * 6.28;
    for (const [off, y, len] of [[-0.06, 0.04, 0.52], [0.08, 0.1, 0.44]]) {
      const ca = Math.cos(b + off * 6), sa = Math.sin(b + off * 6), x0 = -ca * len / 2 + off, z0 = -sa * len / 2, x1 = ca * len / 2 + off, z1 = sa * len / 2;
      log(new V3(x0, gy(x0, z0) + y, z0), new V3(x1, gy(x1, z1) + y + 0.02, z1), 0.04 + R() * 0.015, 'round', R() * 40);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(NR, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(CL, 3)); geo.setAttribute('glow', new THREE.Float32BufferAttribute(GL, 1));
  // one vertex per corner shared by its triangles (the parts were built as separate triangles): ~1/5 of the vertices
  return { geo: mergeVertices(geo, 1e-5), coals, ringR };
}
