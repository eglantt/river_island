import * as THREE from 'three';
import { rng } from './noise.js';

// Procedural foliage atlas: 3x2 tiles, each a whole chunk of crown with transparent gaps.
// 0 oak/maple spray, 1 birch spray, 2 willow streamers, 3 spruce bough, 4 bush mass, 5 dense core leaves
export const TILE = { oak: 0, birch: 1, willow: 2, spruce: 3, bush: 4, core: 5, oak2: 6, bush2: 7, sShoot: 8, sFringe: 9, sTip: 10, sDark: 11 };
const COLS = 4, ROWS = 3;
export function tileUV(t) { const c = t % COLS, r = Math.floor(t / COLS); return [c / COLS, 1 - (r + 1) / ROWS, (c + 1) / COLS, 1 - r / ROWS]; }

export function makeFoliageAtlas(size) {
  const W = size * COLS, Hh = size * ROWS, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh;
  const g = cv.getContext('2d'), R = rng(31337), s = size / 256;
  const hsl = (h, sat, l, a = 1) => `hsla(${h},${sat}%,${l}%,${a})`;
  const leaf = (x, y, ang, len, wid, col, vein) => {
    g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = col; g.beginPath();
    g.moveTo(0, 0); g.quadraticCurveTo(len * 0.45, -wid, len, 0); g.quadraticCurveTo(len * 0.45, wid, 0, 0); g.fill();
    if (vein) { g.strokeStyle = 'rgba(30,45,15,0.35)'; g.lineWidth = Math.max(0.6, wid * 0.12); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.9, 0); g.stroke(); }
    g.restore();
  };
  const twig = (x0, y0, x1, y1, w, col = 'rgba(70,55,35,0.9)') => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 20 * s, (y0 + y1) / 2 + (R() - 0.5) * 20 * s, x1, y1); g.stroke(); };
  const inTile = (t, fn) => { const c = t % COLS, r = Math.floor(t / COLS); g.save(); g.translate(c * size, r * size); g.beginPath(); g.rect(0, 0, size, size); g.clip(); fn(); g.restore(); };
  // shade: leaves nearer the middle of the spray darker (inner shade), outer ones lighter
  const shade = (x, y, cx, cy, rad) => Math.max(0, Math.min(1, Math.hypot(x - cx, y - cy) / rad));

  // irregular lobed envelope: radius at angle a (0..1 of tile half-size)
  const lobes = (seed) => { const ph = [R() * 6, R() * 6, R() * 6]; return (a) => 0.78 + 0.12 * Math.sin(a * 3 + ph[0]) + 0.07 * Math.sin(a * 5 + ph[1]) + 0.05 * Math.sin(a * 7 + ph[2]); };
  const spray = (tile, rx, ry, n, env, hue, satv) => inTile(tile, () => {
    const cx = 128 * s, cy = 128 * s;
    for (let b = 0; b < 8; b++) { const a = b / 8 * Math.PI * 2 + R() * 0.4, L = env(a) * 100 * s; twig(cx, cy, cx + Math.cos(a) * L * rx, cy + Math.sin(a) * L * ry, 2 * s); }
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.55) * env(a) * 118 * s, x = cx + Math.cos(a) * rr * rx, y = cy + Math.sin(a) * rr * ry;
      const sh = Math.min(1, rr / (118 * s)), l = 20 + sh * 22 + R() * 9;
      leaf(x, y, a + (R() - 0.5) * 1.6, (9 + R() * 7) * s, (4 + R() * 2.4) * s, hsl(hue + R() * 26 - (R() < 0.06 ? 30 : 0), satv + R() * 16, l * 0.92), true);
    }
  });
  // 6: oak, lobed horizontal oval; 7: bush, lobed vertical-ish mass
  spray(6, 1.0, 0.72, 900, lobes(1), 86, 28);
  spray(7, 0.86, 1.0, 1000, lobes(2), 92, 26);
  // 0: broadleaf spray (oak / maple), radiating twigs with many leaves
  inTile(0, () => {
    const cx = 128 * s, cy = 128 * s;
    for (let b = 0; b < 9; b++) {
      const a = b / 9 * Math.PI * 2 + R() * 0.4, L = (70 + R() * 45) * s, ex = cx + Math.cos(a) * L, ey = cy + Math.sin(a) * L;
      twig(cx, cy, ex, ey, 2.2 * s);
    }
    for (let i = 0; i < 950; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.6) * 118 * s, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.92;
      const sh = shade(x, y, cx, cy, 118 * s), l = 20 + sh * 22 + R() * 9, h = 88 + R() * 26 - (R() < 0.06 ? 30 : 0);
      leaf(x, y, a + (R() - 0.5) * 1.6, (9 + R() * 7) * s, (4 + R() * 2.4) * s, hsl(h, 28 + R() * 16, l * 0.92), true);
    }
  });
  // 1: birch spray, fine drooping twigs with small leaves
  inTile(1, () => {
    for (let b = 0; b < 24; b++) {
      let x = (20 + R() * 216) * s, y = (10 + R() * 40) * s; const len = 7 + Math.floor(R() * 8);
      for (let k = 0; k < len; k++) {
        const nx = x + (R() - 0.5) * 16 * s, ny = y + (13 + R() * 7) * s; twig(x, y, nx, ny, 1.1 * s, 'rgba(60,50,40,0.8)');
        for (let q = 0; q < 4; q++) leaf(nx + (R() - 0.5) * 8 * s, ny + (R() - 0.5) * 8 * s, Math.PI / 2 + (R() - 0.5) * 2.2, (6 + R() * 4) * s, (3 + R() * 1.5) * s, hsl(78 + R() * 20, 34 + R() * 14, 26 + R() * 20 + (y / s / 256) * 4), false);
        x = nx; y = ny; if (y > 245 * s) break;
      }
    }
  });
  // 2: willow streamers inside a downward oval, tips taper and end inside the tile
  inTile(2, () => {
    const cx = 128 * s;
    for (let b = 0; b < 26; b++) {
      const u = (R() * 2 - 1) * 0.92, x0 = cx + u * 118 * s;
      const yTop = (10 + (1 - Math.sqrt(1 - u * u)) * 70) * s, yEnd = (128 + Math.sqrt(1 - u * u) * 118 * (0.75 + R() * 0.2)) * s;
      let x = x0, y = yTop; const sway = (R() - 0.5) * 0.35, len = yEnd - yTop;
      while (y < yEnd) {
        const t = (y - yTop) / len, nx = x + sway * 8 * s + (R() - 0.5) * 2.5 * s, ny = y + 8 * s;
        twig(x, y, nx, ny, 0.9 * s * (1 - t * 0.6), 'rgba(90,80,40,0.7)');
        const lw = (14 + R() * 6) * s * (1 - t * 0.55), c1 = hsl(75 + R() * 15, 30 + R() * 14, 28 + R() * 18);
        leaf(nx, ny, Math.PI / 2 + 0.6 + (R() - 0.5) * 0.6, lw, 2.2 * s, c1, false);
        leaf(nx, ny, Math.PI / 2 - 0.6 + (R() - 0.5) * 0.6, lw, 2.2 * s, hsl(75 + R() * 15, 30 + R() * 14, 28 + R() * 18), false);
        x = nx; y = ny;
      }
    }
  });
  // 3: spruce bough — horizontal branch (left = trunk side), side shoots covered in needles
  inTile(3, () => {
    const y0 = 110 * s;
    twig(4 * s, y0, 250 * s, y0 + 14 * s, 4 * s, 'rgba(55,40,28,1)');
    for (let k = 0; k < 18; k++) {
      const t = k / 18, bx = (14 + t * 230) * s, by = y0 + t * 14 * s, L = (100 - t * 62) * s;
      for (const sd of [-1, 1]) {
        const ex = bx + L * 0.55, ey = by + sd * L * 0.65; twig(bx, by, ex, ey, 1.6 * s, 'rgba(50,40,28,1)');
        for (let i = 0; i < 30; i++) {
          const u = i / 30, px = bx + (ex - bx) * u, py = by + (ey - by) * u, nl = (7 + 6 * (1 - u)) * s;
          const tipK = u > 0.72 && t > 0.15 ? (u - 0.72) / 0.28 : 0; // young light-green growth at the shoot tips
          for (const q of [-1, 1]) { g.strokeStyle = hsl(115 + R() * 30 - tipK * 30, 22 + R() * 14 + tipK * 18, 17 + R() * 15 + (1 - Math.abs(sd * 0.5)) * 4 + tipK * 14); g.lineWidth = 1.3 * s; g.beginPath(); g.moveTo(px, py); g.lineTo(px + nl * 0.7, py + q * nl * 0.7); g.stroke(); }
        }
      }
    }
  });
  // 4: bush mass, small dense leaves
  inTile(4, () => {
    const cx = 128 * s, cy = 140 * s;
    for (let i = 0; i < 900; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.55) * 120 * s, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr * 0.8;
      const sh = shade(x, y, cx, cy, 120 * s), l = 14 + sh * 22 + R() * 10 + (y < cy ? 6 : 0);
      leaf(x, y, R() * 6.28, (8 + R() * 6) * s, (4 + R() * 2) * s, hsl(92 + R() * 22, 28 + R() * 14, l * 0.92), false);
    }
  });
  // 5: dense core (tileable-ish, fully covered, darker)
  inTile(5, () => {
    const cx = 128 * s, cy = 128 * s;
    for (let b = 0; b < 7; b++) { const a = R() * 6.28; twig(cx, cy, cx + Math.cos(a) * 100 * s, cy + Math.sin(a) * 100 * s, 2 * s); }
    for (let i = 0; i < 1500; i++) {
      const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.45) * 122 * s, x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      leaf(x, y, R() * 6.28, (8 + R() * 6) * s, (4 + R() * 2) * s, hsl(85 + R() * 30, 26 + R() * 16, 12 + R() * 16 + (1 - rr / (122 * s)) * -4), R() < 0.25);
    }
  });
  // ---- spruce (Picea abies) foliage, drawn from small needles around shoots ----
  // (0.0.66) needles stand all round the shoot in a spiral (a bottle brush), each leaning forward to the shoot's tip
  // at 35–60°: seen from above, those at the sides show long, those above and below the shoot show short (foreshortened)
  // and hide the twig. Each needle is a thin pointed spike, its shade a little its own; the far side darker, drawn first.
  const needle = (px, py, dx, dy, nl, w, c) => {
    const ex = px + dx * nl, ey = py + dy * nl, nx = -dy * w * 0.5, ny = dx * w * 0.5;
    g.fillStyle = c; g.beginPath(); g.moveTo(px + nx, py + ny); g.lineTo(ex, ey); g.lineTo(px - nx, py - ny); g.closePath(); g.fill();
  };
  const needles = (x0, y0, x1, y1, len, dens, col) => {
    const L = Math.hypot(x1 - x0, y1 - y0); if (L < 1e-3) return;
    const n = Math.max(3, Math.round(L / s * dens * 1.6)), ux = (x1 - x0) / L, uy = (y1 - y0) / L, vx = -uy, vy = ux;
    const back = [], front = [];
    for (let i = 0; i < n; i++) {
      const u = (i + R() * 0.6) / n, px = x0 + (x1 - x0) * u, py = y0 + (y1 - y0) * u;
      for (let q = 0; q < 3; q++) {
        const phi = i * 2.4 + q * 2.094 + R() * 0.5, beta = 0.62 + R() * 0.42, nl = len * (0.75 + R() * 0.45) * (1 - u * 0.3);
        const side = Math.sin(beta) * Math.cos(phi), along = Math.cos(beta), d = Math.hypot(side, along);
        const rec = [px, py, (ux * along + vx * side) / d, (uy * along + vy * side) / d, nl * d, (0.85 + R() * 0.35) * s, col(u), Math.sin(phi)];
        (rec[7] < 0 ? back : front).push(rec);
      }
    }
    for (const r of back) needle(r[0], r[1], r[2], r[3], r[4], r[5], r[6]);
    for (const r of back) needle(r[0], r[1], r[2], r[3], r[4], r[5], 'rgba(0,0,0,0.18)'); // the far side a touch darker
    for (const r of front) needle(r[0], r[1], r[2], r[3], r[4], r[5], r[6]);
  };
  const nCol = (h, sat, l, tipL) => (u) => { const k = u > 0.7 ? (u - 0.7) / 0.3 : 0; return hsl(h + R() * 18 - k * 32, sat + R() * 12 + k * 22, l + R() * 10 + k * tipL); };
  // a shoot: a thin orange-brown twig with irregular side shoots (alternating as a rule, now and then two on one side
  // or one missing), each a little curved toward the tip; side shoots of their own only on the longer ones
  const shoot = (x0, y0, ang, L, depth, col, nlen, bend0) => {
    const bR = (R() - 0.5) * 0.25, bend = bend0 ?? bR, pts = [[x0, y0]];
    for (let k = 1; k <= 3; k++) { const a = ang + bend * k / 3, [px, py] = pts[k - 1]; pts.push([px + Math.cos(a) * L / 3, py + Math.sin(a) * L / 3]); }
    g.strokeStyle = 'rgba(112,74,42,1)'; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { g.lineWidth = (depth ? 1.1 : 0.6) * s * (1 - k * 0.2); g.beginPath(); g.moveTo(pts[k][0], pts[k][1]); g.lineTo(pts[k + 1][0], pts[k + 1][1]); g.stroke(); }
    const at = (u) => { const f = Math.min(2.999, u * 3), k = Math.floor(f), t = f - k; return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, ang + bend * u]; };
    if (depth > 0 && (depth > 1 || L > 50 * s)) {
      const ns = 5 + Math.floor(L / (20 * s)); let sd = R() < 0.5 ? 1 : -1;
      for (let k = 1; k <= ns; k++) {
        if (R() < 0.07) continue;
        const u = (k + (R() - 0.5) * 0.6) / (ns + 1); if (u <= 0.04 || u >= 0.93) continue;
        if (R() > 0.2) sd = -sd;
        const [bx, by, a0] = at(u);
        shoot(bx, by, a0 + sd * (0.6 + R() * 0.4), L * (0.46 - u * 0.26) * (0.75 + R() * 0.5), depth - 1, col, nlen * 0.92);
      }
    }
    for (let k = 0; k < 3; k++) needles(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], nlen * s, 0.8, (u) => col((k + u) / 3));
  };
  // 8: a bough's shoot — base on the left, tip on the right (the cards keep this way round: base toward the trunk)
  inTile(8, () => shoot(4 * s, 130 * s, -0.04, 245 * s, 2, nCol(122, 24, 17, 14), 12));
  // 9: hanging fringe — a twig along the top with thin needled shoots hanging down
  inTile(9, () => {
    const y0 = 22 * s; twig(2 * s, y0, 250 * s, y0 + 6 * s, 1.4 * s, 'rgba(112,74,42,1)'); needles(2 * s, y0, 250 * s, y0 + 6 * s, 10 * s, 0.5, nCol(124, 22, 14, 10));
    // (0.0.66) the curtain under a spruce bough: hanging twigs ("paws") lean outward toward the bough's tip (on the
    // right) — the long ones near the trunk FR.a0° off the vertical, the short ones near the tip FR.a1°, neighbours
    // alternating a few degrees. Each paw is a whole spruce twig: a central shoot with 4–7 side shoots, left and right in
    // turn, at 35–50° forward (down), the lowest ~45% of the central shoot, shorter toward its tip. The side shoots run
    // mostly downward, along the neighbouring paws rather than across them: the paws overlap into a mass, not a net.
    const FR = { a0: 15, a1: 30, n: 12 }, D = Math.PI / 180, fCol = nCol(126, 22, 13, 14);
    for (let k = 0; k < FR.n; k++) {
      const f = k / (FR.n - 1), x = (16 + f * 210 + (R() - 0.5) * 10) * s;
      const th = (FR.a0 + (FR.a1 - FR.a0) * f + (k % 2 ? 3 : -3) + (R() - 0.5) * 3) * D, a = Math.PI / 2 - th;
      const want = (222 - f * 110) * (0.82 + R() * 0.18) * s;
      const L = Math.min(want, (250 * s - y0) / Math.cos(th), (250 * s - x) / Math.max(0.05, Math.sin(th + 0.06)));
      const ns = Math.max(4, Math.min(7, Math.round(L / (32 * s)))); let sd = R() < 0.5 ? 1 : -1;
      for (let j = 0; j < ns; j++) {
        const u = 0.1 + (j + (R() - 0.5) * 0.4) / ns * 0.8; sd = -sd; if (R() < 0.08) continue;
        const bx = x + Math.cos(a) * L * u, by = y0 + 3 * s + Math.sin(a) * L * u;
        shoot(bx, by, a + sd * (35 + R() * 15) * D, L * (0.48 - 0.36 * u) * (0.85 + R() * 0.25), 0, fCol, 13, sd * -0.06);
      }
      shoot(x, y0 + 3 * s, a, L, 0, fCol, 12, 0.04 + R() * 0.06);
    }
  });
  // 10: young tip — short light-green shoot
  inTile(10, () => shoot(10 * s, 128 * s, -0.08, 230 * s, 2, (u) => hsl(98 + R() * 14, 32 + R() * 10, 25 + R() * 8 + u * 6), 12));
  // 11: dark inner needles — shaded old growth, irregular clumps
  inTile(11, () => { for (let k = 0; k < 16; k++) { const x = (20 + R() * 216) * s, y = (20 + R() * 216) * s; shoot(x, y, R() * 6.28, (50 + R() * 70) * s, 1, () => hsl(125 + R() * 20, 18 + R() * 10, 8 + R() * 8), 12); } });

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  return tex;
}

