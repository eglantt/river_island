import * as THREE from 'three';
import { makeNoise, rng } from './noise.js';
import { makeFoliageAtlas, CardAcc, cardAxes, TILE, TexAcc, BARKH, leafGeo, WCTX, wpush, wattrs } from './foliage.js';
import { makeBarks } from './bark.js';
import { makeFlowerAtlas, flowerGeometry, FLOWER_KINDS, FLOWER_SIZE } from './flowers.js';
import { growSkeleton, pipeRadii, skeletonTubes, tube, rootPath, samplePts } from './treegen.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { U, patch, barkHook, waterMaterial, rainMaterial, pointsMaterial, mistMaterial, skyMaterial } from './shaders.js';

const C = (h) => new THREE.Color(h);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- geometry accumulator (non-indexed position/normal/color/sway) ----------
export class Acc {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.W = [[], [], [], []]; }
  add(geo, colorFn, swayFn) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); nn.fromBufferAttribute(N, i);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z);
      const c = colorFn(v, nn); this.c.push(c.r, c.g, c.b); this.s.push(swayFn ? swayFn(v) : 0);
      if (WCTX.on) wpush(this.W, v);
    }
    if (g !== geo) g.dispose(); geo.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    wattrs(g, this.W);
    g.computeBoundingSphere();
    return g;
  }
}

export function limbGeo(p0, p1, r0, r1, segs = 6, hseg = 2) {
  const dir = new THREE.Vector3().subVectors(p1, p0), len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, hseg, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(p0.x, p0.y, p0.z);
  return g;
}

// one continuous bent limb through several points (no seams or cut faces at the bends); radius varies smoothly
export function curveLimbGeo(pts, rads, segs = 8, steps = 0) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), ns = steps || Math.max(6, pts.length * 4);
  const g = new THREE.TubeGeometry(curve, ns, 1, segs, false), P = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  const radAt = (t) => { const f = t * (rads.length - 1), i = Math.min(rads.length - 2, Math.floor(f)), u = f - i, k = u * u * (3 - 2 * u); return rads[i] + (rads[i + 1] - rads[i]) * k; };
  for (let i = 0; i <= ns; i++) {
    const t = i / ns; curve.getPointAt(t, c); const r = radAt(t);
    for (let j = 0; j <= segs; j++) { const k = i * (segs + 1) + j; v.fromBufferAttribute(P, k).sub(c).multiplyScalar(r).add(c); P.setXYZ(k, v.x, v.y, v.z); }
  }
  g.computeVertexNormals(); g.userData.curve = curve;
  return g;
}

// flat (slightly domed) disc closing a cylinder end, with concentric rings of vertices for the cut-wood colouring
export function capDisc(c, axis, r, segs = 8, rings = 3, dome = 0.05) {
  const ax = axis.clone().normalize(), u = new THREE.Vector3(Math.abs(ax.y) < 0.9 ? 0 : 1, Math.abs(ax.y) < 0.9 ? 1 : 0, 0).cross(ax).normalize(), w = new THREE.Vector3().crossVectors(ax, u);
  const pt = (j, k) => { const f = 1 - k / rings, a = j / segs * Math.PI * 2; return c.clone().addScaledVector(u, Math.cos(a) * r * f).addScaledVector(w, Math.sin(a) * r * f).addScaledVector(ax, r * dome * (1 - f * f)); };
  const pos = [];
  for (let k = 0; k < rings; k++) for (let j = 0; j < segs; j++) {
    const a = pt(j, k), b = pt(j + 1, k), cc = pt(j, k + 1), d = pt(j + 1, k + 1);
    pos.push(a.x, a.y, a.z, cc.x, cc.y, cc.z, b.x, b.y, b.z, b.x, b.y, b.z, cc.x, cc.y, cc.z, d.x, d.y, d.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const nA = g.attributes.normal; if (nA.getX(0) * ax.x + nA.getY(0) * ax.y + nA.getZ(0) * ax.z < 0) { const A = g.attributes.position; for (let i = 0; i < A.count; i += 3) for (let q = 0; q < 3; q++) { const t = A.getComponent(i + 1, q); A.setComponent(i + 1, q, A.getComponent(i + 2, q)); A.setComponent(i + 2, q, t); } g.computeVertexNormals(); }
  return g;
}

// Displaced icosahedron blob with soft radial normals
export function blobGeo(N, c, r, sy, detail = 1, rough = 0.28) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const P = g.attributes.position, Nn = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const k = 1 + rough * N.n2(v.x * 1.7 + c.x * 0.37 + v.z, v.y * 1.7 + c.z * 0.41 + c.y);
    const nx = v.x, ny = v.y, nz = v.z;
    v.multiplyScalar(r * k); v.y *= sy;
    P.setXYZ(i, v.x + c.x, v.y + c.y, v.z + c.z);
    const L = Math.hypot(nx, ny / sy, nz); Nn.setXYZ(i, nx / L, ny / sy / L, nz / L);
  }
  return g;
}

