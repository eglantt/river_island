// Bird model for the bird lab: smooth body, neck tube, head with bill, legs with webbed feet,
// wings and tail built from separate feather cards. Everything is posed on the CPU from one pose object
// (sizes in cm; the root group is scaled to metres).
import * as THREE from 'three';
import { SPECIES, palette, featherColors } from './spec.js';

const D2R = Math.PI / 180;
export const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const v2 = (a, L) => [Math.cos(a * D2R) * L, Math.sin(a * D2R) * L];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
const lp = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
const rot = (p, a) => { const c = Math.cos(a * D2R), s = Math.sin(a * D2R); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };
const col = (h) => new THREE.Color(h);

// ------------------------------------------------------------------ wing in its own plane
// u — outward along the span, v — forward; angles from +u towards +v.
const OPEN = [8, -4, -14], FOLD = [-64, 70, -100];
export function wingPlane(sp, f, glide = 0, spread = 1) {
  const W = sp.wing;
  const s = 0.5 * f + 0.5 * sm(0, 1, f), s3 = 0.5 * Math.max(0, (f - 0.05) / 0.95) + 0.5 * sm(0.08, 1, f);
  const o1 = OPEN[0], o2 = OPEN[1] - 4 * glide, o3 = OPEN[2] - 22 * glide;
  const t1 = lerp(o1, FOLD[0], s), t2 = lerp(o2, FOLD[1], s), t3 = lerp(o3, FOLD[2], s3);
  const S = [0, 0], E = add(S, v2(t1, W.hum)), Wr = add(E, v2(t2, W.uln)), T = add(Wr, v2(t3, W.hand));
  const fs = [];
  const P = W.prim, n = P.length;
  for (let i = n - 1; i >= 0; i--) {          // bottom to top: distal feathers lie under proximal ones
    const k = i / (n - 1);
    fs.push({ part: 'P', i, k, a: lp(Wr, T, 0.10 + 0.88 * Math.pow(k, 0.85)), ang: lerp(o3 - lerp(80, 3, k) * spread, -92 + 1.2 * k, s3), L: P[i], w: W.pw });
  }
  for (let j = 0; j < W.ns; j++) {             // wrist to elbow
    const k = j / (W.ns - 1);
    fs.push({ part: 'S', i: j, k, a: lp(Wr, E, 0.06 + 0.9 * k), ang: lerp(o2 - 92 - 6 * k * spread, -91 + k, s), L: W.sl * (1 - 0.06 * k), w: W.sw });
  }
  for (let j = 0; j < W.nt; j++) {
    const k = j / Math.max(1, W.nt - 1);
    fs.push({ part: 'T', i: j, k, a: lp(E, S, 0.08 + 0.55 * k), ang: lerp(-104 - 8 * k, -92 - 2 * k, s), L: W.tl * (1 - 0.25 * k), w: W.tw });
  }
  // coverts: a strip from the leading edge (hand, then shoulder–wrist skin) to a line over the feather bases
  const cov = [];
  const fwd = v2(t3 + 90, 0.7);
  for (const q of fs) if (q.part === 'P') cov.push([add(q.a, fwd), add(q.a, v2(q.ang, W.cp * (0.6 + 0.4 * q.k)))]);
  for (const q of fs) if (q.part === 'S') cov.push([lp(Wr, S, q.k * 0.72), add(q.a, v2(q.ang, W.cs))]);
  for (const q of fs) if (q.part === 'T') cov.push([lp(Wr, S, 0.72 + 0.26 * q.k), add(q.a, v2(q.ang, W.cs * 0.8))]);
  const alula = { part: 'A', i: 0, k: 0, a: Wr, ang: t3 + 12 + 20 * s3, L: W.hand * 0.55, w: W.pw * 0.6 };
  return { S, E, Wr, T, fs, cov, alula };
}