// Builder for foliage cards: quads with atlas uvs and volume-style normals (pointing out of the crown centre).
// ---- wind v2 (demo): per-vertex tree data, filled while a tree / bush is being emitted ----
// cur: { rx, rz, ry, H, sp (species index), ax, ay, az, L (branch length), hang, trunk (attach = the vertex itself) }
export const WCTX = { on: false, cur: null };
// arrays: [A (root x, root z, height, species), B (branch attach xyz, branch length), C (hang, root y), D (strand start xyz)]
export function wpush(W, v) {
  const [arrA, arrB, arrC, arrD] = W, c = WCTX.cur;
  if (!c) { arrA.push(v.x, v.z, 0, 7); arrB.push(v.x, v.y, v.z, 1); arrC.push(0, v.y); arrD.push(v.x, v.y, v.z); return; }
  arrA.push(c.rx, c.rz, c.H, c.sp);
  if (c.trunk) arrB.push(v.x, v.y, v.z, 1); else arrB.push(c.ax, c.ay, c.az, c.L);
  arrC.push(c.hang, c.ry);
  if (c.trunk || c.sx === undefined) arrD.push(v.x, v.y, v.z); else arrD.push(c.sx, c.sy, c.sz);
}
export function wattrs(g, W) {
  if (!W[0].length) return;
  g.setAttribute('wndA', new THREE.Float32BufferAttribute(W[0], 4)); g.setAttribute('wndB', new THREE.Float32BufferAttribute(W[1], 4));
  g.setAttribute('wndC', new THREE.Float32BufferAttribute(W[2], 2)); g.setAttribute('wndD', new THREE.Float32BufferAttribute(W[3], 3));
}

