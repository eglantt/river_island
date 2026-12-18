import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// (0.0.94) butterflies and dragonflies drawn by code: wing pictures on canvases (5 butterflies of our parts, 4 kinds of
// dragonfly wings with their vein net), bodies from simple solids with vertex colours. No pictures from outside.
//
// Butterfly atlas: 5 columns (species) x 2 rows (upper side / under side), 256 px cells. In a cell the right-hand wings
// of the butterfly lie with the body along the left edge (x = 0) and its head up (y = 0): the fore wing over the top,
// the hind wing below; the 3D quads take their parts of the cell.

export const BF_SPECIES = ['brimstone', 'white', 'peacock', 'tortoiseshell', 'blue'];
const BW = 256;

const rnd = (s) => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

// outlines in cell pixels: one wing pair traced from the silhouette the user gave (18.12), the same for all species:
// the right-hand fore and hind wing, body side at x = 0, head up; mirrored for the left side in 3D
const FORE_PTS = [191.0, 9.6, 185.1, 5.2, 180.7, 3.7, 177.7, 3.7, 177.0, 3.0, 163.7, 3.0, 163.0, 3.7, 154.1, 4.5, 153.4, 5.2, 145.3, 6.7, 142.3, 8.2, 140.1, 8.2, 137.9, 9.6, 134.2, 10.4, 132.0, 11.8, 123.2, 14.8, 106.9, 22.9, 87.8, 34.7, 70.1, 48.0, 50.9, 64.9, 35.4, 81.2, 22.9, 96.7, 14.0, 109.2, 14.0, 153.4, 20.6, 153.4, 21.4, 152.7, 28.8, 152.7, 29.5, 152.0, 36.1, 152.0, 36.9, 151.2, 44.2, 151.2, 45.0, 150.5, 52.4, 150.5, 53.1, 149.8, 59.7, 149.8, 60.5, 149.0, 67.8, 149.0, 68.6, 148.3, 76.0, 148.3, 76.7, 147.5, 83.3, 147.5, 84.1, 146.8, 91.4, 146.8, 92.2, 146.1, 99.6, 146.1, 100.3, 145.3, 106.9, 145.3, 107.7, 144.6, 115.0, 144.6, 115.8, 143.9, 128.3, 143.1, 118.0, 138.0, 116.5, 136.5, 117.3, 135.7, 141.6, 135.7, 142.3, 135.0, 146.0, 135.0, 154.1, 132.1, 158.6, 129.1, 165.9, 120.3, 169.6, 112.1, 170.4, 107.7, 171.8, 104.8, 172.6, 98.9, 173.3, 98.1, 173.3, 94.4, 174.0, 93.7, 174.0, 90.0, 176.3, 82.6, 176.3, 79.7, 179.2, 70.8, 191.0, 48.0, 194.7, 36.9, 194.7, 34.0, 195.4, 33.2, 195.4, 19.2, 194.7, 18.5, 194.7, 16.3];
const HIND_PTS = [139.4, 151.2, 124.6, 140.9, 120.2, 138.7, 115.8, 138.7, 115.0, 139.4, 107.7, 139.4, 106.9, 140.2, 100.3, 140.2, 99.6, 140.9, 92.2, 140.9, 91.4, 141.6, 84.1, 141.6, 83.3, 142.4, 76.7, 142.4, 76.0, 143.1, 68.6, 143.1, 67.8, 143.9, 60.5, 143.9, 59.7, 144.6, 53.1, 144.6, 52.4, 145.3, 45.0, 145.3, 44.2, 146.1, 36.9, 146.1, 36.1, 146.8, 29.5, 146.8, 28.8, 147.5, 14.0, 148.3, 14.0, 161.6, 13.3, 162.3, 9.6, 162.3, 11.1, 163.0, 11.1, 165.2, 19.9, 189.6, 31.7, 213.2, 46.5, 236.8, 55.3, 245.6, 62.7, 250.1, 70.1, 252.3, 73.0, 252.3, 73.7, 253.0, 84.1, 253.0, 84.8, 252.3, 88.5, 252.3, 89.2, 251.5, 94.4, 250.8, 103.2, 247.8, 120.2, 239.0, 126.1, 234.6, 136.4, 224.2, 146.0, 210.2, 151.2, 198.4, 151.2, 196.2, 152.7, 192.5, 152.7, 189.6, 153.4, 188.8, 153.4, 175.6, 152.7, 174.8, 152.7, 171.9, 151.2, 167.5, 148.2, 161.6];
function polyPath(g, a) { g.beginPath(); g.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) g.lineTo(a[i], a[i + 1]); g.closePath(); }
function forePath(g) { polyPath(g, FORE_PTS); }
function hindPath(g) { polyPath(g, HIND_PTS); }
function veins(g, fore, alpha, w = 1.1) {
  g.strokeStyle = `rgba(30,22,14,${alpha})`; g.lineWidth = w;
  const base = fore ? [14, 128] : [14, 156], ends = fore
    ? [[80, 52], [130, 22], [178, 8], [194, 40], [178, 76], [152, 108], [126, 138]]
    : [[80, 150], [132, 156], [152, 188], [138, 222], [104, 246], [62, 244], [30, 214]];
  for (const [x, y] of ends) { g.beginPath(); g.moveTo(base[0], base[1]); g.quadraticCurveTo((base[0] + x) * 0.5, (base[1] + y) * 0.5 + (fore ? 6 : -4), x, y); g.stroke(); }
  g.beginPath(); g.ellipse(fore ? 72 : 60, fore ? 108 : 182, fore ? 36 : 26, fore ? 12 : 16, fore ? -0.55 : 0.6, 0, 7); g.stroke();
}
function dot(g, x, y, r, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
function blob(g, x, y, rx, ry, a, c) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); }
function radial(g, x, y, r, stops) { const gr = g.createRadialGradient(x, y, 0, x, y, r); for (const [t, c] of stops) gr.addColorStop(t, c); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
function baseShade(g, x0, y0, r, c) { radial(g, x0, y0, r, [[0, c], [1, 'rgba(0,0,0,0)']]); }
function grain(g, R, n, a) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${a * R()})`; g.fillRect(R() * BW, R() * BW, 1.5, 1.5); } }

function paintWing(g, k, fore, under, R) {
  const clipPath = () => (fore ? forePath(g) : hindPath(g));
  const costa = (t) => [14 + 171 * t, 108 - 103 * t];            // along the fore wing's leading edge
  const foreEdge = [[192, 30], [186, 56], [172, 82], [152, 106], [132, 130]], hindEdge = [[148, 166], [152, 192], [140, 218], [118, 238], [90, 250], [58, 246]];
  g.save(); clipPath(); g.clip();
  if (k === 'brimstone') {
    g.fillStyle = under ? '#dfe09a' : '#f2dc3a'; g.fillRect(0, 0, BW, BW);
    if (!under) baseShade(g, 0, fore ? 128 : 160, 120, 'rgba(250,240,140,.6)');
    dot(g, fore ? 96 : 86, fore ? 96 : 196, under ? 3.5 : fore ? 5 : 6, under ? '#b0663a' : '#e87a1c');
    veins(g, fore, under ? 0.22 : 0.12, under ? 1.5 : 1.1);
  } else if (k === 'white') {
    g.fillStyle = under ? (fore ? '#f4f2e6' : '#ece4b4') : '#f6f5ef'; g.fillRect(0, 0, BW, BW);
    baseShade(g, 0, fore ? 128 : 160, 80, 'rgba(60,60,60,.45)');
    if (fore) {
      if (!under) blob(g, 186, 22, 44, 24, -0.6, '#26231f');
      dot(g, 128, 92, 8, under ? 'rgba(40,36,30,.7)' : '#2a2622'); dot(g, 116, 116, 7, under ? 'rgba(40,36,30,.7)' : '#2a2622');
    } else if (!under) blob(g, 44, 158, 14, 6, 0, 'rgba(40,36,30,.8)');
    veins(g, fore, 0.14);
  } else if (k === 'peacock') {
    if (under) {
      g.fillStyle = '#3e322a'; g.fillRect(0, 0, BW, BW);
      for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(${90 + R() * 40},${70 + R() * 30},55,.35)`; g.lineWidth = 0.8; g.beginPath(); const x = R() * BW, y = R() * BW; g.moveTo(x, y); g.lineTo(x + 10 + R() * 20, y + (R() - 0.5) * 6); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, 70, BW);
    } else {
      g.fillStyle = '#a5261b'; g.fillRect(0, 0, BW, BW);
      baseShade(g, 0, fore ? 128 : 170, 110, 'rgba(70,30,20,.7)');
      if (fore) {
        for (let i = 0; i < 5; i++) { const [x, y] = costa(0.34 + i * 0.09); blob(g, x + 3, y + 5, 8, 6, -0.55, i % 2 ? '#e8dcb8' : '#1b1512'); }
        radial(g, 160, 40, 36, [[0, '#3a5aa8'], [0.25, '#8a8ad0'], [0.42, '#1b1512'], [0.6, '#e6c870'], [0.8, '#f0dca0'], [1, 'rgba(165,38,27,0)']]);
        dot(g, 152, 34, 3.5, '#e9eef6'); dot(g, 168, 46, 3, '#e9eef6'); dot(g, 162, 26, 2.5, '#e9eef6');
        g.strokeStyle = 'rgba(60,40,30,.9)'; g.lineWidth = 8; clipPath(); g.stroke();
      } else {
        g.fillStyle = 'rgba(86,66,54,.9)'; g.beginPath(); g.arc(30, 180, 128, -0.5, 1.6); g.arc(30, 180, 70, 1.6, -0.5, true); g.fill();
        radial(g, 98, 198, 34, [[0, '#0e0c10'], [0.35, '#1b1c2c'], [0.5, '#4a68b8'], [0.62, '#1b1c2c'], [0.8, '#9c9890'], [1, 'rgba(120,110,100,0)']]);
        dot(g, 92, 194, 3.5, '#d8dde8'); dot(g, 106, 204, 3, '#d8dde8');
      }
      veins(g, fore, 0.12);
    }
  } else if (k === 'tortoiseshell') {
    if (under) {
      g.fillStyle = fore ? '#b39a6a' : '#3c2f24'; g.fillRect(0, 0, BW, BW);
      if (fore) { const [x1, y1] = costa(0.6), [x2, y2] = costa(0.35); blob(g, x1 + 4, y1 + 8, 24, 8, -0.55, '#2a221a'); blob(g, x2 + 4, y2 + 8, 14, 7, -0.55, '#2a221a'); g.fillStyle = 'rgba(40,30,20,.6)'; g.fillRect(0, 118, BW, BW); }
      else { g.fillStyle = '#8a7656'; g.beginPath(); g.moveTo(120, 150); g.lineTo(152, 196); g.lineTo(96, 250); g.lineTo(80, 190); g.fill(); }
      grain(g, R, 600, 0.25);
    } else {
      g.fillStyle = '#d9581a'; g.fillRect(0, 0, BW, BW);
      if (fore) {
        [0.36, 0.56, 0.78].forEach((t, i) => { const [x, y] = costa(t); blob(g, x + 4, y + 9, 14 + i * 2, 10, -0.55, '#17110d'); });
        [0.46, 0.67].forEach((t) => { const [x, y] = costa(t); blob(g, x + 3, y + 7, 8, 8, -0.55, '#f0c63a'); });
        blob(g, 178, 22, 7, 5, 0, '#f4eee0');
        blob(g, 96, 104, 10, 9, 0, '#17110d'); blob(g, 122, 120, 7, 7, 0, '#17110d');
        baseShade(g, 0, 128, 64, 'rgba(40,24,14,.8)');
      } else {
        g.fillStyle = '#1e1610'; g.beginPath(); g.moveTo(10, 146); g.bezierCurveTo(80, 140, 124, 160, 120, 196); g.bezierCurveTo(110, 230, 60, 240, 10, 220); g.fill();
      }
      g.strokeStyle = '#1e1610'; g.lineWidth = 16; clipPath(); g.stroke();
      for (const [x, y] of fore ? foreEdge : hindEdge) blob(g, x - 5, y - 2, 4.5, 3, 0.6, '#4e78c8');
      veins(g, fore, 0.15);
    }
  } else if (k === 'blue') {
    if (under) {
      g.fillStyle = fore ? '#c8c2b8' : '#bdb4a6'; g.fillRect(0, 0, BW, BW);
      baseShade(g, 0, fore ? 128 : 160, 80, 'rgba(120,150,170,.55)');
      const sp = fore ? [[70, 110], [100, 92], [130, 78], [150, 100], [114, 120]] : [[40, 172], [70, 166], [100, 186], [118, 208], [80, 226]];
      for (const [x, y] of sp) { dot(g, x, y, 5.5, '#f4f0e8'); dot(g, x, y, 3.3, '#1c1814'); }
      if (!fore) for (const [x, y] of hindEdge) blob(g, x - 8, y - 4, 6, 4, 0.5, '#e8822c');
    } else {
      radial(g, 0, fore ? 128 : 160, 230, [[0, '#8aa6f4'], [0.6, '#5c7ede'], [1, '#3a58b8']]);
      g.strokeStyle = '#1c1c24'; g.lineWidth = 6; clipPath(); g.stroke();
      veins(g, fore, 0.18);
    }
    g.strokeStyle = 'rgba(250,250,246,.95)'; g.lineWidth = 3; clipPath(); g.stroke();
  }
  grain(g, R, 900, 0.12);
  baseShade(g, 0, fore ? 128 : 160, 30, under ? 'rgba(40,30,20,.35)' : 'rgba(30,22,16,.55)');
  g.restore();
}