// ------------------------------------------------------------------ feather cards
const PROF_P = [[0, 0.16], [0.15, 0.4], [0.4, 0.5], [0.75, 0.44], [0.92, 0.3], [0.99, 0.12], [1, 0]];
const PROF_S = [[0, 0.18], [0.12, 0.42], [0.35, 0.5], [0.7, 0.48], [0.9, 0.38], [0.97, 0.22], [1, 0]];
function profW(prof, t) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [ta, wa] = prof[i], [tb, wb] = prof[i + 1];
    if (t >= ta && t <= tb) return lerp(wa, wb, (t - ta) / (tb - ta + 1e-9));
  }
  return 0;
}
// rows of a card: [t, upperColour, underColour] with doubled rows at colour borders
function cardRows(prof, upper, under, segs, usegs) {
  usegs = usegs || segs;
  const ts = new Set(prof.map((p) => p[0]));
  for (const [a, b] of segs.concat(usegs)) { ts.add(a); ts.add(b); }
  const arr = [...ts].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
  const colAt = (t, base, eps, sg) => { let c = base; for (const [a, b, cc] of sg) if (t + eps > a && t + eps < b + 1e-6) c = cc; return c; };
  const rows = [];
  for (const t of arr) {
    const c0 = colAt(t, upper, -1e-4, segs), c1 = colAt(t, upper, 1e-4, segs);
    const u0 = colAt(t, under, -1e-4, usegs), u1 = colAt(t, under, 1e-4, usegs);
    if (t > 0 && (c0 !== c1 || u0 !== u1)) rows.push([t, c0, u0]);
    rows.push([t, c1, u1]);
  }
  return rows;
}

// A batch of cards sharing one geometry: positions are rewritten every frame.
class CardBatch {
  constructor() { this.cards = []; this.nv = 0; }
  add(card) { card.v0 = this.nv; this.nv += card.rows.length * 2; this.cards.push(card); return card; }
  build(mat) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.nv * 3);
    const c = new Float32Array(this.nv * 3), cb = new Float32Array(this.nv * 3), nrm = new Float32Array(this.nv * 3);
    const tmp = new THREE.Color();
    for (const cd of this.cards) cd.rows.forEach((r, i) => {
      for (let s = 0; s < 2; s++) {
        const v = cd.v0 + i * 2 + s;
        tmp.set(r[1]).toArray(c, v * 3); tmp.set(r[2]).toArray(cb, v * 3);
      }
    });
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('colorB', new THREE.BufferAttribute(cb, 3));
    this.nrm = nrm;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    return this.mesh;
  }
  // after the first posing: choose triangle winding so that the front face is the card's upper side
  index(upN) {
    const idx = [];
    const P = this.pos, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const cd of this.cards) {
      const n = cd.rows.length;
      let flip = false;
      // find a non-degenerate triangle to test
      for (let i = 0; i < n - 1; i++) {
        const u0 = cd.v0 + i * 2, d0 = u0 + 1, u1 = u0 + 2;
        a.fromArray(P, u0 * 3); b.fromArray(P, d0 * 3); c.fromArray(P, u1 * 3);
        const cr = b.sub(a).cross(c.sub(a));
        if (cr.lengthSq() > 1e-8) { flip = cr.dot(cd.up || upN) < 0; break; }
      }
      cd.flip = flip;
      for (let i = 0; i < n - 1; i++) {
        const u0 = cd.v0 + i * 2, d0 = u0 + 1, u1 = u0 + 2, d1 = u0 + 3;
        if (!flip) idx.push(u0, d0, u1, d0, d1, u1); else idx.push(u0, u1, d0, d0, u1, d1);
      }
    }
    this.geo.setIndex(idx);
  }
  done() { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true; this.geo.computeBoundingSphere(); }
}

// one shared material family: vertex colours with a separate colour for the back face
function cardMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 colorB;\nvarying vec3 vColB;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColB = colorB;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vColB;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= gl_FrontFacing ? vColor : vColB;')
      // thin feathers let light through: a little self-light, more on the underside
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (gl_FrontFacing ? 0.05 : 0.3);');
  };
  m.customProgramCacheKey = () => 'birdcard';
  return m;
}

// ------------------------------------------------------------------ torso (static, torso-local)
function smoothClosed(P) {
  const out = [], n = P.length;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let j = 0; j < 8; j++) {
      const t = j / 8, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  return out;
}
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }

