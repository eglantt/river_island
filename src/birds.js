// Rigged birds for the birds demo (and later the game): mallard drake / duck and a herring gull.
// One SkinnedMesh per bird with rigid bones (each part belongs to one bone): body, neck, head, tail,
// three-part wings (arm, forearm with the secondaries, hand with the primaries), legs (hip, tarsus, webbed foot).
// Bird frame: +x forward, +y up, +z the bird's right.
import * as THREE from 'three';
import { patch } from './shaders.js';

const V3 = THREE.Vector3, C = (h) => new THREE.Color(h), D2R = Math.PI / 180;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

// ---------- geometry helpers (all return { pos:[], col:[], idx:[] } in bone-local space) ----------
function part() { return { pos: [], col: [], idx: [] }; }
function loft(prof, seg, colFn, P = part()) { // prof: [x, half-height, half-width, centre y]
  const b0 = P.pos.length / 3;
  prof.forEach(([x, hy, hz, cy]) => {
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, y = cy + Math.sin(a) * hy, z = Math.cos(a) * hz;
      P.pos.push(x, y, z); const c = colFn(x, y, z, Math.sin(a), Math.cos(a)); P.col.push(c.r, c.g, c.b);
    }
  });
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < seg; i++) { const a = b0 + j * (seg + 1) + i, b = a + seg + 1; P.idx.push(a, b, a + 1, a + 1, b, b + 1); }
  // close both ends with fans
  for (const [j, flip] of [[0, true], [prof.length - 1, false]]) {
    const [x, , , cy] = prof[j], c0 = P.pos.length / 3; P.pos.push(x, cy, 0); const c = colFn(x, cy, 0, 0, 0); P.col.push(c.r, c.g, c.b);
    for (let i = 0; i < seg; i++) { const a = b0 + j * (seg + 1) + i; if (flip) P.idx.push(c0, a + 1, a); else P.idx.push(c0, a, a + 1); }
  }
  return P;
}
function ellipsoid(cx, cy, cz, rx, ry, rz, colFn, P = part(), seg = 12) {
  const prof = []; for (let k = 0; k <= 8; k++) { const t = -1 + 2 * k / 8, w = Math.sqrt(Math.max(0, 1 - t * t)); prof.push([cx + t * rx, Math.max(1e-3, ry * w), Math.max(1e-3, rz * w), cy]); }
  const b = P.pos.length / 3; loft(prof, seg, colFn, P); for (let i = b; i < P.pos.length / 3; i++) P.pos[i * 3 + 2] += cz; return P;
}
function tube(p0, p1, r0, r1, col, P = part(), seg = 6) { // a tapered cylinder between two points
  const a = new V3(...p0), b = new V3(...p1), d = b.clone().sub(a), L = d.length(); d.normalize();
  const u = Math.abs(d.y) < 0.9 ? new V3(0, 1, 0).cross(d).normalize() : new V3(1, 0, 0).cross(d).normalize(), v = d.clone().cross(u);
  const b0 = P.pos.length / 3;
  for (const [q, r] of [[a, r0], [b, r1]]) for (let i = 0; i <= seg; i++) { const t = i / seg * Math.PI * 2, o = u.clone().multiplyScalar(Math.cos(t) * r).addScaledVector(v, Math.sin(t) * r).add(q); P.pos.push(o.x, o.y, o.z); P.col.push(col.r, col.g, col.b); }
  for (let i = 0; i < seg; i++) { const x = b0 + i, y = x + seg + 1; P.idx.push(x, y, x + 1, x + 1, y, y + 1); }
  return P;
}
// a feather panel along the bone's +z axis: stations [z, lead x, trail x]; two layers (upper/lower colours)
function panel(st, topFn, botFn, yoff = 0, P = part()) {
  for (const [side, fn] of [[1, topFn], [-1, botFn]]) {
    const b0 = P.pos.length / 3;
    for (const [z, x0, x1] of st) for (const x of [x0, x1]) { P.pos.push(x, yoff + side * 0.0015, z); const c = fn(x, z, (x0 - x) / Math.max(1e-4, x0 - x1)); P.col.push(c.r, c.g, c.b); }
    for (let i = 0; i < st.length - 1; i++) { const a = b0 + i * 2; if (side > 0) P.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else P.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return P;
}
function tri(P, pts, col) { const b = P.pos.length / 3; for (const p of pts) { P.pos.push(...p); P.col.push(col.r, col.g, col.b); } P.idx.push(b, b + 1, b + 2, b, b + 2, b + 1); }
function foot(L, col, web, P = part()) { // three front toes with webs, flat on y = 0, pointing +x; small hind toe
  const toes = [-32, 0, 32].map((a) => [Math.cos(a * D2R) * L, 0, Math.sin(a * D2R) * L]);
  for (const t of toes) tube([0, 0.003, 0], [t[0], 0.002, t[2]], 0.0045, 0.002, col, P, 4);
  tri(P, [[0, 0.002, 0], toes[0].map((v, i) => (i === 1 ? 0.002 : v * 0.92)), toes[1].map((v, i) => (i === 1 ? 0.002 : v * 0.92))], web);
  tri(P, [[0, 0.002, 0], toes[1].map((v, i) => (i === 1 ? 0.002 : v * 0.92)), toes[2].map((v, i) => (i === 1 ? 0.002 : v * 0.92))], web);
  tube([0, 0.004, 0], [-L * 0.25, 0.006, 0], 0.003, 0.0015, col, P, 4);
  return P;
}

// ---------- species ----------
function duckSpec(drake) {
  const grey = C('#a9a59c'), greyD = C('#7d776c'), chest = C('#6b3a24'), black = C('#151515'), white = C('#efece4'), green = C('#1d5a35'), green2 = C('#2f7a48');
  const fB = C('#8a6a48'), fD = C('#5a4430'), fL = C('#b39470'), bill = drake ? C('#d6c13c') : C('#c27b38'), leg = C('#e8842c'), legW = C('#d4742a');
  const spec = C('#3b4fb0');
  const body = (x, y, z, s) => {
    if (!drake) { const m = hash(Math.round(x * 60), Math.round(y * 60), Math.round(z * 60)); return (s > 0.3 ? fD : fB).clone().lerp(fL, m * 0.5 + (s < -0.4 ? 0.35 : 0)); }
    if (x < -0.15) return s < -0.2 ? greyD : black;            // black rump / under-tail
    if (x > 0.06) return s < 0.75 ? chest : greyD;              // chestnut breast
    return s > 0.55 ? greyD : grey.clone().lerp(white, s < -0.5 ? 0.3 : 0); // grey flanks, darker back
  };
  const headC = (x, y, z) => {
    if (!drake) { if (Math.abs(y - 0.008) < 0.006 && x > -0.01) return fD; return fB.clone().lerp(fL, 0.4 + 0.3 * hash(x * 90, y * 90, z * 90)); }
    return green.clone().lerp(green2, sm(-0.02, 0.03, y + z * 0.3));
  };
  return {
    kind: drake ? 'drake' : 'duck', len: 0.58,
    bones: { neck: [0.12, 0.04, 0], head: [0.025, 0.11, 0], tail: [-0.2, 0.012, 0], sh: [0.05, 0.045, 0.045], hum: 0.06, fore: 0.11, hand: 0.22,
      hip: [-0.02, -0.025, 0.04], thigh: 0.045, tars: 0.045, toe: 0.055 },
    build(add) {
      add('root', loft([[-0.25, 0.012, 0.02, 0.02], [-0.2, 0.045, 0.06, 0.01], [-0.1, 0.065, 0.085, 0], [0.0, 0.07, 0.088, -0.003], [0.08, 0.066, 0.075, 0.0], [0.14, 0.05, 0.05, 0.015], [0.17, 0.03, 0.03, 0.03]], 14, body));
      const nc = drake ? (x, y) => (y > 0.075 ? green : y > 0.063 ? white : chest) : (x, y) => fB.clone().lerp(fL, 0.3 + 0.2 * Math.sin(y * 200));
      add('neck', tube([0, -0.015, 0], [0.025, 0.115, 0], 0.034, 0.026, C('#888')), (x, y) => nc(x, y));
      const H = part(); ellipsoid(0.012, 0.008, 0, 0.045, 0.035, 0.03, headC, H);
      // bill: flat, broad, slightly spatulate
      const bp = H.pos.length / 3, bc = bill;
      [[0.045, 0.012, 0.016], [0.045, 0.012, -0.016], [0.045, -0.01, 0.016], [0.045, -0.01, -0.016], [0.1, -0.002, 0.014], [0.1, -0.002, -0.014], [0.1, -0.01, 0.013], [0.1, -0.01, -0.013]].forEach((p) => { H.pos.push(...p); H.col.push(bc.r, bc.g, bc.b); });
      H.idx.push(bp, bp + 4, bp + 1, bp + 1, bp + 4, bp + 5, bp + 2, bp + 3, bp + 6, bp + 3, bp + 7, bp + 6, bp, bp + 2, bp + 4, bp + 2, bp + 6, bp + 4, bp + 1, bp + 5, bp + 3, bp + 3, bp + 5, bp + 7, bp + 4, bp + 6, bp + 5, bp + 5, bp + 6, bp + 7);
      for (const sd of [-1, 1]) ellipsoid(0.03, 0.014, sd * 0.026, 0.006, 0.006, 0.004, () => C('#0c0b0a'), H, 6);
      add('head', H);
      // tail: short fan; the drake has curled black central feathers
      const T = panel([[-0.045, 0.0, -0.075], [0, 0.0, -0.085], [0.045, 0.0, -0.075]].map(([z, a, b]) => [z, a, b]), () => (drake ? C('#d8d4cc') : fB), () => (drake ? C('#cfcac0') : fL));
      if (drake) tube([-0.02, 0.01, 0], [-0.03, 0.045, 0], 0.006, 0.003, black, T, 4);
      add('tail', T);
      // wings (right side; mirrored for the left): humerus with tertials, forearm with secondaries (speculum), hand with primaries
      const up = drake ? C('#8f8a80') : fB, upD = drake ? C('#6e6a62') : fD, under = C('#e6e3dc');
      add('hum', panel([[0, 0.02, -0.05], [0.06, 0.02, -0.075]], (x, z) => (drake ? C('#6e5a44') : fD), () => under, 0));
      add('fore', panel([[0, 0.02, -0.09], [0.055, 0.02, -0.1], [0.11, 0.015, -0.1]], (x, z, t) => (t > 0.86 || (t > 0.42 && t < 0.5) ? C('#f2f0ea') : t > 0.5 ? spec : up), () => under, 0.004));
      add('hand', panel([[0, 0.015, -0.095], [0.08, 0.012, -0.085], [0.15, 0.006, -0.06], [0.2, -0.004, -0.035], [0.22, -0.012, -0.02]], (x, z, t) => (t > 0.45 ? upD : up), () => under, 0.008));
      add('knee', tube([0, 0, 0], [0, -0.045, 0], 0.0065, 0.0055, leg));
      add('foot', foot(0.05, leg, legW));
    },
  };
}
function gullSpec() {
  const white = C('#f2f1ec'), grey = C('#a7aeb6'), greyD = C('#8d949c'), black = C('#1b1b1c'), eye = C('#e8d24a'), bill = C('#e9c23a'), red = C('#c8352a'), leg = C('#e3a7a0'), legW = C('#d49790');
  return {
    kind: 'gull', len: 0.6,
    bones: { neck: [0.12, 0.035, 0], head: [0.035, 0.05, 0], tail: [-0.25, 0.012, 0], sh: [0.05, 0.05, 0.04], hum: 0.1, fore: 0.18, hand: 0.4,
      hip: [-0.04, -0.03, 0.035], thigh: 0.05, tars: 0.065, toe: 0.06 },
    build(add) {
      add('root', loft([[-0.3, 0.012, 0.012, 0.01], [-0.22, 0.04, 0.045, 0.0], [-0.12, 0.065, 0.07, 0], [-0.02, 0.078, 0.08, -0.005], [0.07, 0.07, 0.068, 0], [0.13, 0.05, 0.048, 0.02]], 14, (x, y, z, s) => (s > 0.6 && x > -0.17 && x < 0.09 ? grey : white)));
      add('neck', tube([-0.01, -0.005, 0], [0.03, 0.05, 0], 0.045, 0.036, white));
      const H = part(); ellipsoid(0.02, 0.01, 0, 0.05, 0.04, 0.037, () => white, H);
      for (const sd of [-1, 1]) ellipsoid(0.04, 0.022, sd * 0.031, 0.006, 0.006, 0.004, () => eye, H, 6);
      const b0 = H.pos.length / 3, y0 = 0.0;
      [[0.06, y0 + 0.012, 0.011], [0.06, y0 + 0.012, -0.011], [0.06, y0 - 0.014, 0.011], [0.06, y0 - 0.014, -0.011], [0.125, y0 + 0.0, 0.004], [0.125, y0 + 0.0, -0.004], [0.12, y0 - 0.012, 0.003], [0.12, y0 - 0.012, -0.003], [0.135, y0 - 0.008, 0]]
        .forEach((p, i) => { H.pos.push(...p); const c = i === 6 || i === 7 ? red : bill; H.col.push(c.r, c.g, c.b); });
      H.idx.push(b0, b0 + 4, b0 + 1, b0 + 1, b0 + 4, b0 + 5, b0 + 2, b0 + 3, b0 + 6, b0 + 3, b0 + 7, b0 + 6, b0, b0 + 2, b0 + 4, b0 + 2, b0 + 6, b0 + 4, b0 + 1, b0 + 5, b0 + 3, b0 + 3, b0 + 5, b0 + 7, b0 + 4, b0 + 8, b0 + 5, b0 + 6, b0 + 7, b0 + 8, b0 + 4, b0 + 6, b0 + 8, b0 + 5, b0 + 8, b0 + 7);
      add('head', H);
      const T = panel([[-0.065, 0, -0.1], [0, 0, -0.12], [0.065, 0, -0.1]], () => white, () => white);
      add('tail', T);
      add('hum', panel([[0, 0.03, -0.09], [0.1, 0.035, -0.12]], () => grey, () => white, 0));
      add('fore', panel([[0, 0.035, -0.15], [0.09, 0.035, -0.16], [0.18, 0.03, -0.15]], (x, z, t) => (t > 0.85 ? white : grey), () => white, 0.004));
      add('hand', panel([[0, 0.03, -0.15], [0.12, 0.026, -0.13], [0.24, 0.012, -0.1], [0.32, -0.005, -0.065], [0.38, -0.02, -0.035], [0.4, -0.03, -0.02]],
        (x, z, t) => { if (z > 0.25) { const m = Math.abs(z - 0.35) < 0.02 && t > 0.3 && t < 0.7; return m ? white : black; } return t > 0.85 ? white : greyD; }, (x, z) => (z > 0.3 ? C('#3a3a3a') : white), 0.008));
      add('knee', tube([0, 0.02, 0], [0, -0.065, 0], 0.006, 0.0045, leg));
      add('foot', foot(0.058, leg, legW));
    },
  };
}

// ---------- rig ----------
export function createBird(kind) {
  const S = kind === 'gull' ? gullSpec() : duckSpec(kind === 'drake'), B = S.bones;
  const bones = {}, list = [];
  const mk = (name, parent, p) => { const b = new THREE.Bone(); b.name = name; b.position.set(...p); if (parent) bones[parent].add(b); bones[name] = b; list.push(b); return b; };
  mk('root', null, [0, 0, 0]); mk('neck', 'root', B.neck); mk('head', 'neck', B.head); mk('tail', 'root', B.tail);
  for (const sd of [1, -1]) {
    const s = sd > 0 ? 'R' : 'L';
    mk('sh' + s, 'root', [B.sh[0], B.sh[1], sd * B.sh[2]]); mk('el' + s, 'sh' + s, [0, 0, sd * B.hum]); mk('wr' + s, 'el' + s, [0, 0, sd * B.fore]);
    mk('hip' + s, 'root', [B.hip[0], B.hip[1], sd * B.hip[2]]); mk('knee' + s, 'hip' + s, [0, -B.thigh, 0]); mk('foot' + s, 'knee' + s, [0, -B.tars, 0]);
  }
  bones.root.updateMatrixWorld(true);
  const pos = [], col = [], idx = [], si = [], sw = [];
  const put = (boneName, P, mirror) => {
    const bi = list.indexOf(bones[boneName]), M = bones[boneName].matrixWorld, b0 = pos.length / 3, v = new V3();
    for (let i = 0; i < P.pos.length; i += 3) { v.set(P.pos[i], P.pos[i + 1], mirror ? -P.pos[i + 2] : P.pos[i + 2]).applyMatrix4(M); pos.push(v.x, v.y, v.z); si.push(bi, 0, 0, 0); sw.push(1, 0, 0, 0); }
    col.push(...P.col);
    for (let i = 0; i < P.idx.length; i += 3) { if (mirror) idx.push(b0 + P.idx[i], b0 + P.idx[i + 2], b0 + P.idx[i + 1]); else idx.push(b0 + P.idx[i], b0 + P.idx[i + 1], b0 + P.idx[i + 2]); }
  };
  const wingMap = { hum: 'sh', fore: 'el', hand: 'wr', knee: 'knee', foot: 'foot' };
  S.build((name, P, colFn) => {
    if (colFn) for (let i = 0; i < P.pos.length / 3; i++) { const c = colFn(P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]); P.col[i * 3] = c.r; P.col[i * 3 + 1] = c.g; P.col[i * 3 + 2] = c.b; }
    if (wingMap[name]) { put(wingMap[name] + 'R', P, false); put(wingMap[name] + 'L', P, true); } else put(name, P, false);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'bird', 0);
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.add(bones.root); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.frustumCulled = false; mesh.castShadow = true;
  const rest = {}; for (const b of list) rest[b.name] = b.position.clone();
  return { mesh, bones, kind: S.kind, spec: S, rest, setPose: (p) => setPose(bones, S, p), dispose: () => { g.dispose(); mat.dispose(); } };
}

// ---------- pose ----------
// p: { pitch, roll, neckP, neckY, headP, headY, headR, tailP, spread (0 folded .. 1 open), flap (-1..1), flex (wing bend in upstroke 0..1),
//      wingRaise (both wings up, 0..1), legs: [{hip, knee, foot}, {..}] (right, left; radians), tuck (0..1 legs folded back in flight) }
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), ax = { x: new V3(1, 0, 0), y: new V3(0, 1, 0), z: new V3(0, 0, 1) };
function setPose(bn, S, p) {
  bn.root.rotation.set(p.roll || 0, 0, p.pitch || 0, 'XZY');
  bn.neck.rotation.set(0, p.neckY || 0, p.neckP || 0, 'YZX');
  bn.head.rotation.set(p.headR || 0, p.headY || 0, p.headP || 0, 'YZX');
  bn.tail.rotation.set(0, 0, p.tailP || 0);
  const s = Math.min(1, Math.max(0, p.spread ?? 0)), flap = (p.flap || 0) * s, flex = p.flex || 0, raise = p.wingRaise || 0;
  for (const sd of [1, -1]) {
    const k = sd > 0 ? 'R' : 'L';
    // shoulder: fold back (yaw), flap / raise (about the body axis), roll the panel onto the flank when folded
    const yaw = sd * mix(-98, -8 - 14 * flex, s) * D2R, fl = -sd * (flap * 0.95 + raise * 1.25), roll = mix(S.kind === 'gull' ? -22 : -30, 0, s) * D2R; // folded: the feathers lie on the upper flank and the back
    q1.setFromAxisAngle(ax.y, yaw); q2.setFromAxisAngle(ax.x, fl); q3.setFromAxisAngle(ax.z, roll);
    bn['sh' + k].quaternion.copy(q1).multiply(q2).multiply(q3);
    // the forearm folds back over the arm and the hand back again (zig-zag), each turning over about the chord axis,
    // so all the feathers keep trailing backward along the body
    q1.setFromAxisAngle(ax.x, mix(Math.PI, 0, s)); q2.setFromAxisAngle(ax.y, sd * 30 * flex * D2R);
    bn['el' + k].quaternion.copy(q1).multiply(q2);
    q1.setFromAxisAngle(ax.x, mix(Math.PI, 0, s)); q2.setFromAxisAngle(ax.y, -sd * 55 * flex * D2R); q3.setFromAxisAngle(ax.z, flex * 0.3);
    bn['wr' + k].quaternion.copy(q1).multiply(q2).multiply(q3);
  }
  const legs = p.legs || [{}, {}], tuck = p.tuck || 0;
  [['R', legs[0] || {}], ['L', legs[1] || {}]].forEach(([k, L]) => {
    bn['hip' + k].rotation.set(0, 0, mix(L.hip || 0, -1.35, tuck));
    bn['knee' + k].rotation.set(0, 0, mix(L.knee || 0, -0.4, tuck));
    bn['foot' + k].rotation.set(0, 0, mix(L.foot || 0, -1.2, tuck));
  });
}
// lowest point of the feet below the root (after setPose; root at the origin, before world placement)
export function footDrop(bird) {
  bird.mesh.updateMatrixWorld(true);
  const v = new V3(); let m = 0;
  for (const k of ['R', 'L']) { v.setFromMatrixPosition(bird.bones['foot' + k].matrixWorld); bird.mesh.worldToLocal(v); m = Math.min(m, v.y); }
  return m;
}

// ---------- actions ----------
// every action is a function of its own time t (s) -> { x, y, z (stage frame: +x along the path), yaw, pose, ground (bool),
// splash: [x, z, size] once at its moment }. The stage frame starts at the action's start point.
export const ACTIONS = {
  drake: ['swim', 'stand', 'walk', 'takeoff', 'fly', 'landWater', 'landGround', 'sleep', 'shake'],
  gull: ['swim', 'stand', 'walk', 'takeoffGround', 'takeoffWater', 'fly', 'landGround', 'landWater', 'sleep', 'stretch'],
};
ACTIONS.duck = ACTIONS.drake;
export const ACTION_NAMES = { swim: 'Плывёт', stand: 'Стоит на берегу', walk: 'Идёт', takeoff: 'Взлёт с воды', takeoffGround: 'Взлёт с земли', takeoffWater: 'Взлёт с воды (разбег)',
  fly: 'Летит', landWater: 'Садится на воду', landGround: 'Садится на землю', sleep: 'Спит', shake: 'Отряхивается', stretch: 'Потягивается (крылья вверх)' };
export const DUR = { swim: 8, stand: 9, walk: 7, takeoff: 3.2, takeoffGround: 3.2, takeoffWater: 3.6, fly: 9, landWater: 4.2, landGround: 4.2, sleep: 7, shake: 3, stretch: 4 };
export const BIRD_DEF = { size: 1, flapK: 1, flapAmp: 1, walkK: 1, sway: 1, headBob: 1, waterLine: 0, takeoffK: 1, brakeK: 1, foldTime: 0.7, glide: 1 };

export function actionState(kind, act, t, P) {
  const gull = kind === 'gull', TAU = Math.PI * 2;
  const st = { x: 0, y: 0, z: 0, yaw: 0, ground: false, water: false, splash: null, pose: { spread: 0, legs: [{}, {}] } }, p = st.pose;
  const floatY = (gull ? 0.05 : 0.035) + P.waterLine * 0.01;
  const flapHz = (gull ? 2.8 : 6.0) * P.flapK, amp = (gull ? 0.62 : 0.95) * P.flapAmp;
  const flapAt = (tt, hz = flapHz, a = amp) => { const ph = TAU * hz * tt; p.spread = 1; p.flap = Math.sin(ph) * a; p.flex = Math.max(0, Math.cos(ph)) * 0.7; };
  const stepLegs = (ph, a = gull ? 0.42 : 0.5) => {
    for (const [i, o] of [[0, 0], [1, Math.PI]]) { const s = Math.sin(ph + o), lift = Math.max(0, Math.cos(ph + o)); p.legs[i] = { hip: a * s, knee: -0.7 * lift, foot: -(a * s) + 0.5 * lift }; }
  };
  const paddle = (tt) => { for (const [i, o] of [[0, 0], [1, Math.PI]]) { const s = Math.sin(TAU * 1.4 * tt + o); p.legs[i] = { hip: -0.9 + 0.45 * s, knee: -0.6, foot: -0.4 + 0.6 * s }; } };
  const glance = (tt) => { p.headY = 0.55 * Math.sin(tt * 0.9) * Math.sin(tt * 0.37 + 1.0); p.headP = 0.08 * Math.sin(tt * 0.6); };
  switch (act) {
    case 'swim': {
      const R = 1.3, w = (gull ? 0.28 : 0.3) / R, a = w * t;
      st.x = R * Math.sin(a); st.z = R * (1 - Math.cos(a)); st.yaw = -a; st.y = floatY + 0.006 * Math.sin(TAU * 1.4 * t); st.water = true;
      paddle(t); p.neckP = (gull ? -0.05 : 0) + 0.06 * P.headBob * Math.sin(TAU * 1.4 * t); glance(t); p.pitch = gull ? 0.04 : 0.02; break;
    }
    case 'stand': {
      st.ground = true; p.pitch = gull ? 0.0 : 0.12; glance(t);
      if (gull) p.neckP = -0.25; // the neck drawn in
      const pr = sm(4, 4.6, t) * (1 - sm(6.6, 7.2, t)); // preening
      p.neckY = (gull ? 1.9 : 2.2) * pr; p.neckP = (p.neckP || 0) - 0.5 * pr; p.headP = mix(p.headP, -0.9, pr); p.headY = mix(p.headY, 0.3 * Math.sin(t * 9), pr);
      const sh = Math.sin(t * 0.8) * 0.03; p.legs = [{ hip: sh }, { hip: -sh }]; break;
    }
    case 'walk': {
      const hz = (gull ? 1.8 : 2.4) * P.walkK, ph = TAU * hz * t; st.ground = true;
      st.x = (gull ? 0.45 : 0.25) * P.walkK * t; stepLegs(ph);
      p.roll = (gull ? 0.04 : 0.13) * P.sway * Math.sin(ph); st.yaw = (gull ? 0.02 : 0.07) * P.sway * Math.sin(ph); p.pitch = gull ? 0.0 : 0.1;
      p.neckP = (gull ? -0.2 : 0) + (gull ? 0.16 : 0.05) * P.headBob * Math.sin(2 * ph); p.headP = -0.6 * (p.neckP - (gull ? -0.2 : 0)); break;
    }
    case 'takeoff': case 'takeoffGround': case 'takeoffWater': {
      const run = act === 'takeoffWater' ? 1.2 : act === 'takeoffGround' ? 0.6 : 0.2, k = P.takeoffK;
      const u = Math.max(0, t - run);
      if (act === 'takeoff') { // a dabbling duck springs straight up off the water
        st.y = floatY + 2.6 * (1 - Math.exp(-u * 1.5 * k)); st.x = 0.4 * u + 0.9 * u * u * k; p.pitch = 0.75 * Math.exp(-u * 1.2) + 0.1 * sm(0, 0.2, u);
        if (t >= 0.18 && t < 0.24) st.splash = [0, 0, 1.2];
        st.water = u <= 0.05;
      } else {
        const hz = 3.4 * P.walkK, ph = TAU * hz * t;
        st.x = (act === 'takeoffWater' ? 1.6 : 1.2) * t * k + 1.8 * u * u * k; st.y = (act === 'takeoffWater' ? floatY + 0.03 : 0) + 2.4 * (1 - Math.exp(-u * 1.2 * k));
        if (t < run + 0.15) { stepLegs(ph, 0.6); if (act === 'takeoffWater' && Math.sin(ph) > 0.97) st.splash = [st.x, 0, 0.35]; }
        p.pitch = 0.25 * sm(0, 0.3, t) - 0.1 * sm(run, run + 1, t); st.ground = act === 'takeoffGround' && u === 0; st.water = act === 'takeoffWater' && u === 0;
      }
      flapAt(t, flapHz * 1.25, Math.min(1.25, amp * 1.35)); p.spread = sm(0, 0.25, t);
      p.tuck = sm(run + 0.4, run + 1.0, t); p.neckP = -0.15 * sm(run, run + 0.8, t); break;
    }
    case 'fly': {
      const R = gull ? 14 : 9, v = gull ? 9 : 11, a = v / R * t;
      st.x = R * Math.sin(a); st.z = R * (1 - Math.cos(a)); st.yaw = -a; st.y = gull ? 6 : 3.5; p.roll = gull ? 0.3 : 0.22;
      flapAt(t); p.tuck = 1; p.neckP = -0.12; p.pitch = 0.03;
      if (gull) { const glide = sm(0.4, 0.6, Math.sin(t * TAU / 8) * 0.5 + 0.5) * P.glide; p.flap *= 1 - glide; p.flex *= 1 - glide; p.wingRaise = 0.06 * glide; st.y += 0.25 * Math.sin(t * 0.7); }
      break;
    }
    case 'landWater': case 'landGround': {
      const T0 = 1.8, toWater = act === 'landWater', u = Math.min(1, t / T0), k = P.brakeK, after = Math.max(0, t - T0);
      const baseY = toWater ? floatY : 0;
      st.x = -7 * Math.pow(1 - u, 1.25) + (toWater ? 0.9 : 0.3) * (1 - Math.exp(-after * 3.5 * k));
      st.y = baseY + 2.6 * Math.pow(1 - u, 1.7);
      p.pitch = 0.1 + 0.45 * sm(0.55, 1, u) * k * (1 - sm(0.1, 0.6, after));
      const fold = sm(0.05 + (gull ? 0.35 : 0), 0.05 + (gull ? 0.35 : 0) + P.foldTime, after);
      if (t < T0 + 0.1) { flapAt(t, flapHz * 0.55, amp * (0.35 + 0.5 * sm(0.6, 1, u))); p.wingRaise = 0.25 * sm(0.7, 1, u); }
      else { p.spread = 1 - fold; p.flap = 0; p.wingRaise = gull ? 1 - sm(0.3, 0.6, after) : 0.2 * (1 - fold); }
      p.tuck = 1 - sm(0.45, 0.8, u);
      const legsF = toWater ? 0.9 : 0.25; p.legs = [{ hip: legsF * sm(0.5, 0.9, u) * (1 - sm(0, 0.5, after)) }, { hip: legsF * sm(0.5, 0.9, u) * (1 - sm(0, 0.5, after)) }];
      if (toWater && after > 0.3) paddle(t);
      if (!toWater && after > 0 && after < 0.6) stepLegs(TAU * 2.5 * after, 0.35);
      if (t >= T0 && t < T0 + 0.07 && toWater) st.splash = [st.x, 0, 1];
      st.ground = !toWater && after > 0; st.water = toWater && after > 0; p.neckP = -0.1 * (1 - sm(0, 1, after)); break;
    }
    case 'sleep': {
      st.water = !gull; st.ground = gull; if (st.water) st.y = floatY + 0.004 * Math.sin(t * 1.3);
      const k2 = sm(0, 1.2, t); p.neckY = 2.7 * k2; p.neckP = (gull ? -0.4 : -0.7) * k2; p.headP = -0.4 * k2; p.headR = 0.3 * k2; p.pitch = gull ? 0 : 0.03;
      if (gull) p.legs = [{ hip: 0 }, { hip: -0.2, knee: -1.6, foot: 0.8 }]; else paddle(t * 0.15);
      break;
    }
    case 'shake': {
      st.water = true; st.y = floatY; const e = Math.exp(-t * 1.3) * sm(0, 0.15, t);
      p.roll = 0.35 * e * Math.sin(t * 34); p.headR = 0.6 * e * Math.sin(t * 34 + 1); p.spread = 0.35 * e; p.flap = 0.5 * Math.sin(t * 30); p.tailP = 0.3 * e * Math.sin(t * 40);
      paddle(t); break;
    }
    case 'stretch': {
      st.ground = true; const r = sm(0.5, 1.1, t) * (1 - sm(2.6, 3.3, t));
      p.spread = r; p.wingRaise = 1.2 * r; p.flap = 0; p.neckP = -0.25 + 0.2 * r; p.pitch = 0.1 * r; break;
    }
  }
  return st;
}
