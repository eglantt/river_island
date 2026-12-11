import * as THREE from 'three';

// Fish models: common carp (sazan, ~50 cm) and roach (~25 cm).
// Local frame: x along the body (snout at +x), y up, z to the side. The fish swims by a travelling wave along the body,
// computed on the GPU: per instance a phase, an amplitude and a bend (turning); nothing jerks, the wave just changes
// its pace and size. One InstancedMesh per kind.

// side profiles measured off photos (11.12): u = 0 at the snout .. 1 at the tail base;
// [u, half height, centre y, half width] as fractions of the length L (snout to tail base)
const CARP = {
  L: 0.5,
  prof: [[0, 0.016, 0.0, 0.012], [0.05, 0.05, 0.014, 0.03], [0.1, 0.08, 0.026, 0.045], [0.17, 0.108, 0.037, 0.057], [0.25, 0.134, 0.042, 0.066],
    [0.35, 0.155, 0.043, 0.072], [0.45, 0.166, 0.046, 0.075], [0.55, 0.162, 0.042, 0.073], [0.65, 0.144, 0.035, 0.065], [0.75, 0.116, 0.028, 0.053],
    [0.85, 0.085, 0.025, 0.038], [0.93, 0.064, 0.026, 0.026], [1.0, 0.058, 0.033, 0.014]],
  head: 0.245, scale: 1 / 34, eyeU: 0.095, eyeY: 0.034, eyeR: 0.017,
  col: { back: '#3e3622', flank: '#a08a4e', flank2: '#c8aa62', gold: '#d2a63a', belly: '#eadcc4', head: '#57552f', cheek: '#8b7c4c', lip: '#c09a72', rim: 0.78 },
  eye: '#c49a3a',
  fins: {
    dorsal: { from: 0.44, to: 0.9, front: 0.12, back: 0.035, tipBack: 0.02, base: '#4a4236', tip: '#5a5044' },
    caudal: { top: ['#5a4a38', '#3a2c22'], bottom: ['#c8441e', '#e04a24'], root: '#6a5a40' },
    anal: { from: 0.78, to: 0.84, h: 0.14, base: '#d4502a', tip: '#e86a3a' },
    pelvic: { u: 0.45, len: 0.13, drop: 0.15, base: '#d6a888', tip: '#f2c6a2' },
    pect: { u: 0.26, len: 0.2, drop: 0.07, base: '#b89478', tip: '#d8b498' },
  },
  barbels: true,
};
const ROACH = {
  L: 0.25,
  prof: [[0, 0.018, 0.018, 0.012], [0.08, 0.058, 0.014, 0.032], [0.18, 0.105, 0.004, 0.05], [0.3, 0.152, -0.013, 0.06], [0.42, 0.162, -0.019, 0.062],
    [0.55, 0.151, -0.026, 0.058], [0.68, 0.118, -0.035, 0.047], [0.8, 0.079, -0.039, 0.034], [0.9, 0.053, -0.029, 0.024], [1.0, 0.051, -0.02, 0.013]],
  head: 0.2, scale: 1 / 54, eyeU: 0.075, eyeY: 0.012, eyeR: 0.03,
  col: { back: '#2b3a40', flank: '#8d999c', flank2: '#c3cacc', gold: '#c3cacc', belly: '#f2f2ee', head: '#6d7a7c', cheek: '#b8c0c0', lip: '#a8a6a0', rim: 0.42 },
  eye: '#e0461e',
  fins: {
    dorsal: { from: 0.55, to: 0.74, front: 0.16, back: 0.04, tipBack: 0.03, base: '#8a6a48', tip: '#c47a3a' },
    caudal: { top: ['#8a7058', '#c47e3e'], bottom: ['#8a7058', '#c87a3a'], root: '#8a8a80', k: 0.95, yk: 1.05 },
    anal: { from: 0.7, to: 0.8, h: 0.09, base: '#d85a2a', tip: '#e8703a' },
    pelvic: { u: 0.48, len: 0.11, drop: 0.09, base: '#d8582a', tip: '#ea7040' },
    pect: { u: 0.2, len: 0.16, drop: 0.06, base: '#c87040', tip: '#e08a50' },
  },
  barbels: false,
};
// outlines traced off the photos (11.12): body profile, tail, dorsal, anal and pelvic fins as (u, y) in units of L
// (u along the body from the snout, y up from the snout level), the eye position
const TRACED = {"carp":{"prof":[[0,0.0014,-0.0004,0.0007],[0.03,0.0395,-0.0085,0.0182],[0.07,0.0565,0.0007,0.026],[0.12,0.0803,0.0103,0.037],[0.18,0.107,0.0213,0.0492],[0.25,0.1411,0.0299,0.0649],[0.33,0.1614,0.0295,0.0742],[0.42,0.1769,0.0332,0.0814],[0.52,0.1831,0.0347,0.0842],[0.62,0.1769,0.0336,0.0814],[0.72,0.1587,0.0296,0.073],[0.8,0.1344,0.0255,0.0618],[0.87,0.1061,0.0208,0.0488],[0.93,0.069,0.0018,0.0317],[1.0,0.07038000000000001,0.0018,0.02536]],"tail":[[1.1867,0.1689],[1.1604,0.1667],[1.117,0.1518],[0.9719,0.075],[0.9542,0.0707],[0.93,0.0707],[0.93,-0.0672],[0.9613,-0.0729],[0.9805,-0.0857],[1.0111,-0.1155],[1.0793,-0.1717],[1.1269,-0.2009],[1.1511,-0.2115],[1.171,-0.2065],[1.1838,-0.1845],[1.1888,-0.1568],[1.1845,-0.1226],[1.1668,-0.0878],[1.1198,-0.0252],[1.1163,-0.0174],[1.1156,0.0032],[1.1831,0.0743],[1.2073,0.1099],[1.2087,0.1312],[1.2052,0.1518],[1.1988,0.1632]],"root":[0.93,0.0018],"dorsal":[[0.4458,0.2158],[0.4934,0.2193],[0.5631,0.2186],[0.6662,0.2044],[0.7686,0.1746],[0.8788,0.1262],[0.8788,0.1589],[0.8745,0.1632],[0.8753,0.1703],[0.8561,0.176],[0.8553,0.1845],[0.839,0.1859],[0.8319,0.1966],[0.8219,0.1966],[0.8177,0.2023],[0.8006,0.2058],[0.7921,0.2122],[0.7778,0.2122],[0.7707,0.2186],[0.7558,0.2179],[0.748,0.2257],[0.7338,0.2236],[0.7252,0.2307],[0.711,0.2279],[0.706,0.235],[0.6911,0.2336],[0.6804,0.2414],[0.6676,0.2385],[0.6577,0.2457],[0.6428,0.2421],[0.6328,0.2499],[0.6172,0.2478],[0.6079,0.2563],[0.5894,0.2563],[0.5823,0.2627],[0.5823,0.2713],[0.5645,0.2713],[0.5688,0.289],[0.5638,0.294],[0.5581,0.294],[0.5553,0.3061],[0.5361,0.3196],[0.5254,0.321],[0.5055,0.3132],[0.492,0.2976],[0.4842,0.2954]],"anal":[[0.8596,-0.0921],[0.7494,-0.1234],[0.7615,-0.149],[0.7963,-0.2044],[0.8134,-0.2215],[0.8347,-0.2321],[0.8454,-0.2307],[0.8504,-0.2265],[0.861,-0.2051],[0.8589,-0.1916],[0.8689,-0.176],[0.8674,-0.1625],[0.8781,-0.1468],[0.8753,-0.1347],[0.8838,-0.129],[0.8881,-0.1141],[0.8923,-0.1113],[0.8845,-0.1027]],"pelvic":[[0.4501,-0.1475],[0.4501,-0.1838],[0.455,-0.2179],[0.4686,-0.257],[0.4778,-0.2684],[0.4892,-0.2741],[0.519,-0.2634],[0.5411,-0.2435],[0.5574,-0.2215],[0.5702,-0.1966],[0.5731,-0.1753],[0.5468,-0.1546],[0.5446,-0.1497]],"eye":[0.1045,0.0451]},"roach":{"prof":[[0,0.0036,-0.006,0.0014],[0.03,0.0406,-0.0072,0.0163],[0.07,0.0598,-0.0143,0.0239],[0.12,0.0856,-0.021,0.0342],[0.18,0.1132,-0.0247,0.0453],[0.25,0.1386,-0.0262,0.0554],[0.33,0.1566,-0.0227,0.0626],[0.42,0.165,-0.0191,0.066],[0.52,0.1681,-0.0259,0.0672],[0.62,0.1586,-0.0283,0.0634],[0.72,0.1262,-0.0159,0.0505],[0.8,0.0918,-0.0081,0.0367],[0.87,0.0712,-0.0066,0.0285],[0.93,0.0562,-0.0036,0.0225],[1.0,0.057324,-0.0036,0.018]],"tail":[[1.1978,0.1315],[1.1882,0.1387],[1.1643,0.1363],[1.0113,0.0598],[0.93,0.0526],[0.93,-0.0598],[0.9706,-0.0598],[0.9946,-0.0669],[1.1643,-0.1602],[1.1786,-0.165],[1.2025,-0.165],[1.2073,-0.1602],[1.2073,-0.1482],[1.1882,-0.1052],[1.1619,-0.0717],[1.1332,-0.043],[1.1213,-0.0239],[1.1308,0.012],[1.1499,0.0478],[1.1715,0.0693],[1.1978,0.1124]],"root":[0.93,-0.0036],"dorsal":[[0.7387,0.2773],[0.7316,0.2821],[0.7077,0.2797],[0.6598,0.2486],[0.6096,0.2032],[0.5618,0.1458],[0.5403,0.1434],[0.6312,0.1339],[0.7459,0.1076],[0.765,0.11],[0.7674,0.1195],[0.7507,0.1626],[0.7507,0.1865],[0.7435,0.2032]],"anal":[[0.8798,-0.0837],[0.8368,-0.0932],[0.7937,-0.11],[0.734,-0.1411],[0.7053,-0.1602],[0.7053,-0.165],[0.8057,-0.2415],[0.832,-0.2534],[0.8463,-0.2534],[0.8511,-0.2486],[0.8511,-0.2391],[0.8439,-0.2223],[0.8439,-0.1674],[0.8535,-0.1434],[0.8798,-0.1124]],"pelvic":[[0.6192,-0.2606],[0.6192,-0.1937],[0.581,-0.1984],[0.5021,-0.2008],[0.5307,-0.2271],[0.5762,-0.2486]],"eye":[0.0765,0.0024]}};
for (const [k, P] of [['carp', CARP], ['roach', ROACH]]) {
  const t = TRACED[k];
  P.prof = t.prof.map((r) => r.slice()); P.trace = t;
  if (k === 'carp') {
    // the line of the back under the long dorsal was bridged too high: lower it smoothly before the tail stock
    const drop = { 0.62: 0.010, 0.72: 0.022, 0.8: 0.024, 0.87: 0.015, 0.93: 0.004 };
    for (const r of P.prof) { const d = drop[r[0]] || 0; r[1] -= d / 2; r[2] -= d / 2; }
  } P.eyeU = t.eye[0]; P.eyeY = t.eye[1];
}
export const FISH_KINDS = { carp: CARP, roach: ROACH };