function torsoGeometry(sp, kind) {
  const P = smoothClosed(sp.torso);
  const xs = P.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const NX = 40, NR = 24;
  const slice = (x) => {
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) {
        const y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
    }
    return lo > hi ? [0, 0] : [lo, hi];
  };
  let hmax = 0;
  for (let i = 0; i <= NX; i++) { const [lo, hi] = slice(lerp(x0, x1, i / NX)); hmax = Math.max(hmax, hi - lo); }
  const pal = palette(kind);
  const pos = [], colr = [], idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= NX; i++) {
    const t = i / NX, x = lerp(x0 + 0.05, x1 - 0.05, 0.5 - 0.5 * Math.cos(t * Math.PI));
    const [lo, hi] = slice(x);
    const mid = (lo + hi) / 2, cap = (i === 0 || i === NX) ? 0 : 1, ry = (hi - lo) / 2 * cap;
    const rz = sp.W / 2 * Math.pow(Math.max(0, (hi - lo) / hmax), 0.75) * cap;
    for (let j = 0; j < NR; j++) {
      const th = j / NR * Math.PI * 2;
      const y = mid + ry * Math.sin(th), z = rz * Math.cos(th);
      pos.push(x, y, z);
      c.set(pal.body);
      if (kind === 'drake') {
        if (y < mid - ry * 0.35) c.set(pal.belly);
        if (((x - 13) / 7.5) ** 2 + (y / 9.5) ** 2 < 1) c.set(pal.breast);
        if (x < -11.8) c.set(pal.rear); else if (x < -11.0) c.set(0xf0eee8);
        if (y > mid + ry * 0.6 && x > -11) c.set(pal.back);
      } else if (kind === 'hen') {
        const hv = hash(Math.round(x * 1.6), Math.round(y * 1.6 + z * 1.3));
        if (hv > 0.55) c.lerp(new THREE.Color(pal.mott), 0.35 + 0.4 * (hv - 0.55) / 0.45);
        if (y < mid - ry * 0.55) c.set(pal.belly);
      } else {
        if (y > mid + ry * 0.55) c.set(pal.mantle);
      }
      colr.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NR; j++) {
    const a = i * NR + j, b = i * NR + (j + 1) % NR, a2 = a + NR, b2 = b + NR;
    idx.push(a, a2, b, b, a2, b2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ head and bill (static, head-local)
function headGeometry(sp, kind) {
  const g = new THREE.SphereGeometry(1, 20, 14);
  const p = g.attributes.position, pal = palette(kind), c = new THREE.Color(), cs = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * sp.headA, y = p.getY(i) * sp.headB, z = p.getZ(i) * sp.headW;
    p.setXYZ(i, x, y, z);
    c.set(pal.head);
    if (kind === 'hen') {
      if (y > sp.headB * 0.55) c.set(0x6e5236);
      if (Math.abs(y - sp.headB * 0.22) < 0.35 && x > -sp.headA * 0.6) c.set(pal.stripe);
    }
    cs.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  g.computeVertexNormals();
  return g;
}
function profAt(pr, t) {
  for (let i = 0; i < pr.length - 1; i++) if (t >= pr[i][0] && t <= pr[i + 1][0]) return lerp(pr[i][1], pr[i + 1][1], (t - pr[i][0]) / (pr[i + 1][0] - pr[i][0]));
  return pr[pr.length - 1][1];
}
function billGeometry(sp, kind) {
  const B = sp.bill, pal = palette(kind), NT = 16, NR = 12, pos = [], cs = [], idx = [], c = new THREE.Color();
  const duck = kind !== 'gull';
  for (let i = 0; i <= NT; i++) {
    const t = i / NT, x = t * B.L, top = profAt(B.top, t), bot = profAt(B.bot, t), w = profAt(B.w, t);
    const mid = (top + bot) / 2, ry = Math.max(0.02, (top - bot) / 2);
    for (let j = 0; j < NR; j++) {
      const th = j / NR * Math.PI * 2, cc = Math.cos(th), ss = Math.sin(th);
      const zc = duck ? Math.sign(cc) * Math.pow(Math.abs(cc), 0.55) : cc;
      const y = mid + ry * ss, z = w * zc;
      pos.push(x, y, z);
      c.set(pal.bill);
      if (duck && t > 0.86 && ss > 0) c.set(pal.nail);
      if (kind === 'hen' && t > 0.2 && t < 0.75 && ss > 0.3) c.set(pal.saddle);
      if (!duck && t > 0.62 && t < 0.8 && ss < -0.2) c.set(pal.spot);
      cs.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < NT; i++) for (let j = 0; j < NR; j++) {
    const a = i * NR + j, b = i * NR + (j + 1) % NR;
    idx.push(a, b, a + NR, b, b + NR, a + NR);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function footGeometry(sp) {
  // foot-local: toes along +x, spread in z, flat in y
  const L = sp.toe, pts = [[0, 0]];
  const toes = [[-24, 0.85], [0, 1], [24, 0.88]];
  const tip = (a, k) => [Math.cos(a * D2R) * L * k, Math.sin(a * D2R) * L * k];
  const web = (a, b) => { const p = tip(a, 0.62), q = tip(b, 0.62); return [(p[0] + q[0]) / 2 * 0.92, (p[1] + q[1]) / 2]; };
  const ring = [tip(-24, 0.85), web(-24, 0), tip(0, 1), web(0, 24), tip(24, 0.88)];
  const pos = [0, 0, 0], idx = [];
  for (const [x, z] of ring) pos.push(x, 0, z);
  for (let i = 1; i < ring.length; i++) idx.push(0, i, i + 1);
  // hind toe
  pos.push(-L * 0.22, 0, 0.12, -L * 0.22, 0, -0.12);
  const h = pos.length / 3;
  idx.push(0, h - 2, h - 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ leg IK (sagittal plane)
function legIK(K, F, lt, la) {
  const dx = F[0] - K[0], dy = F[1] - K[1];
  let d = Math.hypot(dx, dy);
  d = Math.max(Math.abs(lt - la) + 0.05, Math.min(lt + la - 0.02, d));
  const base = Math.atan2(dy, dx);
  const a = Math.acos(Math.max(-1, Math.min(1, (lt * lt + d * d - la * la) / (2 * lt * d))));
  let A = null;
  for (const sg of [1, -1]) {
    const P = [K[0] + Math.cos(base + sg * a) * lt, K[1] + Math.sin(base + sg * a) * lt];
    if (dx * (P[1] - K[1]) - dy * (P[0] - K[0]) < 0) A = P;
  }
  if (!A) A = [K[0] + Math.cos(base) * lt, K[1] + Math.sin(base) * lt];
  const ang = Math.atan2(F[1] - A[1], F[0] - A[0]);
  return [A, [A[0] + Math.cos(ang) * la, A[1] + Math.sin(ang) * la]];
}

// ------------------------------------------------------------------ the bird
export function createBird(kind) {
  const sp = SPECIES[kind], pal = palette(kind);
  const root = new THREE.Group(); root.scale.setScalar(0.01);
  const torsoG = new THREE.Group(); root.add(torsoG);
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const torso = new THREE.Mesh(torsoGeometry(sp, kind), bodyMat); torso.castShadow = true; torsoG.add(torso);
  // neck tube (root-local, rebuilt per frame)
  const NRING = 16, NSEG = 14;
  const neckPos = new Float32Array(NRING * NSEG * 3), neckCol = new Float32Array(NRING * NSEG * 3), nIdx = [];
  for (let i = 0; i < NRING - 1; i++) for (let j = 0; j < NSEG; j++) {
    const a = i * NSEG + j, b = i * NSEG + (j + 1) % NSEG; nIdx.push(a, a + NSEG, b, b, a + NSEG, b + NSEG);
  }
  const neckG = new THREE.BufferGeometry();
  neckG.setAttribute('position', new THREE.BufferAttribute(neckPos, 3).setUsage(THREE.DynamicDrawUsage));
  neckG.setAttribute('color', new THREE.BufferAttribute(neckCol, 3));
  neckG.setIndex(nIdx);
  const neck = new THREE.Mesh(neckG, bodyMat); neck.castShadow = true; neck.frustumCulled = false; root.add(neck);
  { // neck colours along its length
    const c = new THREE.Color();
    for (let i = 0; i < NRING; i++) {
      const t = i / (NRING - 1);
      if (kind === 'drake') c.set(t < 0.42 ? pal.neck[0] : (t < 0.52 ? 0xf2f0ea : pal.neck[2]));
      else c.set(pal.neck[Math.min(2, Math.floor(t * 3))]);
      for (let j = 0; j < NSEG; j++) c.toArray(neckCol, (i * NSEG + j) * 3);
    }
  }
  const head = new THREE.Group(); root.add(head);
  const headM = new THREE.Mesh(headGeometry(sp, kind), bodyMat); headM.castShadow = true; head.add(headM);
  const billM = new THREE.Mesh(billGeometry(sp, kind), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  billM.position.set(sp.headA * 0.82, -sp.headB * 0.18, 0); billM.castShadow = true; head.add(billM);
  for (const s of [-1, 1]) {
    const ex = sp.headA * 0.32, ey = sp.headB * 0.22;
    const ez = sp.headW * Math.sqrt(Math.max(0, 1 - (ex / sp.headA) ** 2 - (ey / sp.headB) ** 2));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(kind === 'gull' ? 0.5 : 0.42, 10, 8), new THREE.MeshStandardMaterial({ color: pal.eye, roughness: 0.2 }));
    eye.position.set(ex, ey, s * ez * 0.97); head.add(eye);
    if (kind === 'gull') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.12, 6, 14), new THREE.MeshStandardMaterial({ color: pal.ring }));
      ring.position.copy(eye.position); ring.position.z += s * 0.06; head.add(ring);
      const pu = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      pu.position.copy(eye.position); pu.position.z += s * 0.38; head.add(pu);
    }
  }
  // legs
  const legMat = new THREE.MeshStandardMaterial({ color: sp.leg, roughness: 0.6 });
  const featherLeg = new THREE.MeshStandardMaterial({ color: kind === 'drake' ? pal.belly : pal.body, roughness: 0.9 });
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const ball = new THREE.SphereGeometry(1, 8, 6);
  const footG = footGeometry(sp);
  const legs = [0, 1].map(() => {
    const L = {
      thigh: new THREE.Mesh(cyl, featherLeg), shin: new THREE.Mesh(cyl, legMat), tars: new THREE.Mesh(cyl, legMat),
      ank: new THREE.Mesh(ball, legMat), foot: new THREE.Mesh(footG, new THREE.MeshStandardMaterial({ color: sp.leg, roughness: 0.6, side: THREE.DoubleSide })),
    };
    for (const k in L) { L[k].castShadow = true; root.add(L[k]); }
    return L;
  });
  // wings + tail: feather cards
  const cardMat = cardMaterial();
  const wings = [false, true].map((left) => {
    const B = new CardBatch();
    const wp0 = wingPlane(sp, 0);
    for (const q of wp0.fs) {
      const [up, un, segs, usegs] = featherColors(kind, q.part, q.i);
      B.add({ q: q.part + q.i, rows: cardRows(q.part === 'P' ? PROF_P : PROF_S, up, un, segs, usegs) });
    }
    { const [up, un] = featherColors(kind, 'A', 0); B.add({ q: 'A', rows: cardRows(PROF_P, up, un, []) }); }
    { const [up, un] = featherColors(kind, 'C', 0); B.cov = B.add({ q: 'C', rows: wp0.cov.map((_, i) => [i, up, un]) }); }
    if (kind !== 'gull') { B.band = B.add({ q: 'band', rows: wp0.fs.filter((q) => q.part === 'S').map((_, i) => [i, 0xf2f0ea, 0xebe8e1]) }); }
    torsoG.add(B.build(cardMat));
    return { left, B };
  });
  const tail = new CardBatch();
  for (let j = 0; j < sp.tailN; j++) {
    const [up, un, segs] = featherColors(kind, 'R', j);
    tail.add({ q: 'R' + j, rows: cardRows(PROF_S, up, un, segs) });
  }
  torsoG.add(tail.build(cardMat));
  // drake curls
  let curls = null;
  if (kind === 'drake') {
    curls = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.22, 6, 12, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6 }));
    curls.position.set(sp.tailB[0] - 2.2, sp.tailB[1] + 2.4, 0); curls.rotation.z = 0.6; torsoG.add(curls);
  }
  // skeleton overlay
  const skelPos = new Float32Array(64 * 2 * 3), jointPos = new Float32Array(64 * 3);
  const skG = new THREE.BufferGeometry(); skG.setAttribute('position', new THREE.BufferAttribute(skelPos, 3).setUsage(THREE.DynamicDrawUsage));
  const skel = new THREE.LineSegments(skG, new THREE.LineBasicMaterial({ color: 0xd0392b, depthTest: false, transparent: true }));
  skel.renderOrder = 10; skel.frustumCulled = false;
  const jG = new THREE.BufferGeometry(); jG.setAttribute('position', new THREE.BufferAttribute(jointPos, 3).setUsage(THREE.DynamicDrawUsage));
  const joints = new THREE.Points(jG, new THREE.PointsMaterial({ color: 0xd0392b, size: 7, sizeAttenuation: false, depthTest: false, transparent: true }));
  joints.renderOrder = 11; joints.frustumCulled = false;
  root.add(skel); root.add(joints);

  // ---------------- posing
  const tmpM = new THREE.Matrix4(), mx = new THREE.Matrix4(), my = new THREE.Matrix4(), mz = new THREE.Matrix4();
  const Y = new THREE.Vector3(0, 1, 0), vA = new THREE.Vector3(), vB = new THREE.Vector3();
  let first = true;

  function placeCyl(m, a, b, r, rz) {
    vA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = vA.length();
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(Y, vA.normalize());
    m.scale.set(r, Math.max(0.01, L), rz || r);
  }

  function writeCard(B, cd, A, d, n, nrm, L, w, prof, lift) {
    const P = B.pos, N = B.nrm;
    cd.rows.forEach((r, i) => {
      const t = r[0], ww = w * profW(prof, t);
      for (let s = 0; s < 2; s++) {
        const k = s === 0 ? ww : -ww * 0.8, v = (cd.v0 + i * 2 + s) * 3;
        P[v] = A[0] + d[0] * L * t + n[0] * k + nrm[0] * lift;
        P[v + 1] = A[1] + d[1] * L * t + n[1] * k + nrm[1] * lift;
        P[v + 2] = A[2] + d[2] * L * t + n[2] * k + nrm[2] * lift;
        N[v] = nrm[0]; N[v + 1] = nrm[1]; N[v + 2] = nrm[2];
      }
    });
  }
  function writeStrip(B, cd, pairs, nrm, lift) {
    const P = B.pos, N = B.nrm;
    pairs.forEach((pr, i) => {
      for (let s = 0; s < 2; s++) {
        const p = pr[s], v = (cd.v0 + i * 2 + s) * 3;
        P[v] = p[0] + nrm[0] * lift; P[v + 1] = p[1] + nrm[1] * lift; P[v + 2] = p[2] + nrm[2] * lift;
        N[v] = nrm[0]; N[v + 1] = nrm[1]; N[v + 2] = nrm[2];
      }
    });
  }

  const LAYER = 0.07;
  function poseWing(W, wpar, sh3) {
    const left = W.left, B = W.B;
    const wp = wingPlane(sp, wpar.fold, wpar.glide || 0, wpar.spread == null ? 1 : wpar.spread);
    mz.makeRotationZ((wpar.roll || 0) * D2R); mx.makeRotationX(wpar.elev * D2R); my.makeRotationY((wpar.sweep || 0) * D2R);
    tmpM.copy(my).multiply(mx).multiply(mz);
    const e = tmpM.elements;
    const mz_ = left ? -1 : 1;
    const xf = (u, v, h) => [sh3[0] + e[0] * v + e[4] * h + e[8] * u, sh3[1] + e[1] * v + e[5] * h + e[9] * u, mz_ * (e[2] * v + e[6] * h + e[10] * u) + sh3[2]];
    const xd = (u, v) => [e[0] * v + e[8] * u, e[1] * v + e[9] * u, mz_ * (e[2] * v + e[10] * u)];
    const nrm = [e[4], e[5], mz_ * e[6]];
    let layer = 0;
    wp.fs.forEach((q, k) => {
      const d = [Math.cos(q.ang * D2R), Math.sin(q.ang * D2R)], n = [-d[1], d[0]];
      writeCard(B, B.cards[k], xf(q.a[0], q.a[1], 0), xd(d[0], d[1]), xd(n[0], n[1]), nrm, q.L, q.w, q.part === 'P' ? PROF_P : PROF_S, (layer++) * LAYER);
    });
    const al = wp.alula, da = [Math.cos(al.ang * D2R), Math.sin(al.ang * D2R)];
    writeCard(B, B.cards[wp.fs.length], xf(al.a[0], al.a[1], 0), xd(da[0], da[1]), xd(-da[1], da[0]), nrm, al.L, al.w, PROF_P, (layer + 1) * LAYER);
    writeStrip(B, B.cov, wp.cov.map(([a, b]) => [xf(a[0], a[1], 0), xf(b[0], b[1], 0)]), nrm, (layer + 2) * LAYER);
    if (B.band) {
      const ss = wp.fs.filter((q) => q.part === 'S');
      writeStrip(B, B.band, ss.map((q) => {
        const p0 = add(q.a, v2(q.ang, sp.wing.cs - 0.7)), p1 = add(q.a, v2(q.ang, sp.wing.cs + 0.1));
        return [xf(p0[0], p0[1], 0), xf(p1[0], p1[1], 0)];
      }), nrm, (layer + 3) * LAYER);
    }
    return { S: xf(wp.S[0], wp.S[1], 0), E: xf(wp.E[0], wp.E[1], 0), Wr: xf(wp.Wr[0], wp.Wr[1], 0), T: xf(wp.T[0], wp.T[1], 0) };
  }

  const skelSeg = [], skelJ = [];
  function setPose(p) {
    const pitch = p.pitch;
    torsoG.position.set(p.pos[0], p.pos[1], 0); torsoG.rotation.z = pitch * D2R;
    const tf = (q) => { const r = rot(q, pitch); return [p.pos[0] + r[0], p.pos[1] + r[1]]; };
    // ---- neck chain and head (root-local)
    const N0 = tf(sp.neck0);
    const chain = [N0];
    sp.neckL.forEach((L, i) => chain.push(add(chain[chain.length - 1], v2(p.neck[i], L))));
    const ha = p.head;
    let HC = add(chain[3], v2(ha, sp.headA * 0.45)); HC = add(HC, v2(ha + 90, sp.headB * 0.15));
    head.position.set(HC[0], HC[1], 0); head.rotation.z = ha * D2R;
    billM.rotation.z = (p.bill || 0) * D2R;
    // tube: Catmull-Rom through [back-extended start, chain..., head centre]
    const back = add(N0, v2(p.neck[0] + 180, 2.5));
    const pts = [back, ...chain, HC];
    const radii = [sp.neckW[0] * 0.55, sp.neckW[0] / 2, sp.neckW[1] / 2, sp.neckW[2] / 2, sp.neckW[2] / 2 * 0.95, sp.headB * 0.8];
    const segN = pts.length - 1;
    for (let i = 0; i < NRING; i++) {
      const u = i / (NRING - 1) * segN, si = Math.min(segN - 1, Math.floor(u)), t = u - si;
      const p0 = pts[Math.max(0, si - 1)], p1 = pts[si], p2 = pts[si + 1], p3 = pts[Math.min(segN, si + 2)];
      const cr = (c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t * t * t);
      const crd = (c) => 0.5 * ((-p0[c] + p2[c]) + 2 * (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t + 3 * (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t * t);
      const cx = cr(0), cy = cr(1);
      let tx = crd(0), ty = crd(1); const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const r = lerp(radii[si], radii[si + 1], t);
      for (let j = 0; j < NSEG; j++) {
        const th = j / NSEG * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
        const v = (i * NSEG + j) * 3;
        neckPos[v] = cx + (-ty) * r * c; neckPos[v + 1] = cy + tx * r * c; neckPos[v + 2] = r * 0.9 * s;
      }
    }
    neckG.attributes.position.needsUpdate = true; neckG.computeVertexNormals(); neckG.computeBoundingSphere();
    // ---- tail
    {
      const ta = (p.tail || 0) * D2R, fan = p.tailFan == null ? 0.15 : p.tailFan;
      const half = lerp(10, 62, fan) * D2R, n = sp.tailN;
      const tb = sp.tailB;
      const ct = Math.cos(ta), st = Math.sin(ta);
      // tail plane: back direction (-cos ta, -sin ta)… rotated by ta about z
      const nrm = [-st, ct, 0];
      const order = [...Array(n).keys()].sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2));
      order.forEach((j, layer) => {
        const k = j / (n - 1) * 2 - 1, a = k * half;
        const dl = [-Math.cos(a), 0, Math.sin(a)];       // in tail plane (before pitch by ta)
        const d = [dl[0] * ct, dl[0] * st, dl[2]];
        const nn = [Math.sin(a) * ct, Math.sin(a) * st, Math.cos(a)];
        const A = [tb[0], tb[1], k * sp.W * 0.12];
        const L = sp.tailL * (sp.name === 'duck' ? 1 - 0.28 * k * k : 1 - 0.04 * Math.abs(k));
        writeCard(tail, tail.cards[j], A, d, nn, nrm, L, sp.tailW / n * 2.1, PROF_S, layer * 0.06);
      });
    }
    // ---- wings
    const sh = sp.shoulder;
    const wingOut = [];
    for (const W of wings) {
      const wpar = (W.left && p.far) ? Object.assign({}, p.wing, p.far) : p.wing;
      const tuck = sm(20, sp.tuck.elev, wpar.elev);
      const z = sp.W * lerp(0.36, sp.tuck.z, tuck) * (W.left ? -1 : 1);
      wingOut.push(poseWing(W, wpar, [sh[0], sh[1], z]));
    }
    // ---- legs
    const hip = tf(sp.hip), K = tf(sp.knee);
    const legOut = [];
    [0, 1].forEach((li) => {
      let F = p.feet[li], toe = p.toe[li];
      if (!F) { F = tf([sp.knee[0] - 3, sp.knee[1] - 1]); toe = pitch - 170; }
      const [A, Fr] = legIK(K, F, sp.tib, sp.tar);
      const z = sp.legZ * (li === 0 ? 1 : -1);
      const L = legs[li];
      const bare = sp.name === 'gull' ? 0.62 : 0.85;
      const M = lp(K, A, bare);
      placeCyl(L.thigh, [K[0], K[1], z], [M[0], M[1], z], sp.legw * 0.95);
      placeCyl(L.shin, [M[0], M[1], z], [A[0], A[1], z], sp.legw * 0.55);
      placeCyl(L.tars, [A[0], A[1], z], [Fr[0], Fr[1], z], sp.legw * 0.45, sp.legw * 0.35);
      L.ank.position.set(A[0], A[1], z); L.ank.scale.setScalar(sp.legw * 0.55);
      L.foot.position.set(Fr[0], Fr[1], z); L.foot.rotation.set(0, 0, toe * D2R);
      legOut.push({ K, A, F: Fr, toe, z });
    });
    // ---- skeleton overlay (root-local)
    skelSeg.length = 0; skelJ.length = 0;
    const P3 = (q, z = 0) => [q[0], q[1], z];
    const TW = (q) => { const r = rot([q[0], q[1]], pitch); return [p.pos[0] + r[0], p.pos[1] + r[1], q[2]]; };
    const spine = [P3(tf(sp.tailB)), P3(hip), P3(tf([sh[0], sh[1] - 3])), ...chain.map((c) => P3(c)), P3(HC)];
    for (let i = 0; i < spine.length - 1; i++) skelSeg.push(spine[i], spine[i + 1]);
    skelJ.push(...spine.slice(1));
    for (const lg of legOut) {
      const z = lg.z, tt = add(lg.F, v2(lg.toe, sp.toe));
      const ch = [P3(hip, z), P3(lg.K, z), P3(lg.A, z), P3(lg.F, z), P3(tt, z)];
      for (let i = 0; i < ch.length - 1; i++) skelSeg.push(ch[i], ch[i + 1]);
      skelJ.push(ch[1], ch[2], ch[3]);
    }
    for (const w of wingOut) {
      const ch = [w.S, w.E, w.Wr, w.T].map(TW);
      for (let i = 0; i < 3; i++) skelSeg.push(ch[i], ch[i + 1]);
      skelJ.push(...ch);
    }
    skelPos.fill(0); jointPos.fill(0);
    skelSeg.forEach((q, i) => { if (i < 128) skelPos.set(q, i * 3); });
    skelJ.forEach((q, i) => { if (i < 64) jointPos.set(q, i * 3); });
    skG.setDrawRange(0, Math.min(128, skelSeg.length)); jG.setDrawRange(0, Math.min(64, skelJ.length));
    skG.attributes.position.needsUpdate = true; jG.attributes.position.needsUpdate = true;

    if (first) {
      // winding: upper side = front face (decided once, on an open horizontal wing)
      for (const W of wings) poseWing(W, { elev: 0, fold: 0 }, [0, 0, 0]);
      for (const W of wings) W.B.index(new THREE.Vector3(0, 1, 0));
      tail.index(new THREE.Vector3(0, 1, 0));
      first = false;
      return setPose(p);
    }
    for (const W of wings) W.B.done();
    tail.done();
    return { chain, HC, legOut, wingOut };
  }
  return { root, setPose, kind, sp, skel, joints, showSkeleton(v) { skel.visible = joints.visible = v; } };
}
