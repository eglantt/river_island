import * as THREE from 'three';

// (0.0.97) bark drawn by code after the user's photos and choices: oak (and, lighter, the poplar) dark grey fissured
// bark; willow (and, paler and without the warm tones, the dead tree) long plates cut into flakes; birch white with
// lenticels, peeling curls and ragged dark patches of rough bark that grow into the dark foot near the ground (the
// shader blends by height with the patch field); spruce the birch foot's bark, fine, with lichen dots. Each a height
// field on a tile that repeats both ways, shaded with a light from the upper left. makeBarks() gives all of them.

const S0 = 512;
function hash(i, j, s) { let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return (h >>> 0) / 4294967296; }
// periodic value noise: lattice of n x m cells over the tile
function vnoise(x, y, n, m, s) {
  const fx = x * n, fy = y * m, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const a = hash(((i % n) + n) % n, ((j % m) + m) % m, s), b = hash((((i + 1) % n) + n) % n, ((j % m) + m) % m, s);
  const c = hash(((i % n) + n) % n, (((j + 1) % m) + m) % m, s), d = hash((((i + 1) % n) + n) % n, (((j + 1) % m) + m) % m, s);
  const uu = u * u * (3 - 2 * u), vv = v * v * (3 - 2 * v);
  return (a + (b - a) * uu) + ((c + (d - c) * uu) - (a + (b - a) * uu)) * vv;
}
function fbm(x, y, n, m, s, oct = 4) { let a = 0, w = 0.5, t = 0; for (let k = 0; k < oct; k++) { a += vnoise(x, y, n << k, m << k, s + k * 17) * w; t += w; w *= 0.5; } return a / t; }
// periodic Worley: cells nx x ny over the tile, distances measured with the vertical axis squeezed by `stretch` (long
// plates); returns [F1, F2, cell id]
function worley(x, y, nx, ny, s, stretch) {
  const fx = x * nx, fy = y * ny, i0 = Math.floor(fx), j0 = Math.floor(fy);
  let f1 = 9, f2 = 9, id = 0;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const i = i0 + di, j = j0 + dj, ii = ((i % nx) + nx) % nx, jj = ((j % ny) + ny) % ny;
    const px = i + 0.15 + 0.7 * hash(ii, jj, s), py = j + 0.15 + 0.7 * hash(ii, jj, s + 7);
    const dx = (px - fx) / nx * nx, dy = (py - fy) / stretch, d = Math.sqrt(dx * dx + dy * dy);
    if (d < f1) { f2 = f1; f1 = d; id = hash(ii, jj, s + 3); } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const hex = (h) => { const c = new THREE.Color(h); return [c.r * 255, c.g * 255, c.b * 255]; };

// ---- height fields ----
// Fissures as explicit curves running up the tile: each wanders sideways (periodic in y, so the tile repeats), changes
// width (here and there it closes: plates join), and where curves come close they merge, where they swing apart a
// plate widens. Short cross breaks between neighbours; the ridge tops flat with a gentle roughness, so the light gives
// crisp edges. (Noise contours and Worley nets gave camouflage and cobblestones.)
function fissures(N, n, amp, wid, seed) {
  const cur = [];
  for (let i = 0; i < n; i++) {
    const x0 = (i + 0.5 + (hash(i, 1, seed) - 0.5) * 0.6) / n, ph = [hash(i, 2, seed), hash(i, 3, seed), hash(i, 4, seed)].map((q) => q * 6.283);
    const a = amp * (0.6 + 0.8 * hash(i, 5, seed)), w0 = wid * (0.6 + 0.8 * hash(i, 6, seed));
    const xs = new Float32Array(N), ws = new Float32Array(N);
    for (let y = 0; y < N; y++) {
      const t = y / N * 6.283;
      xs[y] = x0 + a * (Math.sin(t + ph[0]) * 0.6 + Math.sin(t * 2 + ph[1]) * 0.3 + Math.sin(t * 5 + ph[2]) * 0.1) + (vnoise(i / n, y / N, n, 24, seed + 9) - 0.5) * a * 0.5;
      ws[y] = w0 * Math.max(0.05, 0.5 + 1.0 * (vnoise(i / n, y / N, n, 6, seed + 13) - 0.3));
    }
    cur.push({ xs, ws });
  }
  return cur;
}
// the crack field and, for every pixel, which plate (between which two fissures) it lies on
function crackField(N, cur) {
  const F = new Float32Array(N * N), P = new Int16Array(N * N);
  for (let y = 0; y < N; y++) {
    const xs = cur.map((c) => ((c.xs[y] % 1) + 1) % 1).sort((p, q) => p - q);
    for (let x = 0; x < N; x++) {
      const u = x / N; let h = 1;
      for (const c of cur) { let d = Math.abs(u - (((c.xs[y] % 1) + 1) % 1)); d = Math.min(d, 1 - d); h = Math.min(h, sm(0.0, c.ws[y], d)); }
      let k = 0; while (k < xs.length && xs[k] < u) k++;
      F[y * N + x] = h; P[y * N + x] = k % xs.length;
    }
  }
  return { F, P };
}
// flakes: each plate is cut across into flakes (lengths random per plate), each flake a little higher at its foot and
// lower at its top, with its own height and tone: stepped edges catch the light like the stacked scales in the photos
function flakes(N, P, x, y, len0, len1, seed) {
  const p = P[y * N + x], L = (len0 + (len1 - len0) * hash(p, 1, seed)) * N, off = hash(p, 2, seed) * N;
  const tilt = (hash(p, 4, seed) - 0.5) * 0.5, yy = y + off + (vnoise(x / N, y / N, 40, 4, seed + p) - 0.5) * 18 + (vnoise(x / N, y / N, 90, 10, seed + 2 * p) - 0.5) * 6 + x * tilt, k = Math.floor(yy / L), t = yy / L - k;
  const r = hash(p * 131 + ((k % 997) + 997) % 997, 3, seed);
  const gap = sm(0.0, 0.07, t) * sm(1.0, 0.93, t);
  return { h: 0.75 + 0.25 * r + 0.18 * t, gap, tone: r };
}
function oakHeight(N, seed = 5) {
  const { F, P } = crackField(N, fissures(N, 24, 0.022, 0.014, seed)), H = new Float32Array(N * N), C = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, f = flakes(N, P, x, y, 0.05, 0.16, 21);
    let h = F[y * N + x] * f.h * (0.55 + 0.45 * f.gap);
    h += (fbm(u, v, 64, 32, 9, 2) - 0.5) * 0.08 + (fbm(u, v, 24, 12, 3) - 0.5) * 0.08;
    H[y * N + x] = h; C[y * N + x] = f.tone;
  }
  return { H, C };
}
const crack = (n, w) => sm(0.0, w, Math.abs(n - 0.5));
function shade(H, N, x, y, k) {
  const hx = H[y * N + (x + 1) % N] - H[y * N + (x + N - 1) % N], hy = H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x];
  const nx = -hx * k, ny = -hy * k, nz = 1, l = Math.hypot(nx, ny, nz);
  const L = [-0.45, -0.55, 0.7], ll = Math.hypot(...L);
  return { d: Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / l / ll), nx: nx / l, ny: ny / l, nz: nz / l };
}

