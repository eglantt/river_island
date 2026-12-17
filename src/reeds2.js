// Cattail instead of the reeds (grass demo a4, a5: stiff leaves, grey-green; the heads 3D only, 17.12): where the game's reeds grow (the walls at the waterline, along
// the banks, the island's arcs) there grows cattail: bunches painted by code on a canvas (fans of long flat leaves
// with dry ones at the foot, the same with brown "sausage" heads, low young shoots, last year's broken dry stalks)
// as two crossed upright planes, at any distance (no switching by the distance: nothing fades or thins out as one
// comes closer); and, for volume close up, a share in 3D: fans of ribbon leaves and stems with their heads.
// The game's reed meshes stay as they were and are only hidden while the cattail is on.
import * as THREE from 'three';
import { patch } from './shaders.js';

export const REEDS2 = { reedOn: 1, reedDens: 0.5, reed3D: 0.64, reedSpike: 0.16, reedW: 0.8, reedH: 1 }; // (0.0.82) the build of 18.12
function rng(seed) { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- the atlas: 4 tall cells (W x 4W) ----
export function makeReedAtlas(W) {
  const Hh = W * 4, cv = document.createElement('canvas'); cv.width = W * 4; cv.height = Hh; const g = cv.getContext('2d'), R = rng(5150);
  const hsl = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  // a long flat leaf: a ribbon from its base, nearly straight, the upper part arching over (droop)
  const leaf = (x0, y0, len, ang, droop, w0, cb, ct) => {
    const N = 18, L = [], Rr = [], pts = []; let x = x0, y = y0, a = ang;
    for (let i = 0; i <= N; i++) { pts.push([x, y]); const t = i / N; a += droop * Math.max(0, t - 0.8) * 0.9; x += Math.sin(a) * len / N; y -= Math.cos(a) * len / N; }
    for (let i = 0; i <= N; i++) {
      const t = i / N, [px, py] = pts[i], [qx, qy] = pts[Math.min(N, i + 1)], [rx, ry] = pts[Math.max(0, i - 1)];
      const dx = qx - rx, dy = qy - ry, dl = Math.hypot(dx, dy) || 1, w = w0 * (t < 0.85 ? 1 - t * 0.25 : (1 - t) / 0.15 * 0.79) * 0.5;
      L.push([px - dy / dl * w, py + dx / dl * w]); Rr.push([px + dy / dl * w, py - dx / dl * w]);
    }
    const [ex, ey] = pts[N];
    const gr = g.createLinearGradient(x0, y0, ex, ey); gr.addColorStop(0, cb); gr.addColorStop(1, ct);
    g.fillStyle = gr; g.beginPath(); g.moveTo(L[0][0], L[0][1]); for (const p of L) g.lineTo(p[0], p[1]); for (let i = Rr.length - 1; i >= 0; i--) g.lineTo(Rr[i][0], Rr[i][1]); g.closePath(); g.fill();
  };
  // a shoot: a fan of 5-9 leaves from one base
  const shoot = (x0, h, young) => {
    const n = 5 + Math.floor(R() * 5), side = R() < 0.5 ? -1 : 1;
    for (let k = 0; k < n; k++) {
      const dry = R() < (young ? 0.03 : 0.07), f = k / n;
      // (a5) stiff: a narrow fan, nearly straight; only some leaves bend, and only at the top
      const ang = (f - 0.5) * 0.28 + (R() - 0.5) * 0.1, len = h * (0.6 + R() * 0.4) * (1 - Math.abs(f - 0.5) * 0.3);
      const bend = R() < 0.3 ? side * (R() < 0.5 ? -1 : 1) * (0.8 + R() * 1.2) : 0;
      // matte grey / blue-green, paler to the tip; dry: pale straw
      const l = 22 + R() * 9, hue = 80 + R() * 18, sat = 36 + R() * 10; // darker and in the grass's own greens (17.12)
      leaf(x0 + (f - 0.5) * W * 0.03, Hh, len, ang, bend, W * (0.045 + R() * 0.03),
        dry ? hsl(45, 22, 26) : hsl(hue + 6, sat + 4, l * 0.7), dry ? hsl(44 + R() * 6, 24, 42 + R() * 6) : hsl(hue, sat, l + 8));
    }
  };
  // a flowering stem: round, straight, the brown head and the thin bare spike above it
  const head = (x0, h) => {
    const tx = x0 + (R() - 0.5) * W * 0.06, ty = Hh - h;
    g.strokeStyle = hsl(95, 22, 38); g.lineWidth = Math.max(2, W * 0.016); g.beginPath(); g.moveTo(x0, Hh); g.lineTo(tx, ty); g.stroke();
    const hl = Hh * (0.05 + R() * 0.03), hw = W * (0.05 + R() * 0.015), y1 = ty + Hh * 0.035;
    const gr = g.createLinearGradient(tx - hw, 0, tx + hw, 0);
    const hc = 18 + R() * 10; gr.addColorStop(0, hsl(hc, 45, 14)); gr.addColorStop(0.45, hsl(hc, 48, 28)); gr.addColorStop(1, hsl(hc, 45, 16));
    g.fillStyle = gr; g.beginPath(); g.ellipse(tx, y1 + hl / 2, hw / 2, hl / 2, 0, 0, 6.283); g.fill();
    g.strokeStyle = hsl(35, 25, 45); g.lineWidth = Math.max(1, W * 0.008); g.beginPath(); g.moveTo(tx, y1 + 2); g.lineTo(tx, ty - Hh * 0.04); g.stroke();
  };
  const bx = () => W * (0.5 + (R() + R() + R() - 1.5) * 0.42);
  for (let c = 0; c < 4; c++) {
    g.save(); g.beginPath(); g.rect(c * W, 0, W, Hh); g.clip(); g.translate(c * W, 0); // nothing spills into the next cell
    if (c === 3) {
      // last year's: dry stalks, some broken over, brown leaves, a few new green shoots among them
      for (let i = 0; i < 14; i++) leaf(bx(), Hh, Hh * (0.3 + R() * 0.5), (R() - 0.5) * 0.3, (R() < 0.4 ? 1 : 0) * (R() < 0.5 ? -4 : 4), W * 0.03, hsl(35, 25, 32), hsl(40, 30, 55 + R() * 10));
      for (let i = 0; i < 5; i++) shoot(bx(), Hh * (0.35 + R() * 0.3), true);
    } else {
      const young = c === 2, nS = young ? 9 : 11, heads = [];
      for (let i = 0; i < nS; i++) {
        const x0 = bx(), h = Hh * (young ? 0.35 + R() * 0.25 : 0.7 + R() * 0.28);
        shoot(x0, h, young);
      }
      for (const [x0, h] of heads) head(x0, h);
    }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, canvas: cv };
}

function mkGeo(pos, col, sw, nor, idx, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
// a card: two crossed upright planes, 3 rows (the wind's bend)
function crossGeo() {
  const pos = [], col = [], sw = [], nor = [], uv = [], idx = [];
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI / 2 + 0.4, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5, b = pos.length / 3;
    for (let r = 0; r <= 3; r++) { const y = r / 3; for (const s of [-1, 1]) { pos.push(cx * s, y, cz * s); col.push(1, 1, 1); sw.push(y * y); nor.push(0, 1, 0); uv.push((s + 1) / 2, y); } }
    for (let r = 0; r < 3; r++) { const a0 = b + r * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  return mkGeo(pos, col, sw, nor, idx, uv);
}
// a 3D fan: 8 ribbon leaves from one base (unit height), leaning out, the tops arching over; now and then a dry one
function fanGeo(seed) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [], idx = [];
  const n = 8, S = 6;
  for (let k = 0; k < n; k++) {
    const az = k / n * 6.283 + (R() - 0.5) * 0.5, ox = Math.cos(az), oz = Math.sin(az), wx = -oz, wz = ox;
    const len = 0.6 + R() * 0.4, lean = 0.03 + R() * 0.12, droop = R() < 0.3 ? 1.5 + R() * 2 : 0, w = 0.02 + R() * 0.008, dry = R() < 0.07;
    const c0 = new THREE.Color(dry ? '#4a4028' : '#2f4420'), c1 = new THREE.Color(dry ? '#857852' : '#5e7a3a');
    const b = pos.length / 3; let x = 0, y = 0, a = lean;
    for (let i = 0; i <= S; i++) {
      const t = i / S, ww = w * (t < 0.85 ? 1 - t * 0.25 : (1 - t) / 0.15 * 0.79) * 0.5, c = c0.clone().lerp(c1, t);
      pos.push(ox * x + wx * ww, y, oz * x + wz * ww, ox * x - wx * ww, y, oz * x - wz * ww);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b); sw.push(y * y, y * y); nor.push(0, 1, 0, 0, 1, 0);
      a += droop * Math.max(0, t - 0.75) * 0.9; x += Math.sin(a) * len / S; y += Math.cos(a) * len / S;
    }
    for (let i = 0; i < S; i++) { const a0 = b + i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  return mkGeo(pos, col, sw, nor, idx);
}
// a flowering stem: a thin round stem (a narrow cross), the brown head (a 6-sided cylinder, narrowed ends), the spike
function spikeGeo() {
  const pos = [], col = [], sw = [], nor = [], idx = [];
  const gs = new THREE.Color('#5a7046'), hd = new THREE.Color('#8a5230'), hd2 = new THREE.Color('#a0643c'), tp = new THREE.Color('#a8986e');
  const v = (x, y, z, c, nx = 0, ny = 1, nz = 0) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); sw.push(y * y); nor.push(nx, ny, nz); return pos.length / 3 - 1; };
  for (const [ax, az] of [[1, 0], [0, 1]]) { const w = 0.005; const a = v(-ax * w, 0, -az * w, gs), b = v(ax * w, 0, az * w, gs), c = v(-ax * w, 0.82, -az * w, gs), d = v(ax * w, 0.82, az * w, gs); idx.push(a, b, c, b, d, c); }
  // the head: y 0.69..0.84 of the height, radius 1.3 cm (the x/z scale stays 1)
  const Ns = 8, rows = [[0.69, 0.012], [0.703, 0.018], [0.827, 0.018], [0.84, 0.011]], base = pos.length / 3; // (a5) ~3.6 cm thick
  rows.forEach(([y, r]) => { for (let i = 0; i < Ns; i++) { const a = i / Ns * 6.283; v(Math.cos(a) * r, y, Math.sin(a) * r, i % 3 === 0 ? hd2 : hd, Math.cos(a) * 0.45, 0.9, Math.sin(a) * 0.45); } });
  for (let ri = 0; ri < rows.length - 1; ri++) for (let i = 0; i < Ns; i++) { const a = base + ri * Ns + i, b = base + ri * Ns + (i + 1) % Ns, c = a + Ns, d = b + Ns; idx.push(a, b, c, b, d, c); }
  for (const [ax, az] of [[1, 0], [0, 1]]) { const w = 0.002; const a = v(-ax * w, 0.84, -az * w, tp), b = v(ax * w, 0.84, az * w, tp), c = v(0, 0.92, 0, tp); idx.push(a, b, c); }
  return mkGeo(pos, col, sw, nor, idx);
}

export function createReeds2(world, Q, scene, P0 = {}) {
  const P = Object.assign({}, REEDS2, P0);
  const group = new THREE.Group(); group.name = 'reeds2'; scene.add(group);
  const atlas = makeReedAtlas(Q.atlas >= 512 ? 256 : 128);
  const src = [['reeds', 0], ['reedWalls', 1], ['reedPan', 1], ['reedIsle', 2]];
  const R = rng(9090), M = new THREE.Matrix4(), pv = new THREE.Vector3(), qv = new THREE.Quaternion(), sv = new THREE.Vector3();
  const cards = [], fans = [], spikes = [], olds = [];
  for (const [k, kind] of src) {
    const m = world.meshes[k]; if (!m) continue; olds.push(m);
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, M); M.decompose(pv, qv, sv);
      const h = sv.y * P.reedH * (k === 'reedPan' ? 1.05 : 1);
      // cards on a share of the stems' places (a little sparser along the banks)
      if (R() < P.reedDens * (kind === 0 ? 0.8 : 1)) {
        const cell = h < 1.5 && R() < 0.55 ? 2 : R() < 0.12 ? 3 : R() < 0.4 ? 1 : 0;
        cards.push([pv.x, pv.y, pv.z, (0.6 + R() * 0.45) * P.reedW, h * 1.05 * (0.92 + R() * 0.16), R() * 6.283, cell]);
        // (a5) the heads are 3D only (lighter brown and thicker: they read black and thin before) (painted on both planes of a card they showed twice): some stand among the cards
        if (cell !== 2 && h > 1.3 && R() < P.reedSpike * 0.9) spikes.push([pv.x + (R() - 0.5) * 0.2, pv.y, pv.z + (R() - 0.5) * 0.2, h * (0.95 + R() * 0.15)]);
      }
      // 3D: fans of leaves, some with a flowering stem
      if (R() < P.reed3D * 0.35) {
        fans.push([pv.x, pv.y, pv.z, h * (0.8 + R() * 0.3), R() * 6.283, Math.floor(R() * 3)]);
        if (R() < P.reedSpike * 2.5 && h > 1.3) spikes.push([pv.x + (R() - 0.5) * 0.1, pv.y, pv.z + (R() - 0.5) * 0.1, h * (0.95 + R() * 0.2)]);
      }
    }
  }
  // ---- the cards: no thinning, no fading, by the distance or by the angle ----
  const cmat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: atlas.tex, alphaTest: 0.5, alphaToCoverage: !!Q.bloom }), 'reed', 0.8,
    { GUST: '', NOFLIP: '', HIDECAMP: '', TBOOST: '', TVERT: '' }); // TBOOST (0.0.82), TVERT (0.0.83): the torch x3.5, as on the leaves (dark cards far off showed nothing)
  { const ob = cmat.onBeforeCompile;
    cmat.onBeforeCompile = (sh) => {
      ob(sh);
      sh.vertexShader = 'attribute float aCell;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
          #ifdef USE_MAP
            vMapUv = vMapUv * vec2(0.25, 1.0) + vec2(aCell * 0.25, 0.0);
          #endif`);
    };
    cmat.customProgramCacheKey = () => 'typhaC'; }
  const dm = new THREE.Object3D(), col = new THREE.Color();
  const cgeo = crossGeo();
  const inst = (geo, mat, list, set, bright) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((it, i) => { set(it); dm.updateMatrix(); m.setMatrixAt(i, dm.matrix); const v = (0.85 + R() * 0.3) * bright; m.setColorAt(i, col.setRGB(v, v, v)); });
    m.count = list.length; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false; m.receiveShadow = !!Q.shadows; group.add(m); return m;
  };
  const cel = new Float32Array(Math.max(1, cards.length)); cards.forEach((c, i) => { cel[i] = c[6]; });
  cgeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cel, 1));
  inst(cgeo, cmat, cards, ([x, y, z, w, h, yaw]) => { dm.position.set(x, y, z); dm.rotation.set((R() - 0.5) * 0.06, yaw, (R() - 0.5) * 0.06); dm.scale.set(w, h, w); }, 1.2);
  // ---- 3D fans and flowering stems ----
  const fmat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'reed', 0.8, { GUST: '', NOFLIP: '', HIDECAMP: '', TBOOST: '', TVERT: '' });
  fmat.customProgramCacheKey = () => 'typhaF';
  const fgeos = [fanGeo(11), fanGeo(23), fanGeo(37)];
  for (let v = 0; v < 3; v++) inst(fgeos[v], fmat, fans.filter((f) => f[5] === v), ([x, y, z, h, yaw]) => { dm.position.set(x, y, z); dm.rotation.set(0, yaw, 0); dm.scale.set(h, h, h); }, 1.0);
  const smat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'reed', 0.4, { GUST: '', NOFLIP: '', HIDECAMP: '', TVERT: '' });
  smat.customProgramCacheKey = () => 'typhaS';
  const sgeo = spikeGeo();
  inst(sgeo, smat, spikes, ([x, y, z, h]) => { dm.position.set(x, y, z); dm.rotation.set((R() - 0.5) * 0.06, R() * 6.283, (R() - 0.5) * 0.06); dm.scale.set(1, h, 1); }, 1.0);

  const vF = fgeos[0].attributes.position.count;
  const stats = { cards: cards.length, fans: fans.length, spikes: spikes.length,
    verts: cards.length * cgeo.attributes.position.count + fans.length * vF + spikes.length * sgeo.attributes.position.count,
    oldVerts: olds.reduce((a, m) => a + m.count * m.geometry.attributes.position.count, 0) };
  function update() { const on = P.reedOn > 0.5; group.visible = on; for (const m of olds) m.visible = !on; }
  function dispose() {
    scene.remove(group); for (const m of olds) m.visible = true;
    group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of [cmat, fmat, smat]) m.dispose(); atlas.tex.dispose();
  }
  return { P, update, dispose, stats, atlas, group };
}