export class CardAcc {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.uv = []; this.W = [[], [], [], []]; }
  // centre, half-width/height vectors (ax, ay), tile, crown centre for normals, tint, sway (bottom, top), flipU
  card(c, ax, ay, tile, crownC, col, swB = 0.3, swT = 0.8, flipU = false) {
    const [u0, v0, u1, v1] = tileUV(tile), pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const corner = pts.map(([a, b]) => c.clone().addScaledVector(ax, a).addScaledVector(ay, b));
    const fn = new THREE.Vector3().crossVectors(ax, ay).normalize();
    const nrm = corner.map((q) => {
      const o = crownC ? q.clone().sub(crownC).normalize() : fn.clone();
      if (crownC && o.dot(fn) < 0) fn.negate();
      return o.multiplyScalar(0.75).addScaledVector(fn, 0.25).normalize();
    });
    const uv = pts.map(([a, b]) => [((flipU ? -a : a) + 1) / 2 * (u1 - u0) + u0, (b + 1) / 2 * (v1 - v0) + v0]);
    const ao = corner.map((q) => { if (!crownC || !this.rad) return 1; const d = Math.min(1, q.distanceTo(crownC) / this.rad); return (0.5 + 0.5 * d) * (0.85 + 0.15 * Math.max(-1, Math.min(1, (q.y - crownC.y) / this.rad))); });
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = corner[i]; this.p.push(q.x, q.y, q.z); this.n.push(nrm[i].x, nrm[i].y, nrm[i].z);
      this.uv.push(uv[i][0], uv[i][1]); this.c.push(col.r * ao[i], col.g * ao[i], col.b * ao[i]); this.s.push(i >= 2 ? swT : swB);
      if (WCTX.on) wpush(this.W, q);
    }
  }
  // geometry from Acc-like (no uv) blob for the dark core, uv projected onto the core tile
  coreFrom(geo, col, sway) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, Nn = g.attributes.normal, [u0, v0, u1, v1] = tileUV(TILE.core);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      this.p.push(x, y, z); this.n.push(Nn.getX(i), Nn.getY(i), Nn.getZ(i)); this.c.push(col.r, col.g, col.b); this.s.push(sway);
      if (WCTX.on) wpush(this.W, new THREE.Vector3(x, y, z));
      const fu = ((x + z) * 0.35 % 1 + 1) % 1, fv = ((y * 0.45) % 1 + 1) % 1;
      this.uv.push(u0 + (0.05 + 0.9 * fu) * (u1 - u0), v0 + (0.05 + 0.9 * fv) * (v1 - v0));
    }
    if (g !== geo) g.dispose(); geo.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeBoundingSphere();
    wattrs(g, this.W);
    return g;
  }
}