// ---- painting ----
function paint(N, fn) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), id = g.createImageData(N, N), d = id.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = fn(x, y), i = (y * N + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  g.putImageData(id, 0, 0); return cv;
}
function normalMap(H, N, k) {
  return paint(N, (x, y) => { const s = shade(H, N, x, y, k); return [(s.nx * 0.5 + 0.5) * 255, (-s.ny * 0.5 + 0.5) * 255, (s.nz * 0.5 + 0.5) * 255]; });
}

// willow (and, paler and greyer, the dead tree): long grey-brown plates cut into flakes, narrow dark fissures with warm
// walls (the user picked the first draft's "oak" tile for the willow)
function plateBark(N, seed, dead) {
  const { H, C } = oakHeight(N, seed);
  const deep = hex(dead ? '#3e3830' : '#30251b'), grey = hex(dead ? '#aaa397' : '#9a907d'), brown = hex(dead ? '#9b917f' : '#86745d'),
    top = hex(dead ? '#d0cabe' : '#c2b7a4'), warm = hex(dead ? '#9a8a72' : '#a07a50');
  const col = paint(N, (x, y) => {
    const h = H[y * N + x], s = shade(H, N, x, y, 22), u = x / N, v = y / N, cid = C[y * N + x];
    const plate = [0, 1, 2].map((k) => mix(grey[k], brown[k], sm(0.3, 0.7, cid)));
    let c = [0, 1, 2].map((k) => mix(deep[k], mix(plate[k], top[k], sm(0.75, 1.05, h + (fbm(u, v, 24, 12, 7) - 0.5) * 0.3)), sm(0.05, 0.6, h)));
    const wk = sm(0.08, 0.3, h) * (1 - sm(0.3, 0.55, h)) * (dead ? 0.35 : 0.6);   // warm walls of the fissures
    c = c.map((q, k) => mix(q, warm[k], wk));
    const lit = 0.74 + 0.42 * s.d, sp = 0.9 + 0.2 * fbm(u, v, 96, 96, 77, 2);
    return c.map((q) => Math.min(255, q * lit * sp));
  });
  return { col, get nrm() { return normalMap(H, N, 14); }, H };
}
export const willowBark = (N = S0) => plateBark(N, 11, false);
export const deadBark = (N = S0) => plateBark(N, 13, true);
// oak (and, lighter and greyer, with its own layout of fissures, the poplar): the dark grey fissured bark the first
// draft had at the birch foot
const RC = new Map();
function roughBark(N, seed, light) {
  const key = N + ',' + seed + ',' + light; if (RC.has(key)) return RC.get(key);
  const r = roughBark0(N, seed, light); RC.set(key, r); return r;
}
function roughBark0(N, seed, light) {
  const { H } = oakHeight(N, seed);
  const deep = hex(light ? '#3a3732' : '#24211e'), mid = hex(light ? '#77736a' : '#5c574e'), top = hex(light ? '#b0aa9e' : '#928b7e');
  const col = paint(N, (x, y) => {
    const h = H[y * N + x], s = shade(H, N, x, y, 26), t = sm(0.05, 0.8, h);
    const c = [0, 1, 2].map((k) => mix(deep[k], mix(mid[k], top[k], sm(0.55, 1, h)), t));
    return c.map((q) => Math.min(255, q * (0.6 + 0.6 * s.d)));
  });
  return { col, get nrm() { return normalMap(H, N, 14); }, H };
}
export const oakBark = (N = S0) => roughBark(N, 5, false);
export const poplarBark = (N = S0) => roughBark(N, 9, true);

