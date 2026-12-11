import * as THREE from 'three';

// A modern trekking rucksack (~60 l, sand coloured): a tall body narrowing to a rounded top, the front bulging, a
// curved back panel with a mesh insert, a lid ("brain") with a pocket, a front pocket with a zip, mesh side pockets,
// compression straps with buckles, S-shaped padded shoulder straps, a hip belt with padded wings, a haul loop.
// Local frame: x across, y up (standing on y = 0), z forward (the front of the pack; the back panel is at -z).
// Returns a list of [geometry, colour function (vertex) -> THREE.Color]; the caller merges them.
export function backpackParts(o = {}) {
  const C = (h) => new THREE.Color(h), tmp = new THREE.Color();
  const cMain = C(o.main || '#c3aa82'), cDark = C(o.dark || '#a48b66'), cMesh = C('#8f7c5f'), cStrap = C('#3d3a33'), cBuckle = C('#24231f'), cZip = C('#2f2c27'), cPad = C('#b39b74');
  const n2 = (x, y) => Math.sin(x * 41.3 + y * 17.1) * 0.5 + Math.sin(x * 13.7 - y * 29.9) * 0.5;
  const shade = (c, k) => (v) => tmp.copy(c).multiplyScalar(1 + k * n2(v.x * 3 + v.z * 2, v.y * 3));
  const parts = [];
  const sgnPow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  // ---- main body: lofted rounded sections; width, depth and the front bulge vary with the height ----
  const H = 0.66, NY = 26, NR = 28;
  const prof = (u) => {
    // u 0..1 bottom -> top
    const w = 0.29 + 0.035 * Math.sin(Math.PI * Math.min(1, u * 1.25)) - 0.07 * Math.pow(Math.max(0, u - 0.62) / 0.38, 1.6);
    const dFront = 0.10 + 0.045 * Math.sin(Math.PI * Math.min(1, u * 1.15)) - 0.04 * Math.pow(Math.max(0, u - 0.7) / 0.3, 1.5);
    const dBack = 0.105 - 0.01 * u;
    const backBow = 0.012 * Math.sin(Math.PI * u);           // the back panel follows the back a little
    return { w, dFront, dBack, backBow };
  };
  // a point on the body surface at height u and section angle a (0: +x side, pi/2: front), pushed out by `out`
  const surf = (u, a, out = 0) => {
    const p = prof(u), ca = Math.cos(a), sa = Math.sin(a), front = sa > 0;
    const x = sgnPow(ca, 0.55) * p.w / 2;
    let z = sgnPow(sa, front ? 0.75 : 0.35) * (front ? p.dFront : p.dBack); if (!front) z += p.backBow * (1 - Math.abs(ca));
    const l = Math.hypot(x, z) || 1;
    return new THREE.Vector3(x + x / l * out, u * H, z + z / l * out);
  };
  {
    const pos = [], idx = [];
    const cap = (u) => (u < 0.06 ? Math.sqrt(Math.max(0, 1 - Math.pow(1 - u / 0.06, 2))) : u > 0.9 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.9) / 0.1, 2))) : 1);
    for (let j = 0; j <= NY; j++) {
      const u = j / NY, y = u * H, p = prof(u), k = Math.max(0.02, cap(u));
      for (let i = 0; i < NR; i++) {
        const a = i / NR * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const x = sgnPow(ca, 0.55) * p.w / 2 * k;
        const front = sa > 0;
        let z = sgnPow(sa, front ? 0.75 : 0.35) * (front ? p.dFront : p.dBack) * k;
        if (!front) z += p.backBow * (1 - Math.abs(ca));
        // soft creases in the fabric
        const cr = 1 + 0.012 * Math.sin(y * 38 + a * 3) * (front ? 1 : 0.3);
        pos.push(x * cr, y + (u > 0.9 ? 0.02 * (1 - Math.abs(ca)) * (u - 0.9) * 10 : 0), z * cr);
      }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NR; i++) { const a = j * NR + i, b = j * NR + (i + 1) % NR, c = a + NR, d = b + NR; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // the bottom panel and the back are a darker fabric
    parts.push([g, (v) => (v.y < 0.05 || v.z < -0.075 ? shade(cDark, 0.04)(v) : shade(cMain, 0.05)(v))]);
  }
  // a soft rounded block (superellipsoid), optionally bowed
  const soft = (w, h, d, e = 0.4, ny = 12, nr = 18) => {
    const g = new THREE.SphereGeometry(1, nr, ny), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) P.setXYZ(i, sgnPow(P.getX(i), e) * w / 2, sgnPow(P.getY(i), e) * h / 2, sgnPow(P.getZ(i), e) * d / 2);
    g.computeVertexNormals(); return g;
  };
  const bodyZ = (u, front) => { const p = prof(u); return front ? p.dFront : -p.dBack; };
  // ---- lid: a domed pillow over the top, reaching a little forward, with a zip round its front ----
  {
    const g = soft(0.235, 0.06, 0.2, 0.5, 12, 20), P = g.attributes.position;
    // domed, its front edge drawn down over the body
    for (let i = 0; i < P.count; i++) { const z = P.getZ(i), y = P.getY(i), x = P.getX(i); P.setY(i, y - 0.03 * Math.pow(Math.max(0, z / 0.1), 2) - 0.012 * Math.pow(x / 0.12, 2)); }
    g.computeVertexNormals(); g.translate(0, H - 0.012, 0.012);
    parts.push([g, shade(cDark, 0.05)]);
    const zp = []; for (let k = 0; k <= 16; k++) { const a = Math.PI * (0.12 + 0.76 * k / 16); zp.push(new THREE.Vector3(Math.cos(a) * 0.108, H - 0.012 - 0.012 * Math.pow(Math.cos(a), 2), 0.012 + Math.sin(a) * 0.098)); }
    parts.push([tube(zp, 0.0035, 4), () => cZip]);
  }
  // ---- front pocket: a flat panel on the front, a zip down its side ----
  {
    const u0 = 0.2, u1 = 0.62, y0 = u0 * H, y1 = u1 * H, hh = y1 - y0;
    const g = soft(0.19, hh, 0.035, 0.35, 10, 16), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) + (y0 + y1) / 2, u = y / H; P.setZ(i, P.getZ(i) + bodyZ(u, true) - 0.006); }
    g.translate(0, (y0 + y1) / 2, 0); g.computeVertexNormals();
    parts.push([g, shade(cDark, 0.05)]);
    const zp = []; for (let k = 0; k <= 10; k++) { const y = y0 + 0.02 + (hh - 0.04) * k / 10, u = y / H; zp.push(new THREE.Vector3(0.07, y, bodyZ(u, true) + 0.012)); }
    parts.push([tube(zp, 0.003, 4), () => cZip]);
  }
  // ---- mesh side pockets low on both sides ----
  for (const sx of [-1, 1]) {
    const g = soft(0.045, 0.2, 0.17, 0.4, 10, 14); g.translate(sx * (prof(0.18).w / 2 + 0.008), 0.12, 0.0);
    parts.push([g, (v) => tmp.copy(cMesh).multiplyScalar(0.85 + 0.25 * ((Math.floor(v.y * 160) + Math.floor(v.z * 160)) % 2))]);
  }
  // ---- compression straps round the sides with buckles at the front edge; two straps down the front ----
  for (const sx of [-1, 1]) for (const u of [0.42, 0.66]) {
    const pts = [], nrm = [];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, a = -0.42 * Math.PI + 0.78 * Math.PI * t, uu = u + 0.04 * (t - 0.5), q = surf(uu, a, 0.004);
      q.x *= sx; pts.push(q); nrm.push(new THREE.Vector3(q.x, 0, q.z).normalize());
    }
    parts.push([ribbon(pts, nrm, 0.02, 0.003), () => cStrap]);
    const q = surf(u + 0.01, 0.2 * Math.PI, 0.008); q.x *= sx;
    const bk = new THREE.BoxGeometry(0.012, 0.028, 0.034); bk.rotateY(Math.atan2(q.x, q.z) - Math.PI / 2 * sx); bk.translate(q.x, q.y, q.z); parts.push([bk, () => cBuckle]);
  }
  for (const sx of [-1, 1]) {
    const pts = [];
    for (let k = 0; k <= 10; k++) { const y = H - 0.02 - 0.3 * k / 10, u = y / H; pts.push(new THREE.Vector3(sx * 0.055, y, bodyZ(u, true) + (y > H - 0.05 ? 0.022 : 0.005))); }
    parts.push([ribbon(pts, pts.map(() => new THREE.Vector3(0, 0, 1)), 0.022, 0.003), () => cStrap]);
    const bk = new THREE.BoxGeometry(0.03, 0.03, 0.008); bk.translate(sx * 0.055, H - 0.17, bodyZ((H - 0.17) / H, true) + 0.01); parts.push([bk, () => cBuckle]);
  }
  // ---- back panel: a padded mesh insert ----
  {
    const g = soft(0.22, 0.46, 0.03, 0.3, 10, 14), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) + 0.33, u = y / H, p = prof(u); P.setZ(i, P.getZ(i) - p.dBack - p.backBow * 0.9 - 0.004); }
    g.translate(0, 0.33, 0); g.computeVertexNormals();
    parts.push([g, (v) => tmp.copy(cMesh).multiplyScalar(0.7 + 0.18 * ((Math.floor(v.x * 120) + Math.floor(v.y * 120)) % 2))]);
  }
  // ---- shoulder straps: padded, S-shaped, from the top of the back down to the hip belt ----
  for (const sx of [-1, 1]) {
    const pts = [], rad = [];
    for (let k = 0; k <= 14; k++) {
      const t = k / 14, y = 0.6 - 0.46 * t, u = y / H, p = prof(u);
      const off = 0.03 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 1.1));   // lies on the back panel, a little off it in the middle
      pts.push(new THREE.Vector3(sx * (0.05 + 0.055 * Math.sin(t * Math.PI * 0.9) + 0.025 * t), y, -p.dBack - p.backBow - off));
      rad.push(t < 0.06 || t > 0.94 ? 0.035 : 0.06);
    }
    parts.push([ribbon(pts, pts.map(() => new THREE.Vector3(0, 0, -1)), rad, 0.016), (v) => tmp.copy(cPad).multiplyScalar(0.92 + 0.06 * n2(v.y * 4, v.x * 4))]);
    // the adjustment strap hanging below
    const lo = pts[pts.length - 1];
    parts.push([tube([lo.clone(), new THREE.Vector3(lo.x * 1.3, lo.y - 0.05, lo.z + 0.03), new THREE.Vector3(lo.x * 1.5, lo.y - 0.1, lo.z + 0.07)], 0.005, 4, 0.35), () => cStrap]);
  }
  // ---- hip belt: padded wings at the bottom of the back, a strap round the front ----
  for (const sx of [-1, 1]) {
    const g = soft(0.1, 0.085, 0.035, 0.4, 10, 14), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i); P.setZ(i, P.getZ(i) + 0.9 * x * x * 8 * 0.05); }
    g.rotateY(-sx * 0.55); g.translate(sx * 0.16, 0.1, -prof(0.15).dBack + 0.01); g.computeVertexNormals();
    parts.push([g, shade(cPad, 0.04)]);
    const pts = [new THREE.Vector3(sx * 0.2, 0.1, -0.04), new THREE.Vector3(sx * 0.21, 0.09, 0.03), new THREE.Vector3(sx * 0.17, 0.07, 0.09)];
    parts.push([tube(pts, 0.006, 4, 0.35), () => cStrap]);
  }
  // ---- haul loop on top of the back ----
  parts.push([tube([new THREE.Vector3(-0.035, H - 0.02, -0.08), new THREE.Vector3(0, H + 0.025, -0.095), new THREE.Vector3(0.035, H - 0.02, -0.08)], 0.006, 4), () => cStrap]);
  return parts;
}
// a flat band along points: width across (number or per point), thickness along the given normals
function ribbon(pts, nrm, width, thick) {
  const curve = new THREE.CatmullRomCurve3(pts), steps = Math.max(6, pts.length * 2), pos = [], idx = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPointAt(t), T = curve.getTangentAt(t), j = Math.min(nrm.length - 1, Math.round(t * (nrm.length - 1)));
    const n = nrm[j].clone(), side = new THREE.Vector3().crossVectors(T, n).normalize(); n.crossVectors(side, T).normalize();
    const w = (Array.isArray(width) ? width[Math.min(width.length - 1, Math.round(t * (width.length - 1)))] : width) / 2, th = thick / 2;
    // a rounded rectangle section: 8 points
    for (const [a, b] of [[-1, -0.6], [-1, 0.6], [-0.8, 1], [0.8, 1], [1, 0.6], [1, -0.6], [0.8, -1], [-0.8, -1]]) pos.push(c.x + side.x * a * w + n.x * b * th, c.y + side.y * a * w + n.y * b * th, c.z + side.z * a * w + n.z * b * th);
  }
  const S = 8;
  for (let i = 0; i < steps; i++) for (let k = 0; k < S; k++) { const a = i * S + k, b = i * S + (k + 1) % S; idx.push(a, b, a + S, b, b + S, a + S); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// a tube along points (radius: number or per point); flat < 1 squashes it across its path (a strap)
function tube(pts, rad, segs = 6, flat = 1) {
  const curve = new THREE.CatmullRomCurve3(pts), steps = Math.max(4, pts.length * 2);
  const pos = [], idx = [];
  const fr = curve.computeFrenetFrames(steps, false);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, c = curve.getPointAt(t), r = Array.isArray(rad) ? rad[Math.min(rad.length - 1, Math.round(t * (rad.length - 1)))] : rad;
    const N = fr.normals[i], B = fr.binormals[i];
    for (let k = 0; k < segs; k++) { const a = k / segs * Math.PI * 2; pos.push(c.x + (N.x * Math.cos(a) + B.x * Math.sin(a) * flat) * r, c.y + (N.y * Math.cos(a) + B.y * Math.sin(a) * flat) * r, c.z + (N.z * Math.cos(a) + B.z * Math.sin(a) * flat) * r); }
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < segs; k++) { const a = i * segs + k, b = i * segs + (k + 1) % segs; idx.push(a, a + segs, b, b, a + segs, b + segs); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// one mesh of the parts (vertex colours, Lambert), for the demo page
export function backpackMesh(o) {
  const geos = [];
  for (const [g, cf] of backpackParts(o)) {
    const ng = g.index ? g.toNonIndexed() : g, P = ng.attributes.position, col = new Float32Array(P.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const c = cf(v); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    ng.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); ng.deleteAttribute('uv'); geos.push(ng);
  }
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o2 = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o2 * 3); nor.set(g.attributes.normal.array, o2 * 3); col.set(g.attributes.color.array, o2 * 3); o2 += g.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}
