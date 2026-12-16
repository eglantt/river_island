import * as THREE from 'three';
import { backpackParts } from './backpack.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A two-person dome tent (after the photo, 17.12): blue canvas on two crossing poles in yellow sleeves, a black
// "bathtub" floor rising ~16 cm up the walls, an arched door on the wide side with yellow trim (the door panel rolled up
// at the bottom, inside), a little "umbrella" fly over the vent at the top. No pegs, no guy lines.
// Inside: a rolled sleeping bag at the back wall and the rucksack (backpack.js).
// Local frame: x along the length (2 m), z across (1.5 m), y up, the ground at y = 0, the door faces +z.
// Returns a list of [geometry, colour function (vertex) -> THREE.Color, kind]; kind: 'canvas' (outer shell, the part the
// wind may billow), 'inner', 'trim', 'gear'.
export const TENT = { HX: 1.0, HZ: 0.75, H: 1.1, SKIRT: 0.12, door: { a: 0.6, yT: 0.85, y0: 0.125 } };
export function tentParts(o = {}) {
  const { HX, HZ, H, SKIRT } = TENT, C = (h) => new THREE.Color(h), tmp = new THREE.Color(), V3 = THREE.Vector3;
  const cBlue = C(o.blue || '#3c79d2'), cBlue2 = C('#346cc0'), cIn = C('#1d3a72'), cBlack = C('#1c1d20'), cBlack2 = C('#28292d');
  const cYel = C('#f2b233'), cYel2 = C('#d99a22'), cClip = C('#17181a'), cTip = C('#3a3c40'), cFloor = C('#202124');
  const n2 = (x, y) => Math.sin(x * 37.1 + y * 11.3) * 0.5 + Math.sin(x * 9.7 - y * 23.9) * 0.5;
  const parts = [];
  // ---- the surface: base rectangle side k (0 front +z, 1 left -x, 2 back -z, 3 right +x), position f 0..1 along the
  // side, height parameter t 0 (ground) .. 1 (apex). Steep walls at the foot, a flattish top; the panels sag a little
  // between the poles (the corners), most in the middle of a panel ----
  const CO = [[HX, HZ], [-HX, HZ], [-HX, -HZ], [HX, -HZ]];
  // (17.12, after the drawing) the half-width at a height, as a share of the base: 0.82 at 50 %, 0.61 at 75 %, 0.34 at 90 %
  // of the height, a rounded apex; the poles run along the corners of these sections, so they bend the same way
  const prof = (t) => { const u = Math.sin(t * Math.PI / 2); return [Math.pow(Math.max(0, 1 - Math.pow(u, 1.8)), 0.6), H * u]; };
  const tOfC = (c) => Math.asin(Math.pow(1 - Math.pow(c, 1 / 0.6), 1 / 1.8)) / (Math.PI / 2);
  const SAG = 0.03, FLARE = 0.025;
  const surf0 = (k, f, t, out = new V3()) => {
    const a = CO[k], b = CO[(k + 1) % 4], [c, h] = prof(t), s = 1 - SAG * Math.sin(Math.PI * Math.min(1, t * 1.15)) * Math.sin(Math.PI * f);
    // soft wrinkles across each panel, none at the seams
    // and tension creases running from the corners up and inwards across the panel
    const e = Math.sin(Math.PI * f) * Math.sin(Math.PI * Math.min(1, t * 1.1));
    const w = e * (0.005 * n2(f * 2.3 + k * 1.7, t * 1.9 + k) + 0.006 * Math.sin((f - 0.5 + t * (f < 0.5 ? 0.9 : -0.9)) * 26 + k) * Math.sin(Math.PI * f));
    // the bathtub flares out a little towards the ground
    const fl = FLARE * Math.max(0, 1 - h / SKIRT);
    return out.set((a[0] + (b[0] - a[0]) * f) * c * (s - w) * (1 + fl / HX), h, (a[1] + (b[1] - a[1]) * f) * c * (s - w) * (1 + fl / HZ));
  };
  const mkNormal = (S) => (k, f, t) => {
    const e = 1e-3, fa = Math.min(1, Math.max(0, f)), t0 = Math.min(1 - 2e-3, Math.max(1e-3, t));
    const f0 = Math.max(0, fa - e), f1 = Math.min(1, fa + e);
    const du = S(k, f1, t0).sub(S(k, f0, t0)), dv = S(k, fa, t0 + e).sub(S(k, fa, t0 - e));
    return dv.cross(du).normalize(); // outward
  };
  // t from a height, c from t
  const tOfY = (y) => Math.asin(Math.min(1, Math.max(0, y) / H)) / (Math.PI / 2);
  // ---- the poles' lower ends and the canvas pulled to them (17.12) ----
  // Above HB a pole runs in its sleeve along the corner seam (OFF: the pole's centre off the canvas); below HB it goes on
  // straight along its own tangent, down and out into the ground. The canvas and the bathtub at each corner are pulled
  // out to that line (fully at the seam, fading out ~18 cm into the panels), so the sleeve stays sewn on with no gap.
  const smo = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
  const OFF = 0.025, HB = 0.36, tB = tOfY(HB), normal0 = mkNormal(surf0);
  const cornerN0 = (k, t) => normal0(k, 0.002, t).add(normal0((k + 3) % 4, 0.998, t)).normalize();
  const seam0 = (k, t) => surf0(k, 0, t).addScaledVector(cornerN0(k, Math.max(0.01, t)), OFF);
  const LINE = [0, 1, 2, 3].map((k) => { const PB = seam0(k, tB), TB = PB.clone().sub(seam0(k, tB + 0.01)).normalize(); return { PB, TB }; });
  const lineAt = (k, h) => LINE[k].PB.clone().addScaledVector(LINE[k].TB, (h - HB) / LINE[k].TB.y);
  const NP = 120, PULL = [0, 1, 2, 3].map((k) => { const tab = []; for (let i = 0; i <= NP; i++) { const t = tB * i / NP, h = prof(t)[1], d = lineAt(k, h).sub(seam0(k, t)).multiplyScalar(Math.min(1, h / 0.25)); /* only along the sleeve: below its end the canvas goes its own way to the floor's corner, the bare pole apart */ tab.push([d.x, d.z]); } return tab; });
  const pullAt = (k, t) => { if (t >= tB) return [0, 0]; const u = Math.max(0, t) / tB * NP, i = Math.min(NP - 1, Math.floor(u)), q = u - i, A = PULL[k][i], B = PULL[k][i + 1]; return [A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q]; };
  const SIDE = [2 * HX, 2 * HZ, 2 * HX, 2 * HZ], FADE = 0.18;
  const surf = (k, f, t, out = new V3()) => {
    surf0(k, f, t, out);
    if (t < tB) {
      const wa = 1 - smo(0, FADE, f * SIDE[k]), wb = 1 - smo(0, FADE, (1 - f) * SIDE[k]);
      if (wa > 0) { const d = pullAt(k, t); out.x += d[0] * wa; out.z += d[1] * wa; }
      if (wb > 0) { const d = pullAt((k + 1) % 4, t); out.x += d[0] * wb; out.z += d[1] * wb; }
    }
    return out;
  };
  const normal = mkNormal(surf);
  // outward normal at a corner crease: the mean of the two panels meeting there
  const cornerN = (k, t) => normal(k, 0.002, t).add(normal((k + 3) % 4, 0.998, t)).normalize();
  // ---- the door: an arch on the front panel; sill at the top of the bathtub ----
  // (17.12) a half-ellipse 1.2 m wide at the sill, its top at 0.85 m
  const D = { a: 0.6, yT: 0.85, y0: SKIRT + 0.005 };
  const inDoor = (k, x, y) => k === 0 && y > D.y0 && (x / D.a) ** 2 + ((y - D.y0) / (D.yT - D.y0)) ** 2 < 1;
  const NS = [36, 28, 36, 28], NT = 36;
  const shell = (off, inward, colour) => {
    const pos = [], idx = [], p = new V3();
    const rows = []; // per side, vertex indices [i][j]
    for (let k = 0; k < 4; k++) {
      const base = pos.length / 3;
      for (let i = 0; i <= NS[k]; i++) for (let j = 0; j <= NT; j++) {
        const f = i / NS[k], t = j / NT * 0.999;
        surf(k, f, t, p);
        const n = (f < 1e-6 ? cornerN(k, t) : f > 1 - 1e-6 ? cornerN((k + 1) % 4, t) : normal(k, f, t));
        p.addScaledVector(n, off); pos.push(p.x, p.y, p.z);
      }
      rows.push(base);
      for (let i = 0; i < NS[k]; i++) for (let j = 0; j < NT; j++) {
        const a = base + i * (NT + 1) + j, b = a + NT + 1;
        const cx = (pos[a * 3] + pos[(b + 1) * 3]) / 2, cy = (pos[a * 3 + 1] + pos[(b + 1) * 3 + 1]) / 2;
        if (inDoor(k, cx, cy)) continue;
        if (inward) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    // the apex is closed by the top rows meeting (c -> 0); a small fan keeps it sealed
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return [g, colour];
  };
  // outer canvas: blue, the black bathtub below SKIRT with a crisp edge, faint panel mottling
  parts.push([...shell(0, false, (v) => (v.y < SKIRT ? tmp.copy(cBlack).lerp(cBlack2, 0.5 + 0.5 * n2(v.x * 3, v.z * 3)) : tmp.copy(cBlue).lerp(cBlue2, 0.5 + 0.5 * n2(v.x * 2 + v.z, v.y * 2)))), 'canvas']);
  // inner side (seen through the door): dark blue, black bathtub
  parts.push([...shell(-0.008, true, (v) => (v.y < SKIRT ? cBlack : tmp.copy(cIn).multiplyScalar(0.9 + 0.15 * n2(v.x * 2, v.y * 2)))), 'inner']);
  // floor (0.0.74): sewn to the walls — its rim is the very bottom edge of the inner side of the walls, point for point,
  // then rings shrinking to the centre; no gap anywhere along the walls (a flat sheet 2 % smaller left a strip of ground)
  {
    const rim = [], p = new V3();
    for (let k = 0; k < 4; k++) for (let i = 0; i < NS[k]; i++) { const f = i / NS[k]; surf(k, f, 0, p); const n = f < 1e-6 ? cornerN(k, 0) : normal(k, f, 0); p.addScaledVector(n, -0.008); rim.push([p.x, p.z]); }
    const RS = [1, 0.93, 0.8, 0.6, 0.38, 0.16], M = rim.length, pos = [], idx = [];
    for (const sc of RS) for (const [x, z] of rim) pos.push(x * sc, 0.016 + 0.008 * (1 - sc), z * sc); // 1.6-2.4 cm up: clear of the ground under it
    const c = pos.length / 3; pos.push(0, 0.024, 0);
    for (let r = 0; r < RS.length - 1; r++) for (let i = 0; i < M; i++) { const a = r * M + i, b = r * M + (i + 1) % M; idx.push(a, a + M, b, b, a + M, b + M); }
    const last = (RS.length - 1) * M; for (let i = 0; i < M; i++) idx.push(last + i, c, last + (i + 1) % M);
    const fl = new THREE.BufferGeometry(); fl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fl.setIndex(idx); fl.computeVertexNormals();
    // face up
    if (fl.attributes.normal.getY(c) < 0) { const ix = fl.index.array; for (let i = 0; i < ix.length; i += 3) { const q = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = q; } fl.computeVertexNormals(); }
    parts.push([fl, () => cFloor, 'inner']);
  }
  // ---- raised bands on the surface: a strip along a curve of (k, f, t) samples, rounded in section ----
  const band = (pts, w, hgt, cf) => {
    // pts: [{p: V3 on the surface, n: outward normal}]
    const pos = [], idx = [], M = pts.length, S = 5;
    for (let m = 0; m < M; m++) {
      const { p, n } = pts[m], tg = pts[Math.min(M - 1, m + 1)].p.clone().sub(pts[Math.max(0, m - 1)].p).normalize();
      const bn = new V3().crossVectors(n, tg).normalize();
      for (let s = 0; s < S; s++) { const u = s / (S - 1) * 2 - 1, q = p.clone().addScaledVector(bn, u * w / 2).addScaledVector(n, 0.004 + hgt * Math.sqrt(Math.max(0, 1 - u * u))); pos.push(q.x, q.y, q.z); }
    }
    for (let m = 0; m < M - 1; m++) for (let s = 0; s < S - 1; s++) { const a = m * S + s, b = a + S; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // make sure the strip faces outward
    const nn = g.attributes.normal; let dot = 0; for (let m = 0; m < M; m++) { const i = (m * S + 2) * 3; dot += nn.array[i] * pts[m].n.x + nn.array[i + 1] * pts[m].n.y + nn.array[i + 2] * pts[m].n.z; }
    if (dot < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    parts.push([g, cf, 'trim']);
  };
  const yel = (v) => tmp.copy(cYel).lerp(cYel2, 0.5 + 0.5 * n2(v.x * 5, v.y * 5 + v.z));
  // ---- tubes along a curve (pole, sleeves): section radius rw across x rh up from the canvas ----
  const tube = (pts, rw, rh, cf, kind = 'trim', taper = 0) => {
    const pos = [], idx = [], M = pts.length, S = 10;
    for (let m = 0; m < M; m++) {
      const { p, n } = pts[m], tg = pts[Math.min(M - 1, m + 1)].p.clone().sub(pts[Math.max(0, m - 1)].p).normalize();
      const bn = new V3().crossVectors(n, tg).normalize(), nn = new V3().crossVectors(tg, bn).normalize();
      const end = taper ? Math.min(1, Math.min(m, M - 1 - m) / taper) : 1, k = 0.82 + 0.18 * end;
      for (let s = 0; s < S; s++) { const an = s / S * Math.PI * 2, q = p.clone().addScaledVector(bn, Math.cos(an) * rw * k).addScaledVector(nn, Math.sin(an) * rh * k); pos.push(q.x, q.y, q.z); }
    }
    for (let m = 0; m < M - 1; m++) for (let s = 0; s < S; s++) { const a = m * S + s, b = m * S + (s + 1) % S; idx.push(a, b, a + S, b, b + S, a + S); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // outward winding check against the radial direction
    const nr = g.attributes.normal; let dot = 0; for (let i = 0; i < M * S; i += 7) { const m = Math.floor(i / S); dot += (pos[i * 3] - pts[m].p.x) * nr.array[i * 3] + (pos[i * 3 + 1] - pts[m].p.y) * nr.array[i * 3 + 1] + (pos[i * 3 + 2] - pts[m].p.z) * nr.array[i * 3 + 2]; }
    if (dot < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    parts.push([g, cf, kind]);
  };
  const cPole = C('#9a9da2'), grey = () => cPole;
  // a sweep of a 2D section [u across, v out of the canvas] along a curve of {p, n}
  const sweep = (pts, sec, cf) => {
    const pos = [], idx = [], M = pts.length, S = sec.length;
    for (let m = 0; m < M; m++) {
      const { p, n } = pts[m], tg = pts[Math.min(M - 1, m + 1)].p.clone().sub(pts[Math.max(0, m - 1)].p).normalize();
      const bn = new V3().crossVectors(n, tg).normalize(), nn = new V3().crossVectors(tg, bn).normalize();
      for (const [u, v] of sec) { const q = p.clone().addScaledVector(bn, u).addScaledVector(nn, v); pos.push(q.x, q.y, q.z); }
    }
    for (let m = 0; m < M - 1; m++) for (let s = 0; s < S; s++) { const a = m * S + s, b = m * S + (s + 1) % S; idx.push(a, b, a + S, b, b + S, a + S); }
    // close both ends
    for (const m of [0, M - 1]) { const c = pos.length / 3, p = pts[m].p; let cx = 0, cy = 0, cz = 0; for (let s = 0; s < S; s++) { cx += pos[(m * S + s) * 3]; cy += pos[(m * S + s) * 3 + 1]; cz += pos[(m * S + s) * 3 + 2]; } pos.push(cx / S, cy / S, cz / S); for (let s = 0; s < S; s++) { const a = m * S + s, b = m * S + (s + 1) % S; if (m === 0) idx.push(c, b, a); else idx.push(c, a, b); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nr = g.attributes.normal; let dot = 0; for (let m = 0; m < M; m++) for (let s = 0; s < S; s += 3) { const i = m * S + s; dot += (pos[i * 3] - pts[m].p.x) * nr.array[i * 3] + (pos[i * 3 + 1] - pts[m].p.y) * nr.array[i * 3 + 1] + (pos[i * 3 + 2] - pts[m].p.z) * nr.array[i * 3 + 2]; }
    if (dot < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    parts.push([g, cf, 'trim']);
  };
  const circle = (r, n = 8) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r]);
  // the sleeve's section (17.12): a drop 12 x 30 mm, round around the pole (centre at v = 0), its narrow edge sewn to the
  // seam 24 mm in from the pole's centre
  const drop = (sc = 1) => {
    const r = 0.006 * sc, L = 0.027 * sc, // the tip 2 mm into the canvas: no light between the seam and the sleeve
      al = Math.asin(r / L), out = [];
    for (let i = 0; i <= 10; i++) { const a = -al + (Math.PI + 2 * al) * i / 10; out.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const lx = Math.cos(al) * r, ly = -Math.sin(al) * r;
    out.push([lx * 0.5 * -1, (ly + -L) / 2], [0, -L], [lx * 0.5, (ly - L) / 2]);
    return out;
  };
  // ---- the two poles (fibreglass, 10 mm): one smooth arc each, from the ground to the ground over the diagonal. Up
  // the walls the pole runs in its sleeve along the corner seam; near the ground it leaves the corner gently and is
  // pushed a few centimetres into the earth 6-7 cm beyond the floor's corner, doing the work of a peg; a black tape pulls
  // the floor's corner to it. The sleeve is one piece from 25 cm above the ground to the top panel, bound in four places
  // with black tape ----
  const tTop = tOfC(0.36);
  for (let k = 0; k < 4; k++) {
    const c = CO[k], dl = Math.hypot(c[0], c[1]), dH = new V3(c[0] / dl, 0, c[1] / dl);
    // (17.12) one convex arc, no inflection: above HB the pole follows the corner seam; below it goes on straight along
    // its own tangent, down and out, and that line reaches the ground 5-6 cm beyond the floor's corner by itself
    const seam = (t) => { const n = cornerN(k, Math.max(0.01, t)); return { p: surf(k, 0, t).addScaledVector(n, OFF), n }; };
    const PB = seam(tB).p, TB = PB.clone().sub(seam(tB + 0.01).p).normalize(); // pointing down and out
    const at = (t) => {
      if (t >= tB) return seam(t);
      const h = HB * t / tB, q = PB.clone().addScaledVector(TB, (h - HB) / TB.y);
      return { p: q, n: cornerN(k, Math.max(0.01, t)) };
    };
    const pp = []; for (let j = 0; j <= 64; j++) pp.push(at(0.985 * j / 64));
    // into the ground along the same line
    pp.unshift({ p: PB.clone().addScaledVector(TB, (-0.045 - HB) / TB.y), n: pp[0].n });
    sweep(pp, circle(0.005), grey);
    // the sleeve: one piece, a drop in section
    // the sleeve runs on ~5 cm under the umbrella's edge
    let tEnd = tTop; { const p0 = at(tTop).p; while (tEnd < 0.97 && at(tEnd).p.distanceTo(p0) < 0.05) tEnd += 0.002; }
    const tSl = tOfY(0.25), sp = []; for (let j = 0; j <= 44; j++) sp.push(at(tSl + (tEnd - tSl) * j / 44));
    sweep(sp, drop(), yel);
    // black binding tape round the sleeve: four bands, 25 mm wide
    for (const q of [0.06, 0.36, 0.64, 0.92]) { const t0 = tSl + (tTop - tSl) * q, bp = []; for (let j = 0; j <= 3; j++) bp.push(at(t0 + 0.012 * (j / 3 - 0.5))); sweep(bp, drop(1.15), () => cClip); }
    // the floor's corner, the black tape to the pole where it goes into the ground
    const cc = surf(k, 0, 0); cc.y = 0.008; const F = at(0).p.clone(); F.y = 0.008;
    const len = cc.distanceTo(F) + 0.03, tab = new THREE.BoxGeometry(0.026, 0.003, len);
    tab.rotateY(Math.atan2(dH.x, dH.z)); tab.translate((cc.x + F.x) / 2, 0.007, (cc.z + F.z) / 2); parts.push([tab, () => cClip, 'trim']);
  }
  // door trim: the arch outline on the front panel
  {
    const pts = [], N = 80, x0 = HX;
    const fOf = (x, t) => { // solve x = HX (1 - 2f) c s(f, t) for f on the front panel
      let f = 0.5 - x / (2 * x0); for (let it = 0; it < 6; it++) { const px = surf(0, f, t).x; f += (px - x) / (2 * x0 * Math.max(0.2, prof(t)[0])); f = Math.min(1, Math.max(0, f)); } return f;
    };
    const push = (x, y) => { const t = tOfY(y), f = fOf(x, t); pts.push({ p: surf(0, f, t), n: normal(0, f, t) }); };
    for (let i = 0; i <= N; i++) { const a = i / N * Math.PI; push(D.a * Math.cos(a), D.y0 + (D.yT - D.y0) * Math.sin(a)); }
    band(pts, 0.042, 0.003, yel);
    // sill: the black bathtub edge under the door, rolled over (a soft round lip)
    const sp = []; for (let i = 0; i <= 24; i++) { const x = D.a - 2 * D.a * i / 24, t = tOfY(D.y0), f = fOf(x, t); sp.push({ p: surf(0, f, t), n: new V3(0, 1, 0.35).normalize() }); }
    band(sp, 0.03, 0.012, () => cBlack2);
  }
  // ---- the "umbrella" over the vent at the top: a cap a little above the canvas with a flared lip, dark underside ----
  {
    const T0 = tOfC(0.36), T1 = 0.995, NJ = 10, p = new V3(), N4 = NS.map((n) => Math.ceil(n / 2));
    const rings = [];
    for (let j = 0; j <= NJ; j++) {
      const t = T0 + (T1 - T0) * j / NJ, lip = Math.pow(1 - j / NJ, 3), ring = [];
      for (let k = 0; k < 4; k++) for (let i = 0; i < N4[k]; i++) {
        const f = i / N4[k]; surf(k, f, t, p);
        const n = f < 1e-6 ? cornerN(k, t) : normal(k, f, t);
        p.addScaledVector(n, 0.035 + 0.025 * lip); ring.push(p.x, p.y - 0.02 * lip, p.z);
      }
      rings.push(ring);
    }
    const RN = rings[0].length / 3;
    for (const [side, off] of [[1, 0], [-1, -0.0025]]) {
      const pos = [], idx = [];
      for (const r of rings) for (let i = 0; i < RN; i++) pos.push(r[i * 3], r[i * 3 + 1] + off, r[i * 3 + 2]);
      for (let j = 0; j < NJ; j++) for (let i = 0; i < RN; i++) {
        const a = j * RN + i, b = j * RN + (i + 1) % RN, c = a + RN, d = b + RN;
        if (side < 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
      const top = pos.length / 3; pos.push(0, H + 0.035 + off, 0); // close the crown
      const lastR = NJ * RN; for (let i = 0; i < RN; i++) if (side < 0) idx.push(lastR + i, lastR + (i + 1) % RN, top); else idx.push(lastR + i, top, lastR + (i + 1) % RN);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      parts.push([g, side > 0 ? (v) => tmp.set('#2f62b3').multiplyScalar((Math.abs(Math.abs(v.x) / HX - Math.abs(v.z) / HZ) < 0.025 ? 0.8 : 1) * (0.95 + 0.06 * n2(v.x * 3, v.z * 3))) : () => cIn, side > 0 ? 'cap' : 'inner']);
    }
    // the vent under it: a dark mesh window on the back panel
    const vg = []; for (let i = 0; i <= 10; i++) for (let j = 0; j <= 3; j++) vg.push([0.36 + 0.28 * i / 10, T0 + 0.01 + 0.05 * j / 3]);
    const vpos = [], vidx = [];
    for (const [f, t] of vg) { surf(2, f, t, p); p.addScaledVector(normal(2, f, t), 0.003); vpos.push(p.x, p.y, p.z); }
    for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; vidx.push(a, a + 1, b, b, a + 1, b + 1); }
    const v = new THREE.BufferGeometry(); v.setAttribute('position', new THREE.Float32BufferAttribute(vpos, 3)); v.setIndex(vidx); v.computeVertexNormals();
    parts.push([v, () => cClip, 'trim']);
  }
  // ---- inside ----
  // the door panel rolled up at the bottom of the doorway, inside, tied with two tapes
  {
    const zW = surf(0, 0.5, tOfY(SKIRT)).z - 0.055, L = 2 * D.a + 0.04;
    const roll = new THREE.CylinderGeometry(0.05, 0.05, L, 12, 48); roll.rotateZ(Math.PI / 2);
    const P = roll.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), u = (x / L + 0.5) * 3, k = 0.72 + 0.28 * Math.pow(Math.max(0, Math.sin(Math.PI * (u % 1))), 0.6); P.setY(i, P.getY(i) * k + 0.003 * n2(x * 9, P.getZ(i) * 30)); P.setZ(i, P.getZ(i) * k); }
    roll.computeVertexNormals(); roll.translate(0, SKIRT + 0.012, zW);
    parts.push([roll, (v) => (Math.abs(Math.abs(v.x) - L / 6) < 0.012 ? cBlack : tmp.copy(cBlue).lerp(cIn, 0.25 + 0.2 * n2(v.x * 7, v.y * 40))), 'gear']);
  }
  // the rolled sleeping bag along the back wall: the end shows the spiral of the roll, two straps
  {
    const cBag = C(o.bag || '#a8392c'), cBag2 = C('#7d2a21'), cLin = C('#3a3a3e'), r = 0.14, L = 0.72, bx = -0.42, bz = -0.42;
    const bag = new THREE.CylinderGeometry(r, r * 0.97, L, 18, 6, true); bag.rotateZ(Math.PI / 2); bag.rotateY(0.08); bag.translate(bx, 0.012 + r, bz);
    parts.push([bag, (v) => (Math.abs(Math.abs(v.x - bx) - 0.2) < 0.022 ? cClip : tmp.copy(cBag).lerp(cBag2, 0.5 + 0.5 * n2(v.x * 8, v.y * 6 + v.z * 6))), 'gear']);
    for (const sx of [-1, 1]) {
      const e = new THREE.CircleGeometry(r * (sx > 0 ? 0.97 : 1), 24, 0, Math.PI * 2); e.rotateY(sx * Math.PI / 2); e.translate(sx * L / 2, 0, 0); e.rotateY(0.08); e.translate(bx, 0.012 + r, bz);
      const cy = 0.012 + r;
      parts.push([e, (v) => { const dy = v.y - cy, dz = (v.z - bz) + (v.x - bx) * 0.08, rr = Math.hypot(dy, dz) / r, a = Math.atan2(dy, dz); const sp = (rr * 5.5 - a / (Math.PI * 2) + 10) % 1; return sp < 0.22 ? cLin : tmp.copy(cBag).multiplyScalar(0.85 + 0.1 * rr); }, 'gear']);
    }
  }
  // the rucksack standing at the back on the other side, its back to the wall, its front to the door
  {
    const px = 0.38, pz = -0.3, ry = -0.25;
    for (const [g0, cf] of backpackParts()) {
      const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position, v = new V3(), cols = [];
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); cols.push(cf(v).clone()); }
      g.rotateY(ry); g.translate(px, 0.012, pz);
      let k = 0; parts.push([g, () => cols[k++ % cols.length], 'gear']);
    }
  }
  return parts;
}

// colour the parts and merge them into indexed geometries (position, normal, color, and sway when o.sway is given):
// by kind, or by groups o.groups = { name: [kinds...] }
export function tentGeometries(o = {}) {
  const by = {};
  for (const [g0, cf, kind] of tentParts(o)) {
    const g = g0; if (!g.attributes.normal) g.computeVertexNormals(); if (g.attributes.uv) g.deleteAttribute('uv');
    const P = g.attributes.position, col = new Float32Array(P.count * 3), sw = new Float32Array(P.count), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const c = cf(v); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; if (o.sway) sw[i] = o.sway(v, kind); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); if (o.sway) g.setAttribute('sway', new THREE.BufferAttribute(sw, 1));
    if (!g.index) { const ix = new Uint32Array(P.count); for (let i = 0; i < P.count; i++) ix[i] = i; g.setIndex(new THREE.BufferAttribute(ix, 1)); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'sway'].includes(k)) g.deleteAttribute(k);
    (by[kind] = by[kind] || []).push(g);
  }
  const groups = o.groups || Object.fromEntries(Object.keys(by).map((k) => [k, [k]])), out = {};
  for (const name in groups) { const list = groups[name].flatMap((k) => by[k] || []); if (list.length) out[name] = mergeVertices(mergeGeometries(list, false), 1e-5); }
  return out;
}