// birch, after the user's second photo: white papery bark with thin dark lenticels and peeling curls, broken by large
// ragged dark patches of rough fissured bark (grey-black, lichen dots, red-brown cracks); round the patches the bark is
// grey with fine curved grain lines that flow round them like wood round a knot. Tile W x 2W (taller: fewer repeats).
// `dark(u, v)` is the patch field; the foot is the same field with a lower threshold, so going down the trunk the patches
// grow, merge and close into the dark foot bark (the alpha channel keeps the field for the game's blend by height).
function birchField(u, v) {
  const a = fbm(u, v, 3, 10, 301, 5), b = fbm(u, v, 10, 14, 307, 3), ed = Math.min(v, 1 - v);
  const f = a * 0.72 + b * 0.28;
  return mix(f, Math.min(f, 0.5), sm(0.06, 0.0, ed));   // no patch reaches the top or bottom row: the mirrored repeats meet there
}
const BIRCH_THR = 0.56;
function birchPix(u, v, thr, rough, W, x, y) {
  const n = birchField(u, v), e = n - thr;                       // e > 0: inside a dark patch
  // white bark: cream with grey mottling and faint horizontal bands
  const m = fbm(u, v, 6, 10, 311), bd = fbm(u, v, 2, 40, 313, 2);
  let w = 232 + (m - 0.5) * 34 - sm(0.62, 0.78, bd) * 18;
  let c = [w, w - 2 + (m - 0.5) * 5, w - 9];
  // the grey zone round a patch with the curved grain: contour lines of the field itself
  const z = sm(-0.08, -0.005, e);
  if (z > 0) {
    const ln = Math.abs(((n * 45 + v * 60 + (fbm(u, v, 24, 24, 317, 2) - 0.5) * 1.5) % 1 + 1) % 1 - 0.5);
    const line = (1 - sm(0.0, 0.12, ln)) * sm(0.35, 0.6, fbm(u, v, 30, 30, 331, 2)), gz = z * (0.55 + 0.45 * fbm(u, v, 12, 12, 319));
    const gy = 175 - 35 * gz;
    c = c.map((q) => mix(q, gy, gz * 0.75));
    c = c.map((q) => q * (1 - line * gz * 0.4));
  }
  // the dark patch: rough fissured bark, lichen dots, red-brown cracks
  const k = sm(-0.004, 0.012, e + (fbm(u, v, 40, 40, 321, 2) - 0.5) * 0.05);
  if (k > 0) {
    let d = rough.slice();
    const rk = crack(fbm(u, v, 14, 4, 323, 3), 0.012);
    d = d.map((q, i) => mix([110, 60, 42][i], q, 0.5 + 0.5 * rk));
    const li = sm(0.7, 0.76, fbm(u, v, 48, 48, 327, 3)) * sm(0.5, 0.7, fbm(u, v, 4, 4, 329));
    d = d.map((q, i) => mix(q, [150, 158, 140][i], li * 0.8));
    c = c.map((q, i) => mix(q, d[i], k));
  }
  return { c, n };
}
export function birchBark(W = S0) {
  const H2 = W * 2, foot = roughBark(W, 7, true), fd = foot.col.getContext('2d').getImageData(0, 0, W, W).data;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H2; const g = cv.getContext('2d'), id = g.createImageData(W, H2), d = id.data;
  const field = new Float32Array(W * H2);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W; x++) {
    const j = ((((y * 2) % W) * W + ((x * 2) % W)) * 4), r = [fd[j] * 0.8, fd[j + 1] * 0.8, fd[j + 2] * 0.8];
    const { c, n } = birchPix(x / W, y / H2, BIRCH_THR, r, W, x, y), i = (y * W + x) * 4;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; field[y * W + x] = n;
  }
  g.putImageData(id, 0, 0);
  // drawn on top, on the white only: lenticels (thin dark dashes, some in rows) and peeling curls (a light lifted flake
  // with a soft shadow under its edge)
  let R = 12345; const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647;
  const white = (x, y) => field[((((y | 0) % H2) + H2) % H2) * W + ((((x | 0) % W) + W) % W)] < BIRCH_THR - 0.02;
  const wrap = (f) => { for (const dx of [-W, 0, W]) for (const dy of [-H2, 0, H2]) f(dx, dy); };
  const q = W / 512;
  for (let i = 0, nL = Math.round(900 * q * q); i < nL; i++) {
    const x = rnd() * W, y = rnd() * H2, len = (3 + rnd() * 14 * (rnd() < 0.15 ? 2.5 : 1)) * q, h = Math.max(0.6, (0.7 + rnd() * 1.2) * q), a = 0.3 + rnd() * 0.45;
    if (!white(x, y)) continue;
    const n = rnd() < 0.3 ? 2 + Math.floor(rnd() * 3) : 1, gap = (2 + rnd() * 6) * q;
    for (let k = 0; k < n; k++) wrap((dx, dy) => { g.fillStyle = `rgba(40,34,30,${a})`; g.fillRect(x + dx + k * (len + gap), y + dy, len, h); });
  }
  for (let i = 0, nC = Math.round(40 * q * q); i < nC; i++) {
    const x = rnd() * W, y = rnd() * H2, w = (10 + rnd() * 30) * q, h = (2 + rnd() * 4) * q, tone = rnd();
    if (!white(x, y)) continue;
    wrap((dx, dy) => {
      g.fillStyle = 'rgba(60,52,44,.35)'; g.beginPath(); g.ellipse(x + dx + 1.5, y + dy + h * 0.55, w / 2, h / 2.6, -0.15, 0, 6.283); g.fill();
      g.fillStyle = tone < 0.35 ? 'rgb(236,214,190)' : 'rgb(246,243,236)'; g.beginPath();
      g.moveTo(x + dx - w / 2, y + dy); g.quadraticCurveTo(x + dx, y + dy - h * 0.9, x + dx + w / 2, y + dy + h * 0.2);
      g.quadraticCurveTo(x + dx + w * 0.1, y + dy + h * 0.6, x + dx - w / 2, y + dy); g.fill();
    });
  }
  return { col: cv, foot: foot.col, field };
}
// the birch tile with every pixel inside a patch (threshold below the field everywhere): what the shader blends to
// near the foot, where the patches grow and merge
export function birchDark(W = S0) {
  const H2 = W * 2, foot = roughBark(W, 7, true), fd = foot.col.getContext('2d').getImageData(0, 0, W, W).data;
  return paintWH(W, H2, (x, y) => {
    const j = ((((y * 2) % W) * W + ((x * 2) % W)) * 4), r = [fd[j] * 0.8, fd[j + 1] * 0.8, fd[j + 2] * 0.8];
    return birchPix(x / W, y / H2, -1, r, W, x, y).c;
  });
}
// spruce (the user's choice): the bark of the birch foot, as fine as there (the rough bark at half scale), red-brown
// cracks and lichen dots, no white
export function spruceBark(N = S0) {
  const foot = roughBark(N, 7, true), fd = foot.col.getContext('2d').getImageData(0, 0, N, N).data;
  return paintWH(N, N, (x, y) => {
    const j = ((((y * 2) % N) * N + ((x * 2) % N)) * 4), r = [fd[j] * 0.8, fd[j + 1] * 0.8, fd[j + 2] * 0.8];
    return birchPix(x / N, y / N, -1, r, N, x, y).c;
  });
}
function paintWH(W, H2, fn) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H2; const g = cv.getContext('2d'), id = g.createImageData(W, H2), d = id.data;
  for (let y = 0; y < H2; y++) for (let x = 0; x < W; x++) { const c = fn(x, y), i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  g.putImageData(id, 0, 0); return cv;
}
// everything the game needs, as canvases: the tiles (N square; the birch N x 2N with its dark version and its patch
// field in grey)
export function makeBarks(N = S0) {
  const b = birchBark(N), fcv = document.createElement('canvas'); fcv.width = N; fcv.height = N * 2;
  const g = fcv.getContext('2d'), id = g.createImageData(N, N * 2);
  for (let i = 0; i < N * N * 2; i++) { const v = Math.max(0, Math.min(255, Math.round(b.field[i] * 255))); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
  const out = { oak: oakBark(N).col, poplar: poplarBark(N).col, willow: willowBark(N).col, dead: deadBark(N).col, spruce: spruceBark(N), birch: b.col, birchDark: birchDark(N), birchField: fcv };
  RC.clear(); return out;
}
// screenshots only: a birch trunk strip with its foot, the same field with the threshold falling to the foot so the
// patches grow and merge (in the game the shader does this by height with the field from the alpha channel)
export function birchStrip(bir, W, Hs, footFrom) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hs; const g = cv.getContext('2d'), H2 = W * 2;
  // every other repeat mirrored left to right, so the patches do not stack up in the same order
  for (let y = 0, t = 0; y < Hs; y += H2, t++) { g.save(); if (t % 2) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(bir.col, 0, y); g.restore(); }
  const id = g.getImageData(0, 0, W, Hs), d = id.data, fd = bir.foot.getContext('2d').getImageData(0, 0, W, W).data;
  for (let y = 0; y < Hs; y++) {
    const t = sm(footFrom, Hs, y);
    if (t <= 0) continue;
    const thr = BIRCH_THR - t * 0.4, flip = Math.floor(y / H2) % 2, yy = y % H2;
    for (let x0 = 0; x0 < W; x0++) {
      const x = flip ? W - 1 - x0 : x0;
      const j = ((((y * 2) % W) * W + ((x0 * 2) % W)) * 4), r = [fd[j] * 0.8, fd[j + 1] * 0.8, fd[j + 2] * 0.8];   // the dark bark is not mirrored (no seam in the foot)
      const { c } = birchPix(x / W, yy / H2, thr, r, W, x, yy), i = (y * W + x0) * 4;
      const z = sm(-0.09, -0.02, bir.field[yy * W + x] - thr);
      for (let q = 0; q < 3; q++) d[i + q] = mix(d[i + q], c[q], z);
    }
  }
  g.putImageData(id, 0, 0); return cv;
}