const atlasCache = {};
function foliageMats(Q) {
  const size = Q.atlas;
  if (!atlasCache[size]) atlasCache[size] = makeFoliageAtlas(size);
  const map = atlasCache[size];
  const mk = (key, amp) => {
    const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, map, alphaTest: 0.5, side: THREE.DoubleSide, alphaToCoverage: !!Q.bloom }), key, amp, { NOFLIP: '', FOLI: '', CARD: '' });
    return m;
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide });
  return { mk, depth };
}
export function buildWorld(seed, Q) {
  let Hmesh = null;
  let world_bake = () => {}, world_dispose = () => {}, bushImpGeo = null, world_demo = null;
  const bushList = [], demoPts = [], poplarPts = []; let world_lilyStat = null, world_cliffRoots = [], Rsrc = rng(seed); const R = () => Rsrc(), N = makeNoise(seed), group = new THREE.Group();
  // Each block of the world draws from its own random stream that depends only on the seed (never on the quality
  // preset): a quality-dependent count in one block (leaves, grass blades...) must not shift what comes after it.
  const stream = (k) => rng(((seed ^ Math.imul(0x9e3779b1, k + 1)) >>> 0) || 1), sec = (k) => { Rsrc = stream(k); };
  const meshes = {};
  WCTX.on = !!Q.wind2; WCTX.cur = null; // wind v2 data (wind demo only)
  // ---------- river & island shape ----------
  // river: straight calm reach at the island, then big bends up- and downstream (S-curve)
  const SG = R() < 0.5 ? -1 : 1, PH = R() * 6.28, WG = 4 + R() * 3, HW = 40;
  const mz = (x) => { const s = Math.sign(x), ax = Math.abs(x); return SG * s * (125 * sm(110, 430, ax) - 85 * sm(620, 1050, ax)) + WG * Math.sin(x * 0.019 + PH); };
  const mzc = (x) => mz(x + 25) - 2 * mz(x) + mz(x - 25); // curvature sign: river bends toward +z if > 0
  U.uRiver.value.set(SG, PH, WG, HW);
  const zc0 = mz(0), irx = 19 + R() * 5, irz = 12 + R() * 3, ia = (R() - 0.5) * 0.5, ca = Math.cos(ia), sa = Math.sin(ia);
  function islandE(x, z) {
    const u = x * ca + (z - zc0) * sa, v = -x * sa + (z - zc0) * ca;
    return Math.hypot(u / irx, v / irz) + 0.13 * N.n2(x * 0.055 + 11, z * 0.055) + 0.05 * N.n2(x * 0.19, z * 0.19);
  }
  // ---------- tail bar: sand settles in the calm wake downstream of the island (the current runs toward +x) ----------
  // a tongue of sand from the island's tail along the current, 6-8 m wide at the root, tapering, the end curled a
  // little; a shallow apron around it. Own random stream so the rest of the world keeps its layout.
  const RB = rng(seed ^ 0x7a11); let snakeBank = null;
  const TB = (() => {
    const sl = (mz(2) - mz(-2)) / 4, ln = Math.hypot(1, sl), dx = 1 / ln, dz = sl / ln;
    let tx = 0, tz = zc0;
    for (let k = 0; k < 600; k++) { if (islandE(tx, tz) > 0.97) break; tx += dx * 0.1; tz += dz * 0.1; }
    const L = 27 + RB() * 6, w0 = 6.2 + RB() * 0.8, curl = (RB() < 0.5 ? -1 : 1) * (1.6 + RB() * 2.0), root = 5;
    return { tx, tz, dx, dz, L, w0, curl, root, ox: tx - dx * root, oz: tz - dz * root, len: L + root };
  })();
  // bar frame: s = 0 at the root (inside the island) .. 1 at the tip; n = signed lateral offset from the (curled) axis
  const tbFrame = (x, z) => {
    const px = x - TB.ox, pz = z - TB.oz, a = px * TB.dx + pz * TB.dz, b = -px * TB.dz + pz * TB.dx, s = a / TB.len;
    // the curled axis; past the tip it carries on along its tangent (no kink)
    const off = s <= 0 ? 0 : s <= 1 ? TB.curl * s * s : TB.curl * (2 * s - 1);
    return [s, b - off, a];
  };
  // a tongue: wide where it leaves the island, narrowing steadily to the tip (no pier-like constant width)
  const tbHalfW = (s) => TB.w0 * Math.pow(Math.max(0, 1 - Math.max(0, s)), 1.25) + 0.4;
  // the dry sand outline (noisy half width) and the distance outside it in metres
  const tbW = (x, z, s, n) => tbHalfW(Math.min(1, s)) * (1 + 0.18 * Math.sign(n * TB.curl)) * (1 + 0.14 * N.n2(x * 0.17 + 3.3, z * 0.17) + 0.06 * N.n2(x * 0.6, z * 0.6 + 2.2));
  const tbQ = (x, z) => {
    const [s, n] = tbFrame(x, z), w = tbW(x, z, s, n);
    const ds = s < 0 ? -s * TB.len / 6 : s > 1 ? (s - 1) * TB.len / 2.2 : 0;
    return Math.hypot((n + 0.35 * N.n2(x * 0.33, z * 0.33 + 1.7)) / w, ds);
  };
  // under water the bar slopes away gently (~1:5 to 1 m deep, then on down to the bed over 10-15 m), a little
  // steeper on the side of the main current; past the tip the shoal runs on twice as gently, narrowing to a point
  const tbDepth = (d) => 1.0 * sm(0, 5, d) + 2.15 * sm(3.5, 15, d);
  const tbHeight = (x, z) => {
    const [s, n] = tbFrame(x, z);
    if (s < -0.3 || s > 2.2) return -99;
    const w = tbW(x, z, s, n), nn = n + 0.35 * N.n2(x * 0.33, z * 0.33 + 1.7);
    const lat = Math.abs(nn) - w, lon = s > 1 ? (s - 1) * TB.len : s < 0 ? -s * TB.len * 0.7 : 0;
    const q = Math.hypot(nn / w, s < 0 ? -s * TB.len / 6 : s > 1 ? (s - 1) * TB.len / 2.2 : 0);
    if (q < 1) {
      const crest = 0.1 + 0.34 * Math.pow(Math.max(0, 1 - Math.max(0, s)), 0.9) + 0.04 * N.n2(x * 0.4, z * 0.4);
      return crest * (1 - q * q) + 0.015 * N.n2(x * 1.3, z * 1.3);
    }
    const side = Math.sign(nn * TB.curl) > 0 ? 0.8 : 1.25; // inside of the curl gentler
    const d = Math.hypot(Math.max(0, lat) * side, lon * (s > 1 ? 0.5 : 1));
    if (d > 16) return -99;
    return -tbDepth(d) + 0.01 * N.n2(x * 1.3, z * 1.3);
  };
  U.uLee.value.set(TB.ox, TB.oz, TB.dx, TB.dz); U.uLeeS.value.set(TB.len, TB.w0, TB.curl);
  const onBar = (x, z, m = 1.5) => tbFrame(x, z)[0] > 0.22 && (tbQ(x, z) < m || tbHeight(x, z) > -1.1); // the bar and its shoal
  // cliff on the outer bank of the downstream bend, facing the island
  const cliffSide = -SG, cliffX = 165 + R() * 30, cliffL = 100, cxa = cliffX - cliffL / 2, cxb = cliffX + cliffL / 2;
  // sand bar on the inner (opposite) bank, a little downstream of the island
  const sbX = 70 + R() * 25, sbSide = SG, sbL = 30 + R() * 10, sbW = 8 + R() * 3;
  const cliffFall = (x) => sm(cxa, cxa + 20, x) * (1 - sm(cxb - 20, cxb, x));
  const cliffTop = (x) => 0.6 + (4.8 + 1.6 * N.n2(x * 0.05, 3.3) + 0.4 * N.n2(x * 0.13, 1.7)) * cliffFall(x);
  // narrow erosion gullies cut back into the edge (own random stream: the rest of the world keeps its layout)
  const RC = rng(seed ^ 0x3c1f), gullies = [];
  for (let k = 0; k < 6; k++) { const gx = cxa + 18 + (cliffL - 36) * (k + 0.2 + RC() * 0.6) / 6; gullies.push([gx, 0.45 + RC() * 0.6, 1.2 + RC() * 1.6]); }
  const gully = (x, wk = 1) => { let g = 0; for (const [gx, gw, gd] of gullies) g = Math.max(g, gd * Math.exp(-(((x - gx) / (gw * wk)) ** 2))); return g; };
  // the edge line: bays and buttresses of 5-15 m, smaller bites, and the gullies
  const cliffOff = (x) => 3.4 + 1.4 * N.n2(x * 0.07, 5.5) + 1.3 * N.n2(x * 0.13, 9.1) + 0.45 * N.n2(x * 0.37, 2.1) + 0.22 * N.n2(x * 1.3, 6.6) + 0.1 * N.n2(x * 3.1, 8.8) + gully(x);
  const hwAt = (x) => HW + 6 * N.n2(x * 0.006, 7.7) + 2.5 * N.n2(x * 0.03, 1.1);
  const sbC = () => [sbX, mz(sbX) + sbSide * (hwAt(sbX) - sbW * 0.55)];
  function H(x, z) {
    const zc = mz(x), side = z >= zc ? 1 : -1;
    // ragged edge + coves (side-specific), beaches on the inner side of bends
    const cove = 6 * Math.pow(Math.max(0, N.n2(x * 0.016, side * 5.3 + 2)), 1.5);
    const d = Math.abs(z - zc) - 2.2 * N.n2(x * 0.05, z * 0.05) - 0.8 * N.n2(x * 0.17, z * 0.17) - cove;
    const hw = hwAt(x);
    const beach = 9 * sm(0.5, 6, mzc(x) * side * SG * SG);
    let h = -3.1 + 3.75 * sm(0.3 * hw, hw + 9 + beach, d);
    h += Math.max(0, d - hw - 9) * 0.045;
    h += sm(hw + 8, hw + 95, d) * (N.fbm(x * 0.006, z * 0.006, 4) * 0.5 + 0.5) * 24;
    h += N.n2(x * 0.05, z * 0.05) * 0.25 * sm(hw - 2, hw + 12, d);
    if (x > cxa && x < cxb && Math.sign(z - zc) === cliffSide) {
      const f = cliffFall(x);
      if (f > 0) {
        const d0 = hw + cliffOff(x), wd = 0.75 + (1 - f) * 3.2, T = cliffTop(x);
        // fallen sand at the foot, heaped into cones below the gullies
        const cone = gully(x, 2.2) / 2.8, tal = 0.3 + 1.1 * cone, tw = 1.2 + 2.2 * cone;
        const talus = tal * sm(d0 - wd - tw, d0 - wd, d) * (1 - sm(d0 - wd, d0, d)) + 0.12 * sm(hw - 0.5, d0 - wd - tw, d);
        // the face profile: steep but uneven up its height (small ledges, bulges and hollows)
        const u = Math.max(0, Math.min(1, (d - (d0 - wd)) / (2 * wd)));
        const prof = Math.max(0, Math.min(1, sm(0, 1, u) + 0.16 * N.n2(x * 0.9, u * 4.3 + 2.2) * 4 * u * (1 - u)));
        const target = Math.max(h, 0.15 + talus) + (T + Math.max(0, d - d0 - wd) * 0.015 - Math.max(h, 0.15 + talus)) * prof;
        h = Math.max(h, h + (target - h) * f * sm(hw - 1.5, hw - 0.3, d));
      }
    }
    // sand bar
    {
      const [cx, cz] = sbC(), dx = (x - cx) / sbL, dz = (z - cz) / sbW;
      const e2 = dx * dx + dz * dz + 0.15 * N.n2(x * 0.08, z * 0.08);
      if (e2 < 9) h = Math.max(h, 0.26 - 0.58 * e2 + 0.04 * N.n2(x * 0.3, z * 0.3)); // (no cut-off: it runs down into the bed)
    }
    const e = islandE(x, z);
    if (e < 2.0) {
      const core = 0.42 + 2.4 * Math.max(0, 1 - e * e) * (0.75 + 0.25 * N.n2(x * 0.07, z * 0.07)) + 0.35 * N.fbm(x * 0.08, z * 0.08, 2) * Math.max(0, 1 - e);
      const s = sm(0.82, 1.32, e);
      let hi = core * (1 - s) - 3.1 * s;
      // under water the island shelves away gently: a third of the old slope at the shore, then a wide skirt
      if (hi < 0) { const s2 = sm(0.82, 1.95, e); hi = Math.min(core * (1 - s2) - 3.1 * s2, 0.3 * hi); }
      h = Math.max(h, hi);
    }
    { // smooth union with the tail bar: the shore runs round into the bar in a curve, no shoulders
      const hb = tbHeight(x, z), k = 0.55, dd = Math.max(k - Math.abs(h - hb), 0) / k;
      h = Math.max(h, hb) + dd * dd * k * 0.25;
    }
    return h;
  }
  const bankDist = (x, z) => Math.abs(z - mz(x)) - hwAt(x);

  // ---------- terrain ----------
  const TS = 1200, seg = Q.terr, a = 0.09;
  const map = (u) => TS * (a * u + (1 - a) * u * u * u);
  // across the river: uniform ~0.9-1.4 m spacing within 75 m of the river axis, coarse beyond
  const ZB = 75, VB = 0.72, AZ = (ZB / VB) * (1 - VB) / (TS - ZB);
  const mapZ = (v) => { const s = Math.sign(v), av = Math.abs(v); if (av <= VB) return ZB * v / VB; const t = (av - VB) / (1 - VB); return s * (ZB + (TS - ZB) * (AZ * t + (1 - AZ) * t * t * t)); };
  const shiftZ = (v) => { const av = Math.abs(v); return av <= VB ? 1 : 1 - (av - VB) / (1 - VB); };
  const tg = new THREE.PlaneGeometry(2, 2, seg, seg); tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, cols = new Float32Array(tp.count * 3);
  const cSand = C('#b7a27a'), cWet = C('#6e6146'), cBed = C('#4d4a35'), cBedDeep = C('#2f3a2b'), cGrass = C('#5f8f3a'), cGrass2 = C('#86a043'), cGrass3 = C('#4a7a30'), cDirt = C('#735f42'), cForest = C('#2f4a24'), cMoss = C('#3e5e2c');
  const tmp = new THREE.Color();
  const sbE = (x, z) => { const [cx, cz] = sbC(), dx = (x - cx) / sbL, dz = (z - cz) / sbW; return dx * dx + dz * dz + 0.15 * N.n2(x * 0.08, z * 0.08); };
  // colours blend smoothly (no straight cut lines): underwater bed -> wet sand -> dry sand -> grass, with the sand of the
  // tail bar and of the bank sand bar fading in along noisy edges
  const cU = new THREE.Color(), cS = new THREE.Color(), cG = new THREE.Color();
  const terrainColor = (x, z, h) => {
    const sl = Math.min(1, (Math.abs(H(x + 1, z) - h) + Math.abs(H(x, z + 1) - h)) * 0.9);
    const nz = N.n2(x * 0.09, z * 0.09), bd = bankDist(x, z), n2 = N.n2(x * 0.31, z * 0.31 + 4.1);
    const s0 = tbFrame(x, z)[0], tq = tbQ(x, z);
    const barK = sm(0.15, 0.33, s0 + 0.07 * n2) * sm(2.8, 1.9, tq + 0.25 * n2);
    const sbK = sm(2.2, 1.5, sbE(x, z) + 0.2 * n2);
    // under water
    if (h < -1.2) cU.copy(cBed).lerp(cBedDeep, sm(-1.2, -3, h)); else cU.copy(cWet).lerp(cBed, sm(-0.15, -1.2, h));
    const shoal = sm(0.14, 0.3, s0 + 0.07 * n2) * sm(-1.05, -0.55, tbHeight(x, z));
    if (shoal > 0) cU.lerp(tmp.copy(cSand).multiplyScalar(0.92).lerp(cWet, sm(0.1, -0.3, h) * 0.75).lerp(cBed, sm(-0.3, -0.95, h) * 0.6), shoal);
    // sand at the water's edge
    cS.copy(cSand).lerp(cWet, sm(0.15, -0.15, h));
    // grass
    cG.copy(cGrass).lerp(nz > 0 ? cGrass2 : cGrass3, Math.abs(nz) * 0.8);
    cG.lerp(cDirt, sm(0.35, 0.8, sl) * 0.8);
    cG.lerp(cForest, sm(14, 60, bd) * sm(1.1, 1.3, islandE(x, z)));
    cG.lerp(cMoss, sm(70, 400, bd) * 0.5);
    const gK = sm(0.27 + nz * 0.12, 0.4 + nz * 0.12 + 0.05 * n2, h) * (1 - Math.max(barK, sbK));
    tmp.copy(cS).lerp(cG, gK);
    return tmp.lerp(cU, sm(-0.05, -0.25, h)).clone();
  };
  // how much the ground is painted as grass (0 sand .. 1 grass): the same mix as in terrainColor
  const grassK = (x, z) => {
    const h = H(x, z), nz = N.n2(x * 0.09, z * 0.09), n2 = N.n2(x * 0.31, z * 0.31 + 4.1), s0 = tbFrame(x, z)[0], tq = tbQ(x, z);
    const barK = sm(0.15, 0.33, s0 + 0.07 * n2) * sm(2.8, 1.9, tq + 0.25 * n2), sbK = sm(2.2, 1.5, sbE(x, z) + 0.2 * n2);
    return sm(0.27 + nz * 0.12, 0.4 + nz * 0.12 + 0.05 * n2, h) * (1 - Math.max(barK, sbK));
  };
  // fine-grid patch over the island and its tail bar (shoreline, wet band and grass edge without grid steps)
  // (0.0.100) finer (was 0.5 / 0.8): the triangles keep within ~1 cm of the true height at the waterline, so the water's
  // soft edge (shaders.js) hides their straight cuts
  const IP = { x0: -45, x1: 84, z0: zc0 - 33, z1: zc0 + 33, step: Q.terr >= 220 ? 0.3 : Q.terr >= 180 ? 0.4 : 0.6 };
  const inIslePatch = (x, z) => x > IP.x0 + 4 && x < IP.x1 - 4 && z > IP.z0 + 4 && z < IP.z1 - 4;
  // (0.0.101) the island's ground near the waterline (|h| < 0.4 m) smoothed (a 3 x 3 average, 0.35 m apart): its fine
  // ripples of 1-4 cm gave the triangles' straight cuts at the waterline. The patch and the depth map both take it, so
  // the water and the ground agree to a few mm and the water's soft edge (shaders.js) runs as a smooth curve
  const Hs = (x, z) => {
    const h = H(x, z), w = sm(0.4, 0.08, Math.abs(h)); if (w <= 0) return h;
    let a = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) a += H(x + i * 0.35, z + j * 0.35);
    return h + (a / 9 - h) * w;
  };
  const inIP = (x, z) => x >= IP.x0 && x <= IP.x1 && z >= IP.z0 && z <= IP.z1;
  const inCliffPatch = (x, z) => { if (x < cxa + 10 || x > cxb - 10) return false; const zc = mz(x), dd = (z - zc) * cliffSide, hw = hwAt(x); return dd > hw - 3 && dd < hw + 18; };
  for (let i = 0; i < tp.count; i++) {
    const x = map(tp.getX(i)), z = mapZ(tp.getZ(i)) + mz(x) * shiftZ(tp.getZ(i));
    const h = H(x, z); tp.setXYZ(i, x, h - (inCliffPatch(x, z) || inIslePatch(x, z) ? 1.5 : 0), z);
    terrainColor(x, z, h).toArray(cols, i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  tg.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(tp.count), 1));
  tg.computeVertexNormals();
  // height of the terrain mesh itself (piecewise-linear triangles), so small objects sit exactly on what is drawn
  const hCache = new Map();
  Hmesh = (x, z) => {
    let lo = -1, hi = 1; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (map(m) < x) lo = m; else hi = m; }
    const fu = (lo + 1) / 2 * seg, ix = Math.max(0, Math.min(seg - 1, Math.floor(fu)));
    const u0 = -1 + 2 * ix / seg, u1 = -1 + 2 * (ix + 1) / seg, x0 = map(u0), x1 = map(u1), tx = (x - x0) / (x1 - x0 || 1);
    const zAt = (v, xx) => mapZ(v) + mz(xx) * shiftZ(v);
    let vlo = -1, vhi = 1; for (let it = 0; it < 30; it++) { const m = (vlo + vhi) / 2; const zm = zAt(m, x0) * (1 - tx) + zAt(m, x1) * tx; if (zm < z) vlo = m; else vhi = m; }
    const iy = Math.max(0, Math.min(seg - 1, Math.floor((vlo + 1) / 2 * seg))), v0 = -1 + 2 * iy / seg, v1 = -1 + 2 * (iy + 1) / seg;
    const P = (i, j) => { const key = i * 4096 + j; let r = hCache.get(key); if (!r) { const u = -1 + 2 * i / seg, v = -1 + 2 * j / seg, xx = map(u), zz = zAt(v, xx); r = [xx, zz, H(xx, zz)]; if (hCache.size > 20000) hCache.clear(); hCache.set(key, r); } return r; };
    const A = P(ix, iy), B = P(ix, iy + 1), Cq = P(ix + 1, iy + 1), D = P(ix + 1, iy);
    const bary = (p, q, r) => { const d = (q[2 - 1] - r[1]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[1] - r[1]); if (Math.abs(d) < 1e-12) return null; const l1 = ((q[1] - r[1]) * (x - r[0]) + (r[0] - q[0]) * (z - r[1])) / d, l2 = ((r[1] - p[1]) * (x - r[0]) + (p[0] - r[0]) * (z - r[1])) / d, l3 = 1 - l1 - l2; return [l1, l2, l3]; };
    for (const [p, q, r] of [[A, B, D], [B, Cq, D]]) { const b = bary(p, q, r); if (b && b[0] > -1e-4 && b[1] > -1e-4 && b[2] > -1e-4) return b[0] * p[2] + b[1] * q[2] + b[2] * r[2]; }
    return H(x, z);
  };
  const terrainMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'terrain', 0, { DETAIL: '' });
  const terrain = new THREE.Mesh(tg, terrainMat);
  terrain.receiveShadow = true; group.add(terrain);
  {
    const { x0, z0, step } = IP, nx = Math.ceil((IP.x1 - x0) / step), nzr = Math.ceil((IP.z1 - z0) / step), A = nx + 1;
    const pos = new Float32Array(A * (nzr + 1) * 3), col = new Float32Array(A * (nzr + 1) * 3), hh = new Float32Array(A * (nzr + 1)), idx = [];
    for (let j = 0; j <= nzr; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * step, z = z0 + j * step, h = Hs(x, z), k = j * A + i;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; hh[k] = h; terrainColor(x, z, h).toArray(col, k * 3);
    }
    for (let j = 0; j < nzr; j++) for (let i = 0; i < nx; i++) { const a0 = j * A + i; idx.push(a0, a0 + A, a0 + 1, a0 + 1, a0 + A, a0 + A + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(A * (nzr + 1)), 1));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 'terrain', 0, { DETAIL: '' }));
    m.receiveShadow = true; group.add(m);
    // the visible height there is this grid's triangles
    const HmMain = Hmesh;
    Hmesh = (x, z) => {
      const fi = (x - x0) / step, fj = (z - z0) / step;
      if (fi < 0 || fj < 0 || fi >= nx || fj >= nzr) return HmMain(x, z);
      const i = Math.floor(fi), j = Math.floor(fj), fx = fi - i, fz = fj - j, k = j * A + i;
      const h00 = hh[k], h10 = hh[k + 1], h01 = hh[k + A], h11 = hh[k + A + 1];
      return fx + fz < 1 ? h00 + fx * (h10 - h00) + fz * (h01 - h00) : h11 + (1 - fx) * (h01 - h11) + (1 - fz) * (h10 - h11);
    };
  }
  // fine-grid patch for the cliff bank (0.6 m), main terrain is tucked below it
  {
    const step = 0.4, x0 = cxa - 5, x1 = cxb + 5, nx = Math.ceil((x1 - x0) / step), nzr = Math.ceil(28 / step), A = nx + 1, pos = [], col = [], idx = [], cl = [];
    for (let j = 0; j <= nzr; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * step, dd = hwAt(x) - 6 + j * step, z = mz(x) + cliffSide * dd, h = H(x, z);
      pos.push(x, h, z); const c = terrainColor(x, z, h); col.push(c.r, c.g, c.b); cl.push(Math.max(0, cliffTop(x) - h), cliffFall(x));
    }
    for (let j = 0; j < nzr; j++) for (let i = 0; i < nx; i++) {
      const a0 = j * A + i;
      if (cliffSide > 0) idx.push(a0, a0 + A, a0 + 1, a0 + 1, a0 + A, a0 + A + 1); else idx.push(a0, a0 + 1, a0 + A, a0 + 1, a0 + A + 1, a0 + A);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setAttribute('aCl', new THREE.Float32BufferAttribute(cl, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'terrain', 0, { DETAIL: '', CLIFF: '' })); m.receiveShadow = true; group.add(m);
  }

  // ---------- mountains: polar height grid, eroded to natural slopes ----------
  const r0 = 1180, r1 = 5600, GA = 512, GR = 56, LR = Math.log(r1 / r0);
  const FOLD = { off: 12, bend: 25, depth: 0.7, b0: 2600, b1: 4000, end: 4600, w0: 220, w1: 0.09 }; // variant B, chosen 17.12
  const thE = Math.atan2(mz(1250), 1250), thW = Math.atan2(mz(-1250), -1250);
  // (0.0.72) a near ridge across the far end of the river at each end, after the user's sketch (17.12): seen from the
  // island looking along the river, it starts high on the left close by, runs down to the right and further away and
  // ends low behind the right bank, with a short spur running down to the water from its left part; the old foothills in
  // that sector are lowered so it stands on its own in front of the far range (and the fold), which stays visible above it.
  // Crest: from A (D * a0 + left * l0, height h0) to B (D * a1 - left * l1, height h1); spur from t = sT on the crest
  // towards the river at distance sR, width w (m)
  const XR = { a0: 1380, l0: 520, a1: 2350, l1: 560, h0: 145, h1: 40, w: 230, sT: 0.3, sR: 1320, sw: 150, low: 0.9, sec: 18 };
  const xRidges = [[-1, thW], [1, thE]].map(([sg]) => {
    const ox = sg > 0 ? 42 : -24, oz = mz(ox), tx = sg * 1250, D = new THREE.Vector2(tx - ox, mz(tx) - oz).normalize(), Lf = new THREE.Vector2(D.y, -D.x);
    const A = new THREE.Vector2(ox, oz).addScaledVector(D, XR.a0).addScaledVector(Lf, XR.l0), B = new THREE.Vector2(ox, oz).addScaledVector(D, XR.a1).addScaledVector(Lf, -XR.l1);
    const S0 = A.clone().lerp(B, XR.sT), S1 = new THREE.Vector2(ox, oz).addScaledVector(D, XR.sR);
    return { A, B, S0, S1 };
  });
  const segD = (px, pz, P, Q) => { const vx = Q.x - P.x, vz = Q.y - P.y, t = Math.min(1, Math.max(0, ((px - P.x) * vx + (pz - P.y) * vz) / (vx * vx + vz * vz))); return [Math.hypot(px - P.x - vx * t, pz - P.y - vz * t), t]; };
  const xRidge = (px, pz, wx, wz) => {
    let h = 0;
    for (const X of xRidges) {
      const [d, t] = segD(px, pz, X.A, X.B), hc = (XR.h0 + (XR.h1 - XR.h0) * t) * (0.85 + 0.3 * (N.fbm(wx * 0.0015 + 7, wz * 0.0015, 3) * 0.5 + 0.5));
      const q = d / (XR.w * (0.8 + 0.4 * (N.n2(wx * 0.002, wz * 0.002 + 3) * 0.5 + 0.5)));
      h = Math.max(h, hc * Math.exp(-q * q) * (0.75 + 0.25 * N.ridged(wx * 0.002 + 1, wz * 0.002, 3)));
      // the spur: from the crest down to the water
      const [ds, ts] = segD(px, pz, X.S0, X.S1), hs = (XR.h0 + (XR.h1 - XR.h0) * XR.sT) * 0.95 * Math.pow(1 - ts, 1.3), qs = ds / XR.sw;
      h = Math.max(h, hs * Math.exp(-qs * qs));
    }
    return h;
  };
  const grid = new Float32Array((GA + 1) * (GR + 1));
  {
    const raw = (r, th) => {
      const c = Math.cos(th), s = Math.sin(th), px = c * r, pz = s * r;
      const wx = px + 450 * N.n2(px * 0.00035 + 11, pz * 0.00035), wz = pz + 450 * N.n2(px * 0.00035, pz * 0.00035 + 17);
      const da = (a, b) => { let q = a - b; q = Math.atan2(Math.sin(q), Math.cos(q)); return q; };
      // (0.0.71) a fold at each end of the river: a side valley that starts a little to the side of the river's line and
      // bends away behind a spur; a farther mountain closes it (nothing cut through to the horizon). FOLD: side offset
      // and bend (degrees), depth (share of the height taken away), where it bends and ends (m)
      const fold = (th0, sgn) => {
        const tc = th0 + sgn * (FOLD.off + FOLD.bend * sm(FOLD.b0, FOLD.b1, r)) / 57.3, w = FOLD.w0 + FOLD.w1 * (r - r0);
        const q = da(th, tc) * r / w; return Math.exp(-q * q) * sm(r0 - 50, r0 + 500, r) * (1 - sm(FOLD.end - 500, FOLD.end + 300, r));
      };
      const valley = Math.max(fold(thE, 1), fold(thW, 1));
      // the old foothills are lowered in the sector of each end so the new near ridge reads on its own
      const sect = Math.max(Math.exp(-((da(th, thE) * 57.3 / XR.sec) ** 2)), Math.exp(-((da(th, thW) * 57.3 / XR.sec) ** 2))) * sm(r0, r0 + 300, r);
      // forested foothills
      const foot = sm(r0 + 80, 1800, r) * (1 - sm(2400, 3600, r) * 0.6) * (110 + 190 * (N.fbm(wx * 0.0011, wz * 0.0011, 3) * 0.5 + 0.5));
      // main range: broad massifs carved by ridges
      const mass = sm(1900, 3300, r) * (1 - sm(5000, r1, r) * 0.45);
      const broad = N.fbm(wx * 0.00026 + 5, wz * 0.00026, 3) * 0.5 + 0.5;
      const ridge = N.ridged(wx * 0.00048 + 3, wz * 0.00048, 4);
      const main = mass * (260 + 980 * broad * broad) * (0.5 + 0.5 * ridge);
      const base = -25 + 55 * sm(r0, r0 + 350, r);
      const old = (foot * (1 - XR.low * sect) + main) * (1 - FOLD.depth * valley);
      return base + Math.max(old, xRidge(px, pz, wx, wz) * sm(r0 - 20, r0 + 120, r));
    };
    for (let j = 0; j <= GR; j++) { const r = r0 * Math.exp(LR * j / GR); for (let i = 0; i <= GA; i++) grid[j * (GA + 1) + i] = raw(r, i / GA * Math.PI * 2); }
    const at = (i, j) => j * (GA + 1) + ((i % GA) + GA) % GA;
    // thermal erosion: no slope steeper than ~36 degrees, plus light smoothing
    const maxT = 0.72;
    for (let it = 0; it < 24; it++) {
      for (let j = 0; j <= GR; j++) {
        const r = r0 * Math.exp(LR * j / GR), da = r * Math.PI * 2 / GA, dr = r * (Math.exp(LR / GR) - 1);
        for (let i = 0; i < GA; i++) {
          const k = at(i, j);
          const nb = [[at(i + 1, j), da], [at(i - 1, j), da]]; if (j < GR) nb.push([at(i, j + 1), dr]); if (j > 0) nb.push([at(i, j - 1), dr * 0.97]);
          for (const [m, dd] of nb) { const ex = grid[k] - grid[m] - maxT * dd; if (ex > 0) { grid[k] -= ex * 0.45; grid[m] += ex * 0.45; } }
        }
      }
    }
    for (let it = 0; it < 2; it++) {
      const cp = grid.slice();
      for (let j = 1; j < GR; j++) for (let i = 0; i < GA; i++) {
        const k = at(i, j); grid[k] = cp[k] * 0.5 + (cp[at(i + 1, j)] + cp[at(i - 1, j)] + cp[at(i, j + 1)] + cp[at(i, j - 1)]) * 0.125;
      }
    }
    for (let j = 0; j <= GR; j++) grid[j * (GA + 1) + GA] = grid[j * (GA + 1)];
  }
  const mh = (r, th) => {
    const fj = Math.max(0, Math.min(GR - 1e-6, Math.log(Math.max(r, r0) / r0) / LR * GR)), fi = ((th / (Math.PI * 2)) % 1 + 1) % 1 * GA;
    const j = Math.floor(fj), i = Math.floor(fi), tj = fj - j, ti = fi - i, A = GA + 1;
    const a0 = grid[j * A + i], a1 = grid[j * A + i + 1], b0 = grid[(j + 1) * A + i], b1 = grid[(j + 1) * A + i + 1];
    return (a0 * (1 - ti) + a1 * ti) * (1 - tj) + (b0 * (1 - ti) + b1 * ti) * tj;
  };
  {
    const step = Q.mtn >= 400 ? 1 : 2, AS = GA / step, RS = GR, pos = [], col = [], idx = [];
    const cFor = C('#2f4a26'), cFor2 = C('#3a5a2c'), cRock = C('#6e6a63'), cRock2 = C('#5c554c'), cScree = C('#7d776c');
    for (let j = 0; j <= RS; j++) {
      const r = r0 * Math.exp(LR * j / RS);
      for (let i = 0; i <= AS; i++) {
        const th = i / AS * Math.PI * 2, y = grid[j * (GA + 1) + i * step];
        pos.push(Math.cos(th) * r, y, Math.sin(th) * r);
        const nn = N.n2(th * 45, r * 0.004), n2 = N.n2(th * 140, r * 0.012);
        tmp.copy(nn > 0 ? cFor : cFor2);
        tmp.lerp(n2 > 0 ? cRock : cRock2, sm(260, 480, y + nn * 120));
        tmp.lerp(cScree, sm(0.2, 0.9, n2) * sm(300, 600, y) * 0.5);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let j = 0; j < RS; j++) for (let i = 0; i < AS; i++) { const a0 = j * (AS + 1) + i, b0 = a0 + AS + 1; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
    g.setIndex(idx); g.computeVertexNormals();
    group.add(new THREE.Mesh(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), 'mtn', 0, { MTN: '' })));
  }
  // ---------- horizon profile seen from the island (for sun / moon occlusion) ----------
  const HZN = 720, horizon = new Float32Array(HZN), mtnHz = new Float32Array(HZN);
  {
    const eye = 2, cx = 0, cz = zc0;
    for (let i = 0; i < HZN; i++) {
      const az = i / HZN * Math.PI * 2, dx = Math.cos(az), dz = Math.sin(az);
      let best = -0.2, bm = -0.2;
      for (let d = 25; d < 5400; d *= 1.045) {
        const x = cx + dx * d, z = cz + dz * d, r = Math.hypot(x, z);
        let h = Math.abs(x) < 1200 && Math.abs(z) < 1200 ? H(x, z) : -50;
        if (r > r0) { const m = mh(r, Math.atan2(z, x)); h = Math.max(h, m); if (r > r0 + 200) bm = Math.max(bm, Math.atan2(m - eye, d)); }
        best = Math.max(best, Math.atan2(h - eye, d));
      }
      horizon[i] = best; mtnHz[i] = bm;
    }
  }
  {
    const d = new Uint8Array(HZN * 4);
    const enc = (e) => Math.max(0, Math.min(255, Math.round((e + 0.05) / 0.4 * 255)));
    for (let i = 0; i < HZN; i++) { d[i * 4] = d[i * 4 + 1] = enc(horizon[i]); d[i * 4 + 2] = enc(mtnHz[i]); d[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(d, HZN, 1, THREE.RGBAFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    if (U.tHzn.value) U.tHzn.value.dispose(); U.tHzn.value = t;
  }
  const horizonMtn = (az) => {
    const f = ((az / (Math.PI * 2)) % 1 + 1) % 1 * HZN, i = Math.floor(f) % HZN, t = f - Math.floor(f);
    return mtnHz[i] * (1 - t) + mtnHz[(i + 1) % HZN] * t;
  };
  const horizonEl = (az) => {
    const f = ((az / (Math.PI * 2)) % 1 + 1) % 1 * HZN, i = Math.floor(f) % HZN, t = f - Math.floor(f);
    return horizon[i] * (1 - t) + horizon[(i + 1) % HZN] * t;
  };

  // ---------- water + depth texture ----------
  {
    // (0.0.99) twice as fine (0.625 m a texel) and in half floats (was 8 bits: 1.6 cm steps in depth), for the soft
    // waterline (shaders.js: the water fades out over its last few cm of depth); depth / 4 in the red channel as before
    const W = 1536, Hh = 768, box = U.uDepthBox.value.set(-480, -240, 960, 480), d = new Uint16Array(W * Hh);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
      const wx = box.x + (x + 0.5) / W * box.z, wz = box.y + (y + 0.5) / Hh * box.w;
      d[y * W + x] = THREE.DataUtils.toHalfFloat(Math.max(0, Math.min(1, -(inIP(wx, wz) ? Hs(wx, wz) : H(wx, wz)) / 4)));
    }
    const tex = new THREE.DataTexture(d, W, Hh, THREE.RedFormat, THREE.HalfFloatType); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    if (U.tDepth.value) U.tDepth.value.dispose(); U.tDepth.value = tex;
    const wg = new THREE.PlaneGeometry(2600, 2600, 1, 1); wg.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, waterMaterial()); water.renderOrder = 2; group.add(water);
  }

  // ---------- island vegetation ----------
  const FM = foliageMats(Q), cardAcc = new CardAcc(), bushCards = new CardAcc();
  const tint = (k = 1) => new THREE.Color(1, 1, 0.92).multiplyScalar((0.85 + R() * 0.3) * k);
  const trunks = [], rockList = [], rockReach = []; // collision circles; rocks (grass-free zones); (0.0.87) rocks' real reach
  let islandTrees = null, campSpot = null;
  // nothing grows or lies on the camp: the tent with its guy lines and pegs, and the fire, plus a margin
  const inCamp = (x, z, pad = 0) => !!campSpot && (Math.hypot(x - campSpot.x, z - campSpot.z) < 2.6 + pad || Math.hypot(x - campSpot.fx, z - campSpot.fz) < 1.8 + pad);
  const trunkAcc = new Acc(), leafAcc = new Acc(), rockAcc = new Acc(), bushAcc = new Acc();
  const onIsland = (x, z) => islandE(x, z) < 0.95 && H(x, z) > 0.2;
  const randIsland = (emax, tries = 200) => {
    for (let t = 0; t < tries; t++) {
      const u = (R() * 2 - 1) * irx * 1.3, v = (R() * 2 - 1) * irz * 1.3;
      const x = u * ca - v * sa, z = zc0 + u * sa + v * ca;
      if (islandE(x, z) < emax && H(x, z) > 0.25) return [x, z];
    }
    return null;
  };
  const leafCols = { oak: ['#4f7d2e', '#5f8a34', '#3f6a28'], birch: ['#7da23a', '#8db345', '#6c9433'], willow: ['#7c9a3e', '#8aa84a', '#6a8a36'], poplar: ['#6f9a38', '#7da840', '#5e8a30'], bush: ['#3d6b2a', '#4b7a2f', '#567f30', '#35602a'] };

  // ---- island trees: textured bark with root flare and roots; individual leaves on twigs (or cards) ----
  // (0.0.97) the bark by species (bark.js; 512 px tiles, 256 on the low tier): oak (also the bank's broadleaves), poplar,
  // willow, dead (the dead tree, the snag, the driftwood on the bar), spruce (the bank spruces, the bank's stump and
  // log), birch (with its dark version and patch field for the foot)
  const BK = ['oak', 'poplar', 'willow', 'dead', 'spruce', 'birch'];
  const barkTex = (() => {
    const cv = makeBarks(Q.atlas >= 320 ? 512 : 256), tx = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const o = {}; for (const k of BK) o[k] = { map: tx(cv[k]) };
    o.birch.dark = tx(cv.birchDark); o.birch.field = tx(cv.birchField, false);
    return o;
  })();
  // the dark barks (oak, poplar, spruce) are lifted in the vertex colour: under the game's light they read as black
  const BGAIN = { oak: 1.8, poplar: 1.4, spruce: 1.5, willow: 1, dead: 1, birch: 1 };
  const barkDefs = (bt) => (bt === 'birch' ? { BIRCHB: '' } : bt === 'spruce' ? { SPRUCEB: '' } : {});
  const barkTexMat = (bt, key = 'barkT', amp = 0.32) => { const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: barkTex[bt].map }); m.userData.bark = barkTex[bt]; return patch(m, key, amp, barkDefs(bt)); };
  const barkSet = () => Object.fromEntries(BK.map((k) => [k, new TexAcc()]));
  const barkAcc = barkSet();
  // a log, stump or trunk piece with bark: around = how many tiles round it (0.6 m a tile), along = its length / 0.6
  const barkAdd = (bt, g, colorFn, around, along, swap = false) => barkAcc[bt].add(g, (v, n) => colorFn(v, n).multiplyScalar(BGAIN[bt]), () => 0, around, along, swap ? { swap: true } : {});
  const barkLight = (v) => tmp.setScalar(0.86 + 0.14 * N.n2(v.x * 4.1, v.z * 4.1 + v.y * 3));
  const leafInst = { oak: [], birch: [], willow: [] };
  // (0.0.67) where a tree being grown puts its bark, twigs and leaves (SINK; null: the island's shared meshes). The two
  // poplars on the far bank go to their own meshes without shadows, like the rest of the bank forest; the models
  // photographed for the far broadleaf impostors go to their own too. HOVR fixes a tree's height.
  let SINK = null, HOVR = 0; const sinkNS = { bark: barkSet(), trunk: new Acc(), leaves: [] };
  const V3 = THREE.Vector3, _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _bx = new V3(), _by = new V3(), _bz = new V3();
  // species: trunk height, crown envelope, growth parameters
  const SPEC = {
    birch: { h: [9, 11.5], rBase: 0.145, trunkF: 0.9, wob: 0.05, step: 0.32, di: 1.7, dk: 0.45, nPts: 750, persist: 0.6, kink: 0.12, elbowP: 0.15, elbow: 0.3, maxKids: 3, rTip: 0.007, flare: 0.45, flareK: 0.45, irr: 0.06,
      env: (x, y, z, h) => { const dy = (y - h * 0.64) / (h * 0.33), rr = h * (0.17 + 0.05 * N.n2(x * 0.5 + 3, z * 0.5)); return y > h * 0.34 && (x * x + z * z) / (rr * rr) + dy * dy < 1; },
      trop: (n) => new V3(0, n.out < 1.0 ? 0.35 : 0.35 - 0.7 * Math.min(1, (n.out - 1.0) / 1.6), 0) },
    oak: { h: [8, 10], rBase: 0.36, trunkF: 0.3, wob: 0.1, step: 0.42, di: 2.5, dk: 0.65, nPts: 950, persist: 0.5, kink: 0.18, elbowP: 0.28, elbow: 0.5, maxKids: 3, rTip: 0.009, flare: 0.6, flareK: 0.75, irr: 0.13,
      env: (x, y, z, h) => { const dy = (y - h * 0.6) / (h * 0.36), rr = h * (0.44 + 0.08 * N.n2(x * 0.3 + 7, z * 0.3 + y * 0.3)); return y > h * 0.3 && (x * x + z * z) / (rr * rr) + dy * dy < 1; },
      trop: (n) => new V3(0, 0.1, 0) },
    willow: { h: [9.5, 11.5], rBase: 0.4, trunkF: 0.27, wob: 0.08, step: 0.42, di: 2.5, dk: 0.65, nPts: 850, persist: 0.55, kink: 0.15, elbowP: 0.2, elbow: 0.4, maxKids: 3, rTip: 0.009, flare: 0.65, flareK: 0.8, irr: 0.15,
      env: (x, y, z, h) => { const dy = (y - h * 0.52) / (h * 0.48), rr = h * (0.47 + 0.05 * N.n2(x * 0.3 + 1, z * 0.3)); return y > h * 0.33 && (x * x + z * z) / (rr * rr) + dy * dy < 1; },
      trop: (n) => new V3(0, n.out < 2.5 ? 0.45 : 0.08, 0) },
    poplar: { h: [15, 18], rBase: 0.3, trunkF: 0.35, wob: 0.04, step: 0.38, di: 2.0, dk: 0.55, nPts: 800, persist: 0.6, kink: 0.1, elbowP: 0.1, elbow: 0.25, maxKids: 3, rTip: 0.008, flare: 0.5, flareK: 0.6, irr: 0.08,
      env: (x, y, z, h) => { const dy = (y - h * 0.6) / (h * 0.42), rr = h * (0.11 + 0.03 * N.n2(x * 0.5, z * 0.5)); return y > h * 0.2 && (x * x + z * z) / (rr * rr) + dy * dy < 1; },
      trop: () => new V3(0, 0.7, 0) },
    dead: { h: [7, 9], rBase: 0.32, trunkF: 0.38, wob: 0.16, step: 0.4, di: 3.0, dk: 0.75, nPts: 320, persist: 0.45, kink: 0.24, elbowP: 0.38, elbow: 0.7, maxKids: 3, rTip: 0.012, flare: 0.6, flareK: 0.8, irr: 0.2, env: null,
      trop: (n) => new V3(0, 0.22, 0) },
  };
  // grow a skeleton for a species at local origin (base), returns {nodes, height}
  function skeleton(kind, base, lean, tilt = false) {
    const S = SPEC[kind], hR = R(), height = HOVR || S.h[0] + hR * (S.h[1] - S.h[0]);
    const trunk = []; let p = base.clone(), d = lean.clone();
    const tl = height * S.trunkF * (kind === 'willow' || kind === 'oak' ? 0.85 + R() * 0.3 : 1), ns = Math.max(3, Math.round(tl / 0.4));
    for (let i = 0; i <= ns; i++) {
      trunk.push(p.clone());
      d.add(new V3((R() - 0.5) * S.wob * 2, 0, (R() - 0.5) * S.wob * 2)); d.lerp(lean, 0.25).normalize();
      p.addScaledVector(d, tl / ns);
    }
    let env = S.env;
    if (!env) { // dead tree: union of a few lopsided blobs
      const blobs = Array.from({ length: 4 }, () => { const a = R() * 6.28, rr = height * (0.12 + R() * 0.25); return [Math.cos(a) * height * (0.1 + R() * 0.3), height * (0.5 + R() * 0.4), Math.sin(a) * height * (0.1 + R() * 0.3), height * (0.18 + R() * 0.12)]; });
      env = (x, y, z) => y > height * 0.35 && blobs.some(([bx, by, bz, br]) => (x - bx) ** 2 + (y - by) ** 2 + (z - bz) ** 2 < br * br);
    }
    const ext = height * 0.75, ox = base.x + lean.x * height * 0.4, oz = base.z + lean.z * height * 0.4;
    // (0.0.78) a tree given its own lean (the birch leaning out over the cliff) grows its crown along the trunk: the
    // crown's volume is tilted with it (it was upright, offset, and the crown hung back from the lean)
    const qT = tilt ? new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), lean) : null;
    const pts = samplePts(R, S.nPts, [-ext, 0, -ext, ext, height, ext], (x, y, z) => env(x, y, z, height)).map((q) => (qT ? q.applyQuaternion(qT).add(base.clone().setY(base.y)) : q.add(new V3(ox, base.y, oz))));
    const nodes = growSkeleton({ R, trunk, pts, step: S.step, di: S.di, dk: S.dk, maxIter: 220, maxNodes: 4500, persist: S.persist, kink: S.kink, elbowP: S.elbowP, elbow: S.elbow, maxKids: S.maxKids, trop: S.trop });
    return { nodes, height, S };
  }
  const barkNoise = (a, b) => N.n2(a, b);
  // cut / broken wood seen end-on: pale heartwood with growth rings, darker rim and sapwood, a radial crack or two;
  // weathered (driftwood) ends are greyer, broken stubs are splintery and lighter at the tip
  const cWoodL = C('#e2cfa6'), cWoodD = C('#a07e55'), cWoodRim = C('#4a3828'), cWoodGrey = C('#9c968a'), cWoodTmp = new THREE.Color();
  const woodEnd = (c, axis, r, weather = 0, broken = false) => (v) => {
    const d = new THREE.Vector3().subVectors(v, c), along = d.dot(axis); d.addScaledVector(axis, -along);
    const rr = Math.min(1, d.length() / Math.max(1e-4, r)), ang = Math.atan2(d.z, d.x + d.y * 0.7);
    const ringN = 4 + r * 40, ring = 0.5 + 0.5 * Math.sin(rr * ringN * 6.283 + 0.6 * N.n2(v.x * 9, v.z * 9));
    cWoodTmp.copy(cWoodL).lerp(cWoodD, ring * 0.55 + 0.15 * N.n2(v.x * 23, v.z * 23 + v.y * 17) + rr * 0.15);
    const crack = Math.pow(Math.max(0, Math.cos(ang * 2 + c.x * 3.1)), 40) * (0.3 + rr);
    cWoodTmp.lerp(cWoodRim, Math.min(1, crack * 0.9 + Math.pow(rr, 5) * 0.9));
    if (broken) cWoodTmp.lerp(cWoodL, Math.min(1, along / Math.max(1e-3, r) * 0.6)).multiplyScalar(1.05);
    return cWoodTmp.lerp(cWoodGrey, weather).multiplyScalar(1.35);
  };
  // a log or branch: open cylinder plus closed ends
  // (0.0.97) bark: the side gets that bark texture (the cut ends keep their rings)
  function woodLimb(p0, p1, r0, r1, segs, hseg, colorFn, weather = 0.18, bark = null) {
    if (bark) barkAdd(bark, limbGeo(p0, p1, r0, r1, segs, hseg), colorFn, Math.max(1, Math.round(Math.PI * (r0 + r1) / 0.6)), p0.distanceTo(p1) / 0.6);
    else trunkAcc.add(limbGeo(p0, p1, r0, r1, segs, hseg), colorFn, () => 0);
    const ax = new THREE.Vector3().subVectors(p1, p0).normalize();
    trunkAcc.add(capDisc(p1, ax, r1, segs, r1 > 0.05 ? 3 : 1), woodEnd(p1, ax, r1, weather), () => 0);
    trunkAcc.add(capDisc(p0, ax.clone().negate(), r0, segs, r0 > 0.05 ? 3 : 1), woodEnd(p0, ax.clone().negate(), r0, weather), () => 0);
  }
  function bentWood(pts, rads, segs, colorFn, weather = 0.18, bark = null) {
    const g = curveLimbGeo(pts, rads, segs), cv = g.userData.curve;
    if (bark) barkAdd(bark, g, colorFn, Math.max(1, Math.round(2 * Math.PI * rads.reduce((a, b) => a + b, 0) / rads.length / 0.6)), cv.getLength() / 0.6, true);
    else trunkAcc.add(g, colorFn, () => 0);
    const p0 = cv.getPointAt(0), p1 = cv.getPointAt(1), t0 = cv.getTangentAt(0).negate(), t1 = cv.getTangentAt(1), r0 = rads[0], r1 = rads[rads.length - 1];
    trunkAcc.add(capDisc(p1, t1, r1, segs, r1 > 0.05 ? 3 : 1), woodEnd(p1, t1, r1, weather), () => 0);
    trunkAcc.add(capDisc(p0, t0, r0, segs, r0 > 0.05 ? 3 : 1), woodEnd(p0, t0, r0, weather), () => 0);
  }
  // (0.0.72) a broken branch stub: starts inside the trunk, a swollen collar where it leaves it, bends a little (most
  // often up), ends in a broken end: a pale, splintered cut and two or three thin shards sticking out of it. gMin:
  // the ground it must not go under (-9: none)
  function brokenStub(base, dir, r0, len, colorFn, Rn, gMin, bark = null) {
    const d = dir.clone().normalize(), bend = new THREE.Vector3((Rn() - 0.5) * 0.3, 0.15 + Rn() * 0.2, (Rn() - 0.5) * 0.3);
    const p0 = base.clone().addScaledVector(d, -r0 * 1.6), p1 = base.clone().addScaledVector(d, r0 * 0.6);
    const p2 = base.clone().addScaledVector(d, len * 0.55).addScaledVector(bend, len * 0.12), p3 = base.clone().addScaledVector(d, len).addScaledVector(bend, len * 0.3);
    if (gMin > -9) for (const q of [p2, p3]) q.y = Math.max(q.y, Math.max(H(q.x, q.z), gMin) + r0 * 0.5);
    const g = curveLimbGeo([p0, p1, p2, p3], [r0 * 1.9, r0 * 1.35, r0 * 0.9, r0 * 0.72], 7), cv = g.userData.curve;
    if (bark) barkAdd(bark, g, colorFn, Math.max(1, Math.round(2 * Math.PI * r0 * 1.2 / 0.6)), cv.getLength() / 0.6, true);
    else trunkAcc.add(g, colorFn, () => 0);
    const pe = cv.getPointAt(1), te = cv.getTangentAt(1), re = r0 * 0.72;
    trunkAcc.add(capDisc(pe, te, re, 7, 2, 0.25), woodEnd(pe, te, re, 0.35, true), () => 0);
    // shards of the break
    const u = new THREE.Vector3().crossVectors(te, Math.abs(te.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), w = new THREE.Vector3().crossVectors(te, u);
    const ns = 2 + Math.floor(Rn() * 2);
    for (let k = 0; k < ns; k++) {
      const a = Rn() * 6.28, s0 = pe.clone().addScaledVector(u, Math.cos(a) * re * 0.55).addScaledVector(w, Math.sin(a) * re * 0.55).addScaledVector(te, -re * 0.2);
      const s1 = s0.clone().addScaledVector(te, re * (0.8 + Rn() * 1.4)).addScaledVector(u, Math.cos(a) * re * 0.15);
      trunkAcc.add(limbGeo(s0, s1, re * (0.22 + Rn() * 0.12), re * 0.03, 4, 1), woodEnd(pe, te, re, 0.35, true), () => 0);
    }
  }
  function emitBark(nodes, S, bt, colorFn, swayT, seed, wcFn) {
    const emit = (g, nd) => { if (wcFn && WCTX.on) WCTX.cur = wcFn(nd); (SINK ? SINK.bark : barkAcc)[bt].add(g, colorFn(nd), swayT, 1, 1); }; emit.count = 0;
    emit.cap = (g, nd) => { const u = g.userData; (SINK ? SINK.trunk : trunkAcc).add(g, woodEnd(u.c, u.axis, u.r, 0.12, u.broken), () => 0); };
    skeletonTubes(nodes, { noise: barkNoise, irr: S.irr, seed, flare: S.flare, flareK: S.flareK, twist: 0.12, uvScale: 0.6 }, emit);
  }
  function addRoots(base, S, bt, colorFn, n, swayT) {
    for (let k = 0; k < n; k++) {
      const [P, Rr] = rootPath(R, H, base.clone().add(new V3(0, 0.3, 0)), k / n * 6.28 + R() * 0.6, S.rBase * (0.38 + R() * 0.15), 1.2 + R() * 1.3);
      const g = tube(P, Rr, { noise: barkNoise, irr: 0.12, seed: k * 5.1 + base.x, uvScale: 0.6 });
      (SINK ? SINK.bark : barkAcc)[bt].add(g, colorFn(null), () => 0, 1, 1);
    }
  }
  // break off a few limbs: cut subtrees and leave a jagged stub
  function breakLimbs(nodes, count) {
    for (let c = 0, t = 0; c < count && t < 200; t++) {
      const i = 1 + Math.floor(R() * (nodes.length - 1)), nd = nodes[i];
      if (nd.trunk || !nd.kids.length || nd.out < 0.6) continue;
      nd.kids = []; nd.broken = true; c++;
    }
  }
  // every tree grows from its own stream (seeded by its position): its shape does not depend on the quality, and its
  // quality-dependent leaf count does not disturb the stream of whatever placed it
  function tree(x, z, kind, leanO, leafK = 1) {
    const keep = Rsrc; Rsrc = stream(1000 + ((Math.round(x * 37) * 73856093) ^ (Math.round(z * 37) * 19349663)) % 100000);
    try { treeBody(x, z, kind, leanO, leafK); } finally { Rsrc = keep; WCTX.cur = null; }
  }
  function treeBody(x, z, kind, leanO, leafK = 1) {
    const g0 = H(x, z), base = new V3(x, g0 - 0.3, z);
    const la = R() * Math.PI * 2, lt = kind === 'willow' ? 0.12 + R() * 0.12 : kind === 'dead' ? 0.1 + R() * 0.15 : 0.05 * R();
    const lean = leanO ? leanO.clone().normalize() : new V3(Math.sin(lt) * Math.cos(la), Math.cos(lt), Math.sin(lt) * Math.sin(la)).normalize();
    const { nodes, height, S } = skeleton(kind, base, lean, !!leanO && leanO.y < 0.999 * leanO.length());
    if (kind === 'dead') breakLimbs(nodes, 4 + Math.floor(R() * 3));
    pipeRadii(nodes, S.rTip, S.rBase);
    nodes.forEach((nd) => { if (nd.broken) nd.r = nodes[nd.parent].r * 0.85; });
    // the crown's footprint (11.12): centre and radius of the branch ends seen from above, plus the leaves beyond them
    { let cx = 0, cz = 0, cn = 0; for (const nd of nodes) if (!nd.trunk && nd.p.y > g0 + 1) { cx += nd.p.x; cz += nd.p.z; cn++; } if (cn) { cx /= cn; cz /= cn; } else { cx = x; cz = z; }
      let cr = 0; for (const nd of nodes) if (nd.p.y > g0 + 0.8) cr = Math.max(cr, Math.hypot(nd.p.x - cx, nd.p.z - cz));
      trunks.push([x, z, S.rBase + 0.25, kind, height, cr + 0.6, cx, cz]); }
    // wind v2: every branch swings about the point where it leaves the trunk; the trunk itself only bends
    let wcFor = null;
    if (WCTX.on) {
      nodes.forEach((nd, i) => { nd.i = i; });
      const baseOf = new Int32Array(nodes.length), Lb = new Map();
      nodes.forEach((nd, i) => { baseOf[i] = nd.trunk || nd.parent < 0 ? i : (nodes[nd.parent].trunk ? i : baseOf[nd.parent]); });
      nodes.forEach((nd, i) => { if (!nd.trunk) { const b = baseOf[i]; Lb.set(b, Math.max(Lb.get(b) || 0.5, nd.p.distanceTo(nodes[b].p))); } });
      const wc0 = { rx: x, rz: z, ry: g0, H: height, sp: { birch: 0, willow: 1, oak: 2, dead: 3, poplar: 5 }[kind] ?? 7, hang: 0 };
      const hangK = kind === 'birch' ? 0.6 : kind === 'willow' ? 0.5 : 0;
      wcFor = (nd) => {
        if (!nd || nd.trunk || nd.i === undefined) return { ...wc0, trunk: true };
        const b = baseOf[nd.i], a = nodes[b].parent >= 0 ? nodes[nodes[b].parent].p : nodes[b].p;
        return { ...wc0, ax: a.x, ay: a.y, az: a.z, L: (Lb.get(b) || 1) + 0.3, hang: hangK, trunk: false };
      };
      WCTX.cur = wcFor(null);
    }
    // (0.0.97) each species its own bark texture, already in its colours: the tint stays near white
    const bt = kind; BARKH.y0 = g0;
    const tintB = new THREE.Color(1, 1, 1).multiplyScalar(BGAIN[kind] || 1);
    const swayT = (v) => Math.max(0, (v.y - g0) / height) ** 2 * (kind === 'dead' ? 0.1 : 0.3);
    const twigBirch = C('#7a6252');
    const colorFn = (nd) => (v, n) => {
      tmp.copy(tintB).multiplyScalar(0.88 + 0.12 * sm(g0, g0 + 1.5, v.y));
      if (kind === 'birch') { // (0.0.97) the dark foot is the shader's now (BIRCHB)
        if (nd && nd.r < 0.045) tmp.lerp(twigBirch, sm(0.045, 0.015, nd.r) * 0.85);
      } else if (kind === 'dead') tmp.multiplyScalar(0.85 + 0.25 * sm(-0.3, 0.8, n.y));
      else tmp.lerp(C('#56703a'), sm(g0 + 1.2, g0, v.y) * sm(0.1, -0.6, n.z) * 0.55);
      return tmp;
    };
    emitBark(nodes, S, bt, colorFn, swayT, x * 0.37 + z, wcFor);
    if (wcFor) WCTX.cur = wcFor(null);
    addRoots(base, S, bt, colorFn, kind === 'birch' ? 3 : 5 + Math.floor(R() * 3), swayT);
    if (kind === 'dead') return;
    // leaf-bearing nodes: near the tips
    const zone = kind === 'birch' ? 1.5 : kind === 'oak' ? 1.3 : 2.2;
    const lnodes = nodes.filter((nd) => !nd.trunk && nd.tip < zone);
    if (!lnodes.length) return;
    const cc = new V3(); lnodes.forEach((nd) => cc.add(nd.p)); cc.multiplyScalar(1 / lnodes.length);
    let crad = 0; lnodes.forEach((nd) => { crad = Math.max(crad, nd.p.distanceTo(cc)); }); crad += 0.6;
    const sw = (y) => 0.25 + 0.75 * Math.max(0, (y - g0) / height);
    if (Q.leafMode !== 'leaves') { // card crowns (fallback)
      const tile = kind === 'birch' ? TILE.birch : kind === 'willow' ? TILE.willow : TILE.oak;
      cardAcc.rad = crad;
      for (let k = 0; k < Q.cards * 2; k++) {
        const nd = lnodes[Math.floor(R() * lnodes.length)], out = nd.p.clone().sub(cc).normalize();
        const size = 0.8 + R() * 0.4, mode = kind === 'willow' && R() < 0.6 ? 'hang' : 'out';
        const [ax, ay] = cardAxes(R, size, out, mode);
        cardAcc.card(nd.p.clone().addScaledVector(out, 0.3), ax, ay, mode === 'hang' ? TILE.willow : (tile === TILE.oak && R() < 0.5 ? TILE.oak2 : tile), cc, tint(1), sw(nd.p.y - size), sw(nd.p.y + size), R() < 0.5);
      }
      cardAcc.rad = 0; return;
    }
    const LCOL = (leafCols[kind] || leafCols.birch).map((h) => C(h)), twigs = [];
    if (WCTX.on) { const tp = twigs.push.bind(twigs); twigs.push = (t) => tp([...t, WCTX.cur]); }
    const putLeaf = (pos, ldir, nrm, s) => {
      _by.copy(ldir).normalize(); _bz.copy(nrm).addScaledVector(_by, -nrm.dot(_by)).normalize(); _bx.crossVectors(_by, _bz);
      _m4.makeBasis(_bx, _by, _bz); _m4.scale(new V3(s, s, s)); _m4.setPosition(pos);
      const d = Math.min(1, pos.distanceTo(cc) / crad), up = Math.max(-1, Math.min(1, (pos.y - cc.y) / crad));
      const ao = (0.55 + 0.45 * Math.pow(d, 1.3)) * (0.85 + 0.15 * up);
      const c = LCOL[Math.floor(R() * LCOL.length)].clone().multiplyScalar(ao * (0.88 + R() * 0.24) * 1.02);
      if (R() < 0.04 && kind !== 'willow') c.lerp(C('#b8a640'), 0.6);
      let wd = null; if (WCTX.on) { wd = [[], [], [], []]; wpush(wd, pos); }
      (SINK ? SINK.leaves : leafInst[kind === 'poplar' ? 'birch' : kind]).push([_m4.clone(), c, wd]);
    };
    const total = Q.leaves * leafK * (kind === 'birch' ? 1.7 : kind === 'willow' ? 4.2 : 2.3);
    // weight outer nodes higher (the inside of a crown is shaded and bare)
    const wOf = (nd) => 0.25 + Math.pow(Math.min(1, nd.p.distanceTo(cc) / crad), 2);
    const cum = []; let wsum = 0; for (const nd of lnodes) { wsum += wOf(nd); cum.push(wsum); }
    const pick = () => { const r = R() * wsum; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } if (wcFor) WCTX.cur = wcFor(lnodes[lo]); return lnodes[lo]; };
    if (kind === 'willow') {
      const perStep = 3, nStreams = Math.round(total / 42);
      for (let s = 0; s < nStreams; s++) {
        const nd = pick(), start = nd.p.clone();
        const out = start.clone().sub(cc).setY(0); if (out.lengthSq() < 1e-4) out.set(R() - 0.5, 0, R() - 0.5); out.normalize();
        const room = start.y - g0 - 0.7 - R() * 0.5; if (room < 0.5) continue;
        const L = Math.min(4.5, room) * (0.6 + R() * 0.4), steps = 13 + Math.floor(R() * 5);
        if (wcFor) { const c = WCTX.cur && !WCTX.cur.trunk ? WCTX.cur : { ...wcFor(null), trunk: false, ax: start.x, ay: start.y, az: start.z, L: 1 }; WCTX.cur = { ...c, sx: start.x, sy: start.y, sz: start.z, hang: 1 }; } // a hanging shoot: a streamer that also follows its branch
        // short rise up-out, then the shoot falls
        const rise = start.clone().addScaledVector(out, 0.12 + R() * 0.12).add(new V3(0, 0.1 + R() * 0.1, 0));
        twigs.push([start, rise, 'shoot']);
        let p = rise.clone(), last = rise.clone();
        for (let k = 0; k < steps; k++) {
          const t = k / steps, prev = p.clone();
          p.add(new V3(out.x * 0.06 * (1 - t) * (1 - t), -L / steps, out.z * 0.06 * (1 - t) * (1 - t)));
          const d = new V3().subVectors(p, prev).normalize();
          for (let q = 0; q < perStep; q++) {
            const ang = (k * perStep + q) * 2.4, pp = prev.clone().lerp(p, (q + 0.5) / perStep);
            const side = new V3(-d.z, 0, d.x).normalize().multiplyScalar(Math.cos(ang)).add(out.clone().multiplyScalar(Math.sin(ang)));
            const ld = d.clone().multiplyScalar(0.8).addScaledVector(side, 0.55).normalize();
            putLeaf(pp, ld, side.clone().add(new V3(0, 0.2, 0)), (1.1 + R() * 0.3) * (1 - t * 0.3));
          }
          if (k % 3 === 2 || k === steps - 1) { twigs.push([last, p.clone(), 'shoot']); last = p.clone(); }
        }
      }
    } else {
      const perTwig = kind === 'birch' ? 12 : 9, nTw = Math.round(total / perTwig);
      for (let s = 0; s < nTw; s++) {
        const nd = pick(), start = nd.p.clone().lerp(nd.parent >= 0 ? nodes[nd.parent].p : nd.p, R() * 0.8);
        if (wcFor && WCTX.cur && !WCTX.cur.trunk) WCTX.cur = { ...WCTX.cur, sx: start.x, sy: start.y, sz: start.z, hang: kind === 'birch' ? 1 : 0 };
        const hz = nd.d.clone().setY(0); if (hz.lengthSq() < 1e-4) hz.set(R() - 0.5, 0, R() - 0.5);
        hz.normalize().add(new V3(R() - 0.5, 0, R() - 0.5).multiplyScalar(1.4)).normalize();
        let pts;
        if (kind === 'birch') { // pendulous twig: short outward stretch then hanging
          const L = 0.5 + R() * 0.6, a = start.clone().addScaledVector(hz, 0.18).add(new V3(0, 0.04, 0));
          const b = a.clone().addScaledVector(hz, L * 0.25).add(new V3(0, -L * 0.45, 0)), c2 = b.clone().addScaledVector(hz, L * 0.08).add(new V3(0, -L * 0.5, 0));
          pts = [start, a, b, c2];
        } else { // oak: short, outward and up, slightly zigzag
          const L = 0.35 + R() * 0.35, dir = hz.clone().add(new V3(0, 0.35 + R() * 0.4, 0)).normalize();
          const a = start.clone().addScaledVector(dir, L * 0.5).add(new V3((R() - 0.5) * 0.08, 0, (R() - 0.5) * 0.08));
          pts = [start, a, a.clone().addScaledVector(dir, L * 0.5)];
        }
        for (let k = 1; k < pts.length; k++) twigs.push([pts[k - 1], pts[k], kind === 'birch' ? 'btwig' : 'twig']);
        for (let k = 0; k < perTwig; k++) {
          const t = kind === 'birch' ? 0.15 + 0.85 * (k + 0.5) / perTwig : 0.35 + 0.65 * (k + 0.5) / perTwig;
          const f = t * (pts.length - 1), si = Math.min(pts.length - 2, Math.floor(f)), pos = pts[si].clone().lerp(pts[si + 1], f - si);
          const tdir = new V3().subVectors(pts[si + 1], pts[si]).normalize(), side = k % 2 ? 1 : -1;
          const perp = new V3().crossVectors(tdir, new V3(0, 1, 0)); if (perp.lengthSq() < 1e-4) perp.copy(hz).cross(new V3(0, 1, 0)); perp.normalize().multiplyScalar(side);
          const ld = kind === 'birch' ? tdir.clone().multiplyScalar(0.4).add(perp.clone().multiplyScalar(0.6)).add(new V3(0, -0.6, 0)).normalize()
            : tdir.clone().multiplyScalar(0.55).add(perp).add(new V3(0, 0.1, 0)).normalize();
          const nrm = (kind === 'birch' ? hz.clone().add(new V3(0, 0.5, 0)) : new V3(0, 1, 0).add(hz.clone().multiplyScalar(0.6))).add(new V3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.7));
          putLeaf(pos, ld, nrm, kind === 'birch' ? 1.0 + R() * 0.4 : 0.8 + R() * 0.3);
        }
      }
    }
    const woodC = C('#8c8c52'), twigC = C('#7a6a58');
    for (const [a0, a1, kd, wc] of twigs) {
      if (WCTX.on) WCTX.cur = wc;
      const r0 = kd === 'shoot' ? 0.006 : kd === 'btwig' ? 0.005 : 0.008, r1 = 0.003;
      (SINK ? SINK.trunk : trunkAcc).add(limbGeo(a0, a1, r0, r1, 3, 1), () => (kd === 'shoot' ? woodC : kd === 'btwig' ? twigBirch : twigC), swayT);
    }
  }
  // a dead snag lying half in the water: skeleton grown upright, broken, then laid down
  const snagList = [], perchList = [], shadowProxies = [], SPX = { step: 3, k: 1.45 };
  // (11.12) every stone keeps a copy of its shape: the player can step up onto the (low) stones, and plants keep off them
  const stones = [], stoneRay = new THREE.Raycaster(), stoneDown = new THREE.Vector3(0, -1, 0), stoneMat = new THREE.MeshBasicMaterial();
  const stoneTop = (x, z) => {
    let top = -1e9;
    for (const st of stones) {
      if ((st.x - x) ** 2 + (st.z - z) ** 2 > st.r * st.r) continue;
      if (!st.mesh) { st.mesh = new THREE.Mesh(st.geo, stoneMat); st.mesh.updateMatrixWorld(); }
      stoneRay.set(new THREE.Vector3(x, 60, z), stoneDown); const hit = stoneRay.intersectObject(st.mesh, false)[0];
      if (hit && hit.point.y > top) top = hit.point.y;
    }
    return top;
  };
  function snag(x, z, ang) {
    snagList.push({ x, z, ang });
    const base0 = new V3(0, 0, 0), { nodes, S } = skeleton('dead', base0, new V3(0, 1, 0));
    // keep only thick limbs
    for (const nd of nodes) nd.kids = nd.kids.filter((k) => nodes[k].trunk || nodes[k].tip > 0.8 || nodes[k].kids.length);
    breakLimbs(nodes, 6);
    pipeRadii(nodes, 0.02, 0.34);
    nodes.forEach((nd) => { if (nd.broken && nd.parent >= 0) nd.r = nodes[nd.parent].r * 0.85; });
    // it lies on the ground (11.12): the ground under the trunk is sampled along its length and the trunk rests on the
    // supports under its centre of mass (the upper hull of ground + radius), so it neither hangs in the air nor sinks
    const dX = Math.cos(ang), dZ = -Math.sin(ang), tn = nodes.filter((nd) => nd.trunk);
    const sMax = Math.max(...tn.map((nd) => nd.p.y)), rAt = (sv) => { let b = tn[0]; for (const nd of tn) if (Math.abs(nd.p.y - sv) < Math.abs(b.p.y - sv)) b = nd; return b.r; };
    const gp = []; for (let i = 0; i <= 24; i++) { const sv = -0.3 + (sMax + 0.3) * i / 24; gp.push([sv, Math.max(H(x + dX * sv, z + dZ * sv), -1.2) + rAt(Math.max(0, sv)) * 0.85]); }
    const hull = []; for (const p of gp) { while (hull.length >= 2) { const [a, b] = hull.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) hull.pop(); else break; } hull.push(p); }
    const sCm = sMax * 0.33; let e0 = hull[0], e1 = hull[hull.length - 1];
    for (let i = 0; i + 1 < hull.length; i++) if (hull[i][0] <= sCm && hull[i + 1][0] >= sCm) { e0 = hull[i]; e1 = hull[i + 1]; }
    const kS = Math.max(-0.35, Math.min(0.35, (e1[1] - e0[1]) / Math.max(0.01, e1[0] - e0[0]))), c0 = e0[1] - kS * e0[0];
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ang, -Math.PI / 2 + Math.atan(kS))), off = new V3(x, c0, z);
    for (const nd of nodes) nd.p.applyQuaternion(q).add(off);
    // (11.12) places where a gull can stand: on top of the trunk where it lies nearly level and clear of the water,
    // and on the limb that sticks up (a knot on it at 0.8-1.8 m)
    {
      const tns = nodes.filter((nd) => nd.trunk), tl = Math.max(...tns.map((nd) => nd.p.distanceTo(off))) || 1, yawT = Math.atan2(-dZ, dX);
      for (const fr of [0.3, 0.5, 0.7]) {
        let b = null; for (const nd of tns) { const d = Math.abs(nd.p.distanceTo(off) / tl - fr); if (!b || d < b[0]) b = [d, nd]; }
        const nd = b[1], top = nd.p.y + nd.r * 0.92; if (top > Math.max(H(nd.p.x, nd.p.z), 0) + 0.12 && top > 0.12) perchList.push({ x: nd.p.x, y: top, z: nd.p.z, yaw: yawT, kind: 'trunk' });
      }
      // on the branch: a level stretch of a limb (rising less than ~25°) a gull can stand on, or else the broken-off top
      // of a limb that sticks up (standing on its end)
      let br = null, bs = -1e9;
      for (const nd of nodes) {
        if (nd.trunk || nd.parent < 0 || nd.r < 0.035) continue; const pa = nodes[nd.parent], h = nd.p.y - Math.max(H(nd.p.x, nd.p.z), 0); if (h < 0.8 || h > 1.8) continue;
        const sx = nd.p.x - pa.p.x, sy = nd.p.y - pa.p.y, sz = nd.p.z - pa.p.z, sl = Math.hypot(sx, sy, sz) || 1, level = Math.abs(sy) / sl < 0.42, tip = !nd.kids.length;
        if (!level && !tip) continue;
        const sc = (level ? 2 : 0) + nd.r * 10 + h * 0.3; if (sc > bs) { bs = sc; br = { nd, level, yaw: level ? Math.atan2(-sz, sx) : yawT }; }
      }
      if (br) { const nd = br.nd, pa = nodes[nd.parent], m = br.level ? pa.p.clone().lerp(nd.p, 0.6) : nd.p.clone(), r = br.level ? (pa.r + nd.r) / 2 : nd.r; perchList.push({ x: m.x, y: m.y + r * 0.85, z: m.z, yaw: br.yaw, kind: 'branch' }); }
    }
    const colorFn = () => (v, n) => tmp.setScalar((0.8 + 0.25 * sm(-0.3, 0.9, n.y)) * (v.y < 0.05 ? 0.55 : 1)); // (0.0.97) the dead tree's bark
    emitBark(nodes, { ...S, flare: 0.5, flareK: 0.55 }, 'dead', colorFn, () => 0, x);
    // root plate: thick roots fanned out in the plane perpendicular to the trunk, around a clod of earth
    const ax = new V3(0, 1, 0).applyQuaternion(q), bpos = off.clone().addScaledVector(ax, 0.15);
    const nRt = 10;
    for (let k = 0; k < nRt; k++) {
      const a = k / nRt * 6.28 + R() * 0.35, d = new V3(Math.cos(a), 0, Math.sin(a)).applyQuaternion(q).addScaledVector(ax, -0.15 - R() * 0.25).normalize();
      const P = [], Rr = [], r0 = 0.2 + R() * 0.1, L = 1.5 + R() * 1.1; let p = bpos.clone(), dd = d.clone();
      for (let i = 0; i <= 7; i++) {
        P.push(p.clone()); Rr.push(Math.max(0.015, r0 * Math.pow(1 - i / 7, 0.9)));
        dd.add(new V3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.45)).addScaledVector(ax, 0.04).add(new V3(0, -0.13, 0)).normalize();
        p.addScaledVector(dd, L / 7);
      }
      barkAcc.dead.add(tube(P, Rr, { noise: barkNoise, irr: 0.18, seed: k * 3.3, uvScale: 0.6 }), colorFn(), () => 0, 1, 1);
    }
    const clod = blobGeo(N, bpos.clone().addScaledVector(ax, -0.35), 0.85, 1, 1, 0.4);
    { const P = clod.attributes.position, v = new V3(), c = bpos.clone().addScaledVector(ax, -0.35);
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).sub(c); const a = v.dot(ax); v.addScaledVector(ax, -a * 0.6); P.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z); }
      clod.computeVertexNormals(); }
    trunkAcc.add(clod, (v) => tmp.copy(C('#4a3c2e')).multiplyScalar(0.75 + 0.35 * N.n2(v.x * 5, v.y * 5 + v.z * 3)), () => 0);
    trunks.push([x, z, 0.6, 'snag', 3]);
  }
  {
    // the island always has one willow, one birch, one oak and a dead tree (11.12): the oak, the island's big tree,
    // on high dry ground a third of the way along; the birch 10-14 m from it, slantwise along the island (not a line
    // across it), past the middle and on the other side of the long axis; the willow on its own at the water's edge at
    // the far end, leaning over the water; the dead tree on a side edge. Worked out from the shape of the island.
    sec(1);
    {
      const pts = [];
      for (let x = -32; x <= 32; x += 0.5) for (let z = zc0 - 26; z <= zc0 + 26; z += 0.5) { const e = islandE(x, z), h = H(x, z); if (e < 0.8 && h > 0.3) pts.push([x, z, h, e]); }
      let mx = 0, mzz = 0; for (const p of pts) { mx += p[0]; mzz += p[1]; } mx /= pts.length; mzz /= pts.length;
      let sxx = 0, sxz = 0, szz = 0; for (const p of pts) { const a2 = p[0] - mx, c2 = p[1] - mzz; sxx += a2 * a2; sxz += a2 * c2; szz += c2 * c2; }
      const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax0 = Math.cos(ang), az0 = Math.sin(ang);
      const pr = (x, z) => (x - mx) * ax0 + (z - mzz) * az0, lat = (x, z) => -(x - mx) * az0 + (z - mzz) * ax0;
      const L = Math.max(...pts.map((p) => Math.abs(pr(p[0], p[1]))));
      let oak = null, bs = -1e9;
      for (const p of pts) { const a2 = pr(p[0], p[1]), l = lat(p[0], p[1]); if (Math.abs(a2) < L * 0.2 || Math.abs(a2) > L * 0.55 || p[3] > 0.6 || Math.abs(l) < 2) continue; const sc = p[2] * 3 - Math.abs(Math.abs(a2) - L * 0.38) * 0.2; if (sc > bs) { bs = sc; oak = p; } }
      if (!oak) oak = pts[0];
      const oa = pr(oak[0], oak[1]), ol = lat(oak[0], oak[1]);
      let bir = null; bs = -1e9;
      for (const p of pts) {
        const d = Math.hypot(p[0] - oak[0], p[1] - oak[1]); if (d < 10 || d > 14 || p[3] > 0.72) continue;
        const a2 = pr(p[0], p[1]), l = lat(p[0], p[1]);
        if (Math.sign(a2) === Math.sign(oa) && Math.abs(a2) > 1) continue;
        if (Math.abs((a2 - oa) / d) < Math.cos(35 * Math.PI / 180) || Math.sign(l) === Math.sign(ol)) continue;
        const sc = -Math.abs(d - 12) - p[3] * 3; if (sc > bs) { bs = sc; bir = p; }
      }
      if (!bir) bir = pts.reduce((q, p) => (Math.abs(Math.hypot(p[0] - oak[0], p[1] - oak[1]) - 12) < Math.abs(Math.hypot(q[0] - oak[0], q[1] - oak[1]) - 12) ? p : q), pts[0]);
      let wil = null; bs = -1e9;
      for (let x = -32; x <= 32; x += 0.5) for (let z = zc0 - 26; z <= zc0 + 26; z += 0.5) {
        const h = H(x, z), e = islandE(x, z); if (h < 0.15 || h > 0.45 || e < 0.82 || e > 1.02) continue;
        if (tbFrame(x, z)[0] > 0.2 && tbQ(x, z) < 2.5) continue;
        if (Math.hypot(x - oak[0], z - oak[1]) < 15 || Math.hypot(x - bir[0], z - bir[1]) < 15) continue;
        const a2 = pr(x, z); if (Math.sign(a2) === Math.sign(oa)) continue;
        const sc = Math.abs(a2) - Math.abs(lat(x, z)) * 0.3; if (sc > bs) { bs = sc; wil = [x, z]; }
      }
      let dead = null; bs = -1e9;
      for (let x = -32; x <= 32; x += 0.5) for (let z = zc0 - 26; z <= zc0 + 26; z += 0.5) {
        const h = H(x, z), e = islandE(x, z); if (h < 0.25 || e < 0.7 || e > 0.92) continue;
        const ds = [oak, bir, wil].filter(Boolean).map((q) => Math.hypot(x - q[0], z - q[1])); if (Math.min(...ds) < 8 || ds[0] < 10) continue;
        const a2 = pr(x, z), l = lat(x, z); if (Math.sign(a2) !== Math.sign(oa) || Math.abs(a2) > L * 0.6 || Math.sign(l) === Math.sign(ol)) continue;
        const sc = Math.abs(l) + Math.min(...ds) * 0.2 - Math.abs(Math.abs(a2) - L * 0.35) * 0.3; if (sc > bs) { bs = sc; dead = [x, z]; }
      }
      // the standard island: the places marked by hand on the map (11.12); the oak stays where the rule puts it
      let moved = null;
      if (seed === 20261124) { bir = [-4.3, zc0 - 5.5]; wil = [-11.5, zc0 + 5]; dead = [0.5, zc0 - 13]; }
      // the willow stands on grass, never on the sand or the bar: if its point is too close to the sand, the nearest
      // point inside the island (searched out to 1 m, then 2 m) with grass all around it 1.5 m out
      if (wil) {
        const grassy = (x, z) => H(x, z) > 0.5 && islandE(x, z) < 0.9 && !(tbFrame(x, z)[0] > 0.15 && tbQ(x, z) < 2.8) &&
          [0, 1, 2, 3, 4, 5, 6, 7].every((k) => { const a = k * Math.PI / 4; return H(x + Math.cos(a) * 1.5, z + Math.sin(a) * 1.5) > 0.38; });
        if (!grassy(wil[0], wil[1])) {
          let bw = null;
          for (const rm of [1, 2]) { for (let dx = -rm; dx <= rm; dx += 0.25) for (let dz = -rm; dz <= rm; dz += 0.25) { const d = Math.hypot(dx, dz); if (d > rm || !grassy(wil[0] + dx, wil[1] + dz)) continue; if (!bw || d < bw[2]) bw = [wil[0] + dx, wil[1] + dz, d]; } if (bw) break; }
          if (bw) { moved = { from: wil.slice(), d: bw[2] }; wil = [bw[0], bw[1]]; }
        }
      }
      tree(oak[0], oak[1], 'oak'); tree(bir[0], bir[1], 'birch');
      if (wil) tree(wil[0], wil[1], 'willow', new V3(0, 1, 0)); // upright: no lean out over the water
      if (dead) tree(dead[0], dead[1], 'dead');
      islandTrees = { oak, bir, wil, dead, moved };
    }
    // two poplars on the meadow of the far bank (first made for the wind demo; in the game since 0.0.52). (0.0.67) the
    // second stands ~30 m on from the first, not 5.5 m; one 15 m tall, the other 18 m; neither casts a shadow
    if (Q.wind2) for (const [xx, dd, hh] of [[14, 5, 18], [44, 7, 15]]) { const sd = -cliffSide, zz = mz(xx) + sd * (hwAt(xx) + dd); SINK = sinkNS; HOVR = hh; try { tree(xx, zz, 'poplar'); } finally { SINK = null; HOVR = 0; } demoPts.push([xx, zz, 'poplar']); poplarPts.push([xx, zz]); }
    sec(2);
    { // a snag lying half in the water at the edge of the sand bar
      const [sx, sz] = sbC(), dz = -sbSide;
      let x = sx - sbL * 0.25, z = sz;
      for (let k = 0; k < 60; k++) { if (H(x, z) < -0.15) break; z += dz * 0.3; }
      snag(x - 0.5, z - dz * 1.2, sbSide * Math.PI / 2 + (R() - 0.5) * 0.6);
    }
    // ---------- the cliff: trees at the edge, a fallen one, roots, slumped blocks, driftwood ----------
    {
      const Rkeep = Rsrc; Rsrc = RC; const cliffRoots = []; world_cliffRoots = cliffRoots; // own random stream: the rest of the world keeps its layout
      const out = new V3(0, 0, -cliffSide); // toward the water
      const edge = (x) => { const d0 = hwAt(x) + cliffOff(x), z = mz(x) + cliffSide * d0; return { x, z, d0, T: H(x, mz(x) + cliffSide * (d0 + 0.8)) }; };
      const at = (x, dd) => [x, mz(x) + cliffSide * dd];
      // the real brink, read off the surface itself: walking from the land toward the water, the first place
      // where the ground falls away steeply (> ~50°). The design line edge() can be off by metres in the niches.
      const brink = (x) => {
        const e = edge(x), hAt = (dd) => H(x, mz(x) + cliffSide * dd);
        for (let dd = e.d0 + 4; dd > e.d0 - 4; dd -= 0.1) if (hAt(dd) - hAt(dd - 0.1) > 0.12) return { d: dd, T: hAt(dd) };
        return { d: e.d0, T: hAt(e.d0) };
      };
      const outAt = (x, dd, y) => { // first place outward from dd where the ground is below y: a root hangs free there
        for (let k = 0; k < 40; k++, dd -= 0.05) if (H(x, mz(x) + cliffSide * dd) < y - 0.03) return dd;
        return null; // no free air within 2 m: the slope is gentle here, the root stays in the earth
      };
      const cRoot = C('#4a3a2c'), cRoot2 = C('#6b5640'), cHum = C('#4a3828'), cSodG = C('#56682f'), cLoam = C('#7d5a3a'), cDwC = C('#8e8474');
      // trees and bushes right at the edge, one leaning out
      const treeXs = [cliffX - 30 + R() * 8, cliffX + 4 + R() * 8, cliffX + 28 + R() * 6];
      treeXs.forEach((tx, k) => {
        if (gully(tx) > 0.3) tx += 3;
        const [x, z] = at(tx, brink(tx).d + 1.0 + R() * 0.6);
        const lean = k === 1 ? new V3(out.x * 0.35, 1, out.z * 0.35) : null;
        tree(x, z, k === 2 ? 'oak' : 'birch', lean, 0.5);
        // its roots laid bare by the falling face, hanging down the wall
        for (let j = 0; j < 7; j++) {
          const xx = tx + (R() - 0.5) * 2.2, bk = brink(xx), y0 = bk.T - 0.12 - R() * 0.3;
          const p0 = new V3(xx, y0, mz(xx) + cliffSide * (bk.d + 0.08)); // starts in the earth just behind the face
          // it hangs down the face, lying on it (a few cm off the earth), not cutting through it
          const x1 = xx + (R() - 0.5) * 0.4, y1 = y0 - 0.4 - R() * 1.1, free = 0.04 + R() * 0.12, r0 = 0.025 + R() * 0.03, cr = R() < 0.5 ? cRoot : cRoot2;
          let pa = p0;
          for (let k = 1; k <= 4; k++) {
            const t = k / 4, x = xx + (x1 - xx) * t, y = y0 + (y1 - y0) * t;
            const od = outAt(x, bk.d + 0.1, y); if (od === null) break;
            const pb = new V3(x, y, mz(x) + cliffSide * (od - 0.03 - free * t));
            trunkAcc.add(limbGeo(pa, pb, r0 * (1 - 0.18 * (k - 1)), r0 * (1 - 0.18 * k), 4, 1), () => cr, () => 0);
            cliffRoots.push([pa, pb]); pa = pb;
          }
        }
      });
      { // a birch that went down with a slump: its root plate torn up on the edge, the trunk down the face into the water
        let fx = cliffX - 8 + R() * 10; if (gully(fx) > 0.3) fx += 3;
        const e = edge(fx), bk = brink(fx), [x, z] = at(fx, bk.d + 0.3), base = new V3(x, H(x, z) + 0.25, z);
        const [tx2, tz2] = at(fx + 3.5, e.d0 - 8.5), tip = new V3(tx2, -0.25, tz2), mid = base.clone().lerp(tip, 0.45); mid.y += 0.5;
        const cB = C('#d9d6cc'), cBd = C('#2d2a26');
        const birchC = (v) => tmp.copy(cB).lerp(cBd, smoothNoise(v) > 0.55 ? 0.85 : 0.05).multiplyScalar(0.8 + 0.2 * N.n2(v.x * 3, v.z * 3));
        function smoothNoise(v) { return N.n2(v.x * 2.3 + v.y * 9, v.z * 2.3) * 0.5 + 0.5; }
        bentWood([base, base.clone().lerp(mid, 0.5), mid, mid.clone().lerp(tip, 0.5), tip], [0.24, 0.215, 0.19, 0.13, 0.07], 10, birchC, 0.1);
        // bare branches, broken short on the underside
        for (let j = 0; j < 15; j++) {
          const t0 = 0.28 + j * 0.047, p0 = base.clone().lerp(tip, t0); p0.y += Math.sin(t0 * Math.PI) * 0.45;
          const a = R() * 6.28, up = R() < 0.65, ln = (up ? 1.4 + R() * 1.8 : 0.3 + R() * 0.4) * (1 - t0 * 0.45);
          const p1 = p0.clone().add(new V3(Math.cos(a) * ln * 0.7, up ? ln * 0.7 : -ln * 0.3, Math.sin(a) * ln * 0.7));
          woodLimb(p0, p1, 0.065 * (1 - t0 * 0.5), 0.014, 5, 2, () => tmp.copy(cDwC).multiplyScalar(0.75), 0.2);
          if (up && R() < 0.7) { const m = p0.clone().lerp(p1, 0.6); woodLimb(m, m.clone().add(new V3((R() - 0.5) * 0.8, 0.3 + R() * 0.4, (R() - 0.5) * 0.8)), 0.018, 0.005, 4, 1, () => cDwC, 0.2); }
        }
        // the root plate standing up on the edge, earth still in it
        trunkAcc.add(blobGeo(N, base.clone().add(new V3(-out.x * 0.15, 0.25, -out.z * 0.15)), 0.75, 0.75, 1, 0.45), (v, n) => tmp.copy(n.y > 0.6 ? cHum : cLoam).multiplyScalar(0.75 + 0.3 * N.n2(v.x * 4, v.z * 4)), () => 0);
        for (let j = 0; j < 9; j++) { const a = j * 0.7 + R() * 0.4, p0 = base.clone().add(new V3(0, 0.2, 0)), p1 = p0.clone().add(new V3(Math.cos(a) * (0.6 + R() * 0.5), 0.1 + R() * 0.8, Math.sin(a) * (0.6 + R() * 0.5)));
          trunkAcc.add(limbGeo(p0, p1, 0.045, 0.01, 4, 2), () => cRoot, () => 0); }
        trunks.push([x, z, 0.5]);
      }
      // slumped blocks of bare earth at the foot, a few in the water (no turf caps: they read as slabs)
      for (let k = 0, made = 0; k < 80 && made < 9; k++) {
        const x = cxa + 14 + R() * (cliffL - 28); if (cliffFall(x) < 0.6) continue;
        const e = edge(x), r = 0.35 + R() * 0.55, dd = e.d0 - 1.1 - r * 0.6 - R() * (made < 3 ? 4.5 : 2.0), [bx, bz] = at(x, dd), h = H(bx, bz);
        if (h > 1.2) continue; // must lie at the foot, not on the face
        if (rockList.some(([rx, rz, rr]) => Math.hypot(rx - bx, rz - bz) < rr + r)) continue;
        R(); const turf = false, tilt = R(); /* R() kept so the layout stays */
        rockAcc.add(blobGeo(N, new V3(bx, Math.max(h, -0.6) + r * 0.1, bz), r, 0.55 + 0.2 * R(), 1, 0.42), (v, n) => {
          const up = n.y > 0.45 + tilt * 0.3;
          return tmp.copy(turf && up ? cSodG : cLoam).multiplyScalar(0.75 + 0.35 * N.n2(v.x * 3, v.z * 3 + v.y * 5)).lerp(cHum, turf && n.y > 0.1 && !up ? 0.5 : 0);
        }, () => 0);
        rockList.push([bx, bz, r * 1.1]); made++;
      }
      // driftwood at the foot
      for (let k = 0; k < 2; k++) {
        const x = cliffX - 20 + k * 30 + R() * 10, e = edge(x), [x0, z0] = at(x, e.d0 - 2.2 - R()), [x1, z1] = at(x + 2.5 + R() * 1.5, e.d0 - 3.5 - R() * 1.5);
        const r = 0.12 + R() * 0.08, p0 = new V3(x0, Math.max(H(x0, z0), -0.15) + r * 0.7, z0), p1 = new V3(x1, Math.max(H(x1, z1), -0.2) + r * 0.5, z1);
        woodLimb(p0, p1, r, r * 0.6, 7, 2, (v) => tmp.copy(cDwC).multiplyScalar(0.7 + 0.3 * N.n2(v.x * 5, v.z * 5)));
        for (let j = 0; j < 4; j++) { const a = R() * 6.28; woodLimb(p0, p0.clone().add(new V3(Math.cos(a) * 0.45, (R() - 0.3) * 0.3, Math.sin(a) * 0.45)), r * 0.45, r * 0.1, 5, 1, () => cDwC); }
      }
      Rsrc = Rkeep;
    }
    const LG = { oak: leafGeo(0.14, 0.055, 'oak'), birch: leafGeo(0.1, 0.045, 'oak'), willow: leafGeo(0.16, 0.038, 'willow'), poplar: leafGeo(0.1, 0.045, 'oak') };
    leafInst.poplar = sinkNS.leaves;
    const leafMatI = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'leafI', 0.32, { FOLI: '', LEAFI: '' });
    for (const kd of ['oak', 'birch', 'willow', 'poplar']) {
      const L = leafInst[kd]; if (!L.length) continue;
      const im = new THREE.InstancedMesh(LG[kd], leafMatI, L.length);
      L.forEach(([mm, c], i) => { im.setMatrixAt(i, mm); im.setColorAt(i, c); });
      if (Q.wind2) {
        const A = new Float32Array(L.length * 4), B = new Float32Array(L.length * 4), Cc = new Float32Array(L.length * 2), D = new Float32Array(L.length * 3);
        L.forEach(([, , wd], i) => { if (wd) { A.set(wd[0], i * 4); B.set(wd[1], i * 4); Cc.set(wd[2], i * 2); D.set(wd[3], i * 3); } });
        LG[kd].setAttribute('iWA', new THREE.InstancedBufferAttribute(A, 4)); LG[kd].setAttribute('iWB', new THREE.InstancedBufferAttribute(B, 4));
        LG[kd].setAttribute('iWC', new THREE.InstancedBufferAttribute(Cc, 2)); LG[kd].setAttribute('iWD', new THREE.InstancedBufferAttribute(D, 3));
      }
      im.userData.leaf = true; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.castShadow = true; im.receiveShadow = true; group.add(im);
      // (0.0.65) the crowns' shadows come from a lighter stand-in: every third leaf card, 1.45x larger. It is hidden
      // and shown only while the shadow maps are drawn (main.js); the leaves themselves cast none. Thousands of small
      // cards in the shadow map were what pushed the frame past 16.7 ms near the island (the camera judder)
      if (kd === 'poplar') im.castShadow = false;
      else if (Q.shadows) {
        const n = Math.ceil(L.length / SPX.step), px = new THREE.InstancedMesh(LG[kd], leafMatI, n), sc = new THREE.Matrix4().makeScale(SPX.k, SPX.k, SPX.k);
        for (let i = 0, j = 0; i < L.length; i += SPX.step, j++) px.setMatrixAt(j, L[i][0].clone().multiply(sc));
        px.instanceMatrix.needsUpdate = true; px.castShadow = true; px.receiveShadow = false; px.visible = false; px.userData.shadowProxy = kd;
        px.computeBoundingSphere(); group.add(px); shadowProxies.push(px); im.castShadow = false;
      }
    }
    // the camp's clearing, chosen right after the trees (before bushes and stones, which keep out of it): flat open
    // ground, the tent 2.8 m clear of trunks, the fire ~4 m in front of the door and well out from under every crown
    {
      // (0.0.72) the polyester tent burns through from a spark: from the tent (its pole ends included) to the stone ring
      // ~3 m, the fire's centre 4.6 m in front of the tent's centre; 3.6 m (2 m to the stones) only as the last resort
      const Rc = stream(4242), FO = 1.2 * (Rc() < 0.5 ? -1 : 1); let FD = 4.6;
      const fireAt = (bx, bz, a) => [bx + Math.cos(a) * FD - Math.sin(a) * FO, bz + Math.sin(a) * FD + Math.cos(a) * FO];
      const trs = trunks.filter((q) => q[4]), sp0 = [irx * 0.8 * ca, zc0 + irx * 0.8 * sa];
      // grass all around a point r out (not the sand, not the water's edge)
      const grassRing = (x, z, r, hMin) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].every((k) => { const a = k * Math.PI / 6; return H(x + Math.cos(a) * r, z + Math.sin(a) * r) > hMin; });
      const fireRoom = (fx, fz, bx, bz) => (islandE(fx, fz) > 0.6 || H(fx, fz) < 0.5 || !grassRing(fx, fz, 2.5, 0.42) ? -1e9 : Math.min(1e9, ...trs.map((q) => Math.hypot((q[6] ?? q[0]) - fx, (q[7] ?? q[1]) - fz) - ((q[5] || q[4] * 0.45) + 3))) - Math.abs(H(fx, fz) - H(bx, bz)) * 3);
      const bestFire = (bx, bz) => { let fa = 0, fs = -1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, [fx, fz] = fireAt(bx, bz, a), sc = fireRoom(fx, fz, bx, bz); if (sc > fs) { fs = sc; fa = a; } } return [fa, fs]; };
      let best = null;
      for (let pass = 0; pass < 4 && !best; pass++) {
        const tMar = [3.4, 2.8, 2.2, 2.2][pass], fMin = [0.5, 0, -0.8, -0.8][pass]; FD = pass < 3 ? 4.6 : 3.6;
        for (let t = 0; t < 900; t++) {
          const x = (Rc() * 2 - 1) * irx * 0.9, z = zc0 + (Rc() * 2 - 1) * irz * 0.9;
          if (islandE(x, z) > 0.5) continue;
          const h = H(x, z); if (h < 0.5 || !grassRing(x, z, 3, 0.45)) continue;
          let flat = 0; for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, -1.5]]) flat += Math.abs(H(x + dx, z + dz) - h);
          if (flat > 1.05) continue;
          const dT = Math.min(1e9, ...trunks.map(([tx, tz, r]) => Math.hypot(tx - x, tz - z) - r));
          if (dT < tMar) continue;
          // the tent with its guy lines (~2.6 m) wholly out from under every crown: a willow's hanging boughs reach down
          // all round and swing in the wind (+1.5 m), other crowns +1 m
          if (trs.some((q) => Math.hypot((q[6] ?? q[0]) - x, (q[7] ?? q[1]) - z) < (q[5] || q[4] * 0.4) + 2.6 + (q[3] === 'willow' ? 1.5 : 1.0))) continue;
          const [fa, fsc] = bestFire(x, z); if (fsc < fMin) continue;
          const spd = Math.hypot(sp0[0] - x, sp0[1] - z);
          const score = -flat * 4 + Math.min(dT, 6) * 0.3 - Math.abs(spd - 9) * 0.05 + Math.min(fsc, 3) * 0.3;
          if (!best || score > best.s) best = { x, z, s: score, fa };
        }
      }
      if (best) { const [fx, fz] = fireAt(best.x, best.z, best.fa); campSpot = { x: best.x, z: best.z, fa: best.fa, fo: FO, fd: FD, fx, fz }; }
    }
    // bushes (their places from their own stream, the cards of each bush from the bush's own stream)
    sec(3);
    const nB = 9 + Math.floor(R() * 7);
    for (let i = 0; i < nB; i++) {
      const c = randIsland(0.9); if (!c) continue;
      const [x, z] = c, g0 = H(x, z), col = C(leafCols.bush[Math.floor(R() * 4)]), k = 3 + Math.floor(R() * 4), sz = 0.6 + R() * 0.6;
      if (inCamp(x, z, sz + 1.5)) continue;
      bushList.push([x, z, sz * 0.9]);
      const keepB = Rsrc; Rsrc = stream(200 + i);
      if (WCTX.on) WCTX.cur = { rx: x, rz: z, ry: g0, H: sz * 1.4, sp: 6, hang: 0, trunk: true };
      const bc = new THREE.Vector3(x, g0 + sz * 0.55, z);
      const nb = Q.bushCards + k, nin = Math.round(nb * 0.4);
      for (let j = 0; j < nb; j++) {
        const isIn = j < nin, out = new THREE.Vector3(R() - 0.5, R() * 0.6, R() - 0.5).normalize();
        const p = bc.clone().addScaledVector(out, sz * (isIn ? 0.05 + R() * 0.25 : 0.3 + R() * 0.4)), size = sz * (isIn ? 0.55 + R() * 0.2 : 0.6 + R() * 0.3);
        const [ax, ay] = cardAxes(R, size, out, 'out');
        bushCards.rad = sz * 0.9; bushCards.card(p, ax, ay, R() < 0.5 ? TILE.bush2 : TILE.bush, bc, tint(1), Math.max(0, p.y - size - g0) * 0.25, (p.y + size - g0) * 0.25, R() < 0.5);
      }
      Rsrc = keepB; WCTX.cur = null;
    }
    sec(4);
    // rocks along the shore
    const nR = 7 + Math.floor(R() * 6), cRock = C('#7b766c'), cMossR = C('#55703a');
    for (let i = 0; i < nR; i++) {
      let c = null;
      for (let t = 0; t < 80 && !c; t++) { const q = randIsland(1.25, 50); if (q && islandE(q[0], q[1]) > 0.78) c = q; }
      if (!c) continue;
      const [x, z] = c, g0 = H(x, z), r = 0.25 + R() * 0.7, cc = new THREE.Vector3(x, g0 + r * 0.15, z);
      if (inCamp(x, z, r + 1.5)) continue;
      cc.y -= r * 0.25; putRock(cc, r, 0.5 + R() * 0.3, () => rockCol(cRock), R, 0.25);
    }
  }
  // (0.0.86) rounded boulder: a dense smooth-normal blob (detail by size), big soft lumps, 0-2 broken faces with rounded
  // edges, flattened top, the bottom sunk; the surface detail (grain, relief, cracks, lichen, moss) is the shader's (ROCK)
  // (was: a 320-triangle ball chopped by 6-9 planes: flat faces, sharp edges)
  function rockGeo(c, r, flat, RR = R) {
    const det = Math.max(3, Math.min(12, Math.round((r * 8 + 2.5) * (Q.terr < 180 ? 0.6 : 1))));
    let g = new THREE.IcosahedronGeometry(1, det); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
    // the island's random stream is left as the old shape used it (1 + 4 per plane), so nothing after the stones moves; the
    // shape takes its own stream, seeded by the place
    { const np = 6 + Math.floor(RR() * 4); for (let k = 0; k < np * 4; k++) RR(); }
    RR = rng(Math.floor(Math.abs(c.x * 7919 + c.z * 104729 + seed * 31)) + 1);
    const P = g.attributes.position, v = new THREE.Vector3(), o = RR() * 100;
    const n3 = (x, y, z) => (N.n2(x + o, y) + N.n2(y - o, z + 3.1) + N.n2(z + 7.7, x - o)) * 0.6;
    const cuts = [], nc = RR() < 0.55 ? (RR() < 0.35 ? 2 : 1) : 0;
    for (let k = 0; k < nc; k++) cuts.push([new THREE.Vector3(RR() - 0.5, (RR() - 0.3) * 0.9, RR() - 0.5).normalize(), 0.5 + RR() * 0.25]);
    const rot = RR() * 6.283, cr = Math.cos(rot), sr = Math.sin(rot), sx = 1.05 + RR() * 0.25, sy = 0.62 + RR() * 0.22, sz = 0.85 + RR() * 0.2, kk = 0.12;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      // (0.0.89) back to the shape of 0.0.86-0.0.87 (the simpler one of 0.0.88 was turned down)
      v.multiplyScalar(1 + 0.26 * n3(v.x * 1.1, v.y * 1.1, v.z * 1.1) + 0.08 * n3(v.x * 2.7 + 9, v.y * 2.7, v.z * 2.7) + 0.022 * n3(v.x * 6.5, v.y * 6.5 + 4, v.z * 6.5));
      for (const [nn, d] of cuts) { const e = v.dot(nn) - d; if (e > -kk) v.addScaledVector(nn, -(e > kk ? e : (e + kk) * (e + kk) / (4 * kk))); }
      if (v.y > flat) v.y = flat + (v.y - flat) * 0.35;
      if (v.y < -0.45) v.y = -0.45 + (v.y + 0.45) * 0.3;
      const x = v.x * sx * r, z = v.z * sz * r;
      P.setXYZ(i, c.x + x * cr - z * sr, c.y + v.y * sy * r * 1.15, c.z + x * sr + z * cr);
    }
    g.computeVertexNormals();
    let rad = 0; for (let i = 0; i < P.count; i++) rad = Math.max(rad, Math.hypot(P.getX(i) - c.x, P.getZ(i) - c.z));
    g.userData.rad = rad; // (0.0.87) the real reach on the ground
    stones.push({ x: c.x, z: c.z, r: rad + 0.1, geo: g.clone(), mesh: null });   // (11.12) for the height of the stone tops
    return g;
  }
  // (0.0.87) a stone that keeps clear of the others: built, measured, and if it would cut into a stone, a log or a tree
  // already there (its real reach + gap) moved away from it, up to 0.9 m (only onto ground about as high, not into the
  // camp); if there is no room, dropped. The random stream is used as before either way. Grass-free zone and collisions
  // by the real reach. Returns the reach (0: dropped)
  // (rockList keeps its old margins: the camp, ducks, gulls, snakes and later placements go by it as before; col is
  // called after the shape, as the old code called rockCol, so the random stream stays the same)
  function putRock(cc, r, flat, col, RR = R, gap = 0.15) {
    const g = rockGeo(cc, r, flat, RR), rad = g.userData.rad, st = stones[stones.length - 1], cf = col();
    const clash = (x, z) => rockReach.find(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + rad + gap) || trunks.find(([a, b, rr, k]) => (!k || k === 'log' || k === 'stump') && Math.hypot(a - x, b - z) < rr + rad);
    let x = cc.x, z = cc.z, hit = clash(x, z), ok = !hit;
    if (hit) {
      let dx = x - hit[0], dz = z - hit[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      for (let d = 0.1; d <= 0.9 + 1e-6 && !ok; d += 0.1) {
        const nx = cc.x + dx * d, nz = cc.z + dz * d;
        if (Math.abs(H(nx, nz) - H(cc.x, cc.z)) < 0.35 && !inCamp(nx, nz, rad + 0.3) && !clash(nx, nz)) { x = nx; z = nz; ok = true; }
      }
    }
    if (!ok) { stones.pop(); g.dispose(); return 0; }
    if (x !== cc.x || z !== cc.z) { const dy = H(x, z) - H(cc.x, cc.z); g.translate(x - cc.x, dy, z - cc.z); st.geo.translate(x - cc.x, dy, z - cc.z); st.x = x; st.z = z; }
    rockAcc.add(g, cf, () => 0); rockList.push([x, z, r * 1.2]); rockReach.push([x, z, rad]);
    return { x, z, rad };
  }
  // (0.0.86) the vertex colour: the stone's own tone with a slow variation, darker and damp near the ground (and at the
  // waterline); lichen and moss are the shader's now
  function rockCol(base) { return (v, n) => {
    tmp.copy(base).multiplyScalar(0.9 + 0.16 * N.n2(v.x * 0.8 + 3, v.z * 0.8 + v.y * 1.3));
    const hb = v.y - H(v.x, v.z), wet = sm(0.3, 0.0, hb) * (0.25 + 0.15 * sm(0.4, 0.0, H(v.x, v.z)));
    tmp.multiplyScalar(1 - wet - 0.06 * sm(0.0, -0.7, n.y));
    return tmp;
  }; }
  // boulders inside the island and scattered stones
  {
    sec(5);
    const cB = C('#8a857c'), cB2 = C('#726c63'), cM = C('#5a7438'), TYPES = [C('#b2afa8'), C('#94908a'), C('#b89f92'), C('#b0a38b')]; // (0.0.86) grey granite (light, dark), pink granite, sandstone
    // (0.0.87) a boulder and its smaller neighbours are of one rock (the neighbours a shade off), each apart from the others
    let groupBase = null;
    const boulder = (x, z, r, extra = false) => {
      const g0 = H(x, z), cc = new THREE.Vector3(x, g0 - r * 0.22, z), pick = TYPES[Math.floor(R() * TYPES.length)];
      const base = extra && groupBase ? groupBase.clone().multiplyScalar(0.92 + 0.16 * ((r * 97.31) % 1)) : (groupBase = pick);
      const p = putRock(cc, r, 0.55 + R() * 0.3, () => rockCol(base), R, 0.3 + 0.5 * ((r * 53.7) % 1));
      if (p) trunks.push([p.x, p.z, p.rad * 0.9, 'stone']);
    };
    const nBo = 4 + Math.floor(R() * 4);
    for (let i = 0, made = 0; i < 60 && made < nBo; i++) {
      const c = randIsland(0.75); if (!c) continue;
      if (trunks.some(([tx, tz]) => Math.hypot(tx - c[0], tz - c[1]) < 3.2)) continue;
      if (inCamp(c[0], c[1], 3.2)) continue;
      const r = 0.6 + R() * 0.9; boulder(c[0], c[1], r); made++;
      const extra = R() < 0.45 ? 1 + Math.floor(R() * 2) : 0;
      for (let k = 0; k < extra; k++) { const a = R() * 6.28, dd = r + 0.4 + R() * 0.6, x = c[0] + Math.cos(a) * dd, z = c[1] + Math.sin(a) * dd; if (onIsland(x, z) && !inCamp(x, z, 1.4)) boulder(x, z, 0.3 + R() * 0.4, true); }
    }
    for (let i = 0; i < 55; i++) {
      const c = randIsland(1.05, 30); if (!c) continue;
      const r = 0.06 + R() * 0.14, cc = new THREE.Vector3(c[0], H(c[0], c[1]) - r * 0.1, c[1]);
      if (inCamp(c[0], c[1], 1.0)) continue;
      putRock(cc, r, 0.5, () => rockCol(cB2));
    }
    // stones on the tail bar: a few washed cobbles along it, some in a small group at the waterline, one or two bigger
    const cStone = C('#8f887c'), cStone2 = C('#6d675f');
    for (let i = 0, made = 0; i < 400 && made < 16; i++) {
      const s0 = 0.12 + RB() * 0.95, side = RB() < 0.5 ? -1 : 1, nn = side * RB() * 1.25;
      const ax = TB.ox + TB.dx * s0 * TB.len, az = TB.oz + TB.dz * s0 * TB.len, off = nn * tbHalfW(s0) + TB.curl * s0 * s0;
      const x = ax - TB.dz * off, z = az + TB.dx * off, h = H(x, z);
      if (h < -0.35 || islandE(x, z) < 1.0) continue;
      if (rockList.some(([rx, rz, rr]) => Math.hypot(rx - x, rz - z) < rr + 0.25)) continue;
      const big = made < 2, r = big ? 0.3 + RB() * 0.2 : 0.07 + RB() * 0.16;
      const cc = new THREE.Vector3(x, h - r * (big ? 0.3 : 0.15), z);
      putRock(cc, r, 0.45 + RB() * 0.2, () => rockCol(RB() < 0.5 ? cStone : cStone2), RB);
      if (big) trunks.push([x, z, r * 0.9, 'stone']);
      made++;
    }
  }
  // driftwood on the sand bar and a fallen tree reaching into the river upstream
  sec(6);
  {
    const cDw = C('#a59b8a'), cDw2 = C('#5d5246');
    const [sx, sz] = sbC();
    for (let k = 0; k < 4; k++) {
      const x = sx + (R() - 0.5) * sbL * 1.1, z = sz + (R() - 0.5) * sbW * 0.8, h = H(x, z); if (h < -0.1) continue;
      const a = R() * 6.28, L = 1.6 + R() * 2.4, r = 0.08 + R() * 0.1;
      const p0 = new THREE.Vector3(x - Math.cos(a) * L / 2, h + r * 0.7, z - Math.sin(a) * L / 2), p1 = new THREE.Vector3(x + Math.cos(a) * L / 2, h + r * 0.6, z + Math.sin(a) * L / 2);
      woodLimb(p0, p1, r, r * 0.7, 6, 2, (v) => tmp.copy(cDw).multiplyScalar(0.8 + 0.25 * N.n2(v.x * 4, v.z * 4)));
      if (R() < 0.6) { const m = p0.clone().lerp(p1, 0.35 + R() * 0.3); woodLimb(m, m.clone().add(new THREE.Vector3((R() - 0.5) * 0.9, 0.2 + R() * 0.4, (R() - 0.5) * 0.9)), r * 0.45, r * 0.2, 4, 1, () => cDw); }
    }
    { // washed-up wood on the tail bar: a barkless trunk lying along the current, its thick end upstream, and branches
      const at = (s0, nn) => { const ax = TB.ox + TB.dx * s0 * TB.len, az = TB.oz + TB.dz * s0 * TB.len, off = nn * tbHalfW(s0) + TB.curl * s0 * s0; return [ax - TB.dz * off, az + TB.dx * off]; };
      const cDw3 = C('#a39785');
      { const s0 = 0.45 + RB() * 0.25, nn = (RB() < 0.5 ? -1 : 1) * (0.35 + RB() * 0.35), [x, z] = at(s0, nn);
        const a = Math.atan2(TB.dz, TB.dx) + (RB() - 0.5) * 0.7, L = 3.2 + RB() * 1.6, r = 0.15 + RB() * 0.06;
        const hA = Math.max(H(x - Math.cos(a) * L / 2, z - Math.sin(a) * L / 2), -0.2), hB = Math.max(H(x + Math.cos(a) * L / 2, z + Math.sin(a) * L / 2), -0.2);
        const p0 = new THREE.Vector3(x - Math.cos(a) * L / 2, hA + r * 0.75, z - Math.sin(a) * L / 2), p1 = new THREE.Vector3(x + Math.cos(a) * L / 2, hB + r * 0.5, z + Math.sin(a) * L / 2);
        // two slightly bent pieces, weathered grey-brown with lengthwise cracks and darker wet underside
        const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), pm = p0.clone().lerp(p1, 0.45).addScaledVector(side, (RB() - 0.5) * 0.5); pm.y += 0.04;
        const wood = (v, nrm) => tmp.copy(cDw3).multiplyScalar(0.62 + 0.22 * N.n2(v.x * 3.1, v.z * 3.1) + 0.14 * Math.abs(N.n2((v.x * Math.cos(a) + v.z * Math.sin(a)) * 1.2, (v.y + v.x * Math.sin(a) - v.z * Math.cos(a)) * 26))).lerp(cDw2, nrm && nrm.y < -0.2 ? 0.5 : 0);
        // (11.12) it lies on the sand all along: each of the 5 points of the bent trunk sits a third of its thickness in
        // the sand, then 12 checks along it lift the points where a hump of the bar would poke through (no gaps, no sinking)
        const cp = [p0, p0.clone().lerp(pm, 0.5), pm, pm.clone().lerp(p1, 0.5), p1], cr = [r, r * 0.9, r * 0.8, r * 0.66, r * 0.5];
        cp.forEach((q, i) => { q.y = Math.max(H(q.x, q.z), -0.2) + cr[i] * 0.67; });
        for (let it = 0; it < 3; it++) for (let k = 0; k <= 12; k++) {
          const u = k / 12 * 4, i = Math.min(3, Math.floor(u)), f = u - i, qx = lerp(cp[i].x, cp[i + 1].x, f), qz = lerp(cp[i].z, cp[i + 1].z, f);
          const bottom = lerp(cp[i].y - cr[i], cp[i + 1].y - cr[i + 1], f), g = Math.max(H(qx, qz), -0.2) - lerp(cr[i], cr[i + 1], f) * 0.33;
          if (g > bottom) { cp[i].y += (g - bottom) * (1 - f); cp[i + 1].y += (g - bottom) * f; }
        }
        p0.copy(cp[0]); pm.copy(cp[2]); p1.copy(cp[4]);
        // one continuous bent trunk: no seam at the bend
        // (0.0.97) the dead tree's bark, darker on the wet underside
        const woodB = (v, nrm) => barkLight(v).multiplyScalar(0.7 + 0.3 * sm(-0.7, 0.4, nrm.y));
        bentWood(cp, cr, 10, woodB, 0.18, 'dead');
        // (0.0.72) the old straight cones replaced by broken branch stubs (brokenStub, below): each grows out of the
        // trunk with a swollen collar, bends a little, and ends in a broken, splintered, paler end; the side ones lean
        // towards the thin end as branches grow; one longer forked branch lies with its end on the sand. Their own
        // random stream; the bar's stream is drawn as before so nothing else on the bar moves
        for (let i = 0; i < 33; i++) RB();
        const RS = stream(5151), ax = p1.clone().sub(p0).normalize(), up = new THREE.Vector3(0, 1, 0), sideV = new THREE.Vector3().crossVectors(ax, up).normalize();
        const onTrunk = (t) => { const u = t * 4, i = Math.min(3, Math.floor(u)), f = u - i; return [cp[i].clone().lerp(cp[i + 1], f), cr[i] + (cr[i + 1] - cr[i]) * f]; };
        // the root collar and root stubs at the thick end, most of them bent back and down into the sand
        trunkAcc.add(blobGeo(N, p0.clone().addScaledVector(ax, 0.06), r * 1.3, 0.85, 1, 0.3), wood, () => 0);
        for (let k = 0; k < 5; k++) {
          const b = (k - 2) * 0.8 + (RS() - 0.5) * 0.4, dirO = sideV.clone().multiplyScalar(Math.sin(b)).addScaledVector(up, Math.cos(b) * (k % 2 ? 0.3 : 0.8)).normalize();
          const d = ax.clone().multiplyScalar(-0.55).addScaledVector(dirO, 0.85).normalize(); d.y -= k % 2 ? 0.45 : 0.1; d.normalize();
          brokenStub(p0.clone().addScaledVector(dirO, r * 0.5), d, r * (0.3 + RS() * 0.15), 0.16 + RS() * 0.22, woodB, RS, hA, 'dead');
        }
        // side branches broken off along the trunk, leaning 40-60 deg towards the thin end, out to the side and up
        for (let k = 0; k < 4; k++) {
          const [m, rt] = onTrunk(0.22 + k * 0.17 + RS() * 0.08), sd = k % 2 ? 1 : -1, ph = (0.25 + RS() * 0.6) * Math.PI / 2, th = (40 + RS() * 20) / 57.3;
          const out = sideV.clone().multiplyScalar(sd * Math.cos(ph)).addScaledVector(up, Math.sin(ph)).normalize();
          const d = ax.clone().multiplyScalar(Math.cos(th)).addScaledVector(out, Math.sin(th)).normalize();
          brokenStub(m.clone().addScaledVector(out, rt * 0.55), d, rt * (0.28 + RS() * 0.14), 0.1 + RS() * 0.25, woodB, RS, -9, 'dead');
        }
        { // one longer branch, forked, its end down on the sand
          const [m, rt] = onTrunk(0.55), sd = RS() < 0.5 ? -1 : 1, out = sideV.clone().multiplyScalar(sd).addScaledVector(up, 0.25).normalize();
          const d = ax.clone().multiplyScalar(0.6).addScaledVector(out, 0.8).normalize(), L1 = 0.9 + RS() * 0.35, rb = rt * 0.36;
          const q0 = m.clone().addScaledVector(out, rt * 0.5), q1 = q0.clone().addScaledVector(d, L1 * 0.5), q2 = q0.clone().addScaledVector(d, L1);
          q1.y += 0.04; q2.y = Math.max(H(q2.x, q2.z), -0.2) + rb * 0.45; q1.y = Math.max(q1.y, Math.max(H(q1.x, q1.z), -0.2) + rb * 0.6);
          bentWood([q0.clone().addScaledVector(out, -rt * 0.4), q0, q1, q2], [rb * 1.7, rb * 1.25, rb * 0.85, rb * 0.55], 7, woodB, 0.25, 'dead');
          const fd = d.clone().applyAxisAngle(up, -sd * 0.7); fd.y += 0.15; fd.normalize();
          brokenStub(q1, fd, rb * 0.6, 0.22 + RS() * 0.15, woodB, RS, -9, 'dead');
        }
        trunks.push([x, z, 0.35]); rockList.push([x, z, L / 2]);
      }
      for (let k = 0; k < 3; k++) { // branches, one of them half in the water at the edge
        const s0 = 0.2 + RB() * 0.7, nn = (RB() < 0.5 ? -1 : 1) * (k === 0 ? 0.95 : RB() * 0.8), [x, z] = at(s0, nn);
        const a = RB() * 6.28, L = 1.1 + RB() * 1.4, r = 0.04 + RB() * 0.04;
        const p0 = new THREE.Vector3(x - Math.cos(a) * L / 2, 0, z - Math.sin(a) * L / 2), p1 = new THREE.Vector3(x + Math.cos(a) * L / 2, 0, z + Math.sin(a) * L / 2);
        p0.y = Math.max(H(p0.x, p0.z), -0.12) + r * 0.8; p1.y = Math.max(H(p1.x, p1.z), -0.12) + r * 0.6;
        woodLimb(p0, p1, r, r * 0.5, 5, 2, (v) => tmp.copy(k ? cDw : cDw2).multiplyScalar(0.8 + 0.25 * N.n2(v.x * 6, v.z * 6)));
        const m = p0.clone().lerp(p1, 0.5); woodLimb(m, m.clone().add(new THREE.Vector3((RB() - 0.5) * 0.6, 0.1 + RB() * 0.15, (RB() - 0.5) * 0.6)), r * 0.5, r * 0.2, 4, 1, () => cDw);
      }
    }
    { // the bank grass snake's home: an old log, a stump with its roots and a little heap of stones by the water
      const side = RB() < 0.5 ? -1 : 1, bx = -10 - RB() * 18; snakeBank = { x: bx, side };
      const bp = (x, dd) => { const z = mz(x) + side * (hwAt(x) + dd); return [x, z, H(x, z)]; };
      { const [x0, z0, h0] = bp(bx - 1.4, 2.6), [x1, z1, h1] = bp(bx + 1.3, 2.9), r = 0.17;
        const p0 = new THREE.Vector3(x0, h0 + r * 0.7, z0), p1 = new THREE.Vector3(x1, h1 + r * 0.55, z1);
        woodLimb(p0, p1, r, r * 0.8, 8, 3, barkLight, 0.18, 'spruce'); // (0.0.97) the spruce's bark
        const m = p0.clone().lerp(p1, 0.6); woodLimb(m, m.clone().add(new THREE.Vector3(0.25, 0.28, side * 0.3)), r * 0.35, r * 0.15, 5, 1, barkLight, 0.18, 'spruce');
        trunks.push([(x0 + x1) / 2, (z0 + z1) / 2, 0.35, 'log']); }
      // the stump stands in the grass above the beach (not on the sand); where it would have been, a few stones
      // (11.12) by the real ground colour: grass under it and a metre all round it
      const grassy = (x, z) => grassK(x, z) > 0.9 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => grassK(x + Math.cos(k * 0.785), z + Math.sin(k * 0.785)) > 0.85);
      const sj = RB() * 0.4; let sdd = -1, sxo = 4.5;
      for (const xo of [4.5, 6, 3, 7.5, 1.5, 9]) { for (let dd = 2; dd < 16; dd += 0.25) { const [xx, zz] = bp(bx + xo, dd); if (grassy(xx, zz)) { sdd = dd + 0.3 + sj; break; } } if (sdd > 0) { sxo = xo; break; } }
      if (sdd < 0) sdd = 6;
      const [stX, stZ] = bp(bx + sxo, sdd), stR = 0.24 + 0.65 + 0.15; // the stump, its roots and a gap
      { const [ox, oz] = bp(bx + sxo - 0.3, Math.max(1.2, sdd - 1.9)), ns = 3 + Math.floor(RB() * 3); // the heap: a little below the stump, toward the water
        for (let k = 0; k < ns; k++) { const rr = k === 0 ? 0.24 + RB() * 0.1 : 0.1 + RB() * 0.13, xx = ox + (RB() - 0.5) * 1.1, zz = oz + (RB() - 0.5) * 0.8, hh = H(xx, zz);
          if (rockList.some(([a, b2, r2]) => Math.hypot(a - xx, b2 - zz) < (r2 + rr) * 0.9) || Math.hypot(xx - stX, zz - stZ) < stR + rr) continue;
          putRock(new THREE.Vector3(xx, hh + rr * (k === 0 ? 0.35 : 0.3 + RB() * 0.25), zz), rr, 0.55 + RB() * 0.15, () => rockCol(RB() < 0.5 ? C('#8f887c') : C('#77716a')), RB, 0.01); }
        trunks.push([ox, oz, 0.4, 'stones']); }
      { const [x, z, h] = bp(bx + sxo, sdd), r = 0.24, top = new THREE.Vector3(x, h + 0.42, z);
        woodLimb(new THREE.Vector3(x, h - 0.1, z), top, r * 1.15, r, 9, 2, barkLight, 0.1, 'spruce'); // (0.0.97) the spruce's bark
        for (let k = 0; k < 5; k++) { const a = k * 1.256 + RB() * 0.5, ln = 0.35 + RB() * 0.3, s0 = new THREE.Vector3(x + Math.cos(a) * r * 0.8, h + 0.08, z + Math.sin(a) * r * 0.8);
          woodLimb(s0, new THREE.Vector3(x + Math.cos(a) * (r + ln), H(x + Math.cos(a) * (r + ln), z + Math.sin(a) * (r + ln)) - 0.03, z + Math.sin(a) * (r + ln)), r * 0.35, r * 0.1, 5, 1, barkLight, 0.18, 'spruce'); }
        trunks.push([x, z, r + 0.1, 'stump']); }
      { const [x, z] = bp(bx - 5, 0.9);
        for (let k = 0; k < 5; k++) { const rr = 0.14 + RB() * 0.2, xx = x + (RB() - 0.5) * 0.9, zz = z + (RB() - 0.5) * 0.7, hh = H(xx, zz);
          putRock(new THREE.Vector3(xx, hh + rr * (k < 3 ? 0.2 : 0.55), zz), rr, 0.55, () => rockCol(RB() < 0.5 ? C('#8f887c') : C('#6d675f')), RB, 0.01); }
        trunks.push([x, z, 0.45, 'stones']); }
    }
    const fx = -60 - R() * 40, fside = -SG, zc = mz(fx), hw = hwAt(fx);
    const base = new THREE.Vector3(fx - 2, 0, zc + fside * (hw + 5)); base.y = H(base.x, base.z) + 0.2;
    const tip = new THREE.Vector3(fx + 5, -0.45, zc + fside * (hw - 7));
    woodLimb(base, tip, 0.32, 0.13, 7, 4, (v) => tmp.copy(cDw2).multiplyScalar(0.8 + 0.3 * N.n2(v.x * 3, v.y * 3)));
    for (let k = 0; k < 5; k++) {
      const m = base.clone().lerp(tip, 0.3 + k * 0.13), dir = new THREE.Vector3((R() - 0.5) * 1.4, 0.4 + R() * 0.8, (R() - 0.5) * 1.4).normalize();
      woodLimb(m, m.clone().addScaledVector(dir, 0.8 + R() * 1.4), 0.08, 0.025, 4, 1, () => cDw2);
    }
    trunks.push([base.x, base.z, 0.8]);
    // root plate at the base
    trunkAcc.add(blobGeo(N, base.clone().add(new THREE.Vector3(-0.5, 0.3, fside * 0.6)), 0.9, 0.8, 1, 0.45), () => tmp.copy(cDw2).multiplyScalar(0.75), () => 0);
  }
  // fallen stones at the foot of the cliff
  sec(7);
  {
    const cR = C('#7a7266');
    for (let k = 0; k < 16; k++) {
      const x = cxa + 12 + R() * (cliffL - 24); if (cliffFall(x) < 0.6) continue;
      const r = 0.2 + R() * 0.6, dd = hwAt(x) + cliffOff(x) - 2.2 + R() * 1.4, z = mz(x) + cliffSide * dd, cc = new THREE.Vector3(x, H(x, z) + r * 0.15, z);
      cc.y -= r * 0.15; putRock(cc, r, 0.6, () => rockCol(cR));
    }
  }
  const leafMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'leaf', 0.32, { LEAF: '' });
  const barkMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'bark', 0.32);
  const addAcc = (acc, mat, cast = true) => { if (!acc.p.length) return; const m = new THREE.Mesh(acc.build(), mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); };
  { // (0.0.97) the bark meshes, after everything that adds to them (the bar's driftwood, the bank's log and stump)
    for (const bt of BK) {
      if (!barkAcc[bt].p.length) continue;
      const m = new THREE.Mesh(barkAcc[bt].build(), barkTexMat(bt));
      m.castShadow = true; m.receiveShadow = true; group.add(m);
    }
    for (const bt of BK) { // the poplars: no shadows
      if (!sinkNS.bark[bt].p.length) continue;
      const m = new THREE.Mesh(sinkNS.bark[bt].build(), barkTexMat(bt));
      m.castShadow = false; m.receiveShadow = true; group.add(m);
    }
  }
  addAcc(trunkAcc, barkMat); addAcc(sinkNS.trunk, barkMat, false); addAcc(leafAcc, leafMat); addAcc(bushAcc, leafMat); addAcc(rockAcc, patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'rock', 0, Q.terr < 180 ? { ROCK: '', ROCKLO: '' } : { ROCK: '' })); // (0.0.86) own material (was the bark's)
  const folMat = FM.mk('foliage', 0.32), bushMat = FM.mk('bushfol', 0.32);
  for (const [acc, mat] of [[cardAcc, folMat], [bushCards, bushMat]]) {
    if (!acc.p.length) continue;
    const m = new THREE.Mesh(acc.build(), mat); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = FM.depth; group.add(m);
  }

  // ---------- instanced helpers ----------
  const dummy = new THREE.Object3D();
  let instK = 0;
  function instanced(geo, mat, count, place) {
    // its own stream per instanced set: the first N instances are the same on every quality, a lower quality just
    // stops earlier; and the count does not shift the stream of the code that follows
    const keepI = Rsrc; Rsrc = stream(500 + instK++);
    try { return instancedBody(geo, mat, count, place); } finally { Rsrc = keepI; }
  }
  function instancedBody(geo, mat, count, place) {
    const m = new THREE.InstancedMesh(geo, mat, count); let n = 0;
    for (let i = 0; i < count; i++) { const col = place(dummy); if (!col) continue; dummy.updateMatrix(); m.setMatrixAt(n, dummy.matrix); m.setColorAt(n, col); n++; }
    m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; group.add(m); return m;
  }
  function bladeGeo(w, segs, tipCol, rootCol, curve) {
    const pos = [], col = [], sw = [], nor = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, ww = w * (1 - t) * 0.5 + (i === segs ? 0 : 0), bend = curve * t * t;
      const c = rootCol.clone().lerp(tipCol, t);
      if (i < segs) { pos.push(-ww, t, bend, ww, t, bend); col.push(c.r, c.g, c.b, c.r, c.g, c.b); sw.push(t * t, t * t); nor.push(0, 1, 0, 0, 1, 0); }
      else { pos.push(0, t, bend); col.push(c.r, c.g, c.b); sw.push(1); nor.push(0, 1, 0); }
    }
    for (let i = 0; i < segs - 1; i++) { const a0 = i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
    const l = (segs - 1) * 2; idx.push(l, l + 1, l + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx); return g;
  }
  const white = new THREE.Color(1, 1, 1);

  // grass
  {
    const g = bladeGeo(0.04, 4, C('#c3c865'), C('#3d6a26'), 0.1);
    const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'grass', 0.55, { GUST: '', NOFLIP: '', HIDECAMP: '' });
    { g.computeBoundingBox(); const b = g.boundingBox; mat.defines.PITK = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z).toFixed(3); } // (0.0.88) hiding round the pit by the blade's edge
    const tint = new THREE.Color();
    meshes.grass = instanced(g, mat, Q.grass, (d) => {
      for (let t = 0; t < 12; t++) {
        const c = randIsland(0.97, 1); if (!c) continue;
        const [x, z] = c, h = H(x, z); if (h < 0.3 + N.n2(x * 0.4, z * 0.4) * 0.1) continue;
        // the grass grows up to the stone itself (the list radius has a 20% margin), shorter right at its foot
        let rk = 9; for (const [rx, rz, r] of rockList) { const q = Math.hypot(rx - x, rz - z) / r; if (q < rk) rk = q; }
        const nearSt = rk < 2.2 && rockReach.some(([a, b, rr]) => Math.hypot(a - x, b - z) < rr + 0.05);
        if (trunks.some(([tx, tz, r]) => Math.hypot(tx - x, tz - z) < r * 0.8) || (rk < 0.72 && !nearSt) || ((rk < 1.3 || nearSt) && stoneTop(x, z) > H(x, z) - 0.02)) continue;   // (11.12) never inside a stone; (0.0.87) checked over the stone's real reach
        const patchy = N.n2(x * 0.25, z * 0.25);
        d.position.set(x, h - 0.03, z); d.rotation.set(0, R() * 6.28, 0);
        const hs = (0.22 + R() * 0.3) * (0.8 + 0.5 * sm(-0.3, 0.6, patchy)) * sm(0.2, 0.55, h) * (0.5 + 0.5 * sm(0.72, 1.25, rk));
        d.scale.set(0.8 + R() * 0.6, hs, 1);
        return tint.setHSL(0.22 + (R() - 0.5) * 0.05 + patchy * 0.02, 0.5, 0.42 + R() * 0.16).multiplyScalar(2.2);
      }
      return null;
    });
    meshes.grass.receiveShadow = !!Q.shadows;
    // a few tussocks where the tail bar joins the island (the rest of the bar is bare sand)
    { let cl = null, left = 0;
      const ok = (x, z) => { const [s0] = tbFrame(x, z); return H(x, z) > 0.14 && tbQ(x, z) < 0.9 && s0 > 0.12 && s0 < 0.42 && islandE(x, z) > 0.98; };
      meshes.tbGrass = instanced(g, mat, Math.round(Q.grass * 0.012), (d) => {
        for (let t = 0; t < 30; t++) {
          if (!cl || left <= 0) { const s0 = 0.14 + RB() * 0.26, nn = (RB() * 2 - 1) * 0.8, ax = TB.ox + TB.dx * s0 * TB.len, az = TB.oz + TB.dz * s0 * TB.len, off = nn * tbHalfW(s0) + TB.curl * s0 * s0, x = ax - TB.dz * off, z = az + TB.dx * off; if (!ok(x, z)) continue; cl = [x, z]; left = 6 + Math.floor(RB() * 10); }
          const a = RB() * 6.28, rr = Math.sqrt(RB()) * 0.2, x = cl[0] + Math.cos(a) * rr, z = cl[1] + Math.sin(a) * rr; left--;
          if (!ok(x, z)) continue;
          d.position.set(x, H(x, z) - 0.03, z); d.rotation.set((RB() - 0.5) * 0.3, RB() * 6.28, (RB() - 0.5) * 0.3);
          d.scale.set(0.8 + RB() * 0.6, (0.25 + RB() * 0.35) * (1 - rr * 1.8), 1);
          return tint.setHSL(0.18 + RB() * 0.05, 0.45, 0.42 + RB() * 0.14).multiplyScalar(2.2);
        }
        return null;
      });
    }
    // sparse tussocks on the sand bar, in irregular patches shaped by noise
    { const [cx, cz] = sbC(); let cl = null, left = 0;
      const ok = (x, z) => { const h = H(x, z), e = sbE(x, z); return h > 0.1 && e < 1.4 && N.n2(x * 0.16 + 5.3, z * 0.16) * 0.8 + 0.45 * N.n2(x * 0.55, z * 0.55 + 2) - 0.6 * e > -0.3; };
      meshes.sbGrass = instanced(g, mat, Math.round(Q.grass * 0.07), (d) => {
        for (let t = 0; t < 30; t++) {
          if (!cl || left <= 0) { const x = cx + (R() - 0.5) * sbL * 2.2, z = cz + (R() - 0.5) * sbW * 2.2; if (!ok(x, z)) continue; cl = [x, z]; left = 8 + Math.floor(R() * 14); }
          const a = R() * 6.28, rr = Math.sqrt(R()) * 0.22, x = cl[0] + Math.cos(a) * rr, z = cl[1] + Math.sin(a) * rr; left--;
          if (!ok(x, z)) continue;
          d.position.set(x, H(x, z) - 0.03, z); d.rotation.set((R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.3);
          d.scale.set(0.8 + R() * 0.6, (0.28 + R() * 0.4) * (1 - rr * 1.8), 1);
          return tint.setHSL(0.17 + R() * 0.05, 0.42, 0.42 + R() * 0.14).multiplyScalar(2.2);
        }
        return null;
      });
    }
  }
  // flowers (0.0.104): six species drawn by code after the user's photos (flowers.js) - cosmos, buttercup, meadow
  // cranesbill, oxeye daisy, cornflower, poppy - each a whole plant (head, stem, leaves) in one atlas; clumps of one
  // species each. flowerPts: heads for the butterflies to land on (not the small buttercups)
  // (0.0.105) the new flowers go with the vegetation mode "Realism", the old stars with "Generation" (and on Low, where
  // Realism is off: there the new ones are not built). Both are placed on the same clumps; setFlowerMode shows one and
  // fills flowerPts (the same array the fauna holds) with its heads
  const flowerPts = [], flowerPtsR = [], flowerPtsG = [];
  {
    const lowQ = Q.terr < 180, det = Q.terr >= 220 ? 2 : 1;
    let atlas = null;
    if (!lowQ) { atlas = new THREE.CanvasTexture(makeFlowerAtlas(1024)); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; }
    const fMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas, alphaTest: 0.45, side: THREE.DoubleSide }), 'flower', 0.55, { HIDECAMP: '' });
    const SHARE = { daisy: 0.22, buttercup: 0.22, geranium: 0.17, cornflower: 0.17, cosmos: 0.11, poppy: 0.11 };
    const SPREAD = { daisy: 1, buttercup: 1.2, geranium: 1, cornflower: 1, cosmos: 0.7, poppy: 0.7 };
    const clusters = [];
    for (let i = 0; i < 22; i++) {
      const c = randIsland(0.85); if (!c) continue;
      let u = R(), kind = 'daisy'; for (const k of FLOWER_KINDS) { if (u < SHARE[k]) { kind = k; break; } u -= SHARE[k]; }
      clusters.push([c[0], c[1], kind, (0.8 + R() * 1.8) * SPREAD[kind]]);
    }
    const white = new THREE.Color(1, 1, 1), white2 = new THREE.Color();
    meshes.flowers = FLOWER_KINDS.map((kind) => {
      const own = clusters.filter((c) => c[2] === kind); if (!own.length) return null;
      const { geo, head } = lowQ ? { geo: new THREE.BufferGeometry(), head: new THREE.Vector3() } : flowerGeometry(kind, det);
      return instanced(geo, fMat, lowQ ? 0 : Math.round(Q.flowers * SHARE[kind]), (d) => {
        for (let t = 0; t < 8; t++) {
          const cl = own[Math.floor(R() * own.length)], rr = cl[3] * Math.sqrt(-2 * Math.log(R() + 1e-6)) * 0.6, an = R() * 6.28;
          const x = cl[0] + Math.cos(an) * rr, z = cl[1] + Math.sin(an) * rr;
          if (!onIsland(x, z) || H(x, z) < 0.35) continue;
          // (11.12) never through a stone, a trunk, a stump or a bush: right up to them, not inside
          if (stoneTop(x, z) > H(x, z) - 0.02 || trunks.some(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 < tr * tr) || bushList.some(([bx, bz, br]) => (bx - x) ** 2 + (bz - z) ** 2 < (br * 0.8) ** 2)) continue;
          const sc = 0.8 + R() * 0.4, yaw = R() * 6.28; d.position.set(x, H(x, z) - 0.01, z); d.rotation.set(0, yaw, 0); d.scale.set(sc, sc, sc);
          if (kind !== 'buttercup' && flowerPtsR.filter((q) => q.kind === kind).length < 18 && R() < 0.3) {
            const hx = head.x * sc, hz = head.z * sc, c = Math.cos(yaw), sn = Math.sin(yaw);
            const fp = new THREE.Vector3(x + c * hx + sn * hz, H(x, z) - 0.01 + head.y * sc + FLOWER_SIZE[kind] * 0.15, z - sn * hx + c * hz); fp.kind = kind; flowerPtsR.push(fp);
          }
          return white2.copy(white).multiplyScalar(0.9 + R() * 0.15);
        }
        return null;
      });
    }).filter(Boolean);
    // the old stars (as up to 0.0.103): six petals on a stem, one colour per clump (from the clump's place)
    {
      const pos = [], col = [], sw = [], nor = [];
      const stem = C('#3f6b2a'), petals = 6;
      pos.push(-0.006, 0, 0, 0.006, 0, 0, 0, 1, 0); col.push(stem.r, stem.g, stem.b, stem.r, stem.g, stem.b, stem.r, stem.g, stem.b); sw.push(0, 0, 1); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      for (let k = 0; k < petals; k++) {
        const a0 = k / petals * 6.283, a1 = (k + 0.5) / petals * 6.283, a2 = (k + 1) / petals * 6.283, r = 0.065;
        pos.push(0, 0.99, 0, Math.cos(a0) * r * 0.5, 1, Math.sin(a0) * r * 0.5, Math.cos(a1) * r, 1.03, Math.sin(a1) * r);
        pos.push(0, 0.99, 0, Math.cos(a1) * r, 1.03, Math.sin(a1) * r, Math.cos(a2) * r * 0.5, 1, Math.sin(a2) * r * 0.5);
        for (let q = 0; q < 6; q++) { col.push(1, 1, 1); sw.push(1); nor.push(0, 1, 0); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const pal = ['#ffffff', '#ffd21f', '#ffe36b', '#a77bff', '#ff7fb0', '#6f8dff'].map((h) => C(h).multiplyScalar(1.25));
      const palOf = (c) => pal[Math.floor(Math.abs(Math.sin(c[0] * 12.9898 + c[1] * 78.233) * 43758.5453) % 1 * pal.length)];
      meshes.flowersG = instanced(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'flower', 0.55, { NOFLIP: '', HIDECAMP: '' }), Q.flowers, (d) => {
        if (!clusters.length) return null;
        for (let t = 0; t < 8; t++) {
          const cl = clusters[Math.floor(R() * clusters.length)], rr = cl[3] * Math.sqrt(-2 * Math.log(R() + 1e-6)) * 0.6, an = R() * 6.28;
          const x = cl[0] + Math.cos(an) * rr, z = cl[1] + Math.sin(an) * rr;
          if (!onIsland(x, z) || H(x, z) < 0.35) continue;
          if (stoneTop(x, z) > H(x, z) - 0.02 || trunks.some(([tx, tz, tr]) => (tx - x) ** 2 + (tz - z) ** 2 < tr * tr) || bushList.some(([bx, bz, br]) => (bx - x) ** 2 + (bz - z) ** 2 < (br * 0.8) ** 2)) continue;
          const h = 0.22 + R() * 0.28; d.position.set(x, H(x, z) - 0.02, z); d.rotation.set(0, R() * 6.28, 0); d.scale.set(1, h, 1);
          if (flowerPtsG.length < 90 && R() < 0.3) flowerPtsG.push(new THREE.Vector3(x, H(x, z) + h + 0.03, z));
          return palOf(cl);
        }
        return null;
      });
    }
    var setFlowerMode = (real) => {
      const r = !!real && !lowQ;
      meshes.flowers.forEach((m) => { m.visible = r; }); meshes.flowersG.visible = !r;
      flowerPts.length = 0; flowerPts.push(...(r ? flowerPtsR : flowerPtsG));
    };
    setFlowerMode(false);
  }
  // reeds along all shores (island + near banks)
  sec(8);
  const spawn0 = [irx * 0.8 * ca, zc0 + irx * 0.8 * sa];
  const reedPts = [], reedClusters = [], reedBeds = [], forestNear = [];  // forestNear: [x, z, conifer] bank trees within ~30 m of the water  // reedBeds: [x, z, r] places among the stems (for the ducks in the rain)
  {
    // clump centres: island shoreline and both river banks
    for (let t = 0; t < 4000 && reedClusters.length < 26; t++) {
      const u = (R() * 2 - 1) * irx * 1.4, v = (R() * 2 - 1) * irz * 1.4, x = u * ca - v * sa, z = zc0 + u * sa + v * ca, h = H(x, z);
      if (h < 0.15 && h > -0.3 && !onBar(x, z, 3.2)) reedClusters.push([x, z, 1.2 + R() * 2.2]);
    }
    for (let t = 0; t < 6000 && reedClusters.length < 70; t++) {
      const x = (R() * 2 - 1) * 260, z = mz(x) + (R() < 0.5 ? -1 : 1) * (hwAt(x) + (R() * 2 - 1) * 9), h = H(x, z);
      if (h < 0.2 && h > -0.35) reedClusters.push([x, z, 1.5 + R() * 3.5]);
    }
    // dense walls: strips 10-25 m along the waterline
    const walls = [];
    for (let t = 0; t < 4000 && walls.length < 12; t++) {
      const x = (R() * 2 - 1) * 240, side = R() < 0.5 ? -1 : 1, z = mz(x) + side * (hwAt(x) - 1), h = H(x, z);
      if (h < 0.1 && h > -0.4 && Math.abs(x) > 6) walls.push([x, side, 10 + R() * 15]);
    }
    const reedMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'reed', 0.8, { GUST: '', NOFLIP: '', HIDECAMP: '' });
    const placeWall = (d) => {
      for (let t = 0; t < 30; t++) {
        const w0 = walls[Math.floor(R() * walls.length)], x = w0[0] + (R() - 0.5) * w0[2], z = mz(x) + w0[1] * (hwAt(x) - 3.5 + R() * 4.5), h = H(x, z);
        if (h > 0.3 || h < -0.6) continue;
        d.position.set(x, h - 0.05, z); d.rotation.set((R() - 0.5) * 0.12, R() * 6.28, (R() - 0.5) * 0.12); d.scale.set(1 + R() * 0.6, 1.5 + R() * 1.3, 1);
        return white;
      }
      return null;
    };
    const g = bladeGeo(0.08, 5, C('#a2a85a'), C('#3e5a2a'), 0.25);
    {
      // march outward along rays from the island centre: find the band from waterline (h 0.15) to ~0.55 m deep
      const ray = (ang) => {
        const dx = Math.cos(ang), dz = Math.sin(ang); let inner = null, outer = null;
        for (let d = 3; d < 60; d += 0.25) { const x = dx * d, z = zc0 + dz * d, h = H(x, z); if (!inner && h < 0.15) inner = d; if (inner && h < -0.55) { outer = d; break; } }
        return inner && outer ? [inner, outer] : null;
      };
      const NA = 120, bands = []; for (let i = 0; i < NA; i++) bands.push(ray(i / NA * Math.PI * 2));
      const spA = Math.atan2(spawn0[1] - zc0, spawn0[0]);
      const cand = [];
      for (let i = 0; i < NA; i++) {
        let sc = 0, ok = true; for (let k = -3; k <= 3; k++) { const bd = bands[(i + k + NA) % NA]; if (!bd) { ok = false; break; } sc += bd[1] - bd[0]; }
        if (!ok) continue;
        const a = i / NA * Math.PI * 2, near = Math.abs(Math.atan2(Math.sin(a - spA), Math.cos(a - spA)));
        cand.push([i, sc + (near < 0.9 ? 25 : 0)]);
      }
      cand.sort((p, q) => q[1] - p[1]);
      const arcs = [];
      for (const [i] of cand) { if (arcs.every((j) => Math.min(Math.abs(i - j), NA - Math.abs(i - j)) > 14)) arcs.push(i); if (arcs.length >= 3) break; }
      // the island's reed arcs as beds: points across the band, every few degrees along it
      for (const i of arcs) for (let k = -3; k <= 3; k++) { const bd = bands[((i + k) % NA + NA) % NA]; if (!bd) continue; const ang = (i + k) / NA * Math.PI * 2, dd = (bd[0] + bd[1]) / 2; reedBeds.push([Math.cos(ang) * dd, zc0 + Math.sin(ang) * dd, Math.max(1, (bd[1] - bd[0]) / 2)]); }
      if (arcs.length) meshes.reedIsle = instanced(g, reedMat, Q.reedIsle * arcs.length, (d) => {
        for (let t = 0; t < 40; t++) {
          const i = arcs[Math.floor(R() * arcs.length)], off = (R() + R() + R() - 1.5) * 4.2, fi = i + off, ang = fi / NA * Math.PI * 2, bd = bands[((Math.round(fi) % NA) + NA) % NA];
          if (!bd) continue;
          const dd = bd[0] + Math.pow(R(), 0.8) * (bd[1] - bd[0]), x = Math.cos(ang) * dd, z = zc0 + Math.sin(ang) * dd, h = H(x, z);
          if (h > 0.2 || h < -0.6 || onBar(x, z, 2.7)) continue;
          d.position.set(x, h - 0.05, z); d.rotation.set((R() - 0.5) * 0.14, R() * 6.28, (R() - 0.5) * 0.14); const tap = Math.max(0.35, 1 - Math.pow(Math.abs(off) / 6.3, 2) * 0.75), edge = Math.min(1, (dd - bd[0]) / 1.2 + 0.45);
          if (R() > Math.max(0.25, tap)) continue;
          d.scale.set(1 + R() * 0.6, (1.6 + R() * 1.4) * tap * edge * (0.7 + R() * 0.45), 1);
          return white;
        }
        return null;
      });
    }
    if (walls.length) meshes.reedWalls = instanced(g, reedMat, Q.reedWall, placeWall);
    for (const w0 of walls) for (let u = -w0[2] / 2; u <= w0[2] / 2; u += 3) { const x = w0[0] + u; reedBeds.push([x, mz(x) + w0[1] * (hwAt(x) - 1.5), 2]); }
    for (const c of reedClusters) reedBeds.push([c[0], c[1], c[2] * 0.6]);
    // brown panicles on part of the stems
    {
      const pg = bladeGeo(0.08, 5, C('#a2a85a'), C('#3e5a2a'), 0.25), P = pg.attributes.position, cols = pg.attributes.color;
      const pos = Array.from(P.array), col = Array.from(cols.array), sw = Array.from(pg.attributes.sway.array), nor = Array.from(pg.attributes.normal.array), idx = Array.from(pg.index.array);
      const b0 = pos.length / 3, pc = C('#5a4028');
      for (const [x, y, s2] of [[-0.035, 1.0, 1], [0.035, 1.0, 1], [-0.02, 1.16, 1], [0.02, 1.16, 1]]) { pos.push(x, y, 0.25); col.push(pc.r, pc.g, pc.b); sw.push(s2); nor.push(0, 1, 0); }
      idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2);
      const g2 = new THREE.BufferGeometry();
      g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g2.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g2.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g2.setIndex(idx);
      if (walls.length) meshes.reedPan = instanced(g2, reedMat, Math.round(Q.reedWall * 0.25), placeWall);
    }
    let reedCall = 0;
    meshes.reeds = instanced(g, reedMat, Q.reeds, (d) => {
      reedCall++;
      for (let t = 0; t < 30; t++) {
        let x, z;
        if (reedClusters.length && R() < 0.7) {
          // dense clumps along the shores
          const c = reedClusters[Math.floor(R() * reedClusters.length)], rr = c[2] * Math.sqrt(-2 * Math.log(R() + 1e-6)) * 0.55, an = R() * 6.283;
          x = c[0] + Math.cos(an) * rr; z = c[1] + Math.sin(an) * rr;
          const h = H(x, z); if (h > 0.3 || h < -0.5 || onBar(x, z, 2.7) || stoneTop(x, z) > h - 0.02) continue;
          d.position.set(x, h - 0.05, z); d.rotation.set((R() - 0.5) * 0.15, R() * 6.28, (R() - 0.5) * 0.15); d.scale.set(1 + R() * 0.8, 1.3 + R() * 1.3, 1);
          return white;
        }
        if (R() < 0.45) { const u = (R() * 2 - 1) * irx * 1.4, v = (R() * 2 - 1) * irz * 1.4; x = u * ca - v * sa; z = zc0 + u * sa + v * ca; }
        else { x = (R() * 2 - 1) * 300; z = mz(x) + (R() < 0.5 ? -1 : 1) * (hwAt(x) + (R() * 2 - 1) * 10); }
        const h = H(x, z); if (h > 0.25 || h < -0.45 || onBar(x, z, 2.7) || stoneTop(x, z) > h - 0.02) continue;
        const clump = N.n2(x * 0.3, z * 0.3); if (clump < -0.15) continue;
        d.position.set(x, h - 0.05, z); d.rotation.set(0, R() * 6.28, 0); d.scale.set(1 + R(), 1.0 + R() * 1.1, 1);
        // reed points (duck roosts, snake shelters, firefly cover) only from the first 1700 stems, the count on «Low»: the same on every quality
        if (R() < 0.2 && reedCall <= 1700 && reedPts.length < 120) reedPts.push(new THREE.Vector3(x, Math.max(h, 0) + 0.6, z));
        return white;
      }
      return null;
    });
  }
  // underwater weed on the shallow bed, swaying with the current
  sec(9);
  {
    const g = bladeGeo(0.15, 5, C('#7c9a34'), C('#2c4216'), 0.35);
    meshes.algae = instanced(g, patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'algae', 0.9, { NOFLIP: '' }), Q.algae, (d) => {
      for (let t = 0; t < 40; t++) {
        const near = R() < 0.7;
        let x, z;
        if (near) { const u = (R() * 2 - 1) * irx * 1.5, v = (R() * 2 - 1) * irz * 1.6; x = u * ca - v * sa; z = zc0 + u * sa + v * ca; }
        else { x = (R() * 2 - 1) * 200; z = mz(x) + (R() < 0.5 ? -1 : 1) * (hwAt(x) - 1 - R() * 9); }
        const h = H(x, z); if (h > -0.14 || h < -0.75 || onBar(x, z, 2.8)) continue;
        if (N.n2(x * 0.25, z * 0.25) < -0.2) continue;
        const L = -h * (0.6 + R() * 0.33);
        d.position.set(x, h, z); d.rotation.set(0, R() * 6.28, 0); d.scale.set(0.8 + R() * 0.8, L, 1);
        return white;
      }
      return null;
    });
  }
  // bushes along both banks
  sec(10);
  {
    const bush = (n) => {
      const acc = new CardAcc(), bc = new THREE.Vector3(0, 0.6, 0), nin = Math.round(n * 0.4);
      for (let j = 0; j < n; j++) {
        const isIn = j < nin, out = new THREE.Vector3(R() - 0.5, R() * 0.6, R() - 0.5).normalize();
        const p = bc.clone().addScaledVector(out, isIn ? 0.05 + R() * 0.25 : 0.3 + R() * 0.45), size = isIn ? 0.55 + R() * 0.2 : 0.6 + R() * 0.3;
        const [ax, ay] = cardAxes(R, size, out, 'out');
        acc.rad = 1.0; acc.card(p, ax, ay, R() < 0.5 ? TILE.bush2 : TILE.bush, bc, tint(1), Math.max(0, p.y - size) * 0.25, (p.y + size) * 0.25, R() < 0.5);
      }
      return acc.build();
    };
    { const keepR = Rsrc; Rsrc = stream(5151); bushImpGeo = [bush(Q.bushCards), bush(Math.round(Q.bushCards * 0.8))]; Rsrc = keepR; } // (0.0.67) for the far bush impostors
    const bm = FM.mk('bankbush', 0.3), btint = new THREE.Color();
    const groups = [];
    for (let t = 0; t < 3000 && groups.length < Q.bankBush / 3; t++) {
      const x = (R() * 2 - 1) * 260, side = R() < 0.5 ? -1 : 1, bd = Math.pow(R(), 1.5) * 30 - 1, z = mz(x) + side * (hwAt(x) + bd);
      if (H(x, z) > 0.45) groups.push([x, z]);
    }
    if (groups.length) {
      for (const geo of [bush(Q.bushCards), bush(Math.round(Q.bushCards * 0.8))]) {
        const m = instanced(geo, bm, Math.round(Q.bankBush / 2), (d) => {
          for (let t = 0; t < 10; t++) {
            const gq = groups[Math.floor(R() * groups.length)], x = gq[0] + (R() - 0.5) * 6, z = gq[1] + (R() - 0.5) * 6, h = H(x, z);
            if (h < 0.4) continue;
            const s = 0.8 + R() * 1.0; d.position.set(x, h - 0.1, z); d.rotation.set(0, R() * 6.28, 0); d.scale.set(s * (0.9 + R() * 0.3), s, s * (0.9 + R() * 0.3));
            return btint.setHSL(0.25 + (R() - 0.5) * 0.06, 0.2 + R() * 0.15, 0.45 + R() * 0.1).multiplyScalar(2.1);
          }
          return null;
        });
        m.customDepthMaterial = FM.depth;
      }
    }
  }
  // bank forest (instanced conifers + broadleaves; foliage cards; simpler geometry far away)
  sec(11);
  {
    const trunkC = C('#4a3a2a'), V3 = THREE.Vector3;
    // (0.0.97) the broadleaves' trunks with the oak's bark (UVs: 0.6 m a tile)
    const decT = new TexAcc(), barkW = new THREE.Color(0.92, 0.92, 0.92).multiplyScalar(BGAIN.oak * 1.5); // the forest's trunks stand in their crowns' shade: lifted more void trunkC;
    decT.add(limbGeo(new V3(0, -0.5, 0), new V3(0, 4.2, 0), 0.3, 0.16, 5, 1), () => barkW, () => 0, 3, 4.7 / 0.6);
    for (let k = 0; k < 3; k++) { const a = k * 2.1, b1 = new V3(Math.cos(a) * 1.3, 5.6, Math.sin(a) * 1.3); decT.add(limbGeo(new V3(0, 3.6, 0), b1, 0.12, 0.05, 4, 1), () => barkW, () => 0, 1, b1.distanceTo(new V3(0, 3.6, 0)) / 0.6); }
    // spruce (Picea abies): irregular whorls, upper branches rise, middle level, lower droop; side shoots hang as a comb
    // beneath each bough; ragged outline (random lengths, gaps); spire with a leader; dead twigs on the bare lower trunk.
    // o: { lv: whorls, per: branches per whorl, bare: bare trunk fraction, slim: crown width, dense, crook: top bend, young }
    const spruce = (o) => {
      const acc = new CardAcc(), tr = new TexAcc(), top = 11.2, deadC = C('#66625d'), barkC = new THREE.Color(0.95, 0.95, 0.95).multiplyScalar(BGAIN.spruce * 1.5), stickC = C('#4a3e36');
      tr.defNoTex = true; // (0.0.97) only the trunk takes the spruce's bark; the dry twigs keep their colour
      const lite = Q.sprucePer < 7; // low tier: fewer cards per bough
      // trunk axis with a slight sway and an optional crooked top
      const ca = R() * 6.28, axis = (y) => { const t = y / top; return new V3(Math.sin(y * 0.35 + ca) * 0.06 + Math.cos(ca) * o.crook * Math.max(0, t - 0.78) ** 2 * 12, y, Math.cos(y * 0.31 + ca) * 0.06 + Math.sin(ca) * o.crook * Math.max(0, t - 0.78) ** 2 * 12); };
      for (let k = 0; k < 8; k++) { const y0 = -0.5 + k / 8 * (top + 0.6), y1 = -0.5 + (k + 1) / 8 * (top + 0.6); tr.add(limbGeo(axis(y0), axis(y1), 0.26 * (1 - k / 8) ** 0.9 + 0.025, 0.26 * (1 - (k + 1) / 8) ** 0.9 + 0.02, 5, 1), () => barkC, () => 0, 3, (y1 - y0) / 0.6, { vo: (y0 + 0.5) / 0.6 }); }
      const y0 = top * o.bare + 0.4, crownR = 3.0 * o.slim + 0.3;
      acc.rad = crownR * 1.1;
      // crown profile: widest at the crown base, slightly concave toward the spire
      const prof = (t) => Math.pow(1 - t, 1.12) * (1 - 0.12 * Math.sin(Math.PI * t));
      // a bough: brown main shoot + several small needle cards in different planes + light tip
      const bough = (base, ang, L, t, tilt) => {
        const elev = t > 0.72 ? 0.25 + (t - 0.72) * 1.6 : t > 0.4 ? 0.05 - (0.72 - t) * 0.2 : -0.12 - (0.4 - t) * 0.9;
        const e = elev + tilt, hd = new V3(Math.cos(ang), 0, Math.sin(ang));
        const sag = t < 0.55 ? (0.55 - t) * 0.35 : 0, up = t < 0.5 ? (0.5 - t) * 0.5 : 0; // lower boughs sag and turn their tips up
        const cur = (u) => base.clone().addScaledVector(hd, L * u * Math.cos(e)).add(new V3(0, L * u * Math.sin(e) - L * sag * Math.sin(Math.PI * u) + L * up * u * u * u, 0));
        const side = new V3(-hd.z, 0, hd.x), cC = axis(base.y - 1.2), shade = (1.05 + t * 0.3) * (0.88 + R() * 0.2);
        if (L > 0.55) tr.add(limbGeo(base, cur(0.4), 0.009 + 0.006 * L, 0.004, 3, 1), () => stickC, () => 0); // (0.0.66) only the inner part, hidden under the needles
        const n = Math.max(2, Math.min(6, Math.round(1.5 + L * 1.3) - (lite ? 1 : 0)));
        for (let j = 0; j < n; j++) {
          const u0 = j / n, u1 = (j + 1.25) / n, a = cur(Math.min(1, u0)), b = cur(Math.min(1, u1)), d = b.clone().sub(a), seg = d.length(); d.normalize();
          const c = a.clone().lerp(b, 0.5), w = seg * (0.55 + 0.2 * (1 - u0)) * o.dense;
          const kind = j % 3, roll = kind === 0 ? (R() - 0.5) * 0.3 : (kind === 1 ? 1 : -1) * (0.5 + R() * 0.3);
          const upv = new V3().crossVectors(d, side).multiplyScalar(-1).normalize();
          const ay = side.clone().multiplyScalar(Math.cos(roll)).addScaledVector(upv, Math.sin(roll)).multiplyScalar(w);
          // (0.0.66) the picture runs from the base to the tip, so the card is never mirrored along the bough (that turned the
          // needles and side shoots of half the boughs toward the trunk); mirrored across it instead
          if (R() < 0.5) ay.negate();
          acc.card(c, d.clone().multiplyScalar(seg * 0.6), ay, TILE.sShoot, cC, tint(shade), base.y * 0.012, (base.y + 0.4) * 0.016);
          // hanging fringe under the bough in the lower and middle crown
          if (t < 0.75 && (j === 1 || (j === 3 && !lite)) && L > 0.7) {
            const hl = seg * (0.5 + 0.35 * (1 - t));
            const fd = d.clone().multiplyScalar(seg * 0.62), fy = new V3(0, hl, 0).addScaledVector(side, (R() - 0.5) * 0.3 * hl); R(); // (0.0.66) not mirrored along the bough (R() kept: the layout stays)
            acc.card(c.clone().add(new V3(0, -hl * 0.78, 0)), fd, fy, TILE.sFringe, cC, tint(shade * 0.9), base.y * 0.012, base.y * 0.014);
          }
        }
        // light young growth at the tip
        const tp = cur(1), td = tp.clone().sub(cur(0.88)).normalize().add(new V3(0, 0.15, 0)).normalize(), tl = Math.min(0.28, L * 0.18);
        acc.card(tp.clone().addScaledVector(td, tl * 0.5), td.clone().multiplyScalar(tl * 0.6), side.clone().multiplyScalar(tl * 0.45), TILE.sTip, cC, tint(1.05 + R() * 0.1), base.y * 0.012, (base.y + 0.4) * 0.016);
      };
      let y = y0, wi = 0; const step = (top - 0.7 - y0) / (Q.spruceLv * (o.young ? 1.1 : 1));
      while (y < top - 0.7) {
        const t = (y - y0) / (top - 0.7 - y0), lump = 0.82 + R() * 0.33;
        const nPer = Math.max(3, Math.round(o.per * (1 - t * 0.4) + (R() - 0.5) * 2)), rot = wi * 2.4;
        const maxL = (crownR * prof(t) + 0.3) * (o.young ? 0.85 : 1);
        for (let k = 0; k < nPer; k++) {
          if (R() < 0.08 && t < 0.85) continue; // gaps in the crown
          const ang = rot + (k + (R() - 0.5) * 0.7) / nPer * Math.PI * 2, L = maxL * lump * (0.7 + R() * 0.5);
          bough(axis(y), ang, L, t, (R() - 0.5) * 0.15);
        }
        if (R() < (Q.spruceLv > 14 ? 0.4 : 0.15) && t < 0.85) { const yi = y + step * 0.5, ang = R() * 6.28; bough(axis(yi), ang, maxL * (0.45 + R() * 0.3), t, -0.05); }
        // shaded old needles close to the trunk (instead of a solid core)
        if (t < 0.8 && R() < 0.8) {
          const a = R() * 6.28, rr = maxL * (0.25 + R() * 0.25), c = axis(y).add(new V3(Math.cos(a) * rr, -0.1, Math.sin(a) * rr)), sz = maxL * 0.3 + 0.15;
          const [ax, ay] = cardAxes(R, sz, new V3(Math.cos(a), 0, Math.sin(a)), 'out');
          acc.card(c, ax, ay, TILE.sDark, axis(y - 1.2), tint(0.75), y * 0.012, y * 0.014, R() < 0.5);
        }
        y += step * (0.75 + R() * 0.5) * (t > 0.8 ? 0.75 : 1); wi++;
      }
      // spire: short upright whorls and the leader
      for (let k = 0; k < 4; k++) { const a = k * 1.6 + R(), yy = top - 0.65 + k * 0.08; bough(axis(yy), a, 0.4 - k * 0.06, 0.95, 0.2); }
      { const b = axis(top - 0.55), tp = axis(top + 0.3), d = tp.clone().sub(b);
        acc.card(b.clone().addScaledVector(d, 0.5), d.clone().multiplyScalar(0.5), new V3(0.09, 0, 0), TILE.sTip, axis(top - 2), tint(1.05), top * 0.012, top * 0.017);
        acc.card(b.clone().addScaledVector(d, 0.5), d.clone().multiplyScalar(0.5), new V3(0, 0, 0.09), TILE.sTip, axis(top - 2), tint(1.05), top * 0.012, top * 0.017); }
      // dead twigs on the bare trunk (forest trees)
      if (o.bare > 0.12) {
        for (let yy = 1.2; yy < y0; yy += 0.5 + R() * 0.4) {
          const n = 1 + Math.floor(R() * 2.5);
          for (let k = 0; k < n; k++) {
            const a = R() * 6.28, L = 0.35 + R() * 0.8 * (yy / y0 + 0.3), d = new V3(Math.cos(a), -0.15 - R() * 0.3, Math.sin(a)).normalize(), b0 = axis(yy), b1 = b0.clone().addScaledVector(d, L);
            tr.add(limbGeo(b0, b1, 0.018, 0.005, 3, 1), () => deadC, () => 0);
            if (L > 0.7 && R() < 0.5) { const m = b0.clone().lerp(b1, 0.55), d2 = d.clone().add(new V3((R() - 0.5), 0.3, (R() - 0.5))).normalize(); tr.add(limbGeo(m, m.clone().addScaledVector(d2, L * 0.35), 0.007, 0.003, 3, 1), () => deadC, () => 0); }
          }
        }
      }
      acc.rad = 0;
      return [tr.build(), acc.build()];
    };
    const broad = (n, ry, spread) => {
      const acc = new CardAcc(), cc = new V3(0, 5.4 * ry, 0), nin = Math.round(n * 0.4);
      for (let k = 0; k < n; k++) {
        const isIn = k < nin, out = new V3(R() - 0.5, (R() - 0.3) * 0.8, R() - 0.5).normalize();
        const p = cc.clone().add(new V3(out.x * spread, out.y * ry, out.z * spread).multiplyScalar(isIn ? 0.4 + R() * 0.7 : 1.3 + R() * 1.0));
        const size = isIn ? 1.3 + R() * 0.4 : 1.4 + R() * 0.6;
        const [ax, ay] = cardAxes(R, size, out, 'out');
        acc.rad = 3.2 * spread; acc.card(p, ax, ay, R() < 0.5 ? TILE.oak2 : TILE.oak, cc, tint(1), (p.y - size) * 0.03, (p.y + size) * 0.03, R() < 0.5);
      }
      return acc.build();
    };
    const SPV = [
      { lv: 0, per: Q.sprucePer, bare: 0.24, slim: 0.95, dense: 1.0, crook: 0 },          // mature forest spruce
      { lv: 0, per: Q.sprucePer + 1, bare: 0.04, slim: 1.08, dense: 1.1, crook: 0, young: true }, // dense to the ground
      { lv: 0, per: Q.sprucePer - 1, bare: 0.36, slim: 0.72, dense: 0.9, crook: 0.03 },   // tall slender, bare below
      { lv: 0, per: Q.sprucePer, bare: 0.16, slim: 0.88, dense: 1.0, crook: 0.08 },        // crooked top
      { lv: 0, per: Q.sprucePer + 1, bare: 0.1, slim: 1.15, dense: 1.05, crook: 0 },       // broad
      { lv: 0, per: Q.sprucePer - 1, bare: 0.3, slim: 0.82, dense: 0.95, crook: 0.02 },
    ];
    const nCV = Math.min(SPV.length, Q.variants + 2);
    const conV = SPV.slice(0, nCV).map((o) => spruce(o));
    const decV = [[Q.forestCards, 1.0, 1.0], [Q.forestCards, 1.15, 0.85], [Q.forestCards, 0.9, 1.2]].slice(0, Math.max(2, Q.variants - 1)).map((v) => broad(...v));
    const decFar = broad(Math.round(Q.forestCards * 0.4), 1.0, 1.0);
    const fmat = FM.mk('forestfol', 0.25);
    const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'forest', 0.25);
    const matDT = barkTexMat('oak', 'forest', 0.25), matST = barkTexMat('spruce', 'forest', 0.25); void mat; // (0.0.97) the trunks with bark
    const ftint = new THREE.Color();
    // one placement: returns [matrix, colour, distance from the water] or null
    // the row along the water: not closer than ~7.5 m to the real water (the design width of the river is not
    // the waterline everywhere) and the trees of the first row ~6 m apart
    const waterNear = (x, z, r) => { for (let j = 0; j < 8; j++) { const a = j * 0.785; if (H(x + Math.cos(a) * r, z + Math.sin(a) * r) < 0.05) return true; } return false; };
    const row = [];
    const firstRow = (x, z) => { for (const r of [9, 11, 13]) for (let j = 0; j < 16; j++) { const a = j * 0.3927; if (H(x + Math.cos(a) * r, z + Math.sin(a) * r) < 0.05) return true; } return false; };
    const placeOne = (con, far) => {
      for (let t = 0; t < 40; t++) {
        const x = (R() * 2 - 1) * (far ? 1050 : 430), side = R() < 0.5 ? -1 : 1;
        let bd = far ? 75 + R() * 900 : 6 + Math.pow(R(), 2.2) * 75;
        let z = mz(x) + side * (hwAt(x) + bd);
        if (!far) {
          let k = 0;
          while (k < 12 && (waterNear(x, z, 3.5) || waterNear(x, z, 7.5) || (firstRow(x, z) && row.some((q) => Math.hypot(q[0] - x, q[1] - z) < 6)))) { bd += 1.5; z += side * 1.5; k++; }
          if (k >= 12) continue;
        }
        if (Math.abs(z) > 1150) continue;
        const h = H(x, z); if (h < 0.7) continue;
        if (N.fbm(x * 0.012, z * 0.012, 2) < -0.32) continue;
        const pc = sm(20, 160, bd) * 0.75 + 0.15;
        if ((R() < pc) !== con) continue;
        const s = (0.75 + R() * 0.7) * (far ? 1.35 : 1) * (con ? 1.1 : 1);
        dummy.position.set(x, h, z); dummy.rotation.set((R() - 0.5) * 0.08, R() * 6.28, (R() - 0.5) * 0.08); dummy.scale.set(s, s * (0.85 + R() * 0.4), s); dummy.updateMatrix();
        const col = con ? new THREE.Color().setHSL(0.27 + R() * 0.06, 0.1 + R() * 0.14, 0.5 + R() * 0.1).multiplyScalar(2.15) : new THREE.Color().setHSL(0.2 + R() * 0.06, 0.12 + R() * 0.12, 0.45 + R() * 0.1).multiplyScalar(2.1);
        if (!far && firstRow(x, z)) row.push([x, z]);
        if (poplarPts.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 25)) return null; // (0.0.67) clear of the poplars (after all the draws: the layout keeps)
        if (!far && bd < 30) forestNear.push([x, z, con ? 1 : 0]);
        return [dummy.matrix.clone(), col, bd];
      }
      return null;
    };
    const fromList = (geo, mt, list) => {
      const m = new THREE.InstancedMesh(geo, mt, Math.max(1, list.length));
      list.forEach(([m4, c], i) => { m.setMatrixAt(i, m4); m.setColorAt(i, c); });
      m.count = list.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.frustumCulled = false; group.add(m); return m;
    };
    // the bank forest casts no shadows (the shadow area covers the island; tried in 0.0.55 and rolled back)
    const castsShadow = () => false;
    const pairL = (trunkGeo, folGeo, list, tmat) => {
      const out = [];
      for (const cast of [true, false]) {
        const L = list.filter((r) => !!castsShadow(r) === cast); if (!L.length && !(cast === false && !out.length)) continue;
        const fm = fromList(folGeo, fmat, L); fm.customDepthMaterial = FM.depth; const tm = fromList(trunkGeo, tmat, L);
        if (cast) { fm.castShadow = true; tm.castShadow = true; }
        out.push(tm, fm);
      }
      return out;
    };
    const dtB = decT.build();
    // broadleaves as before
    const gen = (con, far, n) => { const L = []; for (let i = 0; i < n; i++) { const r = placeOne(con, far); if (r) L.push(r); } return L; };
    const decN = gen(false, false, Math.round(Q.forest * 0.45)), decFL = gen(false, true, Math.round(Q.far * 0.45));
    // (0.0.67) only the row by the water (< 30 m) keeps the 3D card crowns; every broadleaf beyond is an impostor (a
    // picture always turned to the camera, photographed from 8 sides of a birch, an oak and a poplar grown like the
    // island's trees): 2 triangles instead of 20–50 cards, so there can be many more of them
    const DEC_NEAR = 30, decNear = decN.filter((r) => r[2] < DEC_NEAR), decImp = decN.filter((r) => r[2] >= DEC_NEAR).concat(decFL);
    meshes.dec = decV.map((g, v) => pairL(dtB, g, decNear.filter((_, i) => i % decV.length === v), matDT));
    void decFar;
    // spruces: detailed geometry for the row near the water, impostors beyond
    const conAll = gen(true, false, Math.round(Q.forest * 0.55)).concat(gen(true, true, Math.round(Q.far * 0.55)));
    const NEAR = Q.spruceLv > 14 ? 30 : 26, conNear = conAll.filter((r) => r[2] < NEAR), conImp = conAll.filter((r) => r[2] >= NEAR);
    meshes.con = conV.map(([tg, g], v) => pairL(tg, g, conNear.filter((_, i) => i % conV.length === v), matST));
    // (0.0.67) more forest beyond the row by the water, from a stream of its own (the rest keeps its layout): the bank
    // above the cliff and behind it (40–300 m) about 4x as dense, the far background on both banks denser; bushes at
    // the edge of the forest. Broadleaves and bushes as impostors, spruces into the spruce impostors.
    const bushImp = [];
    {
      const RX = stream(4242), IMPC = 0.4, hsh = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
      const put = (x, bd, side, kind) => {
        const z = mz(x) + side * (hwAt(x) + bd); if (Math.abs(z) > 1150) return;
        const h = H(x, z); if (h < 0.7) return;
        if (N.fbm(x * 0.012, z * 0.012, 2) < -0.32) return; // the meadows stay open
        if (poplarPts.some(([px, pz]) => (px - x) ** 2 + (pz - z) ** 2 < 36)) return;
        if (kind === 'bush') {
          const s = 0.8 + RX() * 1.0; dummy.position.set(x, h - 0.1, z); dummy.rotation.set(0, RX() * 6.28, 0); dummy.scale.set(s, s, s); dummy.updateMatrix();
          bushImp.push([dummy.matrix.clone(), new THREE.Color().setHSL(0.25 + (RX() - 0.5) * 0.06, 0.2 + RX() * 0.15, 0.45 + RX() * 0.1).multiplyScalar(2.1), bd]); return;
        }
        const con = RX() < sm(20, 160, bd) * 0.75 + 0.15, s = (0.75 + RX() * 0.7) * 1.1;
        dummy.position.set(x, h, z); dummy.rotation.set((RX() - 0.5) * 0.08, RX() * 6.28, (RX() - 0.5) * 0.08); dummy.scale.set(s, s * (0.85 + RX() * 0.4), s); dummy.updateMatrix();
        const col = con ? new THREE.Color().setHSL(0.27 + RX() * 0.06, 0.1 + RX() * 0.14, 0.5 + RX() * 0.1).multiplyScalar(2.15) : new THREE.Color().setHSL(0.2 + RX() * 0.06, 0.12 + RX() * 0.12, 0.45 + RX() * 0.1).multiplyScalar(2.1);
        (con ? conImp : decImp).push([dummy.matrix.clone(), col, bd]);
      };
      const k = Q.far >= 900 ? 1 : Q.far >= 500 ? 0.65 : 0.35;
      for (let i = 0; i < Math.round(330 * k); i++) put(cliffX + (RX() - 0.5) * 150, 40 + Math.pow(RX(), 1.3) * 260, cliffSide, 'tree'); // above and behind the cliff
      for (let i = 0; i < Math.round(Q.far * 0.9); i++) put((RX() * 2 - 1) * 1050, 60 + Math.pow(RX(), 1.6) * 900, RX() < 0.5 ? -1 : 1, 'tree'); // the far background
      for (let i = 0; i < Math.round(160 * k); i++) put(cliffX + (RX() - 0.5) * 150, 14 + RX() * 60, cliffSide, 'bush'); // the forest edge above the cliff
      for (let i = 0; i < Math.round(Q.bankBush * 2); i++) put((RX() * 2 - 1) * 420, 28 + RX() * 90, RX() < 0.5 ? -1 : 1, 'bush'); // bushes along the far forest edges
      // impostors are pictures of real-size trees: a size of their own (0.85–1.15), from the position (no draws)
      for (const r of decImp) { const m = r[0], e = m.elements, x = e[12], z = e[14], hh = hsh(x, z), sc = 0.85 + 0.3 * hh; dummy.position.set(x, e[13], z); dummy.rotation.set(0, hh * 6.28 * 7, 0); dummy.scale.set(sc, sc * (0.9 + 0.2 * hsh(z, x)), sc); dummy.updateMatrix(); r[0] = dummy.matrix.clone(); r[1] = r[1].clone().multiplyScalar(IMPC); }
    }
    // ---- impostors: each of the first variants baked from 8 directions x 2 elevations into an atlas ----
    const nIV = Math.min(3, conV.length), F = Q.atlas >= 512 ? 160 : Q.atlas >= 320 ? 112 : 72, IW = 8.5, IH = 14.4, IPY = 5.4, Fh = Math.round(F * IH / IW);
    const rtOpt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    const rtA = new THREE.WebGLRenderTarget(8 * F, 2 * nIV * Fh, { ...rtOpt, type: THREE.HalfFloatType });
    const rtN = new THREE.WebGLRenderTarget(8 * F, 2 * nIV * Fh, rtOpt);
    const quad = new THREE.PlaneGeometry(IW, IH, 1, 1), qn = quad.attributes.position.count;
    quad.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(qn), 1)); quad.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(qn * 3).fill(1), 3));
    const impMat = (v) => {
      const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.5, alphaToCoverage: !!Q.bloom }), 'imp' + v, 0, { FOLI: '' });
      const base = m.onBeforeCompile;
      m.customProgramCacheKey = () => 'imp' + v;
      m.onBeforeCompile = (sh) => {
        base(sh);
        sh.uniforms.tAlb = { value: rtA.texture }; sh.uniforms.tNrm = { value: rtN.texture }; sh.uniforms.uVar = { value: v }; sh.uniforms.uNIV = { value: nIV };
        const VAR = 'varying vec2 vImpUv; varying vec2 vK; varying float vBl, vRowB; varying mat3 vRot;\n';
        sh.vertexShader = VAR + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          {
            mat3 M = mat3(instanceMatrix);
            vec3 pivW = (modelMatrix * instanceMatrix * vec4(0.0, ${IPY.toFixed(2)}, 0.0, 1.0)).xyz;
            vec3 dl = normalize(inverse(M) * (cameraPosition - pivW));
            float az = atan(dl.z, dl.x); if (az < 0.0) az += 6.2831853;
            float fa = az / 6.2831853 * 8.0, k0 = floor(fa);
            vBl = fa - k0; vK = vec2(mod(k0, 8.0), mod(k0 + 1.0, 8.0));
            vRowB = smoothstep(0.12, 0.5, asin(clamp(dl.y, -1.0, 1.0)));
            vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), dl)), upv = cross(dl, rt);
            transformed = vec3(0.0, ${IPY.toFixed(2)}, 0.0) + rt * position.x + upv * position.y;
            vRot = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
            vImpUv = uv;
          }`);
        sh.fragmentShader = VAR + 'uniform sampler2D tAlb, tNrm; uniform float uVar, uNIV;\nvec3 nTex;\n' + sh.fragmentShader.replace('#include <map_fragment>', `{
            float rows = 2.0 * uNIV;
            vec2 a0 = vec2((vK.x + vImpUv.x) / 8.0, (uVar * 2.0 + vImpUv.y) / rows), a1 = vec2((vK.y + vImpUv.x) / 8.0, a0.y);
            vec2 b0 = a0 + vec2(0.0, 1.0 / rows), b1 = a1 + vec2(0.0, 1.0 / rows);
            vec4 al = mix(mix(texture2D(tAlb, a0), texture2D(tAlb, a1), vBl), mix(texture2D(tAlb, b0), texture2D(tAlb, b1), vBl), vRowB);
            vec4 nn = mix(mix(texture2D(tNrm, a0), texture2D(tNrm, a1), vBl), mix(texture2D(tNrm, b0), texture2D(tNrm, b1), vBl), vRowB);
            nTex = normalize(nn.xyz / max(nn.a, 0.01) * 2.0 - 1.0);
            diffuseColor.rgb *= al.rgb / max(nn.a, 0.01); diffuseColor.a *= nn.a;
          }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize((viewMatrix * vec4(vRot * nTex, 0.0)).xyz);`);
      };
      return m;
    };
    const impM = [];
    for (let v = 0; v < nIV; v++) impM.push(fromList(quad, impMat(v), conImp.filter((_, i) => i % nIV === v)));
    meshes.conImp = impM; meshes.impRT = [rtA, rtN, F, Fh];
    // bake on the GPU once the renderer is available
    world_bake = (renderer) => {
      const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-IW / 2, IW / 2, IH / 2, -IH / 2, 1, 200);
      const map = FM.depth.map;
      const albF = new THREE.MeshBasicMaterial({ vertexColors: true, map, alphaTest: 0.5, side: THREE.DoubleSide }), albT = new THREE.MeshBasicMaterial({ vertexColors: true, map: barkTex.spruce.map }); albT.defines = { SPRUCEB: '' }; albT.onBeforeCompile = (sh) => barkHook(sh, albT.defines, barkTex.spruce);
      const nrmSh = (useMap) => new THREE.ShaderMaterial({
        uniforms: { map: { value: map } }, side: THREE.DoubleSide,
        vertexShader: 'varying vec3 vN; varying vec2 vU; void main(){ vN = normal; ' + (useMap ? 'vU = uv;' : 'vU = vec2(0.0);') + ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; varying vec3 vN; varying vec2 vU; void main(){ ' + (useMap ? 'if (texture2D(map, vU).a < 0.5) discard; ' : '') + 'gl_FragColor = vec4(normalize(vN) * 0.5 + 0.5, 1.0); }',
      });
      const nrmF = nrmSh(true), nrmT = nrmSh(false);
      const prevRT = renderer.getRenderTarget(), prevCol = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevAuto = renderer.autoClear;
      renderer.autoClear = false;
      for (const [rt, fm, tm, cc] of [[rtA, albF, albT, [0, 0, 0]], [rtN, nrmF, nrmT, [0, 0, 0]]]) {
        renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(...cc), 0); rt.scissorTest = true;
        rt.scissor.set(0, 0, rt.width, rt.height); rt.viewport.set(0, 0, rt.width, rt.height); renderer.setRenderTarget(rt); renderer.clear(true, true);
        for (let v = 0; v < nIV; v++) {
          sc.clear(); const [tg, g] = conV[v]; sc.add(new THREE.Mesh(tg, tm), new THREE.Mesh(g, fm));
          for (let row = 0; row < 2; row++) for (let k = 0; k < 8; k++) {
            const az = k / 8 * Math.PI * 2, el = row ? 0.61 : 0.05, d = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
            cam.position.set(0, IPY, 0).addScaledVector(d, 60); cam.up.set(0, 1, 0); cam.lookAt(0, IPY, 0); cam.updateMatrixWorld();
            rt.viewport.set(k * F, (v * 2 + row) * Fh, F, Fh); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt);
            renderer.clear(true, true); renderer.render(sc, cam);
          }
        }
        rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height);
      }
      renderer.setRenderTarget(prevRT); renderer.setClearColor(prevCol, prevA); renderer.autoClear = prevAuto;
      for (const m of [albF, albT, nrmF, nrmT]) m.dispose();
    };
    world_dispose = () => { rtA.dispose(); rtN.dispose(); };

    // ---- (0.0.67) impostors of the broadleaves and the bushes: the same way as the spruces' (8 directions x 2
    // elevations, an albedo and a normal atlas), the models given as lists of parts ----
    const impSet = (key, variants, IW, IH, IPY, F) => {
      const nV = variants.length, Fh = Math.round(F * IH / IW);
      const A = new THREE.WebGLRenderTarget(8 * F, 2 * nV * Fh, { ...rtOpt, type: THREE.HalfFloatType }), Nr = new THREE.WebGLRenderTarget(8 * F, 2 * nV * Fh, rtOpt);
      const q = new THREE.PlaneGeometry(IW, IH, 1, 1), n = q.attributes.position.count;
      q.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); q.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      const mat = (v) => {
        const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, alphaTest: 0.5, alphaToCoverage: !!Q.bloom }), key + v, 0, { FOLI: '' });
        const base = m.onBeforeCompile; m.customProgramCacheKey = () => key + v;
        m.onBeforeCompile = (sh) => {
          base(sh);
          sh.uniforms.tAlb = { value: A.texture }; sh.uniforms.tNrm = { value: Nr.texture }; sh.uniforms.uVar = { value: v }; sh.uniforms.uNIV = { value: nV };
          const VAR = 'varying vec2 vImpUv; varying vec2 vK; varying float vBl, vRowB; varying mat3 vRot;\n';
          sh.vertexShader = VAR + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
            {
              mat3 M = mat3(instanceMatrix);
              vec3 pivW = (modelMatrix * instanceMatrix * vec4(0.0, ${IPY.toFixed(2)}, 0.0, 1.0)).xyz;
              vec3 dl = normalize(inverse(M) * (cameraPosition - pivW));
              float az = atan(dl.z, dl.x); if (az < 0.0) az += 6.2831853;
              float fa = az / 6.2831853 * 8.0, k0 = floor(fa);
              vBl = fa - k0; vK = vec2(mod(k0, 8.0), mod(k0 + 1.0, 8.0));
              vRowB = smoothstep(0.12, 0.5, asin(clamp(dl.y, -1.0, 1.0)));
              vec3 rt = normalize(cross(vec3(0.0, 1.0, 0.0), dl)), upv = cross(dl, rt);
              transformed = vec3(0.0, ${IPY.toFixed(2)}, 0.0) + rt * position.x + upv * position.y;
              vRot = mat3(normalize(M[0]), normalize(M[1]), normalize(M[2]));
              vImpUv = uv;
            }`);
          sh.fragmentShader = VAR + 'uniform sampler2D tAlb, tNrm; uniform float uVar, uNIV;\nvec3 nTex;\n' + sh.fragmentShader.replace('#include <map_fragment>', `{
              float rows = 2.0 * uNIV;
              vec2 a0 = vec2((vK.x + vImpUv.x) / 8.0, (uVar * 2.0 + vImpUv.y) / rows), a1 = vec2((vK.y + vImpUv.x) / 8.0, a0.y);
              vec2 b0 = a0 + vec2(0.0, 1.0 / rows), b1 = a1 + vec2(0.0, 1.0 / rows);
              vec4 al = mix(mix(texture2D(tAlb, a0), texture2D(tAlb, a1), vBl), mix(texture2D(tAlb, b0), texture2D(tAlb, b1), vBl), vRowB);
              vec4 nn = mix(mix(texture2D(tNrm, a0), texture2D(tNrm, a1), vBl), mix(texture2D(tNrm, b0), texture2D(tNrm, b1), vBl), vRowB);
              nTex = normalize(nn.xyz / max(nn.a, 0.01) * 2.0 - 1.0);
              diffuseColor.rgb *= al.rgb / max(nn.a, 0.01); diffuseColor.a *= nn.a;
            }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
            normal = normalize((viewMatrix * vec4(vRot * nTex, 0.0)).xyz);`);
        };
        return m;
      };
      // the parts: { geo, map, alpha (alpha-tested cards), leaves: instance matrices + colours, out: how much the normal
      // leans out from the crown's centre (leaves and cards: like the 3D crowns), c: that centre }
      const bake = (renderer) => {
        const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-IW / 2, IW / 2, IH / 2, -IH / 2, 1, 200), made = [];
        const nrm = (pt) => new THREE.ShaderMaterial({
          uniforms: { map: { value: pt.map || null }, uC: { value: pt.c || new V3() }, uOut: { value: pt.out || 0 } }, side: THREE.DoubleSide, defines: pt.alpha ? { ALPHA: '' } : {},
          vertexShader: 'varying vec3 vN, vW; varying vec2 vU; void main(){ vec4 p = vec4(position, 1.0); vec3 n = normal;\n#ifdef USE_INSTANCING\n p = instanceMatrix * p; n = mat3(instanceMatrix) * n;\n#endif\n vN = n; vW = p.xyz; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * p; }',
          fragmentShader: 'uniform sampler2D map; uniform vec3 uC; uniform float uOut; varying vec3 vN, vW; varying vec2 vU; void main(){\n#ifdef ALPHA\n if (texture2D(map, vU).a < 0.5) discard;\n#endif\n vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); n = normalize(mix(n, normalize(vW - uC + vec3(0.0, 1e-3, 0.0)), uOut)); gl_FragColor = vec4(n * 0.5 + 0.5, 1.0); }',
        });
        const alb = (pt) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true, map: pt.map || null, alphaTest: pt.alpha ? 0.5 : 0, side: THREE.DoubleSide }); if (pt.bark) { m.defines = barkDefs(pt.bark); m.onBeforeCompile = (sh) => barkHook(sh, m.defines, barkTex[pt.bark]); } return m; };
        const prevRT = renderer.getRenderTarget(), prevCol = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevAuto = renderer.autoClear;
        renderer.autoClear = false;
        for (const [rt, mk] of [[A, alb], [Nr, nrm]]) {
          renderer.setRenderTarget(rt); renderer.setClearColor(new THREE.Color(0, 0, 0), 0); rt.scissorTest = true;
          rt.scissor.set(0, 0, rt.width, rt.height); rt.viewport.set(0, 0, rt.width, rt.height); renderer.setRenderTarget(rt); renderer.clear(true, true);
          for (let v = 0; v < nV; v++) {
            sc.clear();
            for (const pt of variants[v]) {
              const m = mk(pt); made.push(m);
              if (pt.leaves) { const im = new THREE.InstancedMesh(pt.geo, m, pt.leaves.length); pt.leaves.forEach(([mm, c], i) => { im.setMatrixAt(i, mm); im.setColorAt(i, c); }); sc.add(im); }
              else sc.add(new THREE.Mesh(pt.geo, m));
            }
            for (let row = 0; row < 2; row++) for (let k = 0; k < 8; k++) {
              const az = k / 8 * Math.PI * 2, el = row ? 0.61 : 0.05, d = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
              cam.position.set(0, IPY, 0).addScaledVector(d, 60); cam.up.set(0, 1, 0); cam.lookAt(0, IPY, 0); cam.updateMatrixWorld();
              rt.viewport.set(k * F, (v * 2 + row) * Fh, F, Fh); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt);
              renderer.clear(true, true); renderer.render(sc, cam);
            }
          }
          rt.scissorTest = false; rt.viewport.set(0, 0, rt.width, rt.height);
        }
        renderer.setRenderTarget(prevRT); renderer.setClearColor(prevCol, prevA); renderer.autoClear = prevAuto;
        for (const m of made) m.dispose();
        for (const vv of variants) for (const pt of vv) if (!pt.keep) pt.geo.dispose();
      };
      return { mesh: (v, list) => fromList(q, mat(v), list), bake, dispose: () => { A.dispose(); Nr.dispose(); }, rt: [A, Nr] };
    };
    // the broadleaf models: grown like the island's trees (own meshes, own streams: nothing else changes), moved to the origin
    const LGI = { birch: leafGeo(0.1, 0.045, 'oak'), oak: leafGeo(0.14, 0.055, 'oak'), poplar: leafGeo(0.1, 0.045, 'oak') };
    const grow = (kind, x, z, h) => {
      const sink = { bark: barkSet(), trunk: new Acc(), leaves: [] }, nT = trunks.length, wOn = WCTX.on;
      SINK = sink; HOVR = h || 0; WCTX.on = false;
      try { tree(x, z, kind); } finally { SINK = null; HOVR = 0; WCTX.on = wOn; }
      trunks.length = nT;
      const g0 = H(x, z), T = new THREE.Matrix4().makeTranslation(-x, -g0, -z), parts = [];
      let cx = 0, cy = 0, cz = 0; for (const [m] of sink.leaves) { cx += m.elements[12]; cy += m.elements[13]; cz += m.elements[14]; }
      const nl = Math.max(1, sink.leaves.length), c = new V3(cx / nl - x, cy / nl - g0, cz / nl - z);
      for (const bt of BK) if (sink.bark[bt].p.length) parts.push({ geo: sink.bark[bt].build().applyMatrix4(T), map: barkTex[bt].map, bark: bt, keep: false });
      if (sink.trunk.p.length) parts.push({ geo: sink.trunk.build().applyMatrix4(T) });
      if (sink.leaves.length) parts.push({ geo: LGI[kind], leaves: sink.leaves.map(([m, col]) => [m.clone().premultiply(T), col]), out: 0.65, c, keep: true });
      return parts;
    };
    const bx = -700, bz = (dd) => mz(bx) - cliffSide * (hwAt(bx) + dd); // a flat spot far away (the models are only photographed)
    world_demo = { grow: (kind, h) => grow(kind, bx + 90, bz(220), h), LGI, barkTex }; // (flashlight demo) one more tree on demand, the same way
    const setB = impSet('impB', [grow('birch', bx, bz(220)), grow('oak', bx + 30, bz(220)), grow('poplar', bx + 60, bz(220), 16)], 12, 19, 9, Q.atlas >= 512 ? 128 : Q.atlas >= 320 ? 96 : 64);
    const wB = [0.42, 0.43, 0.15]; // birch, oak, poplar
    const byV = [[], [], []]; for (const r of decImp) { const e = r[0].elements, u = Math.abs(Math.sin(e[12] * 0.731 + e[14] * 1.913)) % 1; byV[u < wB[0] ? 0 : u < wB[0] + wB[1] ? 1 : 2].push(r); }
    meshes.decImp = byV.map((L, v) => setB.mesh(v, L));
    const bushParts = (bushImpGeo || []).map((g) => [{ geo: g, map: FM.depth.map, alpha: true, out: 0.6, c: new V3(0, 0.6, 0), keep: true }]);
    const setS = bushParts.length ? impSet('impS', bushParts, 3.4, 2.6, 1.0, Q.atlas >= 512 ? 64 : 48) : null;
    if (setS) meshes.bushImp = bushParts.map((_, v) => setS.mesh(v, bushImp.filter((__, i) => i % bushParts.length === v)));
    const bake0 = world_bake, disp0 = world_dispose;
    world_bake = (r) => { bake0(r); setB.bake(r); if (setS) setS.bake(r); };
    world_dispose = () => { disp0(); setB.dispose(); if (setS) setS.dispose(); };
  }

  // ---------- water lilies in the calm water below the sand bar ----------
  sec(12);
  {
    const [sx, sz] = sbC(), spots = [];
    for (let t = 0; t < 400 && spots.length < 3; t++) { // calm water a few metres off the downstream end of the island
      const ang = (R() - 0.5) * 2.6, dx = Math.cos(ang), dz = Math.sin(ang);
      for (let d = 4; d < 70; d += 0.5) {
        const x = dx * d, z = zc0 + dz * d, h = H(x, z);
        if (h < -0.4) { const x2 = x + dx * 1.5, z2 = z + dz * 1.5, h2 = H(x2, z2); if (h2 < -0.3 && h2 > -1.4 && spots.every(([p, q]) => Math.hypot(p - x2, q - z2) > 7)) spots.push([x2, z2]); break; }
      }
    }
    for (let t = 0; t < 3000 && spots.length < 4; t++) {
      const x = sx + (R() - 0.2) * 90, z = sz + (R() - 0.5) * 50, h = H(x, z);
      if (h < -0.3 && h > -1.1 && spots.every(([p, q]) => Math.hypot(p - x, q - z) > 9)) spots.push([x, z]);
    }
    if (spots.length) {
      // Nymphaea pad, 1 m radius before scaling: notch to the centre, 22 edge points, slightly irregular rim
      const padGeo = (redRim) => {
        const NE = 22, notch = 0.2, pos = [], col = [], nor = [];
        const ring = (k, r, lift) => { const a = notch / 2 + k / NE * (Math.PI * 2 - notch); return [Math.cos(a) * r, lift, Math.sin(a) * r]; };
        const wob = Array.from({ length: NE + 1 }, () => 0.94 + R() * 0.08), lift = Array.from({ length: NE + 1 }, () => R() * 0.03);
        const cC = [1.12, 1.12, 1.0], cM = [1, 1, 1], cE = redRim ? [1.55, 0.72, 0.55] : [0.92, 0.95, 0.9];
        for (let k = 0; k < NE; k++) {
          const m0 = ring(k, 0.6 * wob[k], 0), m1 = ring(k + 1, 0.6 * wob[k + 1], 0), e0 = ring(k, wob[k], lift[k]), e1 = ring(k + 1, wob[k + 1], lift[k + 1]);
          const vein = k % 2 ? cM : [1.07, 1.07, 0.98];
          for (const [q, c] of [[[0, 0.004, 0], cC], [m1, vein], [m0, vein], [m0, vein], [m1, vein], [e1, cE], [m0, vein], [e1, cE], [e0, cE]]) { pos.push(...q); col.push(...c); nor.push(0, 1, 0); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
        return g;
      };
      // opaque, and pulled toward the camera in depth so the water plane never wins the depth test (no flicker)
      const padMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      const pads = [], tint = new THREE.Color(), olive = C('#4a5e2c'), yel = C('#7a7038');
      // dense clumps: gaussian scatter around each spot, pads touch and overlap slightly
      const placePadIn = (list, grow = 1) => (d) => {
        for (let t = 0; t < 40; t++) {
          const s = list[Math.floor(R() * list.length)], rad = s[2] * grow;
          const gx = (R() + R() + R() - 1.5) * rad * 0.9, gz = (R() + R() + R() - 1.5) * rad * 0.7, x = s[0] + gx, z = s[1] + gz, h = H(x, z);
          if (h > -0.22 || h < -1.6 || onBar(x, z, 1.7)) continue;
          const r = 0.125 + R() * 0.075;
          if (pads.some(([a, b, rr]) => Math.hypot(a - x, b - z) < (r + rr) * 0.82)) continue;
          pads.push([x, z, r, s]);
          d.position.set(x, 0.025, z); d.rotation.set((R() - 0.5) * 0.04, R() * 6.28, (R() - 0.5) * 0.04); d.scale.set(r, 1, r);
          tint.copy(olive).offsetHSL((R() - 0.5) * 0.04, (R() - 0.5) * 0.1, (R() - 0.5) * 0.05);
          if (R() < 0.06) tint.lerp(yel, 0.3 + R() * 0.25);
          return tint;
        }
        return null;
      };
      spots.forEach((sp) => sp.push(1.6 + R() * 1.3));
      const nRed = Math.round(Q.lily * 0.3), placePad = placePadIn(spots);
      meshes.pads = instanced(padGeo(false), padMat, Q.lily - nRed, placePad);
      meshes.padsR = instanced(padGeo(true), padMat, nRed, placePad);
      meshes.padsR.renderOrder = 3;
      meshes.pads.renderOrder = 3;
      // the clumps on the left of the tail bar (looking downstream, the -z side) get about 35 % more pads
      const leftSp = spots.filter((sp) => sp[0] > TB.tx - 4 && sp[0] < TB.tx + TB.L + 15 && sp[1] < TB.oz + TB.dz * Math.max(0, (sp[0] - TB.ox) * TB.dx + (sp[1] - TB.oz) * TB.dz));
      const nLeft = pads.filter((p) => leftSp.includes(p[3])).length, extra = Math.round(nLeft * 0.35), nBefore = pads.length;
      if (leftSp.length && extra > 0) {
        const pl0 = placePadIn(leftSp, 1.3), pl = (d) => { for (let k = 0; k < 10; k++) { const c = pl0(d); if (c) return c; } return null; }, eR = Math.round(extra * 0.3);
        meshes.pads2 = instanced(padGeo(false), padMat, extra - eR, pl); meshes.pads2.renderOrder = 3;
        meshes.padsR2 = instanced(padGeo(true), padMat, eR, pl); meshes.padsR2.renderOrder = 3;
      }
      world_lilyStat = { sp: spots.map((sp) => [+sp[0].toFixed(1), +sp[1].toFixed(1), +sp[2].toFixed(1), pads.filter((p) => p[3] === sp).length]), tb: [+TB.tx.toFixed(1), +TB.tz.toFixed(1), +TB.dx.toFixed(3), +TB.dz.toFixed(3), +TB.curl.toFixed(2), +TB.L.toFixed(1)], spots: spots.length, left: leftSp.length, nLeft, extra, total: pads.length, added: pads.length - nBefore, leftNow: pads.filter((p) => leftSp.includes(p[3])).length };
      // flowers: petals close at night (uOpen)
      const pos = [], col = [], sw = [], nor = [];
      for (let ring = 0; ring < 3; ring++) for (let k = 0; k < 8; k++) {
        const a = (k + ring * 0.5) / 8 * 6.283, r = [0.1, 0.08, 0.055][ring], w2 = [0.03, 0.026, 0.02][ring], y0 = 0.01 + ring * 0.014;
        const cx = Math.cos(a), cz = Math.sin(a), px = -cz, pz = cx;
        pos.push(px * w2, y0, pz * w2, -px * w2, y0, -pz * w2, cx * r, y0 + 0.03 + ring * 0.015, cz * r);
        for (let q = 0; q < 3; q++) { col.push(1, 1, 1); nor.push(0, 1, 0); } sw.push(0, 0, 1);
      }
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, b = (k + 1) / 6 * 6.283; pos.push(0, 0.03, 0, Math.cos(a) * 0.022, 0.028, Math.sin(a) * 0.022, Math.cos(b) * 0.022, 0.028, Math.sin(b) * 0.022); for (let q = 0; q < 3; q++) { col.push(1, 0.82, 0.2); nor.push(0, 1, 0); sw.push(0); } }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      const fMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 'lily', 0, { LILY: '', NOFLIP: '' });
      const pinks = [C('#ffffff'), C('#fff4f8'), C('#ffc7dc')];
      meshes.lilies = instanced(g, fMat, Math.ceil(Q.lily / 10), (d) => {
        if (!pads.length) return null; const p = pads[Math.floor(R() * pads.length)];
        d.position.set(p[0] + (R() - 0.5) * 0.04, 0.03, p[1] + (R() - 0.5) * 0.04); d.rotation.set(0, R() * 6.28, 0); const bud = R() < 0.25, s = (bud ? 0.4 : 0.55) + R() * 0.17; d.scale.set(bud ? s * 0.55 : s, bud ? s * 1.6 : s, bud ? s * 0.55 : s);
        return pinks[Math.floor(R() * pinks.length)].clone().multiplyScalar(1.15);
      });
      meshes.lilies.renderOrder = 3;
    }
  }

  // ---------- sky, mist, rain, fireflies, dust ----------
  sec(13);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMaterial());
  sky.renderOrder = -10; sky.material.depthTest = false; sky.frustumCulled = false; group.add(sky);
  {
    const geos = [];
    for (const y of [0.3, 0.9]) { const g = new THREE.PlaneGeometry(2200, 520, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); geos.push(g); } // (0.0.85) 2 pale sheets (were 3)
    const acc = new Acc(); geos.forEach((g) => acc.add(g, () => white));
    meshes.mist = new THREE.Mesh(acc.build(), mistMaterial()); meshes.mist.renderOrder = 3; meshes.mist.frustumCulled = false; group.add(meshes.mist);
  }
  {
    const n = Q.rain, seeds = new Float32Array(n * 6), tips = new Float32Array(n * 2), pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const s = [R(), R(), R()]; seeds.set(s, i * 6); seeds.set(s, i * 6 + 3); tips[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 3)); g.setAttribute('tip', new THREE.BufferAttribute(tips, 1));
    meshes.rain = new THREE.LineSegments(g, rainMaterial()); meshes.rain.frustumCulled = false; meshes.rain.renderOrder = 5; group.add(meshes.rain);
  }
  {
    // Q.ffIsle over the island (10 / 15 / 20), the rest spread along both banks; over the island they keep to cover
    // (bushes, trees, reeds) and the water by the shore, the open meadow gets only a few
    sec(14);
    const n = Q.ff, nIsle = Math.min(n, Q.ffIsle ?? Math.round(n / 3)), pos = new Float32Array(n * 3), seeds = new Float32Array(n * 4);
    const nearCover = (x, z) => trunks.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 16) || reedPts.some((r) => (r.x - x) ** 2 + (r.z - z) ** 2 < 9);
    for (let i = 0; i < n; i++) {
      let p = null;
      for (let t = 0; t < 120 && !p; t++) {
        if (i < nIsle) {
          if (R() < 0.3) { // over the water just off the island's shore
            const u = (R() * 2 - 1) * irx * 1.3, v = (R() * 2 - 1) * irz * 1.3, x = u * ca - v * sa, z = zc0 + u * sa + v * ca, e = islandE(x, z);
            if (e > 1.0 && e < 1.2 && H(x, z) < 0) p = new THREE.Vector3(x, 0.3 + R() * 0.8, z);
          } else { const c = randIsland(0.95, 5); if (c && H(c[0], c[1]) > 0.35 && (nearCover(c[0], c[1]) || R() < 0.25)) p = new THREE.Vector3(c[0], H(c[0], c[1]) + 0.4 + R() * 1.2, c[1]); }
        } else { const x = (R() * 2 - 1) * 160, z = mz(x) + (R() < 0.5 ? -1 : 1) * (hwAt(x) + 6 + R() * 20), h = H(x, z); if (h > 0.8) p = new THREE.Vector3(x, h + 0.4 + R() * 1.2, z); }
      }
      if (!p) p = new THREE.Vector3(0, -50, 0);
      pos.set([p.x, p.y, p.z], i * 3); seeds.set([R() + 0.3, R() + 0.3, R() + 0.3, R()], i * 4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    meshes.ff = new THREE.Points(g, pointsMaterial('ff')); meshes.ff.frustumCulled = false; meshes.ff.renderOrder = 6; group.add(meshes.ff);
  }
  {
    sec(15);
    const n = Q.dust, pos = new Float32Array(n * 3), seeds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seeds.set([R(), R(), R(), R()], i * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
    meshes.dust = new THREE.Points(g, pointsMaterial('dust')); meshes.dust.frustumCulled = false; meshes.dust.renderOrder = 6; group.add(meshes.dust);
  }

  // spawn point on east side of the island looking west along the river
  let spawn = null;
  for (let t = 0; t < 400; t++) {
    const c = randIsland(0.72, 5);
    if (c && (!spawn || c[0] > spawn[0]) && trunks.every(([x, z]) => Math.hypot(x - c[0], z - c[1]) > 6)) spawn = c;
  }
  if (!spawn) spawn = [0, zc0];

  WCTX.on = false; WCTX.cur = null;
  return { setFlowerMode, demoKit: () => world_demo && Object.assign({ bushGeo: bushImpGeo, FM }, world_demo), demoPts, bushList, lilyStat: () => world_lilyStat, cliffRoots: () => world_cliffRoots, snakeBank, bar: Object.assign({ q: tbQ, frame: tbFrame, halfW: tbHalfW }, TB), bakeImpostors: (r) => world_bake(r), disposeExtra: () => world_dispose(), group, meshes, sandbar: sbC(), hwAt, SG, N, cliff: { x: cliffX, side: cliffSide, top: cliffTop, off: cliffOff }, horizonEl, horizonMtn, mh, H, Hmesh, Hshore: Hs, islandE, mz, HW, zc0, irx, irz, trunks, rockList, rockReach, flowerPts, reedPts, reedBeds, forestNear, spawn, onIsland, campSpot, islandTrees, snags: snagList, perches: perchList, stoneTop, shadowProxies };
}

export function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
  });
}
export { lerp, sm };