export function butterflyAtlas() {
  const c = document.createElement('canvas'); c.width = BW * BF_SPECIES.length; c.height = BW * 2;
  const g = c.getContext('2d'); const R = rnd(91);
  BF_SPECIES.forEach((k, i) => {
    for (let row = 0; row < 2; row++) {
      g.save(); g.translate(i * BW, row * BW);
      // hind first, the fore wing overlaps it
      paintWing(g, k, false, row === 1, R); paintWing(g, k, true, row === 1, R);
      g.restore();
    }
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; return t;
}

// a wing quad over the cell region y0..y1 (px), hinge along the body (the x axis), wing out along +z; S = cell size in m
function wingQuad(col, row, y0, y1, S) {
  const g = new THREE.BufferGeometry(), x0 = (BW / 2 - y0) / BW * S, x1 = (BW / 2 - y1) / BW * S;
  const u0 = col / BF_SPECIES.length, u1 = (col + 1) / BF_SPECIES.length, v = (yy) => 1 - (row * BW + yy) / (BW * 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, 0, x0, 0, S, x1, 0, S, x1, 0, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v(y0), u1, v(y0), u1, v(y1), u0, v(y1)], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex(row === 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]); // upper side faces up, the under side down
  return g;
}
export const BF_SIZE = { brimstone: 0.058, white: 0.062, peacock: 0.06, tortoiseshell: 0.05, blue: 0.034 };

// one butterfly as a group (preview / tests): wings fore/hind x left/right, each an upper and an under face
export function butterflyModel(k, atlas) {
  const col = BF_SPECIES.indexOf(k), Sw = BF_SIZE[k] / 2 * 256 / 195; // the cell size: the wing reaches x = 195 px
  const mat = new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.FrontSide });
  const grp = new THREE.Group(), wings = {};
  for (const side of [1, -1]) for (const part of ['fore', 'hind']) {
    const pivot = new THREE.Group(); pivot.scale.z = side;
    for (const row of [0, 1]) pivot.add(new THREE.Mesh(part === 'fore' ? wingQuad(col, row, 0, 156, Sw) : wingQuad(col, row, 136, 256, Sw), mat));
    grp.add(pivot); wings[part + (side > 0 ? 'R' : 'L')] = pivot;
  }
  grp.add(butterflyBody(k, Sw)); grp.userData.wings = wings;
  return grp;
}
// the body measured on the same silhouette (cell px -> m: x = (128 - y) / 256 * Sw): head, thorax, a slim abdomen
export function butterflyBody(k, Sw) {
  const dark = new THREE.Color(k === 'white' ? '#3a3834' : k === 'brimstone' ? '#4a4a30' : k === 'blue' ? '#3a4050' : '#2a2018');
  const hair = dark.clone().lerp(new THREE.Color(k === 'brimstone' ? '#d8cc70' : k === 'white' ? '#d8d8d0' : k === 'blue' ? '#8aa0c8' : '#6a5040'), 0.35);
  const parts = [];
  const add = (geo, c) => { const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (geo.index) geo = geo.toNonIndexed(); parts.push(geo); };
  const X = (y) => (128 - y) / 256 * Sw, Z = (px) => px / 256 * Sw;
  add(new THREE.SphereGeometry(1, 12, 8).scale((X(101) - X(162)) / 2, Z(12), Z(12.5)).translate((X(101) + X(162)) / 2, 0, 0), hair);   // thorax
  add(new THREE.SphereGeometry(1, 12, 8).scale((X(160) - X(241)) / 2, Z(7.5), Z(8)).translate((X(160) + X(241)) / 2, -Z(1), 0), dark); // abdomen
  add(new THREE.SphereGeometry(1, 8, 6).scale(Z(9), Z(9), Z(10)).translate(X(92), Z(1), 0), dark);                                   // head
  for (const s of [1, -1]) {
    const a0 = new THREE.Vector3(X(84), Z(4), s * Z(4)), a1 = new THREE.Vector3(X(30), Z(22), s * Z(42)), d = a1.clone().sub(a0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const a = new THREE.CylinderGeometry(Z(1.3), Z(1.3), d.length(), 4); a.translate(0, d.length() / 2, 0); a.applyQuaternion(q); a.translate(a0.x, a0.y, a0.z);
    add(a, dark);
    add(new THREE.SphereGeometry(Z(3), 6, 4).scale(1, 2.2, 1).applyQuaternion(q).translate(a1.x, a1.y, a1.z), dark);
  }
  const g = mergeGeometries(parts);
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
}

// ---------- dragonflies ----------
// wing atlas: 2 columns (fore, hind) x 4 rows (kinds), 512x128 cells; the wing's root at the left (x = 0), its leading
// edge at the top (y = 0)
export const DF_KINDS = [
  { name: 'blue', body: '#2a5fb8', eye: '#3a78c8', ring: '#101820', metal: 0.35, wing: 'clear' },
  { name: 'red', body: '#c22a1c', eye: '#a8261c', ring: '#3a0c08', metal: 0.25, wing: 'amber' },
  { name: 'green', body: '#3c9a3a', eye: '#4aa848', ring: '#123010', metal: 0.4, wing: 'band' },
  { name: 'gold', body: '#5a5232', eye: '#6e6838', ring: '#b89a44', metal: 0.1, wing: 'smoky' }, // brownish olive, ochre rings
];
const DW = 512, DH = 128;
function dfWingPath(g, fore) {
  g.beginPath();
  if (fore) { g.moveTo(0, 46); g.bezierCurveTo(100, 14, 360, 6, 488, 22); g.bezierCurveTo(512, 32, 512, 76, 486, 92); g.bezierCurveTo(360, 112, 120, 96, 0, 70); }
  else { g.moveTo(0, 40); g.bezierCurveTo(100, 10, 360, 4, 488, 20); g.bezierCurveTo(512, 30, 512, 74, 486, 90); g.bezierCurveTo(300, 110, 150, 126, 50, 124); g.bezierCurveTo(12, 116, 0, 90, 0, 60); }
  g.closePath();
}
function dfWing(g, fore, kind, R) {
  g.save(); dfWingPath(g, fore); g.clip();
  g.fillStyle = kind === 'smoky' ? 'rgba(236,228,200,.27)' : 'rgba(255,255,255,.24)'; g.fillRect(0, 0, DW, DH); // (0.0.95) milky white, 20-30% opaque (the user's limit)
  if (kind === 'amber') radial(g, 0, 64, 170, [[0, 'rgba(220,120,30,.75)'], [0.6, 'rgba(220,120,30,.25)'], [1, 'rgba(220,120,30,0)']]);
  if (kind === 'band') { g.fillStyle = 'rgba(96,62,32,.8)'; g.beginPath(); g.ellipse(fore ? 300 : 290, 64, 48, 70, 0.1, 0, 7); g.fill(); radial(g, 0, 64, 60, [[0, 'rgba(96,62,32,.6)'], [1, 'rgba(96,62,32,0)']]); }
  // the vein net: jittered cells, finer toward the leading edge, then the long veins over it
  const lead = (x) => (fore ? 46 : 40) - 34 * Math.sin(Math.min(1, x / 480) * 1.5) + 4;
  g.strokeStyle = 'rgba(25,25,25,.6)'; g.lineWidth = 0.8;
  const sx = 11, sy = 9, P = [];
  for (let j = 0; j <= DH / sy + 1; j++) { P[j] = []; for (let i = 0; i <= DW / sx + 1; i++) P[j][i] = [i * sx + (R() - 0.5) * sx * 0.7, j * sy + (R() - 0.5) * sy * 0.7]; }
  for (let j = 0; j < P.length - 1; j++) for (let i = 0; i < P[j].length - 1; i++) {
    const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i];
    g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
  }
  g.strokeStyle = 'rgba(20,20,20,.85)'; g.lineWidth = 1.8;
  for (let k = 0; k < 5; k++) {
    g.beginPath(); g.moveTo(0, 50 + k * 4);
    for (let x = 0; x <= 500; x += 20) g.lineTo(x, lead(x) + 3 + k * (fore ? 11 : 15) * (1 - x / 700) + (k > 2 ? Math.sin(x * 0.02 + k) * 2 : 0));
    g.stroke();
  }
  g.lineWidth = 2.6; g.beginPath(); for (let x = 0; x <= 500; x += 10) g.lineTo(x, lead(x)); g.stroke();       // leading edge
  g.fillStyle = kind === 'amber' ? '#8a2a14' : '#2a1c14'; g.beginPath(); g.moveTo(436, lead(436) + 1); g.lineTo(468, lead(468) + 1); g.lineTo(466, lead(466) + 9); g.lineTo(434, lead(434) + 10); g.fill(); // pterostigma
  g.restore();
  g.strokeStyle = 'rgba(20,20,20,.7)'; g.lineWidth = 1.2; dfWingPath(g, fore); g.stroke();
}
export function dragonflyWingAtlas() {
  const c = document.createElement('canvas'); c.width = DW * 2; c.height = DH * DF_KINDS.length;
  const g = c.getContext('2d'); const R = rnd(31);
  DF_KINDS.forEach((k, j) => { for (let f = 0; f < 2; f++) { g.save(); g.translate(f * DW, j * DH); dfWing(g, f === 0, k.wing, R); g.restore(); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// a wing quad: root at the origin, out along +z (length Lw), chord along x (leading edge at +x)
export function dfWingQuad(kindIdx, fore, Lw) {
  const g = new THREE.BufferGeometry(), C = Lw * DH / DW, n = DF_KINDS.length;
  const u0 = fore ? 0 : 0.5, u1 = u0 + 0.5, v0 = 1 - kindIdx / n, v1 = 1 - (kindIdx + 1) / n;
  g.setAttribute('position', new THREE.Float32BufferAttribute([C * 0.45, 0, 0, C * 0.45, 0, Lw, -C * 0.55, 0, Lw, -C * 0.55, 0, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 2, 1, 0, 3, 2]); // (0.0.96) the front face up, as its normal (it faced down: from above the light fell on its back)
  return g;
}
// (0.0.96) a dragonfly wing for one side: the left one built mirrored with its winding turned (as the butterflies'), so
// no instance has a negative scale: with the lit wings of 0.0.95 the mirrored left ones took their under side's light
// (dark left wings, light right ones)
export function dfWingGeo(fore, side) {
  const g = dfWingQuad(0, fore, DF_WING);
  if (side < 0) {
    const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, -P.getZ(i));
    const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  return g;
}
// the body: big eyes, thorax, 10 segments of the abdomen with dark joints (gold: black with yellow rings); length L
export function dragonflyBody(kindIdx, L) {
  const K = DF_KINDS[kindIdx], body = new THREE.Color(K.body), ring = new THREE.Color(K.ring), eye = new THREE.Color(K.eye);
  const parts = [];
  const add = (geo, c) => { geo = geo.index ? geo.toNonIndexed() : geo; const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.deleteAttribute('uv'); parts.push(geo); };
  for (const s of [1, -1]) add(new THREE.SphereGeometry(L * 0.055, 12, 10).translate(L * 0.33, L * 0.02, s * L * 0.04), eye);
  add(new THREE.SphereGeometry(L * 0.04, 8, 6).translate(L * 0.36, -L * 0.01, 0), body.clone().multiplyScalar(0.6));
  add(new THREE.SphereGeometry(1, 12, 10).scale(L * 0.1, L * 0.065, L * 0.06).translate(L * 0.2, 0, 0), kindIdx === 3 ? new THREE.Color('#4a4428') : body.clone().multiplyScalar(0.8));
  if (kindIdx === 3) for (const s of [1, -1]) add(new THREE.BoxGeometry(L * 0.12, L * 0.012, L * 0.01).rotateZ(0.6).translate(L * 0.2, L * 0.03, s * L * 0.045), ring);
  const segs = 10, a0 = L * 0.1, a1 = -L * 0.66;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs, x0 = a0 + (a1 - a0) * t0, x1 = a0 + (a1 - a0) * t1;
    const r = (t) => L * (0.028 - 0.012 * t + (t < 0.12 ? 0.008 * (1 - t / 0.12) : 0));
    const jl = kindIdx === 3 ? 0.22 : 0.12, cyl = new THREE.CylinderGeometry(r(t0), r(t1), Math.abs(x1 - x0) * (1 - jl), 8); cyl.rotateZ(Math.PI / 2); cyl.translate(x0 + (x1 - x0) * (1 - jl) / 2, 0, 0);
    add(cyl, body);
    const j = new THREE.CylinderGeometry(r(t1) * 0.97, r(t1) * 0.97, Math.abs(x1 - x0) * jl, 8); j.rotateZ(Math.PI / 2); j.translate(x1 - (x1 - x0) * jl / 2, 0, 0);
    add(j, ring);
  }
  add(new THREE.ConeGeometry(L * 0.012, L * 0.05, 5).rotateZ(Math.PI / 2).translate(a1 - L * 0.02, 0, 0), ring); // the tail tip
  const g = mergeGeometries(parts); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: K.metal }));
}
// (0.0.95) a wing 0.8 of the body long (0.62 before: the span came out about the body's length; real ones ~1.5x)
export const DF_WING = 0.8;
// lit like everything else (darker in shade), a soft sheen when a wing turns to the sun
export function dfWingMaterial(atlas) { return new THREE.MeshPhongMaterial({ map: atlas, transparent: true, side: THREE.DoubleSide, depthWrite: false, specular: '#ffffff', shininess: 50 }); }
export function dragonflyModel(kindIdx, atlas, L = 0.07) {
  const grp = new THREE.Group(); grp.add(dragonflyBody(kindIdx, L));
  const mat = dfWingMaterial(atlas);
  const wings = [];
  for (const [fore, x] of [[true, L * 0.24], [false, L * 0.15]]) for (const s of [1, -1]) {
    const m = new THREE.Mesh(dfWingQuad(kindIdx, fore, L * DF_WING), mat); const p = new THREE.Group(); p.position.set(x, L * 0.05, s * L * 0.02); p.scale.z = s; p.add(m);
    p.rotation.y = s * (fore ? 0.12 : -0.18); grp.add(p); wings.push(p);
  }
  grp.userData.wings = wings; return grp;
}

// ---------- for the game (fauna.js): instanced pieces ----------
// a butterfly wing (upper + under face) of unit cell size for species column 0 (the shader shifts the column by
// aSp), for one side: side -1 is built mirrored with its winding turned, so no instance needs a negative scale
export function bfWingGeo(part, side) {
  const qs = [0, 1].map((row) => (part === 'fore' ? wingQuad(0, row, 0, 156, 1) : wingQuad(0, row, 136, 256, 1)));
  const g = mergeGeometries(qs);
  if (side < 0) {
    const P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, -P.getZ(i));
    const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  return g;
}
// the butterfly body of unit cell size in greys (dark parts 1, the hairy thorax lighter): tinted per instance
export function bfBodyGeo() {
  const m = butterflyBody('peacock', 1), g = m.geometry, C = g.attributes.color;
  const d = new THREE.Color('#2a2018'), h = d.clone().lerp(new THREE.Color('#6a5040'), 0.35);
  for (let i = 0; i < C.count; i++) { const r = C.getX(i); C.setXYZ(i, ...(Math.abs(r - h.r) < 0.01 ? [1.7, 1.7, 1.7] : [1, 1, 1])); }
  m.material.dispose(); return g;
}
// the species' body tints (times the greys above)
export const BF_TINT = { brimstone: '#4a4a30', white: '#3a3834', peacock: '#2a2018', tortoiseshell: '#2a2018', blue: '#3a4050' };