const lerp = (a, b, t) => a + (b - a) * t;
function profAt(P, u) {
  const p = P.prof;
  if (u <= 0) return [p[0][1], p[0][2], p[0][3]];
  for (let i = 1; i < p.length; i++) if (u <= p[i][0]) {
    // Catmull-Rom between the measured points: a smooth outline
    const i0 = Math.max(0, i - 2), i3 = Math.min(p.length - 1, i + 1), a = p[i0], b = p[i - 1], c = p[i], d = p[i3], t = (u - b[0]) / (c[0] - b[0]);
    const cr = (k) => 0.5 * ((2 * b[k]) + (-a[k] + c[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t);
    return [cr(1), cr(2), cr(3)];
  }
  const l = p[p.length - 1]; return [l[1], l[2], l[3]];
}

// geometry of one fish: body loft, fins, eyes, barbels; vertex colours; attributes part (0 scaled body, 1 fin,
// 2 head/eye) and lat (height above the lateral line, in L)
export function fishGeometry(kind) {
  const P = FISH_KINDS[kind], L = P.L, K = P.col;
  const pos = [], col = [], part = [], lat = [], idx = [];
  const C = (h) => new THREE.Color(h), tmp = new THREE.Color();
  const cBack = C(K.back), cFl = C(K.flank), cFl2 = C(K.flank2), cGold = C(K.gold), cBel = C(K.belly), cHead = C(K.head), cCheek = C(K.cheek), cLip = C(K.lip);
  const xAt = (u) => L * (0.5 - u);
  const add = (x, y, z, c, pt, la = 9) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); part.push(pt); lat.push(la); return pos.length / 3 - 1; };
  // ---- body ----
  const NX = 56, NR = 30;
  for (let i = 0; i <= NX; i++) {
    const u = i / NX, [hh, cy, hw] = profAt(P, u), x = xAt(u);
    const yLine = (cy + hh * 0.28) * L;          // the lateral line runs a little above the middle, curving with the back
    for (let j = 0; j < NR; j++) {
      const a = j / NR * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      const y = cy * L + hh * L * (s > 0 ? Math.pow(s, 0.85) : -Math.pow(-s, 1.15)), z = hw * L * Math.sign(c) * Math.pow(Math.abs(c), 0.8);
      const k = (s + 1) / 2;                       // 0 belly .. 1 back
      tmp.copy(cBel).lerp(cFl2, Math.min(1, k * 2.4)).lerp(cFl, Math.max(0, (k - 0.5) * 2.6)).lerp(cBack, Math.max(0, (k - 0.76) * 4.2));
      // the carp's lower flanks turn yellow-gold toward the tail
      tmp.lerp(cGold, Math.max(0, Math.min(1, (u - 0.3) * 2.5)) * Math.max(0, 1 - Math.abs(k - 0.38) * 2.6) * 0.85);
      const hk = 1 - Math.min(1, Math.max(0, (u - (P.head - 0.04)) / 0.05));   // head colour fading into the body
      if (hk > 0) { tmp.lerp(cHead.clone().lerp(cCheek, Math.max(0, 1 - k * 1.6)), hk * 0.85); if (u < 0.035) tmp.lerp(cLip, 0.7); }
      add(x, y, z, tmp, 0, y - yLine);
    }
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NR; j++) { const a = i * NR + j, b = i * NR + (j + 1) % NR, c = a + NR, d = b + NR; idx.push(a, b, c, b, d, c); }
  { const [hh, cy] = profAt(P, 0); const s0 = add(xAt(0) + 0.008 * L, cy * L - hh * L * 0.2, 0, cLip, 2); for (let j = 0; j < NR; j++) idx.push(s0, (j + 1) % NR, j); }
  const top = (u) => { const [hh, cy] = profAt(P, u); return (cy + hh) * L; }, bot = (u) => { const [hh, cy] = profAt(P, u); return (cy - hh) * L; };
  // a fin as a grid between its base line and its free edge: base points b[i], edge points e[i] (x, y, z); colour
  // from base to tip; both sides drawn
  const finGrid = (bs, es, cB, cT, rays = 1) => {
    const n = bs.length, i0 = pos.length / 3, cb = C(cB), ct = C(cT);
    for (let i = 0; i < n; i++) for (let r = 0; r <= 3; r++) { const t = r / 3, b = bs[i], e = es[i]; tmp.copy(cb).lerp(ct, t); add(lerp(b[0], e[0], t), lerp(b[1], e[1], t), lerp(b[2] || 0, e[2] || 0, t), tmp, 1, i * (rays || 1)); }
    for (let i = 0; i < n - 1; i++) for (let r = 0; r < 3; r++) { const a = i0 + i * 4 + r, b = a + 1, c = a + 4, d = c + 1; idx.push(a, c, b, b, c, d); }
  };
  // a fin as a fan of rays from a root point out to its outline (in L, relative to the root); colour of each ray
  // from cIn (root) to its outline colour; z: offset to the side (paired fins), tilt: the outline goes out to the side
  const fan = (x0, y0, z0, outline, cIn, cOut, tilt = 0) => {
    const i0 = pos.length / 3, ci = C(cIn), n = outline.length;
    outline.forEach(([dx, dy, c2], k) => {
      for (let r = 0; r <= 3; r++) { const t = r / 3; tmp.copy(ci).lerp(C(c2 || cOut), Math.pow(t, 0.8)); add(x0 + dx * L * t, y0 + dy * L * t, z0 + tilt * L * Math.hypot(dx, dy) * t, tmp, 1, k); }
    });
    for (let k = 0; k < n - 1; k++) for (let r = 0; r < 3; r++) { const a = i0 + k * 4 + r, b = a + 1, c = a + 4, d = c + 1; idx.push(a, c, b, b, c, d); }
  };
  const F = P.fins;
  // a traced fin: the outline polygon (u, y), triangulated; colour from the base (cB) to the free edge (cT) by
  // the distance from the body outline, ray stripes across it; z: offset to the side
  const traced = (pts, z, colAt, rayAt, sink = 0) => {
    const v2 = pts.map(([u, y]) => new THREE.Vector2(xAt(u), y * L));
    // points of the base (near the body outline) are pulled 2% of L inside the model's body: no gap at the root
    for (const p of v2) {
      const u = Math.min(1, 0.5 - p.x / L), yt = top(u), yb = bot(u);
      if (sink > 0 && p.y < yt + 0.035 * L && p.y > (yt + yb) / 2) p.y = Math.min(p.y, yt - 0.02 * L);
      if (sink < 0 && p.y > yb - 0.035 * L && p.y < (yt + yb) / 2) p.y = Math.max(p.y, yb + 0.02 * L);
    }
    if (THREE.ShapeUtils.isClockWise(v2)) v2.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(v2, []), i0 = pos.length / 3;
    v2.forEach((p) => { const u = 0.5 - p.x / L, y = p.y / L; add(p.x, p.y, typeof z === 'function' ? z(u, y) : z, colAt(u, y), 1, rayAt(u, y)); });
    for (const [a1, b1, c1] of tris) idx.push(i0 + a1, i0 + b1, i0 + c1);
  };
  const Tr = P.trace, Fc = P.fins;
  const grad = (cB, cT, dist, maxD) => { const t = Math.max(0, Math.min(1, dist / maxD)); return tmp.copy(C(cB)).lerp(C(cT), Math.pow(t, 0.8)).clone(); };
  // dorsal: from the back up to its ragged edge
  { const D = Fc.dorsal; traced(Tr.dorsal, 0, (u, y) => grad(D.base, D.tip, y * L - top(Math.min(1, u)), 0.1 * L), (u) => u * (kind === 'carp' ? 40 : 45), 1); }
  // anal fin below the tail
  { const A = Fc.anal; traced(Tr.anal, 0, (u, y) => grad(A.base, A.tip, bot(Math.min(1, u)) - y * L, 0.12 * L), (u) => u * 60, -1); }
  // tail: upper lobe and lower lobe colours, rays fanning out from the root
  {
    const Tc = Fc.caudal, [ru, ry] = Tr.root;
    traced(Tr.tail, 0, (u, y) => { const up = y > ry, d = Math.hypot(u - ru, y - ry); const cs = up ? Tc.top : Tc.bottom; return grad(Tc.root || cs[0], cs[1], d * L, 0.25 * L); }, (u, y) => Math.atan2(y - ry, u - ru) * 14);
  }
  // pelvic fins: the traced outline, lying along the lower flank on both sides
  for (const sz of [-1, 1]) {
    const S = Fc.pelvic;
    // z on the body surface at the fin's base height (the loft's cross-section), the free part keeps the base's z
    const zs = (u, y) => {
      const [hh, cy, hw] = profAt(P, Math.min(1, u)), yb = (cy - hh * 0.8) * L, yy = Math.max(y * L, yb);
      const sn = Math.min(1, Math.max(0, (cy * L - yy) / (hh * L))), s1 = Math.pow(sn, 1 / 1.15), c1 = Math.sqrt(Math.max(0, 1 - s1 * s1));
      return sz * (hw * L * Math.pow(c1, 0.8) * 0.97);
    };
    traced(Tr.pelvic, zs, (u, y) => grad(S.base, S.tip, bot(Math.min(1, u)) - y * L, 0.12 * L), (u, y) => u * 70 + y * 10, -1);
  }
  // paired fins: broad rounded fans hanging from the lower flank, lying along the body (seen broad from the side)
  const paired = (S, yK, shape) => {
    for (const sz of [-1, 1]) {
      const [hh, cy, hw] = profAt(P, S.u), x = xAt(S.u), y = (cy - hh * yK) * L, z = sz * (hw * L * 0.9 + 0.003);
      fan(x, y, z, shape.map(([dx, dy]) => [dx * S.len, dy * S.drop]), S.base, S.tip, sz * 0.12);
    }
  };
  // pectoral: long, low, swept back along the belly; pelvic: a broad rounded fan
  paired(F.pect, 0.62, [[0, 0], [-0.3, -0.25], [-0.65, -0.55], [-0.9, -0.8], [-1, -1], [-0.95, -1.1], [-0.7, -0.95], [-0.35, -0.55], [-0.08, -0.2]].map(([a, b]) => [a, b]));
  // eyes: dark pupil, coloured iris, a little domed
  for (const sz of [-1, 1]) {
    const [hh, cy, hw] = profAt(P, P.eyeU), x = xAt(P.eyeU), y = P.eyeY * L, r = P.eyeR * L;
    const z = sz * hw * L * 0.97, cE = C(P.eye), cP = C('#0b0b0b'), i0 = pos.length / 3;
    add(x, y, z + sz * r * 0.45, cP, 2);
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; add(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, z + sz * r * 0.35, cP, 2); }
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; add(x + Math.cos(a) * r, y + Math.sin(a) * r, z + sz * r * 0.08, cE, 2); }
    for (let k = 0; k < 14; k++) {
      const a = i0 + 1 + k, b = i0 + 1 + (k + 1) % 14, c = i0 + 15 + k, d = i0 + 15 + (k + 1) % 14;
      if (sz > 0) idx.push(i0, a, b, a, c, b, b, c, d); else idx.push(i0, b, a, a, b, c, b, d, c);
    }
  }
  // the carp's barbels: a longer pair at the corners of the mouth, a short pair on the upper lip
  if (P.barbels) {
    const [hh, cy] = profAt(P, 0.025), x = xAt(0.025), y = (cy - hh * 0.3) * L, cB = C('#a8865c');
    for (const sz of [-1, 1]) for (const [len, dx, w] of [[0.045 * L, -0.004 * L, 0.0035], [0.025 * L, 0.012 * L, 0.0028]]) {
      const i0 = pos.length / 3;
      add(x + dx, y + w, sz * 0.01 * L, cB, 2); add(x + dx, y - w, sz * 0.01 * L, cB, 2); add(x + dx - len * 0.35, y - len * 0.85, sz * (0.012 * L + len * 0.3), cB, 2);
      idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setAttribute('lat', new THREE.Float32BufferAttribute(lat, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// material: Lambert with vertex colours; the vertex shader bends the body (travelling wave + turn), the fragment
// shader draws the scales on the carp's flanks. Instance attributes: iWave (phase, amplitude, bend, 0)
export function fishMaterial(kind, patchFn) {
  const P = FISH_KINDS[kind], L = P.L;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const base = patchFn ? patchFn(m) : m;
  const prev = base.onBeforeCompile, prevKey = base.customProgramCacheKey ? base.customProgramCacheKey.bind(base) : () => '';
  base.customProgramCacheKey = () => 'fish-' + kind + prevKey();   // the constants differ per kind: own program
  base.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.vertexShader = 'attribute vec4 iWave; attribute float part; attribute float lat; varying vec3 vFl; varying float vPart; varying float vLat;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // travelling wave: zero at the snout, growing toward the tail; the head swings a little the other way
          float s = clamp((${(L / 2).toFixed(4)} - position.x) / ${L.toFixed(4)}, 0.0, 1.3);
          // a carp swims with the rear of the body: the wave is ~2/3 of a wavelength long and grows toward the tail
          float amp = iWave.y * (0.03 + 0.97 * pow(s, 2.2));
          float w = sin(6.2832 * (s * 0.62) - iWave.x);
          transformed.z += amp * w * ${L.toFixed(4)};
          // turning: the whole body bends into an arc
          transformed.z += iWave.z * (position.x * position.x) / ${L.toFixed(4)};
          vFl = position; vPart = part; vLat = lat;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        {
          float s = clamp((${(L / 2).toFixed(4)} - position.x) / ${L.toFixed(4)}, 0.0, 1.3);
          float sl = iWave.y * (0.03 + 0.97 * pow(s, 2.2)) * cos(6.2832 * s * 0.62 - iWave.x) * 6.2832 * 0.62;
          objectNormal = normalize(objectNormal + vec3(sl * objectNormal.z, 0.0, 0.0));
        }`);
    sh.fragmentShader = 'varying vec3 vFl; varying float vPart; varying float vLat;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vPart < 0.5) {
        // scales: diagonal rows; each scale a disc fixed at its front (toward the head), only its rear edge showing,
        // a dark rim bulging toward the tail and a lighter centre; a dotted lateral line
        vec2 q = vec2(vFl.x, vFl.y) / ${(P.scale * L).toFixed(5)};
        q.y += floor(q.x) * 0.5;
        vec2 f = fract(q) - vec2(0.5, 0.5), c = f - vec2(0.42, 0.0);
        float r = length(c * vec2(1.0, 1.05));
        float back = 1.0 - smoothstep(-0.05, 0.1, c.x);
        float rim = smoothstep(0.42, 0.52, r) * (1.0 - smoothstep(0.55, 0.7, r)) * back;
        float lit = (1.0 - smoothstep(0.05, 0.5, r)) * back;
        float side = smoothstep(0.0, 0.3, abs(vFl.z) / ${(0.07 * L).toFixed(4)});
        float uu = (${(L / 2).toFixed(4)} - vFl.x) / ${L.toFixed(4)};
        side *= smoothstep(${(P.head - 0.02).toFixed(3)}, ${(P.head + 0.02).toFixed(3)}, uu);     // no scales on the head
        // the edge of the gill cover: a curved darker line
        float op = ${(P.head - 0.06).toFixed(3)} + 0.035 * (1.0 - pow(clamp((vFl.y - ${(0.03 * L).toFixed(4)}) / ${(0.13 * L).toFixed(4)}, -1.0, 1.0), 2.0));
        diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.008, abs(uu - op))) * 0.3 * smoothstep(0.0, 0.3, abs(vFl.z) / ${(0.05 * L).toFixed(4)});
        diffuseColor.rgb *= 1.0 - rim * ${P.col.rim.toFixed(2)} * side + lit * 0.12 * side;
        float ll = (1.0 - smoothstep(0.0, ${(0.006 * L).toFixed(4)}, abs(vLat))) * (1.0 - smoothstep(0.08, 0.2, length(f)));
        diffuseColor.rgb *= 1.0 - ll * 0.45;
      } else if (vPart < 1.5) {
        // fin rays: thin dark lines running out from the base
        float ray = abs(fract(vLat) - 0.5) * 2.0;           // 1 on a ray, 0 between
        diffuseColor.rgb *= 0.86 + 0.16 * smoothstep(0.55, 1.0, ray) - 0.08 * (1.0 - smoothstep(0.0, 0.35, ray));
      } else {
        // the head: the edge of the gill cover, a curved darker line
        float u = (${(L / 2).toFixed(4)} - vFl.x) / ${L.toFixed(4)};
        float op = ${(P.head - 0.02).toFixed(3)} - 0.03 * (1.0 - pow(clamp((vFl.y - ${(0.03 * L).toFixed(4)}) / ${(0.12 * L).toFixed(4)}, -1.0, 1.0), 2.0));
        float edge = 1.0 - smoothstep(0.0, 0.006, abs(u - op));
        diffuseColor.rgb *= 1.0 - edge * 0.35 * smoothstep(0.0, 0.3, abs(vFl.z) / ${(0.05 * L).toFixed(4)});
      }`);
  };
  return base;
}

// an InstancedMesh of n fish of one kind with the wave attribute
export function fishMesh(kind, n, patchFn) {
  const g = fishGeometry(kind);
  g.setAttribute('iWave', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.InstancedMesh(g, fishMaterial(kind, patchFn), n); m.frustumCulled = false;
  return m;
}