// random card orientation around a point: returns [ax, ay] half-extents
export function cardAxes(R, size, outward, mode) {
  const V = THREE.Vector3;
  let nrm;
  if (mode === 'hang') nrm = new V(R() - 0.5, 0, R() - 0.5).normalize();
  else if (mode === 'flat') nrm = new V((R() - 0.5) * 0.5, 1, (R() - 0.5) * 0.5).normalize();
  else nrm = outward.clone().multiplyScalar(0.45).add(new V(R() - 0.5, (R() - 0.5) * 0.8 + 0.35, R() - 0.5)).normalize();
  const up = Math.abs(nrm.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0);
  const ax = new V().crossVectors(up, nrm).normalize(), ay = new V().crossVectors(nrm, ax).normalize();
  const rot = mode === 'hang' ? 0 : (R() - 0.5) * 1.2, c = Math.cos(rot), s = Math.sin(rot);
  const asp = mode === 'hang' ? 1.5 : 1 + R() * 0.8, wide = mode === 'hang' ? false : R() < 0.6;
  const kx = wide ? Math.sqrt(asp) : 1 / Math.sqrt(asp), ky = 1 / kx;
  const ax2 = ax.clone().multiplyScalar(c).addScaledVector(ay, s), ay2 = ay.clone().multiplyScalar(c).addScaledVector(ax, -s);
  return [ax2.multiplyScalar(size * kx), ay2.multiplyScalar(size * ky)];
}

// ---- tileable bark textures (repeat in both directions) ----
export function makeBark(kind, size = 256) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'), R = rng(kind === 'birch' ? 515 : 717);
  const wrapLine = (pts, w, col) => { for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); g.stroke(); } };
  if (kind === 'birch') {
    g.fillStyle = '#e9e5db'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${150 + R() * 60},${150 + R() * 55},${140 + R() * 50},${0.08 + R() * 0.12})`; g.fillRect(R() * size, R() * size, 4 + R() * 30, 2 + R() * 6); }
    for (let i = 0; i < 70; i++) { // lenticels: short dark horizontal dashes
      const x = R() * size, y = R() * size, w = 6 + R() * 26, h = 1 + R() * 2.5;
      for (const dx of [-size, 0, size]) { g.fillStyle = `rgba(30,28,26,${0.55 + R() * 0.4})`; g.fillRect(x + dx, y, w, h); }
    }
    for (let i = 0; i < 10; i++) { // dark patches
      const x = R() * size, y = R() * size, w = 10 + R() * 30, h = 6 + R() * 14;
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) { g.fillStyle = 'rgba(40,36,32,0.75)'; g.beginPath(); g.ellipse(x + dx, y + dy, w / 2, h / 2, 0, 0, 7); g.fill(); }
    }
  } else {
    g.fillStyle = '#6b5a47'; g.fillRect(0, 0, size, size);
    const n = 14;
    for (let k = 0; k < n; k++) { // vertical furrows with periodic wobble
      const x0 = (k + R() * 0.6) / n * size, ph = R() * 6.28, amp = 3 + R() * 6, cyc = 1 + Math.floor(R() * 3);
      const pts = []; for (let y = 0; y <= size; y += 8) pts.push([x0 + Math.sin(y / size * Math.PI * 2 * cyc + ph) * amp, y]);
      wrapLine(pts, 4 + R() * 4, 'rgba(28,22,17,0.85)');
      wrapLine(pts.map(([x, y]) => [x + 5, y]), 2, 'rgba(150,130,105,0.35)');
    }
    for (let i = 0; i < 60; i++) { // cross cracks between furrows
      const x = R() * size, y = R() * size; wrapLine([[x, y], [x + 8 + R() * 12, y + (R() - 0.5) * 5]], 1.5, 'rgba(30,24,18,0.6)');
    }
    const id = g.getImageData(0, 0, size, size), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const v = (R() - 0.5) * 26; d[i] += v; d[i + 1] += v; d[i + 2] += v; }
    g.putImageData(id, 0, 0);
  }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// accumulator that keeps uvs (for bark)
export class TexAcc {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.uv = []; this.W = [[], [], [], []]; }
  add(geo, colorFn, swayFn, us = 1, vs = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, Nn = g.attributes.normal, UV = g.attributes.uv, v = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); nn.fromBufferAttribute(Nn, i);
      this.p.push(v.x, v.y, v.z); this.n.push(nn.x, nn.y, nn.z);
      const c = colorFn(v, nn); this.c.push(c.r, c.g, c.b); this.s.push(swayFn ? swayFn(v) : 0);
      this.uv.push(UV ? UV.getX(i) * us : 0, UV ? UV.getY(i) * vs : 0);
      if (WCTX.on) wpush(this.W, v);
    }
    if (g !== geo) g.dispose(); geo.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('sway', new THREE.Float32BufferAttribute(this.s, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.computeBoundingSphere(); wattrs(g, this.W); return g;
  }
}

// single leaf: folded along the midrib; petiole at origin, tip along +y, face normal +z
export function leafGeo(L, W, shape) {
  const f = W * 0.35, pts = shape === 'willow'
    ? [[0, 0, 0], [-W * 0.6, L * 0.25, f], [-W, L * 0.55, f], [0, L, 0], [W, L * 0.55, f], [W * 0.6, L * 0.25, f]]
    : [[0, 0, 0], [-W * 0.75, L * 0.25, f], [-W, L * 0.55, f], [-W * 0.55, L * 0.82, f * 0.6], [0, L, 0], [W * 0.55, L * 0.82, f * 0.6], [W, L * 0.55, f], [W * 0.75, L * 0.25, f]];
  const mid = [0, L * 0.5, 0], pos = [], col = [], sw = [], nor = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    for (const q of [mid, a, b]) { pos.push(...q); const e = q === mid ? 1.08 : 0.92; col.push(e, e, e); sw.push(1); nor.push(0, 0, 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
